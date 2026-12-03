/**
 * T05 — Luồng người vay `/` + ngăn kéo giọng nói, chạy THẬT web ↔ backend (không page.route).
 *
 * Chạy lại (1 lệnh, từ web-portal/):
 *   npx playwright test -c playwright.fullstack.config.ts --trace off
 * Test mang `test.fail()` = lỗi đã ghi trong .claude/plans/phase2-sessions/BUGS.md (mã B<số>);
 * sau khi T06 sửa, bỏ dòng `test.fail` để dùng làm test hồi quy.
 */
import path from "node:path";
import type { Page, Response } from "@playwright/test";
import { parseSse, sseTransport, validateAuditStream, type SseFrame } from "./contract";
import { API_BASE, SAMPLES_DIR, evidenceShot, expect, test, waitApi, type Monitor } from "./fixtures";
import { EXPECT_KNOWN_BUGS, describeBug } from "./known-bugs";

const IMAGE_SAMPLES = [
  { file: "sample-legit-transparent.webp", tone: "legit" },
  { file: "sample-usury-black-credit.webp", tone: "danger" },
  { file: "sample-advance-fee-spoof.webp", tone: "danger" },
  { file: "sample-bnpl-cashout.webp", tone: "danger" },
] as const;

const QUICK_SAMPLES = [
  { id: "loan_shark_35pct", button: /App vay nhanh cắt phế trước 3,5 triệu/, tone: "danger" },
  { id: "fake_fe_credit_qr", button: /Mạo danh FE Credit đòi chuyển 1,5 triệu/, tone: "danger" },
  { id: "clean_bank_loan", button: /Vay tiêu dùng Vietcombank rõ ràng/, tone: "legit" },
] as const;

async function gotoHome(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Kiểm tra hợp đồng vay trước khi ký/ })).toBeVisible();
  // chờ bootstrap thật (3 mẫu 1 chạm) để chắc web đã nối được backend
  await expect(page.getByRole("button", { name: QUICK_SAMPLES[0].button })).toBeVisible();
}

function isApi(res: Response, fragment: string): boolean {
  return res.url().startsWith(API_BASE) && res.url().includes(fragment) && res.request().method() !== "OPTIONS";
}

/** Bấm 1 mẫu thử, chờ SSE kết thúc + thẻ kết quả; trả khung SSE và thời gian (ms) từ lúc bấm. */
async function runQuickSample(page: Page, monitor: Monitor, sample: (typeof QUICK_SAMPLES)[number]) {
  await gotoHome(page);
  const respP = page.waitForResponse((r) => isApi(r, `/journey/try-sample/${sample.id}`));
  const t0 = Date.now();
  await page.getByRole("button", { name: sample.button }).click();
  const res = await respP;
  const frames = parseSse(await res.text());
  const sseMs = Date.now() - t0;
  await expect(page.getByRole("button", { name: /Kiểm tra mới/ })).toBeVisible();
  const uiMs = Date.now() - t0;
  monitor.note(`try-sample ${sample.id}: SSE xong ${sseMs}ms, thẻ kết quả ${uiMs}ms`);
  return { frames, sseMs, uiMs };
}

function verdictOf(frames: SseFrame[]): { severity: string; verdict_code: string; apr_vn_365: number | null } {
  const f = frames.find((x) => x.event === "audit.verdict_computed");
  return f?.data as { severity: string; verdict_code: string; apr_vn_365: number | null };
}

async function resultCardTone(page: Page): Promise<"safe" | "danger" | "caution" | "unknown"> {
  const cls = (await page.locator('[class*="border-l-4"]').filter({ hasText: "Kiểm tra mới" }).first().getAttribute("class")) ?? "";
  if (cls.includes("border-l-safe")) return "safe";
  if (cls.includes("border-l-danger")) return "danger";
  if (cls.includes("border-l-caution")) return "caution";
  return "unknown";
}

function expectCleanRun(monitor: Monitor): void {
  expect(monitor.of("pageerror"), "pageerror").toEqual([]);
  expect(monitor.of("hydration"), "hydration").toEqual([]);
  expect(monitor.of("console-error"), "console error").toEqual([]);
  expect(monitor.of("contract"), "lệch contract").toEqual([]);
  expect(monitor.of("overflow"), "tràn ngang").toEqual([]);
}

