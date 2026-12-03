/**
 * T05 — Các trang còn lại chạy THẬT web ↔ backend: /shield, /guardian (ghép đôi + giải cứu 2 chiều),
 * /triage (tel: + PDF), /workspace (đồ thị EC-OPS16 + Copilot), /developers, /sandbox-split, /demo
 * và một lượt quét mọi trang (console/pageerror/hydration/tràn ngang).
 *
 * Chạy lại (1 lệnh, từ web-portal/):  npx playwright test -c playwright.fullstack.config.ts --trace off
 * Test mang `test.fail(EXPECT_KNOWN_BUGS, …)` = lỗi đã ghi trong BUGS.md; `FULLSTACK_STRICT=1` để xem lỗi thật.
 */
import { readFileSync } from "node:fs";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { API_BASE, Monitor, evidenceShot, expect, isMobileProject, test } from "./fixtures";
import { solveProofOfWork } from "../../src/lib/device-crypto";

const ROUTES = ["/", "/shield", "/guardian", "/triage", "/workspace", "/developers", "/sandbox-split", "/demo"] as const;

function expectNoRuntimeErrors(monitor: Monitor): void {
  expect(monitor.of("pageerror"), "pageerror").toEqual([]);
  expect(monitor.of("hydration"), "hydration").toEqual([]);
  expect(monitor.of("console-error"), "console error").toEqual([]);
  expect(monitor.of("contract"), "lệch contract").toEqual([]);
}

test.describe("Quét từng trang: lỗi runtime + tràn ngang", () => {
  for (const route of ROUTES) {
    test(`quét ${route}`, async ({ page, monitor }) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await page.waitForTimeout(1_500);
      await monitor.checkOverflow(page, `quét ${route}`);
      await evidenceShot(page, `quet${route === "/" ? "-home" : route.replace(/\//g, "-")}`);
      await monitor.settle();
      expectNoRuntimeErrors(monitor);
      expect(monitor.of("http"), "HTTP >= 400").toEqual([]);
      expect(monitor.of("overflow"), "tràn ngang").toEqual([]);
    });
  }
});

