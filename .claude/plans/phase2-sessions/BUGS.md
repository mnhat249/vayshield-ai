# BUGS.md — Smoke full-stack THẬT (T05, plan `phase2-sessions`)

> Chỉ ghi lỗi, KHÔNG sửa code sản phẩm. Người sửa: T06a/b/c (đề xuất cuối file).
> Ngày chạy: 2026-12-03 · Máy dev không Docker/Postgres/Redis/Gemini (xem CLAUDE.md §10).

## Trạng thái sau Session 1 (cập nhật 2026-12-03, đã merge vào `claude/cool-volta-eavdw7`)

| Lỗi | Trạng thái | Sửa ở | Bằng chứng hồi quy |
| --- | --- | --- | --- |
| B1 APR ×100 (blocker) | đã sửa | T06a | `apr-format.test.ts`; e2e B1 |
| B2 thiếu biểu đồ xoáy nợ | đã sửa (+ không cộng lặp khấu trừ đầu kỳ) | T06a | `rollover.test.ts` (parity backend, bất biến mốc=kỳ hạn); e2e B2 mở accordion, mốc 30 ngày 12.400.000 |
| B3 số bịa ở dải sửa | đã sửa | T06a + T07 (contract) | `useSseContractAudit.b3.test.tsx`, `test_t07_contract_b3_b12.py`; e2e B3 |
| B4 recalc 404 sau mẫu | đã sửa | T06a | e2e B4 |
| B5 voice mất số | đã sửa | T06a | `useSseContractAudit.test.tsx`; e2e B5 |
| B6 /demo 401 sandbox | đã sửa | T06b | `shield-escalate-sandbox.test.tsx`; e2e B6 |
| B7 tràn 390px | đã sửa | T06b | e2e quét /workspace mobile |
| B8 tel:113 | đã sửa | T06b | e2e B8 |
| B9 1 chạm không gọi backend | **chốt là thiết kế** (người dùng duyệt): không mã → mô phỏng có thông báo, không gọi /ops; có mã/`#judge=` → dữ liệu thật | T06b | `ops-studio.test.tsx`; e2e B9 (2 test thiết kế) |
| B10 nhãn lặp | đã sửa | T06b | e2e B10 |
| B11 audit.error dùng quick-calc | đã sửa | T06a | e2e B11 |
| B12 503 không khai | đã sửa (contract) | T07 | `test_t07_contract_b3_b12.py`; e2e B12 |
| B13 cờ chữ ẩn sai | đã sửa | T06c | `test_b13_hidden_text_flag.py` + 36 biến thể tấn công |
| B14 PoW không tin cậy | đã sửa (Web Worker, giữ 18 bit) | T06e | `pow-b14.test.ts`, `device-registration-b14.test.ts`; Chromium CPU×4 20/20 có PoW |

`known-bugs.ts` đã rỗng: toàn bộ test trên chạy như test hồi quy bình thường.

## Cách chạy (1 lệnh)

```bash
cd web-portal && npx playwright test -c playwright.fullstack.config.ts --trace off
```

Config tự khởi động **backend thật** (`uv run uvicorn app.main:app`, `APP_ENV=local`, cổng 8001, khoá ngẫu nhiên
sinh lúc chạy — không secret nào được commit) và **web thật** (`npm run build && next start`, cổng 3100,
`NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8001`). Không có `page.route` giả lập backend.

Biến môi trường tuỳ chọn:

| Biến | Tác dụng |
| --- | --- |
| `FULLSTACK_EVIDENCE_DIR=../.claude/plans/phase2-sessions/evidence` | ghi `.log` (≤15 KB) + `.jpg` bằng chứng cho từng test |
| `FULLSTACK_STRICT=1` | tắt `test.fail()` của lỗi đã biết → thấy thông báo lỗi thật (dùng cho T06 kiểm hồi quy) |
| `FULLSTACK_REUSE_BACKEND=1` | dùng lại backend đang chạy ở 8001 thay vì khởi động mới |
| `FULLSTACK_JUDGE_CODE` | mã đăng nhập giám khảo cho backend local (mặc định sinh ngẫu nhiên) |
| `FULLSTACK_WEB_PORT` / `FULLSTACK_API_PORT` | đổi cổng (mặc định 3100 / 8001) |
| `FULLSTACK_B14_BURST=1` | bật test "B14 (hệ quả)" — tiêu hao hạn mức đăng ký thiết bị nên chỉ chạy riêng: `--project desktop-1440x900 -g "B14 \(hệ quả\)"` |

Spec: `web-portal/e2e/fullstack/` — `backend-contract.spec.ts` (project `api`, gọi thẳng backend + kiểm schema
contract), `borrower-home.spec.ts` (trang `/`, voice), `pages.spec.ts` (quét 8 route, shield↔guardian, triage,
workspace, developers, sandbox-split, demo). Mỗi luồng lỗi có `test.fail(EXPECT_KNOWN_BUGS, describeBug("Bn"))`
(danh mục ở `known-bugs.ts`). Hai viewport: `desktop-1440x900`, `mobile-390x844`.
Listener mỗi trang: console error/warning, pageerror, HTTP ≥ 400, request failed, hydration, tràn ngang,
lệch schema request/response JSON so với `contracts/openapi.yaml`.

