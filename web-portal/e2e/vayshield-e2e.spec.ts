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
  await page.route("**/api/v1/journey/bootstrap", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        storage_mode: "local_memory",
        vision_mode: "deterministic_local",
        server_ready: true,
        quick_samples: [
          {
            sample_id: "loan_shark_35pct",
            badge_vi: "Bẫy cắt phế 35%",
            tone: "red",
            title_vi: "App vay nhanh cắt phế trước 3,5 triệu",
            subtitle_vi: "Vay 10 triệu, thực nhận 6,5 triệu, phải trả 10,8 triệu sau 14 ngày.",
            highlight_metric_vi: "Lãi thật > 1.700%/năm",
            claimed_lender: "VayNhanh 24/7 Pro",
          },
          {
            sample_id: "fake_fe_credit_qr",
            badge_vi: "Lừa đảo phí mở băng",
            tone: "red",
            title_vi: "Mạo danh FE Credit đòi chuyển 1,5 triệu mở khóa",
            subtitle_vi: "Yêu cầu quét QR cá nhân để xác minh giải ngân.",
            highlight_metric_vi: "APR = ∞ · Chặn tuyệt đối",
            claimed_lender: "FE Credit Hỗ Trợ Giải Ngân",
          },
          {
            sample_id: "clean_bank_loan",
            badge_vi: "Hợp đồng minh bạch",
            tone: "green",
            title_vi: "Vay tiêu dùng Vietcombank rõ ràng",
            subtitle_vi: "Vay 20 triệu nhận đủ 20 triệu, trả góp 12 tháng.",
            highlight_metric_vi: "Lãi ~14%/năm · Đã cấp phép",
            claimed_lender: "Vietcombank",
          },
        ],
      }),
    });
  });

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

  const advanceFeeSse = [
    `event: audit.sanitized\ndata: ${JSON.stringify({
      audit_id: "aud-e2e-0001",
      image_count: 1,
      blur_ok: true,
      elapsed_ms: 80,
    })}`,
    `event: audit.vietqr_decoded\ndata: ${JSON.stringify({
      found: true,
      bank_bin: "970422",
      masked_account: "****8899",
      mule_quorum_hit: true,
      preset_amount_vnd: 1_500_000,
    })}`,
    `event: audit.fields_extracted\ndata: ${JSON.stringify({
      claimed_lender: "FE Credit Hỗ Trợ Giải Ngân",
      nominal_principal_vnd: 10_000_000,
      net_disbursed_vnd: 8_500_000,
      upfront_fee_demanded: true,
      upfront_fee_amount_vnd: 1_500_000,
      upfront_reason: "Phí mở khóa hồ sơ giải ngân",
      confidence: 0.98,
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
      tts_voice_script: "Cảnh báo khẩn cấp. Tuyệt đối không chuyển tiền phí mở khóa.",
      cited_clauses: [
        {
          code: "BLHS_2015_D174",
          title: "Điều 174 BLHS 2015 — Tội lừa đảo chiếm đoạt tài sản",
        },
      ],
    })}`,
    "",
  ].join("\n\n");

  await page.route("**/api/v1/audits/contract-stream", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body: advanceFeeSse,
    });
  });

  await page.route("**/api/v1/journey/try-sample/*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body: advanceFeeSse,
    });
  });

  await page.route("**/api/v1/journey/quick-calculate", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        verdict_code: "V_RED_CRIMINAL_USURY",
        severity: "RED",
        kernel_signal: null,
        apr_vn_365: 17.2,
        apr_min_bound: 17.2,
        apr_max_bound: 17.2,
        ear_xirr: 17.2,
        lost_workdays: 12.3,
        official_hotline_verify: null,
        contradictions: [],
        headline_vi: "NGUY HIỂM: Lãi suất cắt cổ vượt ngưỡng hình sự",
        tts_voice_script: "Chi phí vay vượt xa mức luật cho phép.",
        cited_clauses: [
          {
            code: "BLHS_2015_D201",
            title: "Điều 201 BLHS 2015 — Tội cho vay lãi nặng trong giao dịch dân sự",
          },
        ],
      }),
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
          kernel_signal: null,
          apr_vn_365: 5.01,
          apr_min_bound: 5.01,
          apr_max_bound: 5.01,
          ear_xirr: 5.01,
          lost_workdays: 10,
          official_hotline_verify: null,
          contradictions: [],
          headline_vi: "NGUY HIỂM: Lãi thực tế vượt ngưỡng cho vay nặng lãi",
          tts_voice_script: "Lãi suất thực tế tính lại vượt 500 phần trăm một năm.",
          cited_clauses: [
            {
              code: "BLHS_2015_D201",
              title: "Điều 201 BLHS 2015 — Tội cho vay lãi nặng trong giao dịch dân sự",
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
        shield_expires_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      }),
    });
  });

  await page.route("**/api/v1/triage/golden-hour-dossier", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        dossier_id: "dos-e2e-0001",
        minutes_since_transfer: 15,
        golden_hour_remaining_minutes: 45,
        bank_freeze_hotlines: [
          {
            bank_bin: "970436",
            bank_short_name: "Vietcombank",
            hotline: "1900 54 54 13",
            verified: true,
          },
        ],
        police_hotline: "113",
        steps_vi: [
          "Gọi ngay tổng đài 1900 54 54 13 bấm phím khẩn cấp khóa thẻ/tài khoản.",
          "Chụp lưu sao kê giao dịch và biên lai chuyển tiền.",
        ],
        police_report_draft_vi:
          "ĐƠN TRÌNH BÁO KHẨN CẤP: Tôi vừa bị lừa đảo chuyển tiền qua Vietcombank.",
        pdf_available: true,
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

test.describe("VayShield AI Redesigned Anti-AI E2E (B2C + Guardian + Triage + B2B + Demo)", () => {
  test("1. Zero-Modal First-Time Home -> 1-Tap Real Sample -> Image Upload -> 3-Field Recalc", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachConsoleGuards(page);
    await mockBorrowerBackend(page);

    await page.goto("/");

    // Không bị Modal chào mừng chặn — thấy ngay tiêu đề & lối vào cấp cứu
    // (3 thẻ "1. Tôi sắp vay tiền" đã bị thay bằng dòng cảnh báo "Đã lỡ chuyển tiền" + thẻ công cụ + danh sách ví dụ)
    await expect(
      page.getByRole("heading", { name: /Kiểm tra hợp đồng vay trước khi ký/i })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Đã lỡ chuyển tiền cho bên cho vay\?/i })
    ).toBeVisible();

    // 1 chạm vào thẻ mẫu thực tế ngay trang chủ -> Phán quyết đỏ & tổng đài FE Credit
    await page
      .getByRole("button", { name: /Mạo danh FE Credit đòi chuyển 1,5 triệu/i })
      .click();

    await expect(
      page.getByText("Tuyệt đối không chuyển 1 đồng nào!")
    ).toBeVisible();
    await expect(page.getByText("1900 6535")).toBeVisible();

    // Quay về kiểm tra mới -> tải file ảnh thật
    await page.getByRole("button", { name: /Kiểm tra mới/i }).click();
    const fileInput = page.getByLabel("Chọn ảnh hợp đồng hoặc tin nhắn vay");
    await fileInput.setInputFiles(SAMPLE_ADVANCE_FEE);
    await page.getByRole("button", { name: /Kiểm tra hợp đồng/i }).click();

    await expect(
      page.getByText("Tuyệt đối không chuyển 1 đồng nào!")
    ).toBeVisible();

    // Mở form sửa nhanh 3 ô -> tính lại thành V_RED_CRIMINAL_USURY
    await page
      .getByRole("button", { name: /Số liệu chưa khớp\? Sửa nhanh 3 ô/i })
      .click();
    await page.getByRole("button", { name: /Tính lại lãi thực tế/i }).click();
    await expect(
      page.getByText("Chi phí vay vượt xa mức luật cho phép!")
    ).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });

  test("2. Shield 24h (/shield), Calm Lock Escape Block, Guardian 6-Box OTP (/guardian), Triage CMDK (/triage)", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachConsoleGuards(page);
    await mockBorrowerBackend(page);
    await page.routeWebSocket("**/ws/**", (ws) => {
      ws.onMessage(() => {});
    });

    // 2A. Khiên 24h trên /shield
    await page.goto("/shield");
    await page.getByRole("button", { name: /^Bật Khiên 24h$/i }).click();
    await expect(page.getByText("Đang bảo vệ", { exact: true })).toBeVisible();

    // Mở Khóa Bình Tĩnh 15s & kiểm tra chặn phím Escape (EC-UX02)
    await page.getByRole("button", { name: /Xem thử khóa 15 giây/i }).click();
    const alertDialog = page.getByRole("alertdialog");
    await expect(alertDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(alertDialog).toBeVisible();

    // 2B. Cổng Người Thân (/guardian) với 6 ô Input-OTP tự điền mã từ link
    await page.goto("/guardian?code=K7M9P2");
    await expect(page.getByRole("heading", { name: /Nhập mã từ người thân/i })).toBeVisible();
    await expect(page.getByLabel("Mã ghép đôi 6 ký tự")).toHaveValue("K7M9P2");

    // 2C. Cấp cứu 60 Phút Vàng (/triage) với CMDK tìm nhanh ngân hàng
    await page.goto("/triage");
    await expect(page.getByRole("heading", { name: /Cấp cứu 60 phút/i })).toBeVisible();
    await page
      .getByPlaceholder(/Gõ tên ngân hàng của bạn/i)
      .fill("vcb");
    await expect(page.getByText("1900 54 54 13").first()).toBeVisible();

    await page
      .getByRole("button", { name: /Tạo danh sách việc cần làm & Hồ sơ/i })
      .click();
    await expect(page.getByText(/ĐƠN TRÌNH BÁO KHẨN CẤP/i)).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });

  test("3. B2B Fraud Ops Studio (/workspace), Demo Portal (/demo), Developers (/developers), Split-View", async ({
    page,
    viewport,
  }) => {
    const { consoleErrors, pageErrors } = attachConsoleGuards(page);
    await mockBorrowerBackend(page);

    // 3A. Fraud Ops Studio tối 1 chạm
    await page.goto("/workspace");
    await expect(page.getByText("Truy cập Fraud Ops Studio")).toBeVisible();
    await page
      .getByRole("button", { name: /Mở ngay 1 chạm/i })
      .click();

    await expect(page.getByText("Mạng lưới tài khoản mồi Pre-SIMO")).toBeVisible();
    await expect(
      page.getByText(/\[Dữ liệu Mô phỏng Thực tiễn\]/).first()
    ).toBeVisible();

    // Mở ngăn kéo SIMO Copilot bên phải & mở niêm phong
    const firstMuleBtn = page.getByRole("button", { name: /\*\*\*\*/ }).first();
    await expect(firstMuleBtn).toBeVisible();
    await firstMuleBtn.click();
    await expect(
      page.getByText(/Hồ sơ Tài khoản Mồi/)
    ).toBeVisible();
    await page.getByRole("button", { name: /Mở niêm phong STK/ }).click();
    await expect(page.getByText(/SIMULATED-/)).toBeVisible();

    // 3B. Cổng Giám khảo độc lập (/demo)
    await page.goto("/demo");
    await expect(
      page.getByRole("heading", { name: /Kịch bản trình diễn 3 bước/i })
    ).toBeVisible();

    // 3C. Developers Portal (/developers)
    await page.goto("/developers");
    await expect(page.getByText("VayShield Developers")).toBeVisible();

    // 3D. Split-View (/sandbox-split)
    await page.goto("/sandbox-split");
    if ((viewport?.width ?? 1440) >= 768) {
      await expect(page.locator("main iframe")).toHaveCount(3);
    } else {
      await expect(page.getByRole("tab", { name: "Người vay" })).toBeVisible();
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });
});