/** Người vay bật Khiên + tạo mã; người thân (context riêng) nhập mã; báo khẩn → giải cứu 2 chiều. */
test.describe("/shield ↔ /guardian: ghép đôi + giải cứu 2 chiều", () => {
  test("bật Khiên 24h → tạo mã → người thân nhập mã → báo khẩn → thẻ giải cứu về máy người vay", async ({
    page,
    monitor,
    browser,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/shield");
    const armP = page.waitForResponse((r) => r.url().startsWith(API_BASE) && r.url().includes("/shield/arm") && r.request().method() === "POST");
    await page.getByRole("button", { name: /^Bật Khiên 24h$/ }).click();
    expect((await armP).status()).toBe(200);
    await expect(page.getByText("Đang bảo vệ", { exact: true })).toBeVisible();

    await page.getByLabel("Bạn muốn mời ai?").fill("Con trai");
    await page.getByLabel("Tên hiện trên máy người thân").fill("Mẹ");
    const pairP = page.waitForResponse((r) => r.url().includes("/family/pair-init") && r.request().method() === "POST");
    await page.getByRole("button", { name: /Tạo mã mời người thân/ }).click();
    expect((await pairP).status()).toBe(201);
    const codeBox = page.locator("p.font-mono").first();
    await expect(codeBox).toHaveText(/^[A-Z0-9]{6}$/);
    const code = (await codeBox.innerText()).trim();
    await monitor.checkOverflow(page, "/shield có mã ghép đôi");
    await evidenceShot(page, "shield-ma-ghep-doi");

    const use = test.info().project.use;
    const gctx = await browser.newContext({ viewport: use.viewport, isMobile: use.isMobile, hasTouch: use.hasTouch, baseURL: use.baseURL });
    const gMonitor = new Monitor(gctx);
    const guardian = await gctx.newPage();
    try {
      await guardian.goto(`/guardian?code=${code}`);
      await expect(guardian.getByLabel("Mã ghép đôi 6 ký tự")).toHaveValue(code);
      const confirmP = guardian.waitForResponse((r) => r.url().includes("/family/pair-confirm") && r.request().method() === "POST");
      await guardian.getByRole("button", { name: /Kết nối bảo hộ/ }).click();
      expect((await confirmP).status()).toBe(200);
      await expect(guardian.getByText(/Đang bảo hộ Mẹ/)).toBeVisible();
      await expect(guardian.getByText("Trực tuyến")).toBeVisible();
      await gMonitor.checkOverflow(guardian, "/guardian đã ghép đôi");

      // Người vay: khoá bình tĩnh 15s (phiên Khiên thật) → chọn kịch bản lừa → báo khẩn
      await page.getByRole("button", { name: /Xem thử khóa 15 giây/ }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog, "EC-UX02: Esc không đóng được khoá 15s").toBeVisible();
      const evalP = page.waitForResponse((r) => r.url().includes("/shield/evaluate-response"));
      await dialog.getByRole("button", { name: /Hoàn trả \/ Hủy khoản vay/ }).click();
      expect((await evalP).status()).toBe(200);
      await expect(dialog.getByText(/Dừng lại: có dấu hiệu kịch bản lừa đảo/)).toBeVisible();
      const escP = page.waitForResponse((r) => r.url().includes("/shield/escalate"));
      const tEsc = Date.now();
      await dialog.getByRole("button", { name: /Báo khẩn cấp cho người thân/ }).click();
      expect((await escP).status()).toBe(202);
      await expect(guardian.getByText(/Khẩn cấp: người thân có thể đang bị lừa chuyển tiền/)).toBeVisible();
      monitor.note(`báo khẩn → màn SOS người thân: ${Date.now() - tEsc}ms`);
      await expect(dialog.getByText(/Đã gửi báo động khẩn cấp tới 1 người thân/)).toBeVisible();
      await evidenceShot(guardian, "guardian-sos");

      const tRescue = Date.now();
      const rescueP = guardian.waitForResponse((r) => r.url().includes("/family/send-rescue-card"));
      await guardian.getByRole("button", { name: /Gửi thẻ “Dừng lại, gọi cho con ngay”/ }).click();
      expect((await rescueP).status()).toBe(202);
      await expect(page.getByText(/Tin nhắn khẩn từ/).first()).toBeVisible();
      monitor.note(`gửi thẻ giải cứu → hiện trên máy người vay: ${Date.now() - tRescue}ms`);
      await evidenceShot(page, "nguoi-vay-nhan-the-giai-cuu");
      await gMonitor.settle();
      expect(gMonitor.of("pageerror", "hydration", "console-error", "contract", "overflow"), "guardian").toEqual([]);
      monitor.note(`guardian: ${gMonitor.summary().split("\n").filter((l) => !l.startsWith("API")).join(" | ")}`);
    } finally {
      await gctx.close();
    }
    await monitor.settle();
    expectNoRuntimeErrors(monitor);
  });

  test("/guardian mã sai → báo lỗi rõ ràng, không lỗi runtime", async ({ page, monitor }) => {
    await page.goto("/guardian?code=ZZZZZ9");
    const resP = page.waitForResponse((r) => r.url().includes("/family/pair-confirm") && r.request().method() === "POST");
    await page.getByRole("button", { name: /Kết nối bảo hộ/ }).click();
    const res = await resP;
    monitor.note(`pair-confirm mã sai → ${res.status()}`);
    expect([400, 404, 409, 410, 422, 423]).toContain(res.status());
    await expect(page.getByText(/Mã|mã/).filter({ hasText: /chưa|sai|hết hạn|khóa|không/ }).first()).toBeVisible();
    await monitor.settle();
    expect(monitor.of("pageerror", "hydration", "contract")).toEqual([]);
  });
});

test.describe("/triage", () => {
  test("gọi khóa thẻ hiện đúng tel:, tạo hồ sơ, tải PDF > 0 byte", async ({ page, monitor }) => {
    await page.goto("/triage");
    await expect(page.getByRole("heading", { name: /Cấp cứu 60 phút/ })).toBeVisible();
    const call = page.getByRole("link", { name: /Gọi khóa tài khoản ngay/ });
    await expect(call).toHaveAttribute("href", "tel:1900545413");
    await page.getByPlaceholder(/Gõ tên ngân hàng của bạn/).fill("BIDV");
    await page.getByRole("option", { name: /BIDV/ }).first().click();
    await expect(call).toHaveAttribute("href", "tel:19009247");

    const dP = page.waitForResponse((r) => r.url().includes("/triage/golden-hour-dossier") && !r.url().includes("format=pdf") && r.request().method() === "POST");
    await page.getByRole("button", { name: /Tạo danh sách việc cần làm & hồ sơ/ }).click();
    expect((await dP).status()).toBe(200);
    await expect(page.getByText("Công an", { exact: true })).toBeVisible();

    const downloadP = page.waitForEvent("download");
    await page.getByRole("button", { name: /Tải hồ sơ PDF/ }).click();
    const dl = await downloadP;
    const file = await dl.path();
    const bytes = readFileSync(file);
    monitor.note(`PDF ${dl.suggestedFilename()} = ${bytes.length} byte`);
    expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
    expect(bytes.length).toBeGreaterThan(1_000);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    await monitor.checkOverflow(page, "/triage sau hồ sơ");
    await evidenceShot(page, "triage-ho-so");
    await monitor.settle();
    expectNoRuntimeErrors(monitor);
    expect(monitor.of("overflow")).toEqual([]);
  });

  test("B14 — web giải được PoW đăng ký thiết bị một cách tin cậy (hạn mức 120/giờ/IP, không rơi về 10)", async ({ browser, monitor }) => {
    test.setTimeout(60_000);
    // (1) Đường thật trên trình duyệt: context MỚI = máy mới (IndexedDB trống) → web đăng ký thiết bị trước
    //     lệnh ký đầu tiên. Chỉ GHI NHẬN (kết quả ngẫu nhiên theo tốc độ CPU) — không assert ở đây.
    const use = test.info().project.use;
    const ctx = await browser.newContext({ viewport: use.viewport, isMobile: use.isMobile, hasTouch: use.hasTouch, baseURL: use.baseURL });
    try {
      const page = await ctx.newPage();
      await page.goto("/triage");
      const t0 = Date.now();
      const regP = page.waitForRequest((r) => r.url() === `${API_BASE}/api/v1/devices/register` && r.method() === "POST");
      await page.getByRole("button", { name: /Tạo danh sách việc cần làm & hồ sơ/ }).click();
      const reg = await regP;
      const res = await reg.response();
      const body = JSON.parse(reg.postData() ?? "{}") as { proof_of_work?: unknown };
      monitor.note(`trình duyệt thật: register sau ${Date.now() - t0}ms → HTTP ${res?.status()} proof_of_work=${JSON.stringify(body.proof_of_work)}`);
      expect(body.proof_of_work, "web phải gửi PoW (Web Worker, T06e)").not.toBeNull();
    } finally {
      await ctx.close();
    }
    // (2) Độ tin cậy: gọi ĐÚNG hàm sản phẩm với ĐÚNG tham số web đang dùng (api-client.ts
    //     DEVICE_POW_DIFFICULTY_BITS=18, DEVICE_POW_BUDGET_MS=20_000; không import api-client vì nó dùng
    //     import.meta). Trước T06e: ngân sách 800 ms + WebCrypto từng hash → 50-70% (máy dev), ~0% máy yếu.
    const TRIES = 20;
    let solved = 0;
    const started = Date.now();
    for (let i = 0; i < TRIES; i += 1) {
      const spki = randomBytes(91).toString("base64");
      if ((await solveProofOfWork(spki, 18, 20_000)) !== null) solved += 1;
    }
    monitor.note(`solveProofOfWork(…, 18, 20000): giải được ${solved}/${TRIES} lần trong ${Date.now() - started}ms (Node WebCrypto)`);
    test.info().annotations.push({ type: "B14", description: monitor.notes.join(" | ") });
    expect(solved, "PoW thất bại → proof_of_work=null → hạn mức 10 thiết bị/giờ/IP (registration.py:47)").toBeGreaterThanOrEqual(TRIES - 1);
  });

  test("B14 (hệ quả) — máy mới không kịp PoW sau 10 máy cùng IP → 429 → /triage ra sao?", async ({ browser, monitor, request }) => {
    // Tiêu hao hạn mức đăng ký/IP của backend → chỉ chạy khi bật riêng, trên backend MỚI khởi động:
    //   FULLSTACK_B14_BURST=1 npx playwright test -c playwright.fullstack.config.ts --trace off --project desktop-1440x900 -g "B14 \(hệ quả\)"
    test.skip(process.env.FULLSTACK_B14_BURST !== "1", "đặt FULLSTACK_B14_BURST=1 (tiêu hao hạn mức đăng ký thiết bị của backend)");
    test.setTimeout(120_000);
    // 10 "máy" đăng ký giống hệt thân request web gửi khi solveProofOfWork trả null (api-client.ts:153-161).
    const statuses: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      const spki = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey.export({ type: "spki", format: "der" }).toString("base64");
      const res = await request.post(`${API_BASE}/api/v1/devices/register`, {
        data: {
          public_key_spki_b64: spki,
          platform_type: "WEB_PWA",
          app_version: "1.0.0-web",
          daily_wage_vnd: 350_000,
          consents: { contract_scan: true, shield_monitoring: true, family_link: false },
          proof_of_work: null,
        },
      });
      statuses.push(res.status());
    }
    monitor.note(`10 máy không PoW cùng IP: ${statuses.join(",")}`);
    expect(statuses.every((st) => st === 201), statuses.join(",")).toBe(true);
    // Máy người dùng thật (máy thứ 11) = context mới, CPU giả lập điện thoại tầm trung (CDP ×4, chuẩn Lighthouse mobile).
    // Nếu lần đó web may mắn giải được PoW (rơi vào hạn mức 120 riêng) thì thử máy khác, tối đa 5 máy.
    const use = test.info().project.use;
    let hit429 = false;
    for (let attempt = 1; attempt <= 5 && !hit429; attempt += 1) {
      const ctx = await browser.newContext({ viewport: use.viewport, isMobile: use.isMobile, hasTouch: use.hasTouch, baseURL: use.baseURL });
      const mon = new Monitor(ctx);
      try {
        const page = await ctx.newPage();
        await page.goto("/triage");
        await page.waitForLoadState("networkidle");
        // Ghìm CPU SAU khi trang đã hydrate: chỉ đo phần giải PoW, không làm chậm việc tải trang.
        const cdp = await ctx.newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        const regP = page.waitForResponse((r) => r.url() === `${API_BASE}/api/v1/devices/register` && r.request().method() === "POST");
        await page.getByRole("button", { name: /Tạo danh sách việc cần làm & hồ sơ/ }).click();
        const reg = await regP;
        const body = JSON.parse(reg.request().postData() ?? "{}") as { proof_of_work?: unknown };
        monitor.note(`máy mới #${attempt} (web thật, CPU ×4): register HTTP ${reg.status()} proof_of_work=${JSON.stringify(body.proof_of_work)}`);
        if (body.proof_of_work !== null) continue;
        expect(reg.status(), "không PoW → hạn mức 10/giờ/IP").toBe(429);
        hit429 = true;
        await page.locator("[data-sonner-toast]").first().waitFor({ timeout: 5_000 }).catch(() => undefined);
        const shown = await page.locator('[role="alert"], [data-sonner-toast]').allInnerTexts();
        await evidenceShot(page, "b14-may-moi-triage-sau-429");
        await page.waitForTimeout(5_000);
        await mon.settle();
        const dossierCalls = mon.apiCalls.filter((c) => c.path.includes("golden-hour-dossier")).length;
        monitor.note(`thông báo ngay sau 429: ${JSON.stringify(shown.filter(Boolean))}; sau 5s: gọi golden-hour-dossier ${dossierCalls} lần`);
        monitor.note(`máy #${attempt}: ${mon.summary().split("\n").join(" | ")}`);
      } finally {
        mon.dispose();
        await ctx.close();
      }
    }
    test.skip(!hit429, "5 máy liền web đều giải kịp PoW — không tái hiện được nhánh null lần này");
  });

  test("B8 — số Công an 113 là nút gọi tel:113", async ({ page }) => {
    await page.goto("/triage");
    await page.getByRole("button", { name: /Tạo danh sách việc cần làm & hồ sơ/ }).click();
    await expect(page.getByText("Công an", { exact: true })).toBeVisible();
    await expect(page.locator('a[href="tel:113"]')).toHaveCount(1, { timeout: 3_000 });
  });
});