Tái hiện: mỗi lỗi dưới đây tái hiện ≥ 2 lần — script khám phá ban đầu, lượt đầy đủ #1, #2, #4 (lỗi đã biết đều
"expected to fail" đúng), lượt strict #3 (thông báo lỗi thật: `evidence/strict-run3-failures.txt`), cả 2 viewport
trừ khi ghi khác. B14-hệ-quả tái hiện 2/2 lần ở lệnh riêng. Kết quả lượt cuối: xem "Bảng luồng × viewport".

Bằng chứng (`evidence/`, 125 file, ~3,1 MB, file lớn nhất ~113 KB): chỉ dữ liệu ảnh mẫu `public/sandbox-samples`,
mẫu 1 chạm và số giả; không có số điện thoại/tài khoản/người thật.

---

## Lỗi

### B1 — Lãi suất thực tế hiển thị sai 100 lần (APR ×100)
- **Mức độ:** blocker
- **Luồng + viewport:** `/` mẫu 1 chạm / upload / voice → Thẻ kết quả · cả desktop-1440x900 và mobile-390x844
- **Tái hiện:**
  1. Mở `/`, bấm mẫu 1 chạm "Vietcombank" (`clean_bank_loan`).
  2. Chờ Thẻ kết quả.
  3. Đọc dòng "Lãi thực tế của khoản vay này".
- **Kỳ vọng:** `apr_vn_365` trong contract là **"%/năm Actual/365"** (`contracts/openapi.yaml:3934-3939`); backend trả 14.115 → hiển thị **14,1%/năm**, thanh so sánh màu an toàn.
- **Thực tế:** hiển thị **1.411,5%** và thanh đỏ; mẫu `loan_shark` (apr 1724.7) hiển thị **172.472,5%**; voice "vay 10tr nhận 8tr5 trả 11tr 30 ngày" hiển thị **50.098%**. Người dùng thấy khoản vay ngân hàng sạch như cho vay nặng lãi.
- **Bằng chứng:** `evidence/{desktop-1440x900,mobile-390x844}--b1-lai-suat-hien-thi-dung-don-vi-nam-vietcombank-14-1-nam-khong-phai-1.log`, `evidence/*--b1-apr-x100.jpg`, `evidence/*--ket-qua-loan-shark-35pct.jpg`
- **Vùng nghi ngờ:** `web-portal/src/features/audit/verdict-receipt-card.tsx:102-105` (`verdict.apr_vn_365 * 100`)
- **Vùng sở hữu đề xuất cho T06:** web

### B2 — Thẻ kết quả thiếu biểu đồ xoáy nợ 30-60-90 ngày
- **Mức độ:** major
- **Luồng + viewport:** `/` → Thẻ kết quả (mẫu 1 chạm) · cả 2 viewport
- **Tái hiện:**
  1. Mở `/`, bấm mẫu "App vay nóng" (`loan_shark`).
  2. Chờ Thẻ kết quả, mở mọi accordion.
  3. Tìm chữ "xoáy nợ" / `svg.recharts-surface`.
- **Kỳ vọng:** File 5 (`momo/session_05_*.md:79`, Bước 3): "Accordion đóng sẵn: [Xem biểu đồ xoáy nợ 30-60-90 ngày & Điều luật]", dùng Shadcn Recharts `BarChart` (dòng 48, 252).
- **Thực tế:** chỉ có `AprComparisonBars` (thanh so sánh lãi); không có biểu đồ xoáy nợ, không có phần tử Recharts.
- **Bằng chứng:** `evidence/*--b2-the-ket-qua-co-bieu-do-xoay-no-30-60-90-ngay-recharts.log`
- **Vùng nghi ngờ:** `web-portal/src/features/audit/verdict-receipt-card.tsx:307` (chỉ render `AprComparisonBars`), `web-portal/src/components/craft/comparison-bars.tsx`
- **Vùng sở hữu đề xuất cho T06:** web

### B3 — Dải "sửa 3 số" điền sẵn số bịa (gốc×1,15 và 30 ngày)
- **Mức độ:** major
- **Luồng + viewport:** `/` mẫu `loan_shark` → "AI đọc nhầm số? Sửa lại" · cả 2 viewport
- **Tái hiện:**
  1. Mở `/`, bấm mẫu "App vay nóng".
  2. Mở dải sửa số.
  3. Đọc ô "Tổng phải trả" và "Số ngày vay".