test.describe("/ — upload 4 ảnh mẫu qua SSE thật", () => {
  for (const s of IMAGE_SAMPLES) {
    test(`upload ${s.file}: SSE kết thúc đúng contract, có lối thoát (EC-UX23), < 3.5s`, async ({ page, monitor }) => {
      await gotoHome(page);
      const vision = await page.evaluate(async (api) => {
        const r = await fetch(`${api}/api/v1/journey/bootstrap`);
        return ((await r.json()) as { vision_mode: string }).vision_mode;
      }, API_BASE);
      await page.getByLabel("Chọn ảnh hợp đồng hoặc tin nhắn vay").setInputFiles(path.join(SAMPLES_DIR, s.file));
      const respP = waitApi(page, monitor, (r) => isApi(r, "/audits/contract-stream"));
      const t0 = Date.now();
      await page.getByRole("button", { name: /^Kiểm tra hợp đồng$/ }).click();
      const res = await respP;
      expect(res.status()).toBe(200);
      const frames = parseSse(await res.text());
      const ms = Date.now() - t0;
      const phases = frames.map((f) => f.event).filter((e) => e !== "ping");
      monitor.note(`contract-stream ${s.file}: ${phases.join(" → ")} trong ${ms}ms (vision_mode=${vision})`);
      expect(validateAuditStream(frames).filter((p) => p.severity === "error")).toEqual([]);
      expect(ms, `SLA full_stream_sla_ms=${sseTransport().fullStreamMs}`).toBeLessThan(sseTransport().fullStreamMs);

      if (phases.includes("audit.error")) {
        test.info().annotations.push({ type: "env-limit", description: `${s.file}: không Gemini → audit.error sau ${phases.length - 1} pha` });
        expect(vision, "audit.error chỉ chấp nhận khi không có Gemini").toBe("deterministic_local");
        await expect(page.getByText("Ảnh khó đọc hoặc kết nối đang bận")).toBeVisible();
        await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Nhập số tiền thay thế" })).toBeVisible();
      } else {
        expect(phases).toHaveLength(5);
        await expect(page.getByRole("button", { name: /Kiểm tra mới/ })).toBeVisible();
        const tone = await resultCardTone(page);
        if (s.tone === "legit") expect(tone).not.toBe("danger");
        else expect(tone).not.toBe("safe");
      }
      await monitor.checkOverflow(page, `/ sau upload ${s.file}`);
      await evidenceShot(page, `upload-${s.file}`);
      await monitor.settle();
      expectCleanRun(monitor);
    });
  }

  test("B11 — sau audit.error, form 3 ô gọi POST /audits/{audit_id}/recalculate theo contract", async ({ page, monitor }) => {
    await gotoHome(page);
    await page.getByLabel("Chọn ảnh hợp đồng hoặc tin nhắn vay").setInputFiles(path.join(SAMPLES_DIR, IMAGE_SAMPLES[1].file));
    const respP = waitApi(page, monitor, (r) => isApi(r, "/audits/contract-stream"));
    await page.getByRole("button", { name: /^Kiểm tra hợp đồng$/ }).click();
    const frames = parseSse(await (await respP).text());
    test.skip(!frames.some((f) => f.event === "audit.error"), "chỉ tái hiện khi luồng ảnh trả audit.error (không Gemini)");
    test.fail(EXPECT_KNOWN_BUGS, describeBug("B11"));
    const auditId = (frames[0].data as { audit_id: string }).audit_id;
    await page.getByRole("button", { name: "Nhập số tiền thay thế" }).click();
    const reqP = page.waitForRequest((r) => r.url().startsWith(API_BASE) && /recalculate|quick-calculate/.test(r.url()) && r.method() === "POST");
    await page.getByRole("button", { name: "Tính lãi thật" }).click();
    const req = await reqP;
    monitor.note(`fallback gọi ${req.url()}`);
    expect(req.url()).toContain(`/api/v1/audits/${auditId}/recalculate`);
  });
});