async function openWorkspaceOneTap(page: Page): Promise<void> {
  await page.goto("/workspace");
  await page.getByRole("button", { name: /Mở ngay 1 chạm/ }).click();
  await expect(page.getByText("Mạng lưới tài khoản mồi Pre-SIMO")).toBeVisible();
}

test.describe("/workspace", () => {
  test("1 chạm: đồ thị có nút (EC-OPS16 không trắng trơn) + mở SIMO Copilot", async ({ page, monitor }) => {
    await openWorkspaceOneTap(page);
    const nodes = page.locator(".react-flow__node");
    await expect(nodes.first()).toBeVisible();
    const count = await nodes.count();
    monitor.note(`react-flow nodes = ${count}`);
    expect(count).toBeGreaterThanOrEqual(3);
    await expect(page.getByText(/\[Dữ liệu Mô phỏng Thực tiễn\]/).first()).toBeVisible();
    await page.getByRole("button", { name: /\*\*\*\*/ }).first().click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(/Hồ sơ Tài khoản Mồi/)).toBeVisible();
    await sheet.getByRole("button", { name: /Mở niêm phong STK/ }).click();
    await expect(sheet.getByText(/SIMULATED-/)).toBeVisible();
    await evidenceShot(page, "workspace-copilot");
    await monitor.settle();
    expectNoRuntimeErrors(monitor);
  });

  test("đăng nhập mã giám khảo → token thật + live feed SSE (mule-clusters 503 khi không DB → dữ liệu mô phỏng)", async ({ page, monitor }) => {
    await page.goto("/workspace");
    await page.getByLabel("Mã truy cập nhanh").fill(process.env.FULLSTACK_JUDGE_CODE ?? "");
    const tokP = page.waitForResponse((r) => r.url().includes("/ops/auth/token"));
    await page.getByRole("button", { name: /Đăng nhập bằng Mã tác nghiệp/ }).click();
    const tok = await tokP;
    test.skip(tok.status() === 401, "backend chạy sẵn dùng mã giám khảo khác FULLSTACK_JUDGE_CODE");
    expect(tok.status()).toBe(200);
    const feed = await page.waitForResponse((r) => r.url().includes("/ops/live-feed"));
    expect(feed.status()).toBe(200);
    expect(feed.headers()["content-type"]).toContain("text/event-stream");
    await expect(page.locator(".react-flow__node").first()).toBeVisible();
    await monitor.settle();
    const http = monitor.of("http").map((i) => i.detail);
    monitor.note(`HTTP lỗi khi đăng nhập Ops: ${http.join(", ") || "không"}`);
    test.info().annotations.push({ type: "env-limit", description: `không DB: ${http.join(", ")}` });
    expect(monitor.of("pageerror", "hydration")).toEqual([]);
  });

  test("B9 (thiết kế đã chốt) — 1 chạm không mã: mô phỏng có thông báo, không gọi /ops/*", async ({ page, monitor }) => {
    await openWorkspaceOneTap(page);
    await expect(page.getByTestId("ops-simulation-notice")).toContainText(/mô phỏng/i);
    await monitor.settle();
    const opsCalls = monitor.apiCalls.filter((c) => c.path.startsWith("/api/v1/ops/"));
    expect(opsCalls, "không mã giám khảo thì không gọi token (tránh 401 + cạn hạn mức)").toEqual([]);
  });

  test("B9 (thiết kế đã chốt) — link #judge=<mã> đăng nhập thật và xoá mã khỏi URL", async ({ page, monitor }) => {
    const code = process.env.FULLSTACK_JUDGE_CODE ?? "";
    const tokP = page.waitForResponse((r) => r.url().endsWith("/api/v1/ops/auth/token"));
    await page.goto(`/workspace#judge=${encodeURIComponent(code)}`);
    const tok = await tokP;
    test.skip(tok.status() === 401, "backend chạy sẵn dùng mã giám khảo khác FULLSTACK_JUDGE_CODE");
    expect(tok.status()).toBe(200);
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("");
    await monitor.settle();
    expect(monitor.apiCalls.some((c) => c.path === "/api/v1/ops/mule-clusters")).toBe(true);
  });

  test("B10 — nhãn '[Dữ liệu Mô phỏng Thực tiễn]' không bị lặp đôi", async ({ page }) => {
    await openWorkspaceOneTap(page);
    await page.getByRole("button", { name: /\*\*\*\*/ }).first().click();
    await expect(page.getByRole("dialog").getByText(/Hồ sơ Tài khoản Mồi/)).toBeVisible();
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/\[Dữ liệu Mô phỏng Thực tiễn\]\s*\[Dữ liệu Mô phỏng Thực tiễn\]/);
  });
});