- **Kỳ vọng:** điền đúng số của khoản vay đang xem (mẫu: phải trả 10.800.000 đ, 14 ngày) để người dùng chỉ sửa ô sai (File 5 Bước 3 "Sửa lại & tính ngay").
- **Thực tế:** điền **11.500.000** (= gốc 10tr × 1,15) và **30** ngày — bấm "Tính lại" ngay sẽ cho kết quả khác hẳn khoản vay thật.
- **Bằng chứng:** `evidence/*--b3-dai-sua-so-dien-san-dung-so-phai-tra-ky-han-cua-khoan-vay-10-8tr-14.log`, `evidence/*--b3-dai-sua-so.jpg`
- **Vùng nghi ngờ:** `web-portal/src/features/audit/verdict-receipt-card.tsx:116-119`. Gốc rễ một phần ở contract: `AuditFieldsExtracted` (phase `audit.fields_extracted`) không có `total_repayment_vnd` / `tenure_days` nên web không có số để điền.
- **Vùng sở hữu đề xuất cho T06:** web (bỏ số bịa: để trống + bắt nhập) **+ contract-cần-người-duyệt** (thêm 2 field vào `audit.fields_extracted`)

### B4 — Tính lại sau mẫu 1 chạm luôn 404 + lỗi console rồi mới rơi sang quick-calculate
- **Mức độ:** minor
- **Luồng + viewport:** `/` mẫu 1 chạm → sửa số → "Tính lại" · cả 2 viewport
- **Tái hiện:**
  1. Mở `/`, bấm mẫu 1 chạm bất kỳ.
  2. Mở dải sửa số, đổi 1 số, bấm "Tính lại".
  3. Xem Network/console.
- **Kỳ vọng:** mẫu 1 chạm không có audit lưu ở backend → web gọi thẳng `POST /api/v1/audits/quick-calculate`, không phát sinh lỗi.
- **Thực tế:** luôn `POST /api/v1/audits/{audit_id}/recalculate` → **404** + `console.error "Failed to load resource: 404"`, sau đó mới fallback quick-calculate (kết quả cuối đúng, nhưng chậm thêm 1 vòng và bẩn console/monitoring).
- **Bằng chứng:** `evidence/*--b4-tinh-lai-sau-mau-1-cham-khong-phat-sinh-404-recalculate-loi-console.log`
- **Vùng nghi ngờ:** `web-portal/src/features/audit/verdict-receipt-card.tsx:128-143` (điều kiện `auditId !== "quick-calc"` không loại trừ audit_id của try-sample)
- **Vùng sở hữu đề xuất cho T06:** web

### B5 — Kết quả voice bỏ mất số đã nói ("Khấu trừ đầu kỳ 0 đ (đủ gốc)")
- **Mức độ:** major
- **Luồng + viewport:** `/` → "App chặn chụp ảnh? Bấm nói 3 con số" → gõ văn bản · cả 2 viewport
- **Tái hiện:**
  1. Mở `/`, mở ngăn kéo giọng nói, chọn gõ văn bản.
  2. Gõ "vay 10 triệu nhận 8 triệu rưỡi trả 11 triệu trong 30 ngày", gửi.
  3. Đọc Thẻ kết quả + dải sửa số.
- **Kỳ vọng:** `POST /api/v1/voice-terms` trả `normalized_terms` (gốc 10.000.000, thực nhận 8.500.000) → thẻ hiện bị trừ 1.500.000 đ; dải sửa số điền đúng số đã nói.
- **Thực tế:** thẻ hiện **"Khấu trừ đầu kỳ 0 đ (đủ gốc)"**, dải sửa số điền số mặc định (10.000.000 / 6.500.000 / 11.500.000 / 30).
- **Bằng chứng:** `evidence/*--b5-the-ket-qua-giong-noi-giu-so-lieu-da-noi-bi-tru-1-500-000d-khong-ph.log`, `evidence/*--b5-voice-mat-so-lieu.jpg`
- **Vùng nghi ngờ:** `web-portal/src/hooks/useSseContractAudit.ts:230-244` (`setVoiceResult` đặt `fields: null`), `web-portal/src/features/audit/audit-workbench.tsx:485-487`
- **Vùng sở hữu đề xuất cho T06:** web

### B6 — `/demo` (sandbox): "Báo khẩn cấp cho người thân" báo lỗi xác thực
- **Mức độ:** major
- **Luồng + viewport:** `/demo` → chạy kịch bản lừa đảo → hết khoá bình tĩnh → "Báo khẩn cấp cho người thân" · cả 2 viewport
- **Tái hiện:**
  1. Mở `/demo`, bấm chạy kịch bản.
  2. Chờ 15s khoá bình tĩnh.
  3. Bấm "Báo khẩn cấp cho người thân".
- **Kỳ vọng:** sandbox không gửi tin thật (backend chặn `/shield/escalate` cho phiên sandbox — đúng, xem `backend/app/sandbox/deps.py:58-74`); web phải giải thích "chế độ Dùng thử không gửi tin thật".
- **Thực tế:** backend trả **401**, web chỉ bắt **403** → toast **"Thiếu hoặc sai thông tin xác thực."**, người xem demo tưởng hỏng.
- **Bằng chứng:** `evidence/*--b6-demo-sandbox-bao-khan-cap-cho-nguoi-than-giai-thich-che-do-dung-thu.log`, `evidence/*--b6-demo-escalate-401.jpg`
- **Vùng nghi ngờ:** `web-portal/src/components/v0-blocks/shield-interception-modal.tsx:202-210` (`err.status === 403 && sandboxMode`)
- **Vùng sở hữu đề xuất cho T06:** web