test.describe("/ — mẫu 1 chạm (try-sample) → kết quả → sửa số", () => {
  for (const s of QUICK_SAMPLES) {
    test(`mẫu ${s.id}: đủ 5 pha SSE < 3.5s, phán quyết hợp lý`, async ({ page, monitor }) => {
      const { frames, uiMs } = await runQuickSample(page, monitor, s);
      expect(validateAuditStream(frames).filter((p) => p.severity === "error")).toEqual([]);
      expect(frames.map((f) => f.event).filter((e) => e !== "ping")).toHaveLength(5);
      expect(uiMs).toBeLessThan(sseTransport().fullStreamMs);
      const v = verdictOf(frames);
      const tone = await resultCardTone(page);
      monitor.note(`verdict ${v.verdict_code}/${v.severity} apr=${v.apr_vn_365} · thẻ UI tone=${tone}`);
      if (s.tone === "legit") {
        expect(v.severity).not.toMatch(/RED/);
        expect(tone).toBe("safe");
      } else {
        expect(v.severity).not.toBe("GREEN");
        expect(tone).toBe("danger");
      }
      await monitor.checkOverflow(page, `/ kết quả ${s.id}`);
      await evidenceShot(page, `ket-qua-${s.id}`);
      await monitor.settle();
      expectCleanRun(monitor);
    });
  }

  test("sửa 1 số trong ô → tính lại trả lời + thẻ cập nhật", async ({ page, monitor }) => {
    await runQuickSample(page, monitor, QUICK_SAMPLES[0]);
    const toggle = page.getByRole("button", { name: /Sửa nhanh 3 ô/ });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const repay = page.locator("label", { hasText: "Tổng số tiền phải trả lại" }).locator("input");
    await repay.fill("11.000.000");
    const t0 = Date.now();
    const doneP = page.waitForResponse((r) => isApi(r, "/journey/quick-calculate") || (isApi(r, "/recalculate") && r.status() === 200));
    await page.getByRole("button", { name: /Tính lại lãi thực tế/ }).click();
    const done = await doneP;
    const ms = Date.now() - t0;
    expect(done.status()).toBe(200);
    await expect(page.getByText(/Tính lại trong \d+ms/)).toBeVisible();
    const route = new URL(done.url()).pathname;
    monitor.note(`tính lại qua ${route}: ${ms}ms (spec recalculate < 15ms phía server)`);
    test.info().annotations.push({ type: "timing", description: `tính lại ${ms}ms qua ${route}` });
    await monitor.checkOverflow(page, "/ sau tính lại");
    await evidenceShot(page, "sau-tinh-lai");
    await monitor.settle();
    expect(monitor.of("pageerror")).toEqual([]);
  });

  test("B1 — lãi suất hiển thị đúng đơn vị %/năm (Vietcombank 14,1%/năm, không phải 1.411%)", async ({ page, monitor }) => {
    test.fail(EXPECT_KNOWN_BUGS, describeBug("B1"));
    const { frames } = await runQuickSample(page, monitor, QUICK_SAMPLES[2]);
    const apr = verdictOf(frames).apr_vn_365 ?? 0;
    const expected = apr.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
    const text = await page.locator("main").innerText();
    const shown = /Lãi thực tế của khoản vay này\s*([\d.,]+)%/.exec(text)?.[1];
    monitor.note(`apr_vn_365=${apr} → UI hiển thị ${shown}% (kỳ vọng ${expected}%)`);
    await evidenceShot(page, "B1-apr-x100", true);
    expect(shown).toBe(expected);
  });

  test("B2 — thẻ kết quả có biểu đồ xoáy nợ 30-60-90 ngày (Recharts)", async ({ page, monitor }) => {
    test.fail(EXPECT_KNOWN_BUGS, describeBug("B2"));
    await runQuickSample(page, monitor, QUICK_SAMPLES[0]);
    const card = page.locator('[class*="border-l-4"]').filter({ hasText: "Kiểm tra mới" }).first();
    await expect(card.getByText(/xoáy nợ/i)).toBeVisible({ timeout: 3_000 });
    await expect(card.locator(".recharts-surface")).toHaveCount(1, { timeout: 3_000 });
  });

  test("B3 — dải sửa số điền sẵn đúng số phải trả & kỳ hạn của khoản vay (10,8tr / 14 ngày)", async ({ page, monitor }) => {
    test.fail(EXPECT_KNOWN_BUGS, describeBug("B3"));
    await runQuickSample(page, monitor, QUICK_SAMPLES[0]);
    const toggle = page.getByRole("button", { name: /Sửa nhanh 3 ô/ });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const repay = page.locator("label", { hasText: "Tổng số tiền phải trả lại" }).locator("input");
    const days = page.locator("label", { hasText: "Thời hạn vay (số ngày)" }).locator("input");
    monitor.note(`điền sẵn: tổng trả=${await repay.inputValue()} · số ngày=${await days.inputValue()}`);
    await evidenceShot(page, "B3-dai-sua-so");
    await expect(repay).toHaveValue("10.800.000");
    await expect(days).toHaveValue("14");
  });

  test("B4 — tính lại sau mẫu 1 chạm không phát sinh 404 /recalculate + lỗi console", async ({ page, monitor }) => {
    test.fail(EXPECT_KNOWN_BUGS, describeBug("B4"));
    await runQuickSample(page, monitor, QUICK_SAMPLES[0]);
    const toggle = page.getByRole("button", { name: /Sửa nhanh 3 ô/ });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const doneP = page.waitForResponse((r) => isApi(r, "/journey/quick-calculate") || (isApi(r, "/recalculate") && r.status() === 200));
    await page.getByRole("button", { name: /Tính lại lãi thực tế/ }).click();
    await doneP;
    await monitor.settle();
    expect(monitor.of("http").filter((i) => i.detail.includes("/recalculate"))).toEqual([]);
    expect(monitor.of("console-error")).toEqual([]);
  });
});

