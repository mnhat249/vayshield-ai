/**
 * T05 — Kiểm backend TRỰC TIẾP (Playwright `request`, không trình duyệt) so với contracts/**.
 * Chạy: npx playwright test -c playwright.fullstack.config.ts --trace off --project api
 *
 * Mỗi response JSON chính được kiểm theo contracts/openapi.yaml (field bắt buộc, kiểu, enum, status có
 * được khai không); luồng SSE theo contracts/sse-events.schema.json (thứ tự 5 pha, audit.error là event
 * cuối, header bắt buộc, ngưỡng full_stream_sla_ms). Test đang lỗi đánh dấu `test.fail()` kèm mã B<số>
 * trong .claude/plans/phase2-sessions/BUGS.md.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type APIResponse } from "@playwright/test";
import {
  errorsOnly,
  parseSse,
  sseTransport,
  validateAuditStream,
  validateJsonRequest,
  validateJsonResponse,
  type Json,
} from "./contract";
import { EXPECT_KNOWN_BUGS, describeBug } from "./known-bugs";

const API = process.env.FULLSTACK_API_BASE_URL ?? "http://127.0.0.1:8001";
const WEB_ORIGIN = process.env.FULLSTACK_WEB_BASE_URL ?? "http://127.0.0.1:3100";
const SAMPLES_DIR = path.resolve(__dirname, "../../public/sandbox-samples");

async function expectContract(res: APIResponse, method: string, body?: Json): Promise<Json> {
  const pathname = new URL(res.url()).pathname;
  if (body !== undefined) {
    expect(errorsOnly(validateJsonRequest(method, pathname, body)), `request ${method} ${pathname}`).toEqual([]);
  }
  const json = (await res.json()) as Json;
  const problems = errorsOnly(validateJsonResponse(method, pathname, res.status(), json));
  expect(problems, `response ${res.status()} ${method} ${pathname}: ${JSON.stringify(json).slice(0, 300)}`).toEqual([]);
  return json;
}

async function postJson(request: APIRequestContext, url: string, body: Json, headers: Record<string, string> = {}) {
  return request.post(url, { data: body, headers: { "Content-Type": "application/json", ...headers } });
}

async function sandboxToken(request: APIRequestContext): Promise<string> {
  const res = await postJson(request, `${API}/api/v1/sandbox/sessions`, {});
  expect(res.status()).toBe(201);
  const json = (await expectContract(res, "POST", {})) as { sandbox_session_token: string };
  return json.sandbox_session_token;
}

test.describe("Backend trực tiếp × contract", () => {
  test("GET /healthz 200 + HealthResponse + X-Trace-Id", async ({ request }) => {
    const res = await request.get(`${API}/healthz`);
    expect(res.status()).toBe(200);
    expect(res.headers()["x-trace-id"]).toBeTruthy();
    const json = (await expectContract(res, "GET")) as { status: string; checks: Record<string, string> };
    test.info().annotations.push({ type: "healthz", description: JSON.stringify(json) });
    expect(["ok", "degraded"]).toContain(json.status);
  });

  test("route lạ → 404 JSON lỗi chuẩn {error:{code,message_vi,trace_id}} (EC-OPS23)", async ({ request }) => {
    const res = await request.get(`${API}/api/v1/khong-ton-tai`);
    expect(res.status()).toBe(404);
    const json = (await res.json()) as { error?: { code?: string; message_vi?: string; trace_id?: string } };
    expect(json.error?.code).toBe("NOT_FOUND");
    expect(json.error?.message_vi).toBeTruthy();
    expect(json.error?.trace_id).toBe(res.headers()["x-trace-id"]);
  });

  test("CORS: origin web được phép, origin lạ bị chặn (EC-DB24)", async ({ request }) => {
    const ok = await request.fetch(`${API}/api/v1/audits/contract-stream`, {
      method: "OPTIONS",
      headers: {
        Origin: WEB_ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "x-vayshield-device-signature,content-type",
      },
    });
    expect(ok.status()).toBe(200);
    expect(ok.headers()["access-control-allow-origin"]).toBe(WEB_ORIGIN);
    const evil = await request.fetch(`${API}/api/v1/journey/bootstrap`, {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "GET" },
    });
    expect(evil.headers()["access-control-allow-origin"]).toBeUndefined();
  });

  test("GET /journey/bootstrap khớp contract, có 3 mẫu 1 chạm", async ({ request }) => {
    const res = await request.get(`${API}/api/v1/journey/bootstrap`);
    expect(res.status()).toBe(200);
    const json = (await expectContract(res, "GET")) as { vision_mode: string; quick_samples: { sample_id: string }[] };
    test.info().annotations.push({ type: "vision_mode", description: json.vision_mode });
    expect(json.quick_samples.length).toBeGreaterThanOrEqual(3);
  });

  test("POST /journey/quick-calculate: apr_vn_365 là %/năm (10tr→6,5tr, trả 10,8tr/14 ngày ≈ 1.724%)", async ({ request }) => {
    const body = {
      nominal_principal_vnd: 10_000_000,
      net_disbursed_vnd: 6_500_000,
      total_repayment_vnd: 10_800_000,
      tenure_days: 14,
      daily_wage_vnd: 350_000,
      upfront_fee_demanded: false,
      upfront_fee_amount_vnd: null,
    };
    const t = Date.now();
    const res = await postJson(request, `${API}/api/v1/journey/quick-calculate`, body);
    const ms = Date.now() - t;
    expect(res.status()).toBe(200);
    const json = (await expectContract(res, "POST", body)) as { apr_vn_365: number; severity: string };
    test.info().annotations.push({ type: "timing", description: `quick-calculate ${ms}ms` });
    expect(json.apr_vn_365).toBeGreaterThan(1_000);
    expect(json.apr_vn_365).toBeLessThan(3_000);
    expect(json.severity).not.toBe("GREEN");
  });

  const SAMPLES: { id: string; expectGreen: boolean }[] = [
    { id: "loan_shark_35pct", expectGreen: false },
    { id: "fake_fe_credit_qr", expectGreen: false },
    { id: "clean_bank_loan", expectGreen: true },
  ];
  for (const s of SAMPLES) {
    test(`POST /journey/try-sample/${s.id}: SSE đủ 5 pha đúng thứ tự, header, < SLA, phán quyết hợp lý`, async ({ request }) => {
      const sla = sseTransport();
      const t = Date.now();
      const res = await postJson(request, `${API}/api/v1/journey/try-sample/${s.id}`, { daily_wage_vnd: 350_000 });
      const text = await res.text();
      const ms = Date.now() - t;
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain("text/event-stream");
      for (const [h, v] of Object.entries(sla.headers)) expect(res.headers()[h.toLowerCase()], h).toBe(v);
      const frames = parseSse(text);
      expect(validateAuditStream(frames).filter((p) => p.severity === "error")).toEqual([]);
      const phases = frames.map((f) => f.event).filter((e) => e !== "ping");
      expect(phases).toEqual([
        "audit.sanitized",
        "audit.vietqr_decoded",
        "audit.fields_extracted",
        "audit.verdict_computed",
        "audit.legal_explained",
      ]);
      test.info().annotations.push({ type: "timing", description: `try-sample ${s.id} ${ms}ms (SLA ${sla.fullStreamMs}ms)` });
      expect(ms).toBeLessThan(sla.fullStreamMs);
      const verdict = frames.find((f) => f.event === "audit.verdict_computed")?.data as { severity: string };
      if (s.expectGreen) expect(verdict.severity).toBe("GREEN");
      else expect(verdict.severity).not.toBe("GREEN");
    });
  }

  test("try-sample mã lạ → 404 JSON theo contract", async ({ request }) => {
    const res = await postJson(request, `${API}/api/v1/journey/try-sample/khong_co_mau_nay`, {});
    expect(res.status()).toBe(404);
    await expectContract(res, "POST");
  });

  test("Sandbox: tạo phiên → arm → tts → dossier JSON + PDF → simulate 3 sự kiện (đều khớp contract)", async ({ request }) => {
    const token = await sandboxToken(request);
    const h = { "X-Sandbox-Session": token };
    const arm = {
      fiber_key: "default",
      trigger_origin: "SANDBOX_SIM",
      amount_bucket_tier: "TIER_10M_30M",
      disbursement_at: new Date().toISOString(),
      shield_duration_hours: 24,
      client_event_id: `e2e-arm-${Date.now()}`,
    };
    const armRes = await postJson(request, `${API}/api/v1/shield/arm`, arm, h);
    expect(armRes.status()).toBe(200);
    await expectContract(armRes, "POST", arm);

    const tts = { text_vi: "Khoan đã, hãy bình tĩnh mười lăm giây." };
    const ttsRes = await postJson(request, `${API}/api/v1/tts/synthesize-vi`, tts, h);
    expect(ttsRes.status()).toBe(200);
    await expectContract(ttsRes, "POST", tts);

    const dossier = {
      transferred_at: new Date(Date.now() - 15 * 60_000).toISOString(),
      victim_bank_bin: "970436",
      mule_masked_account: "****1234",
      amount_bucket_tier: "TIER_3M_10M",
      scam_channel: "ZALO_OR_OTT",
    };
    const dRes = await postJson(request, `${API}/api/v1/triage/golden-hour-dossier`, dossier, h);
    expect(dRes.status()).toBe(200);
    const dJson = (await expectContract(dRes, "POST", dossier)) as { police_hotline: string };
    expect(dJson.police_hotline).toBe("113");

    const pdf = await request.post(`${API}/api/v1/triage/golden-hour-dossier?format=pdf`, {
      data: dossier,
      headers: { ...h, "Content-Type": "application/json", Accept: "application/pdf" },
    });
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    const bytes = await pdf.body();
    test.info().annotations.push({ type: "pdf", description: `${bytes.length} bytes` });
    expect(bytes.length).toBeGreaterThan(1_000);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");

    const events: Json[] = [
      { event_type: "BANK_DISBURSEMENT_NOTIF", params: { amount_bucket_tier: "TIER_10M_30M", fiber_key: "default" } },
      { event_type: "INCOMING_SCAM_CALL", params: { call_state: "ACTIVE_VOIP", screen_share: true, fiber_key: "default" } },
      { event_type: "BANK_APP_OPENED", params: { fiber_key: "default" } },
    ];
    for (const ev of events) {
      const r = await postJson(request, `${API}/api/v1/sandbox/simulate-event`, ev, h);
      expect(r.status(), JSON.stringify(ev)).toBe(200);
      await expectContract(r, "POST", ev);
    }
  });

  for (const file of readdirSync(SAMPLES_DIR).filter((f) => f.endsWith(".webp"))) {
    test(`Sandbox contract-stream ảnh ${file}: SSE đúng contract, kết thúc, < SLA (+ recalculate theo audit_id)`, async ({ request }) => {
      const sla = sseTransport();
      const token = await sandboxToken(request);
      const vision = ((await (await request.get(`${API}/api/v1/journey/bootstrap`)).json()) as { vision_mode: string }).vision_mode;
      const t = Date.now();
      const res = await request.post(`${API}/api/v1/audits/contract-stream`, {
        headers: { "X-Sandbox-Session": token },
        multipart: {
          images: { name: file, mimeType: "image/webp", buffer: readFileSync(path.join(SAMPLES_DIR, file)) },
          metadata_json: JSON.stringify({ capture_source: "SANDBOX_SAMPLE", fiber_key: "default" }),
        },
      });
      const text = await res.text();
      const ms = Date.now() - t;
      expect(res.status()).toBe(200);
      for (const [h, v] of Object.entries(sla.headers)) expect(res.headers()[h.toLowerCase()], h).toBe(v);
      const frames = parseSse(text);
      expect(validateAuditStream(frames).filter((p) => p.severity === "error")).toEqual([]);
      const phases = frames.map((f) => f.event).filter((e) => e !== "ping");
      test.info().annotations.push({ type: "sse", description: `${phases.join(" → ")} · ${ms}ms · vision_mode=${vision}` });
      expect(ms).toBeLessThan(sla.fullStreamMs);
      const auditId = (frames[0]?.data as { audit_id?: string } | undefined)?.audit_id;
      expect(auditId).toBeTruthy();

      if (phases.includes("audit.error")) {
        const err = frames.find((f) => f.event === "audit.error")?.data as { code: string; fallback: string | null };
        // Giới hạn môi trường: không có khóa Gemini → pha 3 không chạy được (không phải lỗi sản phẩm).
        if (vision === "deterministic_local") {
          test.info().annotations.push({ type: "env-limit", description: `không Gemini → ${err.code}/${err.fallback}` });
          expect(err.code).toBe("SERVICE_DEGRADED");
          expect(err.fallback).toBe("MANUAL_3_FIELD_FORM");
        } else {
          throw new Error(`audit.error dù vision_mode=${vision}: ${JSON.stringify(err)}`);
        }
        // Contract (sse-events.schema.json mô tả): fallback form 3 ô → POST /audits/{audit_id}/recalculate.
        const recalc = { nominal_principal_vnd: 10_000_000, net_disbursed_vnd: 6_500_000, total_repayment_vnd: 10_800_000, tenure_days: 14 };
        const t2 = Date.now();
        const rr = await postJson(request, `${API}/api/v1/audits/${auditId}/recalculate`, recalc, { "X-Sandbox-Session": token });
        test.info().annotations.push({ type: "timing", description: `recalculate ${Date.now() - t2}ms` });
        expect(rr.status()).toBe(200);
        const rj = (await expectContract(rr, "POST", recalc)) as { computed_in_ms: number; verdict: { severity: string } };
        expect(rj.verdict.severity).not.toBe("GREEN");
      } else {
        expect(phases).toHaveLength(5);
        const sev = (frames.find((f) => f.event === "audit.verdict_computed")?.data as { severity: string }).severity;
        if (file.includes("legit")) expect(sev).not.toMatch(/RED/);
        if (file.includes("usury") || file.includes("advance-fee")) expect(sev).not.toBe("GREEN");
      }
    });
  }

  test("B13 — ảnh mẫu sandbox KHÔNG bị gắn cờ PROMPT_INJECTION_SUSPECTED (chữ ẩn) sai", async ({ request }) => {
    test.fail(EXPECT_KNOWN_BUGS, describeBug("B13"));
    const token = await sandboxToken(request);
    const file = "sample-legit-transparent.webp";
    const res = await request.post(`${API}/api/v1/audits/contract-stream`, {
      headers: { "X-Sandbox-Session": token },
      multipart: {
        images: { name: file, mimeType: "image/webp", buffer: readFileSync(path.join(SAMPLES_DIR, file)) },
        metadata_json: JSON.stringify({ capture_source: "SANDBOX_SAMPLE", fiber_key: "default" }),
      },
    });
    const frames = parseSse(await res.text());
    const auditId = (frames[0]?.data as { audit_id: string }).audit_id;
    const recalc = { nominal_principal_vnd: 20_000_000, net_disbursed_vnd: 20_000_000, total_repayment_vnd: 21_300_000, tenure_days: 365 };
    const rr = await postJson(request, `${API}/api/v1/audits/${auditId}/recalculate`, recalc, { "X-Sandbox-Session": token });
    const rj = (await rr.json()) as { verdict: { contradictions: string[] } };
    expect(rj.verdict.contradictions).not.toContain("PROMPT_INJECTION_SUSPECTED");
  });

  test("POST /audits/voice-terms (gõ văn bản, sandbox) khớp contract và giữ đủ 4 số", async ({ request }) => {
    const token = await sandboxToken(request);
    const res = await request.post(`${API}/api/v1/audits/voice-terms`, {
      headers: { "X-Sandbox-Session": token },
      multipart: {
        metadata_json: JSON.stringify({ fiber_key: "default" }),
        transcript_text: "Mượn 10 củ, thực nhận 8 củ rưỡi, góp 30 ngày trả 12 củ",
      },
    });
    expect(res.status()).toBe(200);
    const json = (await expectContract(res, "POST")) as {
      normalized_terms: { nominal_principal_vnd: number; net_disbursed_vnd: number; total_repayment_vnd: number; tenure_days: number };
    };
    expect(json.normalized_terms).toMatchObject({
      nominal_principal_vnd: 10_000_000,
      net_disbursed_vnd: 8_500_000,
      total_repayment_vnd: 12_000_000,
      tenure_days: 30,
    });
  });

  test("Sandbox gọi /shield/escalate → 401 (allowlist sandbox) — đúng contract, nhưng web chờ 403 (xem B6)", async ({ request }) => {
    const token = await sandboxToken(request);
    const body = {
      session_id: "01945000-0000-7000-8000-000000000000",
      reason: "COERCION_DETECTED",
      hsm_state: "S7_ESCALATED_SCAM_CONFIRMED",
      detected_axes: ["C7"],
      client_event_id: `e2e-esc-${Date.now()}`,
      occurred_at: new Date().toISOString(),
    };
    const res = await postJson(request, `${API}/api/v1/shield/escalate`, body, { "X-Sandbox-Session": token });
    expect(res.status()).toBe(401);
    await expectContract(res, "POST", body);
  });

  test("Ops: judge_quick_login → token; stream-ticket khớp contract", async ({ request }) => {
    const code = process.env.FULLSTACK_JUDGE_CODE ?? "";
    const body = { grant_type: "judge_quick_login", judge_access_code: code };
    const res = await postJson(request, `${API}/api/v1/ops/auth/token`, body);
    test.skip(res.status() === 401, "backend chạy sẵn dùng mã giám khảo khác — đặt FULLSTACK_JUDGE_CODE trùng JUDGE_OPS_QUICK_LOGIN_CODE");
    expect(res.status()).toBe(200);
    const tok = (await expectContract(res, "POST", body)) as { access_token: string };
    const ticket = await request.get(`${API}/api/v1/ops/stream-ticket`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
    expect(ticket.status()).toBe(200);
    await expectContract(ticket, "GET");
  });

  test("B12 — Ops mule-clusters/simo-dossier khi thiếu DB trả status ĐÃ KHAI trong contract", async ({ request }) => {
    const code = process.env.FULLSTACK_JUDGE_CODE ?? "";
    const res = await postJson(request, `${API}/api/v1/ops/auth/token`, { grant_type: "judge_quick_login", judge_access_code: code });
    test.skip(res.status() === 401, "mã giám khảo không khớp backend chạy sẵn");
    const health = (await (await request.get(`${API}/healthz`)).json()) as { checks: { database: string } };
    test.skip(health.checks.database !== "skipped", "chỉ tái hiện được khi backend chạy không có DATABASE_URL");
    test.fail(EXPECT_KNOWN_BUGS, describeBug("B12"));
    const { access_token } = (await res.json()) as { access_token: string };
    const auth = { Authorization: `Bearer ${access_token}` };
    const clusters = await request.get(`${API}/api/v1/ops/mule-clusters?limit=25`, { headers: auth });
    expect(errorsOnly(validateJsonResponse("GET", "/api/v1/ops/mule-clusters", clusters.status(), (await clusters.json()) as Json))).toEqual([]);
    const dossier = await request.get(
      `${API}/api/v1/ops/simo-dossier?mule_node_id=01945000-0001-7100-8000-000000000101&unseal=false`,
      { headers: auth },
    );
    expect(errorsOnly(validateJsonResponse("GET", "/api/v1/ops/simo-dossier", dossier.status(), (await dossier.json()) as Json))).toEqual([]);
  });

});