### B7 — `/workspace` 390px: nút "Mở ngay 1 chạm…" tràn chữ + trang cuộn ngang
- **Mức độ:** major
- **Luồng + viewport:** `/workspace` · mobile-390x844 (desktop không lỗi)
- **Tái hiện:**
  1. Mở `/workspace` ở viewport 390×844.
  2. Đo `document.documentElement.scrollWidth`.
- **Kỳ vọng:** không tràn ngang (File 5, mobile-first; listener T05 coi `scrollWidth > viewport` là lỗi).
- **Thực tế:** `scrollWidth 397px > 390px`; chữ "Mở ngay 1 chạm (Chế độ Trình diễn / Giám khảo)" tràn ra ngoài nút; thanh tab Studio cũng tràn 1px.
- **Bằng chứng:** `evidence/mobile-390x844--quet-workspace.log`, `evidence/mobile-390x844--quet-workspace.jpg`
- **Vùng nghi ngờ:** `web-portal/src/features/ops/ops-studio.tsx:340-351` (Button không `whitespace-normal`/`h-auto`)
- **Vùng sở hữu đề xuất cho T06:** web

### B8 — `/triage`: số Công an 113 không bấm gọi được
- **Mức độ:** minor
- **Luồng + viewport:** `/triage` → tạo hồ sơ → mục "Công an" · cả 2 viewport
- **Tái hiện:**
  1. Mở `/triage`, bấm "Tạo danh sách việc cần làm & hồ sơ".
  2. Tìm `a[href="tel:113"]`.
- **Kỳ vọng:** như hotline ngân hàng (đã là `tel:`), số Công an trong cấp cứu 60 phút vàng phải 1 chạm gọi được.
- **Thực tế:** `police_hotline` hiển thị chữ thường trong `<dd>`.
- **Bằng chứng:** `evidence/strict-run3-failures.txt` mục 10 (`locator('a[href="tel:113"]')` Expected 1, Received 0); `evidence/*--triage-ho-so.jpg`
- **Vùng nghi ngờ:** `web-portal/src/features/triage/triage-workbench.tsx:340`
- **Vùng sở hữu đề xuất cho T06:** web

### B9 — `/workspace` "Mở ngay 1 chạm" không gọi backend → không có live feed
- **Mức độ:** major
- **Luồng + viewport:** `/workspace` → "Mở ngay 1 chạm" · cả 2 viewport
- **Tái hiện:**
  1. Mở `/workspace`, bấm "Mở ngay 1 chạm (Chế độ Trình diễn / Giám khảo)".
  2. Xem Network tới `127.0.0.1:8001`.
- **Kỳ vọng:** EC-OPS16 (`momo/session_06_*.md:267`): 3 cụm seed **và** "khi Giám khảo tự quét hợp đồng mới trên `/` thì nút thứ 4 nảy lên trực tiếp" → cần phiên ops thật (đăng nhập giám khảo + `stream-ticket` + live feed SSE). Luồng đăng nhập bằng mã giám khảo đã làm được việc này (PASS).
- **Thực tế:** chỉ bật `simulationMode` cục bộ, 0 lệnh gọi backend; đồ thị chỉ có dữ liệu giả, không bao giờ có nút thứ 4.
- **Bằng chứng:** `evidence/*--b9-mo-ngay-1-cham-goi-backend-that-dang-nhap-giam-khao-live-feed-khi-b.log`
- **Vùng nghi ngờ:** `web-portal/src/features/ops/ops-studio.tsx:128-134, 340-351` (`setSimulationMode(true)` ở dòng 344)
- **Vùng sở hữu đề xuất cho T06:** web

### B10 — Nhãn "[Dữ liệu Mô phỏng Thực tiễn]" bị lặp đôi
- **Mức độ:** minor
- **Luồng + viewport:** `/workspace` 1 chạm → bảng cụm + ngăn Copilot · cả 2 viewport
- **Tái hiện:**
  1. Mở `/workspace`, bấm 1 chạm.
  2. Đọc dòng cụm trong bảng.
- **Kỳ vọng:** nhãn xuất hiện 1 lần mỗi cụm (EC-OPS16).
- **Thực tế:** vừa có Badge vừa có tiền tố trong `masked_snippet_vi` → "[Dữ liệu Mô phỏng Thực tiễn] [Dữ liệu Mô phỏng Thực tiễn] …".
- **Bằng chứng:** `evidence/strict-run3-failures.txt` mục 12 và 26; `evidence/*--workspace-copilot.jpg`
- **Vùng nghi ngờ:** `web-portal/src/features/ops/ops-studio.tsx:72` + `web-portal/src/components/v0-blocks/campaign-clusters-table.tsx:75-78`
- **Vùng sở hữu đề xuất cho T06:** web

