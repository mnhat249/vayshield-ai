import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SAMPLE_ADVANCE_FEE = path.resolve(
  __dirname,
  "../public/sandbox-samples/sample-advance-fee-spoof.webp"
);

function attachConsoleGuards(page: Page): {
  consoleErrors: string[];
  pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  return { consoleErrors, pageErrors };
}

async function mockBorrowerBackend(page: Page) {
  await page.route("**/api/v1/devices/register", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        device_id: "11111111-2222-4333-8444-555555555555",
        created_at: new Date().toISOString(),
        daily_wage_vnd: 350_000,
      }),
    });
  });

  await page.route("**/api/v1/sandbox/sessions", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        sandbox_session_token: "sbx_e2e_token_0001",
        sandbox_namespace: "sbx_e2e_ns",
        tier: "PUBLIC",
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    });
  });

  await page.route("**/api/v1/audits/contract-stream", async (route) => {
    const sseBody = [
      `event: audit.sanitized\ndata: ${JSON.stringify({
        audit_id: "aud-e2e-0001",
        image_count: 1,
        blur_ok: true,
        elapsed_ms: 120,
      })}`,
      `event: audit.vietqr_decoded\ndata: ${JSON.stringify({
        found: true,
        bank_bin: "970422",
        masked_account: "970422 •••• 8899",
        mule_quorum_hit: true,
        preset_amount_vnd: 1_500_000,
      })}`,
      `event: audit.fields_extracted\ndata: ${JSON.stringify({
        claimed_lender: "FakeFinCo-1",
        nominal_principal_vnd: 10_000_000,
        net_disbursed_vnd: 8_500_000,
        upfront_fee_demanded: true,
        upfront_fee_amount_vnd: 1_500_000,
        upfront_reason: "Phí mở khóa hồ sơ giải ngân",
        confidence: 0.96,
      })}`,
      `event: audit.verdict_computed\ndata: ${JSON.stringify({
        verdict_code: "V_RED_ADVANCE_FEE",
        severity: "RED",
        kernel_signal: "INFINITE_APR_ADVANCE_FEE_SCAM",
        apr_vn_365: null,
        apr_min_bound: null,
        apr_max_bound: null,
        ear_xirr: null,
        lost_workdays: 4.3,
        official_hotline_verify: "1900 6535",
        contradictions: ["Yêu cầu chuyển trước 1.500.000đ vào STK cá nhân"],
      })}`,
      `event: audit.legal_explained\ndata: ${JSON.stringify({
        headline_vi: "DỪNG NGAY: Dấu hiệu lừa đảo đòi phí trước giải ngân",
        tts_voice_script:
          "Cảnh báo khẩn cấp. Đây là dấu hiệu lừa đảo thu phí mở khóa trước giải ngân. Tuyệt đối không chuyển tiền.",
        cited_clauses: [
          {
            law_code: "BLHS-2015",
            article: "Điều 174",
            summary_vi: "Tội lừa đảo chiếm đoạt tài sản qua thủ đoạn gian dối.",
            source_url: "https://thuvienphapluat.vn",
          },
        ],
      })}`,
      "",
    ].join("\n\n");

    await route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body: sseBody,
    });
  });

  await page.route("**/api/v1/audits/*/recalculate", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        audit_id: "aud-e2e-0001",
        computed_in_ms: 8,
        verdict: {
          verdict_code: "V_RED_CRIMINAL_USURY",
          severity: "RED",
          kernel_signal: "USURY_EXCEEDS_100_PCT",
          apr_vn_365: 501.47,
          apr_min_bound: 501.47,
          apr_max_bound: 501.47,
          ear_xirr: 501.47,
          lost_workdays: 10,
          official_hotline_verify: null,
          contradictions: ["Vượt gấp 25 lần trần 20%/năm Điều 468 BLDS"],
          headline_vi: "NGUY HIỂM: Lãi thực tế vượt ngưỡng cho vay nặng lãi (501%/năm)",
          tts_voice_script: "Lãi suất thực tế tính lại vượt 500 phần trăm một năm.",
          cited_clauses: [
            {
              law_code: "BLHS-2015",
              article: "Điều 201",
              summary_vi: "Cho vay lãi nặng trong giao dịch dân sự (gấp 5 lần trần 20%/năm).",
              source_url: "https://thuvienphapluat.vn",
            },
          ],
        },
      }),
    });
  });

  await page.route("**/api/v1/shield/arm", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        session_id: "shd-e2e-0001",
        hsm_state: "S1_ARMED_POST_DISBURSEMENT",
        expires_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      }),
    });
  });

  await page.route("**/api/v1/triage/golden-hour-dossier", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        golden_hour_remaining_minutes: 50,
        bank_freeze_hotlines: [
          {
            bank_bin: "970436",
            bank_short_name: "Vietcombank",
            hotline: "1900 545413",
            verified: true,
          },
        ],
        police_hotline: "113",
        steps_vi: [
          "Gọi ngay tổng đài 1900 545413 bấm phím khẩn cấp khóa thẻ/tài khoản.",
          "Chụp lưu sao kê giao dịch và biên lai chuyển tiền.",
          "Trình báo Công an phường/xã gần nhất kèm hồ sơ PDF.",
        ],
        police_report_draft_vi:
          "ĐƠN TRÌNH BÁO KHẨN CẤP: Tôi vừa bị lừa đảo chuyển tiền qua Vietcombank cách đây 10 phút. Đề nghị hỗ trợ tra soát.",
      }),
    });
  });

  await page.route("**/api/v1/tts/synthesize-vi", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        audio_base64: "",
        mime_type: "audio/mpeg",
        cached: true,
      }),
    });
  });

  await page.route("**/api/v1/ws-ticket", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ticket: "ws-e2e-ticket",
        expires_in: 60,
      }),
    });
  });
}