test.describe("Ngăn kéo giọng nói (voice drawer)", () => {
  test("mở/đóng, gõ văn bản thay giọng → voice-terms thật → thẻ kết quả", async ({ page, monitor }) => {
    await gotoHome(page);
    await page.getByRole("button", { name: /Dùng giọng nói/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Nói hoặc gõ 3 con số khoản vay")).toBeVisible();
    await monitor.checkOverflow(page, "voice drawer mở");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: /Dùng giọng nói/ }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /Điền nhanh câu ví dụ/ }).click();
    await expect(dialog.locator("textarea")).toHaveValue(/Mượn 10 củ/);
    const respP = waitApi(page, monitor, (r) => isApi(r, "/audits/voice-terms"));
    const t0 = Date.now();
    await dialog.getByRole("button", { name: /Kiểm tra lãi suất thật ngay/ }).click();
    const res = await respP;
    expect(res.status()).toBe(200);
    await expect(page.getByRole("button", { name: /Kiểm tra mới/ })).toBeVisible();
    monitor.note(`voice-terms → thẻ kết quả ${Date.now() - t0}ms`);
    await expect(dialog).toBeHidden();
    await monitor.checkOverflow(page, "/ sau voice");
    await evidenceShot(page, "voice-ket-qua");
    await monitor.settle();
    expectCleanRun(monitor);
  });

  test("B5 — thẻ kết quả giọng nói giữ số liệu đã nói (bị trừ 1.500.000đ, không phải '0 đ (đủ gốc)')", async ({ page, monitor }) => {
    test.fail(EXPECT_KNOWN_BUGS, describeBug("B5"));
    await gotoHome(page);
    await page.getByRole("button", { name: /Dùng giọng nói/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /Điền nhanh câu ví dụ/ }).click();
    await dialog.getByRole("button", { name: /Kiểm tra lãi suất thật ngay/ }).click();
    await expect(page.getByRole("button", { name: /Kiểm tra mới/ })).toBeVisible();
    await evidenceShot(page, "B5-voice-mat-so-lieu", true);
    const main = page.locator("main");
    monitor.note((await main.innerText()).slice(0, 400).replace(/\n+/g, " | "));
    await expect(main).not.toContainText("0 đ (đủ gốc)");
    await expect(main).toContainText("1.500.000");
  });
});