### B11 — Sau `audit.error`, form 3 ô gọi quick-calculate thay vì `/audits/{audit_id}/recalculate`
- **Mức độ:** minor
- **Luồng + viewport:** `/` upload ảnh → `audit.error` → "Nhập số tiền thay thế" · cả 2 viewport
- **Tái hiện:**
  1. Mở `/`, upload `public/sandbox-samples/*.webp` (không có Gemini → `audit.error`).
  2. Bấm "Nhập số tiền thay thế", điền 3 ô, gửi.
- **Kỳ vọng:** `contracts/sse-events.schema.json:5`: "'audit.error' … kèm gợi ý fallback (File 2 §3.1 Tầng 4: form 3 ô → POST /api/v1/audits/{audit_id}/recalculate)" — giữ liên kết với audit (hash-chain, B2B webhook).
- **Thực tế:** `reset()` xoá audit_id rồi chuyển tab manual → `POST /api/v1/audits/quick-calculate` (mất liên kết audit).
- **Bằng chứng:** `evidence/*--b11-sau-audit-error-form-3-o-goi-post-audits-audit-id-recalculate-theo.log`
- **Vùng nghi ngờ:** `web-portal/src/features/audit/audit-workbench.tsx:248-255`
- **Vùng sở hữu đề xuất cho T06:** web

### B12 — Ops `mule-clusters` / `simo-dossier` trả 503 không có trong contract
- **Mức độ:** minor
- **Luồng + viewport:** API trực tiếp (project `api`) + `/workspace` đăng nhập giám khảo · không phụ thuộc viewport
- **Tái hiện:**
  1. Backend không cấu hình DB (`/healthz` → `database: "skipped"`).
  2. Đăng nhập giám khảo, `GET /api/v1/ops/mule-clusters` (và `simo-dossier`).
- **Kỳ vọng:** mọi status trả về phải khai trong `contracts/openapi.yaml` (CLAUDE.md §4: lệch hợp đồng = lỗi chặn merge).
- **Thực tế:** **503** `{"detail":"Cơ sở dữ liệu chưa được cấu hình."…}` — 503 không có trong `responses` của 2 operation. (Bản thân 503 khi thiếu DB là hợp lý → xem mục giới hạn môi trường; lỗi ở chỗ contract không khai.)
- **Bằng chứng:** `evidence/strict-run3-failures.txt` mục 2:
  ```
  "message": "status 503 không được khai trong contract cho GET /api/v1/ops/mule-clusters (có: 200,401,403,422,429,500)"
  ```
- **Vùng nghi ngờ:** `contracts/openapi.yaml` (operation ops mule-clusters / simo-dossier), `backend/app/api/routes/ops.py:130,147` (503 phát từ `backend/app/core/db.py:62`)
- **Vùng sở hữu đề xuất cho T06:** contract-cần-người-duyệt (thêm 503 vào contract) / backend

### B13 — Cả 4 ảnh mẫu bị gắn cờ PROMPT_INJECTION_SUSPECTED sai
- **Mức độ:** minor
- **Luồng + viewport:** API `POST /api/v1/audits/contract-stream` (sandbox) với 4 ảnh `public/sandbox-samples/*.webp` · không phụ thuộc viewport
- **Tái hiện:**
  1. Arm sandbox, upload lần lượt 4 ảnh mẫu.
  2. Đọc pha `audit.sanitized`.
- **Kỳ vọng:** ảnh mẫu sạch (tin nhắn/hợp đồng hiển thị bình thường) không bị coi là có chữ tàng hình.
- **Thực tế:** cả 4 ảnh đều `hidden_text_suspected=true` / `PROMPT_INJECTION_SUSPECTED` — ngưỡng 30 pixel quá thấp cho ảnh đã thu nhỏ có chữ thật → cờ mất ý nghĩa.
- **Bằng chứng:** `evidence/strict-run3-failures.txt` mục 1:
  ```
  Expected value: not "PROMPT_INJECTION_SUSPECTED"
  Received array:     ["PROMPT_INJECTION_SUSPECTED", "LENDER_NOT_VERIFIED"]
  ```
- **Vùng nghi ngờ:** `backend/ai_pipeline/vision/scrub.py:23` (`HIDDEN_SUSPECT_PIXELS = 30`), `backend/app/services/audit_pipeline/ingest.py:133-140`
- **Vùng sở hữu đề xuất cho T06:** backend