test.describe("/developers, /sandbox-split, /demo", () => {
  test("/developers: tài liệu OpenAPI (Scalar) render từ contract", async ({ page, monitor }) => {
    await page.goto("/developers");
    await expect(page.getByText("VayShield Developers")).toBeVisible();
    await expect(page.getByRole("heading", { name: /VayShield AI API/ })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Download OpenAPI Document/).first()).toBeVisible();
    await monitor.checkOverflow(page, "/developers");
    await monitor.settle();
    expectNoRuntimeErrors(monitor);
  });

  test("/sandbox-split: 3 pane (desktop) hoặc tab (mobile)", async ({ page, monitor }) => {
    await page.goto("/sandbox-split");
    if (isMobileProject()) {
      await expect(page.getByRole("tab", { name: "Người vay" })).toBeVisible();
    } else {
      await expect(page.locator("main iframe")).toHaveCount(3);
      for (const [i, heading] of [[0, /Kiểm tra hợp đồng vay/], [1, /Nhập mã từ người thân/], [2, /Truy cập Fraud Ops Studio/]] as const) {
        await expect(page.frameLocator("main iframe").nth(i).getByRole("heading", { name: heading })).toBeVisible();
      }
    }
    await monitor.checkOverflow(page, "/sandbox-split");
    await monitor.settle();
    expectNoRuntimeErrors(monitor);
  });

  test("/demo: chạy kịch bản lừa đảo (sandbox simulate thật) → khoá bình tĩnh 15s, Esc không đóng", async ({ page, monitor }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: /Kịch bản trình diễn 3 bước/ })).toBeVisible();
    await page.getByRole("button", { name: /Chạy kịch bản lừa đảo/ }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Khóa bình tĩnh 15 giây")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await monitor.checkOverflow(page, "/demo khoá 15s");
    await evidenceShot(page, "demo-khoa-15s");
    await monitor.settle();
    expectNoRuntimeErrors(monitor);
    expect(monitor.apiCalls.filter((c) => c.path === "/api/v1/sandbox/simulate-event" && c.status === 200)).toHaveLength(3);
  });

  test("B6 — /demo sandbox: 'Báo khẩn cấp cho người thân' giải thích chế độ Dùng thử, không báo lỗi xác thực", async ({ page, monitor }) => {
    await page.goto("/demo");
    await page.getByRole("button", { name: /Chạy kịch bản lừa đảo/ }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    const escP = page.waitForResponse((r) => r.url().includes("/shield/escalate"));
    await dialog.getByRole("button", { name: /Báo khẩn cấp cho người thân/ }).click();
    monitor.note(`escalate (sandbox) → ${(await escP).status()}`);
    await page.waitForTimeout(1_000);
    await evidenceShot(page, "B6-demo-escalate-401");
    await expect(page.getByText(/Phiên Dùng thử \(Sandbox\) chặn gửi tin nhắn thật/)).toBeVisible({ timeout: 3_000 });
    await expect(page.getByText("Thiếu hoặc sai thông tin xác thực.")).toBeHidden();
  });
});