test.describe("VayShield AI Web Portal E2E (B2C + Guardian + Triage + B2B)", () => {
  test("1. Borrower Onboarding -> Contract SSE Audit -> 3-Field Recalculate", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachConsoleGuards(page);
    await mockBorrowerBackend(page);

    await page.goto("/");

    // Bước 0A: Onboarding 15 giây với nút 1 chạm bỏ qua
    await expect(page.getByText("Chào bạn đến với VayShield")).toBeVisible();
    await page.getByRole("button", { name: "Bỏ qua, kiểm tra ngay" }).click();

    // Màn hình chính tối giản (Intent-First Home)
    await expect(
      page.getByText("Kiểm tra hợp đồng vay trước khi ký")
    ).toBeVisible();

    // Tải ảnh mẫu benchmark thật & chạy kiểm tra SSE 5 pha
    const fileInput = page.getByLabel("Chọn ảnh hợp đồng hoặc tin nhắn vay");
    await fileInput.setInputFiles(SAMPLE_ADVANCE_FEE);
    await expect(page.getByText("Đã chọn 1/4 ảnh:")).toBeVisible();

    await page.getByRole("button", { name: /Bắt đầu kiểm tra \(1 ảnh\)/ }).click();

    // Phán quyết ĐỎ rõ ràng + trích dẫn luật + Accordion Progressive Disclosure
    await expect(
      page.getByText("DỪNG NGAY: Dấu hiệu lừa đảo đòi phí trước giải ngân")
    ).toBeVisible();

    // Mở Accordion sửa 3 con số & tính lại ngay (<15ms, 0 LLM)
    await page
      .getByRole("button", {
        name: /Thấy số chưa đúng\? Sửa nhanh 3 con số/,
      })
      .click();

    await page.locator("#recalc-net").fill("8500000");
    await page.locator("#recalc-total").fill("12000000");
    await page.locator("#recalc-days").fill("30");
    await page.getByRole("button", { name: "Tính lại lãi thực tế ngay" }).click();

    await expect(
      page.getByText(/Lãi thực tế vượt ngưỡng cho vay nặng lãi/)
    ).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });

  test("2. Station 3 Calm-Down Lock (EC-UX02), Guardian (/guardian), and Triage (/triage)", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachConsoleGuards(page);
    await mockBorrowerBackend(page);

    // Chặn WebSocket thực khi chưa bật backend cục bộ để tránh lỗi console ERR_CONNECTION_REFUSED
    await page.routeWebSocket("**/ws/**", (ws) => {
      ws.onMessage(() => {});
    });

    await page.goto("/?tab=shield");
    const skipBtn = page.getByRole("button", { name: "Bỏ qua, kiểm tra ngay" });
    if (await skipBtn.isVisible()) {
      await skipBtn.click();
    }

    await page.getByRole("button", { name: /Bật Khiên Bảo Vệ 24h ngay/ }).click();
    await expect(page.getByText("KHIÊN 24 GIỜ: ĐANG BẬT")).toBeVisible();

    await page
      .getByRole("button", {
        name: /Có người đang gọi giục chuyển tiền\? Mở Khóa Bình Tĩnh 15s/,
      })
      .click();

    // Xác minh khóa 15 giây chặn phím Escape (EC-UX02)
    const alertDialog = page.getByRole("alertdialog");
    await expect(alertDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(alertDialog).toBeVisible();

    // 2B. PWA Người thân (/guardian) lọc sạch ký tự dễ nhầm & hiển thị cam kết Không thấy số tiền
    await page.goto("/guardian?code=k7m0i9p2");
    await expect(page.locator("#guardian-pair-code")).toHaveValue("K7M9P2");
    await expect(
      page.getByText(/số tiền vay hay lịch sử vay của người thân/i)
    ).toBeVisible();

    // 2C. Cấp cứu 60 Phút Vàng (/triage)
    await page.goto("/triage");
    await expect(page.getByText(/Cấp cứu 60 Phút Vàng/i).first()).toBeVisible();
    await page
      .getByRole("button", { name: /Lấy số khóa thẻ 24\/7 & Đơn Công an ngay/i })
      .click();
    await expect(page.getByText("1900 545413").first()).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });

  test("3. B2B Fraud Ops (/workspace), Developers (/developers), and Split-View (/sandbox-split)", async ({
    page,
    viewport,
  }) => {
    const { consoleErrors, pageErrors } = attachConsoleGuards(page);
    await mockBorrowerBackend(page);

    // 3A. B2B Fraud Ops — chế độ xem trước ngoại tuyến gắn nhãn rõ
    await page.goto("/workspace");
    await expect(
      page.getByText("Đăng nhập Bàn làm việc Fraud Ops")
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: /Mở chế độ Xem trước Ngoại tuyến \(3 cụm mô phỏng\)/,
      })
      .click();

    await expect(
      page.getByText("Fintech Fraud & Trust Ops Workspace")
    ).toBeVisible();
    await expect(
      page.getByText(/\[Dữ liệu Mô phỏng Thực tiễn\]/).first()
    ).toBeVisible();

    // Chuyển sang Bảng Chiến dịch -> mở AI Fraud Copilot Sheet -> mở niêm phong & duyệt bản tin
    await page.getByRole("button", { name: "Danh sách Chiến dịch" }).click();
    const firstMuleBtn = page.getByRole("button", { name: /\*\*\*\*/ }).first();
    await expect(firstMuleBtn).toBeVisible();
    await firstMuleBtn.click();

    await expect(
      page.getByText("Hồ sơ Tài khoản Mồi & Bản tin Cảnh báo")
    ).toBeVisible();
    await page
      .getByRole("button", { name: /Mở niêm phong STK/ })
      .click();
    await expect(page.getByText(/SIMULATED-/)).toBeVisible();

    await page
      .getByRole("button", { name: "Duyệt mẫu cảnh báo khách hàng" })
      .click();
    await expect(
      page.getByRole("button", { name: "Đã duyệt phát hành mẫu cảnh báo" })
    ).toBeDisabled();

    // 3B. Developers Portal (/developers) — OpenAPI + HMAC-SHA256 Blind Index
    await page.goto("/developers");
    await expect(page.getByText("VayShield Developers")).toBeVisible();
    await page
      .getByRole("tab", { name: /Ký & Bắn thử B2B Webhook/i })
      .click();
    await page.locator("#dev-pepper").fill("demo-shared-pepper-2026");
    await page
      .getByRole("button", { name: /Tính borrower_phone_blind_hmac/i })
      .click();
    await expect(page.getByText(/[0-9a-f]{64}/)).toBeVisible();

    // 3C. Split-View (/sandbox-split) — ResizablePanel trên Desktop, Tabs trên Mobile (EC-UX19)
    await page.goto("/sandbox-split");
    await expect(
      page.getByText("Chế độ Xem Song Song Giám khảo (3 Góc Nhìn Sống)")
    ).toBeVisible();
    if ((viewport?.width ?? 1440) >= 768) {
      await expect(page.locator("main iframe")).toHaveCount(3);
    } else {
      await expect(page.getByRole("tab", { name: "Người vay" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Người thân" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Fraud Ops" })).toBeVisible();
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });
});