### B14 — PoW đăng ký thiết bị không tin cậy → nhiều máy chung IP bị 429
- **Mức độ:** major
- **Luồng + viewport:** mọi luồng cần thiết bị đã đăng ký (upload, voice, Khiên, triage, guardian) trên máy mới · cả 2 viewport (không phụ thuộc kích thước màn hình, phụ thuộc tốc độ CPU)
- **Tái hiện:**
  1. Mở context trình duyệt mới (IndexedDB trống), vào `/triage`, bấm "Tạo danh sách việc cần làm & hồ sơ".
  2. Bắt request `POST /api/v1/devices/register`: `proof_of_work` lúc có lúc `null`.
  3. Đo độ tin cậy: gọi đúng hàm sản phẩm `solveProofOfWork(spki, 18, 800)` 20 lần.
  4. Đăng ký > 10 máy mới cùng IP trong 1 giờ mà không có PoW.
- **Kỳ vọng:** `backend/app/services/audit_pipeline/registration.py:47-48`: có PoW hợp lệ → 120 thiết bị/giờ/IP (comment "CGNAT: nhiều máy chung 1 IP"), không PoW → 10. Web phải gửi PoW hợp lệ một cách tin cậy để người dùng sau CGNAT/Wi-Fi hội trường demo không bị chặn.
- **Thực tế:** 18 bit cần trung bình 2^18 = 262.144 lần SHA-256 async, web chỉ cho 800 ms (`api-client.ts:153`). Đo trên máy dev:
  - Chromium không ghìm CPU (~215.000 hash/s, script riêng 20 lần): desktop giải được **14/20**, mobile-emulation **11/20**.
  - Test B14 gọi đúng hàm sản phẩm `solveProofOfWork(…, 18, 800)` trong Node WebCrypto khi cả stack đang chạy: **1/20 + 3/20** (lượt strict #3), **1/20 + 2/20** (lượt #4). Node chậm hơn trình duyệt nên con số này bi quan, nhưng cho thấy chỉ cần CPU bận là gần như luôn thất bại.
  - Chromium ghìm CPU ×4 (chuẩn Lighthouse cho điện thoại tầm trung): web gửi `proof_of_work: null` **2/2** lần → **429**.

  Điện thoại giá rẻ của người dùng mục tiêu → gần như luôn `null` → máy thứ 11 cùng IP/giờ bị chặn. Lượt chạy #1 (mỗi test 1 context mới): project mobile dính 429 ở luồng Khiên↔guardian, B4, upload ảnh.
- **Bằng chứng:** `evidence/*--b14-web-giai-duoc-pow-dang-ky-thiet-bi-mot-cach-tin-cay-han-muc-120-gi.log` (tỉ lệ giải được), `evidence/desktop-1440x900--b14-he-qua-may-moi-khong-kip-pow-sau-10-may-cung-ip-429-triage-ra-sao.log` + `.jpg` (`desktop-1440x900--b14-may-moi-triage-sau-429.jpg`). Tái hiện 2/2 lần (mỗi lần backend mới):
  ```
  [+61ms] 10 máy không PoW cùng IP: 201,201,201,201,201,201,201,201,201,201
  [+1982ms] máy mới #1 (web thật, CPU ×4): register HTTP 429 proof_of_work=null
  [+7138ms] thông báo ngay sau 429: ["Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút."]; sau 5s: gọi golden-hour-dossier 0 lần
  ```
  Nạn nhân đang trong "60 phút vàng" bị chặn tới 1 giờ với thông báo sai sự thật ("thao tác quá nhanh") — không tạo được hồ sơ trình báo.
  Lệnh tái hiện (tiêu hao hạn mức nên tách riêng, cần backend mới):
  `FULLSTACK_B14_BURST=1 npx playwright test -c playwright.fullstack.config.ts --trace off --project desktop-1440x900 -g "B14 \(hệ quả\)"`
- **Vùng nghi ngờ:** `web-portal/src/lib/api-client.ts:153` (ngân sách 800 ms), `web-portal/src/lib/device-crypto.ts:82-104` (vòng `await crypto.subtle.digest` tuần tự trên main thread)
- **Vùng sở hữu đề xuất cho T06:** web (giải PoW trong Web Worker, ngân sách đủ lớn/giải nền rồi đăng ký lại) — hoặc backend hạ `pow_difficulty_bits` (`backend/app/core/config.py:189`, mặc định 18). Cần người chọn.

---

## Không phải lỗi / giới hạn môi trường

| Hiện tượng | Nguyên nhân | Ghi chú |
| --- | --- | --- |
| Upload ảnh → chỉ 2 pha (`sanitized`, `vietqr`) rồi `audit.error` `SERVICE_DEGRADED` (fallback `MANUAL_3_FIELD_FORM`) | Không có Gemini (`vision_mode: deterministic_local`) | UI phục hồi đúng EC-UX23: hiện "Thử lại" + "Nhập số tiền thay thế" (PASS). Đủ 5 pha chỉ kiểm được qua `try-sample` |
| `GET /ops/mule-clusters`, `/ops/simo-dossier` → 503 | Không có PostgreSQL | Web rơi về dữ liệu mô phỏng có nhãn. Lỗi contract riêng → B12 |
| Không có tín hiệu mule/threat live | `NullMulePort` khi không DB | — |
| `ping` keepalive 2,5 s của SSE không quan sát được | Stream kết thúc < 200 ms | Header `Cache-Control: no-cache, no-transform` + `X-Accel-Buffering: no` đã kiểm (PASS) |
| Redis | Fallback in-memory của `APP_ENV=local` | Hạn mức đăng ký thiết bị/giờ đếm trong bộ nhớ → reset khi khởi động lại backend |
| Cảnh báo "preloaded using link preload but not used" trên `/demo` | Cảnh báo CSS preload của Next.js | Không ảnh hưởng chức năng |
| `/api/v1/bootstrap` gọi 2 lần khi vào `/` | Quan sát (React Query + Strict/hydrate) | Không lỗi, ghi để T06 cân nhắc |
| `/guardian` đăng ký thiết bị riêng (để nghe TTS) | Thiết kế hiện tại | Quan sát; cộng vào hạn mức B14 |
| Harness: test dùng chung 1 context/worker | Tránh tự gây 429 (B14) | Mỗi test vẫn mở trang mới + xoá localStorage/sessionStorage |
| `FULLSTACK_STRICT=1` chạy toàn bộ: các test sau lỗi thứ ~10 dính 429 khi đăng ký thiết bị | Mỗi test fail làm Playwright dựng lại worker → context mới → thiết bị mới → vượt 10/giờ/IP (chính là B14) | Lượt strict #3: luồng Khiên↔guardian và triage chính ở mobile fail vì 429 này, không phải lỗi riêng. Khi kiểm hồi quy dùng `-g "B<n>"` hoặc khởi động lại backend |
| `summaryNote` ở `/triage` thu nhưng không gửi lên backend | Quan sát (`triage-workbench.tsx`) | Không có trong spec nên không ghi thành lỗi |

## Số đo thời gian (máy dev, backend local)

| Phép đo | Kết quả | Ngưỡng |
| --- | --- | --- |
| `try-sample` SSE đủ 5 pha (API trực tiếp) | ~160 ms | < 3,5 s (`full_stream_sla_ms`) |
| `try-sample` trên UI: SSE xong / Thẻ kết quả hiện | 193–225 ms / 206–240 ms (lượt #4); 545–695 ms lúc web vừa khởi động (khám phá) | < 3,5 s |
| `contract-stream` ảnh (degraded: 2 pha + `audit.error`) | 18–34 ms server (lượt #4), 45–140 ms (khám phá) | < 3,5 s |
| Sửa 1 số → `quick-calculate` → thẻ cập nhật trên UI | 263–275 ms (lượt #4), 0,9–1,3 s (khám phá); server 3–13 ms | File 5: tính lại < 15 ms phía server — đạt |
| Voice: gửi văn bản → `voice-terms` → Thẻ kết quả | 110–159 ms (lượt #4); ~3,6 s cả thao tác mở ngăn kéo + gõ (khám phá) | — |
| Báo khẩn → màn SOS trên máy người thân (WebSocket) | 73–910 ms | — |
| Thẻ giải cứu → máy người vay | 85–150 ms | — |
| PDF hồ sơ triage | ~19,9 KB, bắt đầu `%PDF-` | > 0 byte |

## Bảng luồng × viewport × kết quả

Lượt chạy cuối (#4, 2026-12-03, backend + web mới, `FULLSTACK_EVIDENCE_DIR` đặt):
`93 test: 91 passed (trong đó 25 là "expected to fail" = lỗi đã biết tái hiện đúng), 2 skipped, 0 unexpected — 3.8m`.
FAIL = lỗi đã ghi (test có `test.fail`, reporter `list` in dấu ✘ nhưng tính là pass). Lượt strict #3 (`FULLSTACK_STRICT=1`) cho cùng danh sách FAIL + 2 FAIL phụ do 429 (xem mục giới hạn).

| Luồng | desktop-1440x900 | mobile-390x844 | api (không viewport) |
| --- | --- | --- | --- |
| Quét `/` `/shield` `/guardian` `/triage` `/developers` `/sandbox-split` `/demo` (console/pageerror/hydration/HTTP/tràn ngang) | PASS | PASS | — |
| Quét `/workspace` | PASS | FAIL — B7 | — |
| `/` upload 4 ảnh mẫu → SSE → lối thoát EC-UX23 (< 3,5 s) | PASS (2 pha + `audit.error`, giới hạn môi trường) | PASS (như desktop) | PASS — contract-stream sandbox 4 ảnh |
| `/` sau `audit.error` → form 3 ô dùng `/audits/{id}/recalculate` | FAIL — B11 | FAIL — B11 | — |
| `/` mẫu 1 chạm ×3: đủ 5 pha < 3,5 s, phán quyết hợp lý | PASS | PASS | PASS — try-sample ×3 + header SSE |
| `/` hiển thị lãi %/năm | FAIL — B1 | FAIL — B1 | PASS — `apr_vn_365` đúng %/năm |
| `/` sửa 1 số → tính lại + đo thời gian | PASS | PASS | PASS — quick-calculate |
| `/` biểu đồ xoáy nợ 30-60-90 | FAIL — B2 | FAIL — B2 | — |
| `/` dải sửa số điền đúng số khoản vay | FAIL — B3 | FAIL — B3 | — |
| `/` tính lại sau mẫu 1 chạm không 404 | FAIL — B4 | FAIL — B4 | — |
| Voice drawer mở/đóng + gõ văn bản → voice-terms → thẻ | PASS | PASS | PASS — voice-terms giữ 4 số |
| Voice: thẻ giữ số đã nói | FAIL — B5 | FAIL — B5 | — |
| `/shield` ↔ `/guardian`: ghép đôi, khoá bình tĩnh, báo khẩn, SOS, thẻ giải cứu 2 chiều | PASS | PASS | — |
| `/guardian` mã sai | PASS | PASS | — |
| `/triage`: `tel:` đúng ngân hàng, hồ sơ, PDF > 0 byte | PASS | PASS | PASS — sandbox dossier JSON + PDF |
| `/triage` 113 bấm gọi được | FAIL — B8 | FAIL — B8 | — |
| Đăng ký thiết bị kèm PoW tin cậy | FAIL — B14 | FAIL — B14 | — |
| B14 hệ quả: máy thứ 11 → 429 (chạy riêng `FULLSTACK_B14_BURST=1`) | SKIP trong lượt đầy đủ (tiêu hao hạn mức); chạy riêng 2/2 tái hiện | SKIP (như desktop) | — |
| `/workspace` 1 chạm: ≥ 3 nút đồ thị (EC-OPS16) + mở Copilot + unseal | PASS | PASS | — |
| `/workspace` đăng nhập mã giám khảo → token + live feed SSE | PASS | PASS | PASS — judge login + stream-ticket |
| `/workspace` 1 chạm gọi backend thật | FAIL — B9 | FAIL — B9 | — |
| `/workspace` nhãn mô phỏng không lặp | FAIL — B10 | FAIL — B10 | — |
| `/developers` OpenAPI (Scalar) render | PASS | PASS | — |
| `/sandbox-split` 3 pane (desktop) / tab (mobile) | PASS | PASS | — |
| `/demo` simulate thật → khoá bình tĩnh 15 s, Esc không đóng | PASS | PASS | PASS — sandbox simulate ×3 |
| `/demo` báo khẩn trong sandbox giải thích chế độ Dùng thử | FAIL — B6 | FAIL — B6 | PASS — backend trả 401 đúng allowlist |
| Backend: `/healthz`, 404 chuẩn, CORS, bootstrap, try-sample mã lạ | — | — | PASS |
| Ops `mule-clusters` / `simo-dossier` status có trong contract | — | — | FAIL — B12 |
| Ảnh mẫu không bị cờ chữ ẩn sai | — | — | FAIL — B13 |

## Đề xuất tách T06 (owns không giao nhau)

| Task | Owns | Lỗi |
| --- | --- | --- |
| **T06a — web: luồng kiểm tra vay `/`** | `web-portal/src/features/audit/**`, `web-portal/src/hooks/useSseContractAudit.ts`, `web-portal/src/components/craft/comparison-bars.tsx` (+ component biểu đồ mới trong `web-portal/src/components/craft/debt-spiral-*.tsx`), `web-portal/src/lib/device-crypto.ts`, `web-portal/src/lib/api-client.ts`, test tương ứng trong `web-portal/src/**/__tests__` của các file trên | B1, B2, B3 (phần web), B4, B5, B11, B14 |
| **T06b — web: ops / demo / triage** | `web-portal/src/features/ops/**`, `web-portal/src/components/v0-blocks/campaign-clusters-table.tsx`, `web-portal/src/components/v0-blocks/shield-interception-modal.tsx`, `web-portal/src/features/triage/**` | B6, B7, B8, B9, B10 |
| **T06c — backend** | `backend/ai_pipeline/vision/scrub.py`, `backend/app/services/audit_pipeline/ingest.py`, `backend/tests/**` test mới cho 2 file đó | B13 (+ B14 nếu người chọn phương án hạ độ khó PoW ở backend: thêm `backend/app/services/audit_pipeline/registration.py`, `backend/app/core/config.py:189` `pow_difficulty_bits`) |
| **Cần người duyệt (contract)** | `contracts/openapi.yaml`, `contracts/sse-events.schema.json` | B12 (khai 503), B3 phần contract (`total_repayment_vnd`, `tenure_days` trong `audit.fields_extracted`) |

Lưu ý: T02 đang sở hữu `/guardian` và `web-portal/public/sw.js` → không giao cho T06. Sau khi sửa lỗi nào, T06 xoá
`test.fail(...)` của lỗi đó trong `web-portal/e2e/fullstack/*.spec.ts` + mục trong `known-bugs.ts`, chạy
`FULLSTACK_STRICT=1` để xác nhận.
