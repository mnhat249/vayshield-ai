# PROGRESS — UI redesign web-portal ("Calm Ledger")

Plan: [`../ui-redesign.md`](../ui-redesign.md) · Design: [`web-portal/DESIGN.md`](../../../web-portal/DESIGN.md) · Cập nhật %: `node .claude/scripts/progress.js ui-redesign --write`

<!-- progress:start -->
**Tổng tiến độ: 100.0%** `[████████████████████]` — merged 8/8 task · cập nhật 2026-12-02

| Wave | Tiến độ | | Mốc | Tiến độ |
|---|---|---|---|---|
| W0 | 100% | | M1 | 100% |
| W1 | 100% | | M2 | 100% |
| W2 | 100% | | M3 | 100% |
<!-- progress:end -->

## Trạng thái & cách tính
`pending` 0% · `running` 20% · `implemented` 50% · `verified` 70% · `reviewed` 85% · `merged` 100% · `blocked` (ghi lý do) · `skip` (loại khỏi mẫu số).
Ở plan này: `verified` = Haiku đọc log lint/typecheck/test/build sạch; `reviewed` = Opus duyệt trên trình duyệt desktop + mobile; `merged` = đã commit trên branch `claude/ui-design-improvement-892cdc`.

## Bảng task
| ID | WP | Task | Wave | Mốc | Phụ thuộc | Trọng số | Trạng thái | Branch | Verify | Review | Cập nhật | Ghi chú |
|----|----|------|------|-----|-----------|---------:|-----------|--------|--------|--------|----------|---------|
| T00 | UI | Foundation tokens + primitives | 0 | M1 | – | 15 | merged | claude/ui-design-improvement-892cdc | H01 Haiku: tsc 0 lỗi, lint 0, vitest 23✓, next build ✓ | V01 Opus: duyệt 1280px + 375px sau R1 | 2026-12-02 | Sonnet |
| T01 | UI | Borrower shell + home | 1 | M2 | T00 | 20 | merged | 〃 | H01 Haiku: tsc 0 lỗi, lint 0, vitest 23✓, next build ✓ | V01 Opus: duyệt 1280px + 375px sau R1 | 2026-12-02 | Sonnet |
| T02 | UI | Verdict receipt + voice drawer | 1 | M2 | T00 | 15 | merged | 〃 | H01 Haiku: tsc 0 lỗi, lint 0, vitest 23✓, next build ✓ | V01 Opus: duyệt 1280px + 375px sau R1 | 2026-12-02 | Sonnet |
| T03 | UI | Shield + Guardian + modals | 1 | M2 | T00 | 15 | merged | 〃 | H01 Haiku: tsc 0 lỗi, lint 0, vitest 23✓, next build ✓ | V01 Opus: duyệt 1280px + 375px sau R1 | 2026-12-02 | Sonnet |
| T04 | UI | Triage 60 phút | 1 | M2 | T00 | 10 | merged | 〃 | H01 Haiku: tsc 0 lỗi, lint 0, vitest 23✓, next build ✓ | V01 Opus: duyệt 1280px + 375px sau R1 | 2026-12-02 | Sonnet |
| T05 | UI | Fraud Ops Studio (dark) | 1 | M2 | T00 | 12 | merged | 〃 | H01 Haiku: tsc 0 lỗi, lint 0, vitest 23✓, next build ✓ | V01 Opus: duyệt 1280px + 375px sau R1 | 2026-12-02 | Sonnet |
| T06 | UI | Demo + Developers + Sandbox | 1 | M2 | T00 | 8 | merged | 〃 | H01 Haiku: tsc 0 lỗi, lint 0, vitest 23✓, next build ✓ | V01 Opus: duyệt 1280px + 375px sau R1 | 2026-12-02 | Sonnet |
| T07 | UI | Design-guard regression test | 2 | M3 | T01–T06 | 5 | merged | 〃 | H01 Haiku: tsc 0 lỗi, lint 0, vitest 23✓, next build ✓ | V01 Opus: duyệt 1280px + 375px sau R1 | 2026-12-02 | Sonnet |

H01 (Haiku đọc log) và V01 (Opus review trình duyệt) là bước kiểm chứng, ghi vào cột Verify/Review.

## Nhật ký phiên
| Ngày | Phiên | Ai | Việc | Kết quả |
|---|---|---|---|---|
| 2026-12-02 | S1 | Opus | Khảo sát UI: 485 hex cứng, 2 hệ màu (hex vs slate/emerald), 3 thư viện icon, 90× extrabold, 73× rounded-2xl/3xl, icon-tile + card lồng card | Viết `web-portal/DESIGN.md`, plan `ui-redesign.md`, prompts T00–T07 + H01 |
| 2026-12-02 | S1 | Sonnet T00 | Tokens calm-ledger, @utility text-display/title/heading/figure, Button/Badge/Alert/Input/Card/Tabs mới (variant danger/caution/safe, danger-soft) | tsc sạch, vitest 17✓; dispatch W1 (T01–T06 song song) |
| 2026-12-02 | S1 | Sonnet T04 | Triage: H1 + đồng hồ text-figure + Progress theo mức khẩn, checklist 2 bước, nút đỏ đặc duy nhất (gọi khóa TK), BankCommandPicker kiểu Select, kết quả dạng dl | tsc sạch, vitest 17✓, grep sạch; chưa xem trình duyệt |
| 2026-12-02 | S1 | Sonnet T06 | Demo: ol bước có vòng số + Badge sandbox; Developers: layout docs sáng, nav trái, bỏ hero/gradient/lucide; Sandbox split: pane header + handle 1px | tsc sạch, vitest 17✓; theo dõi V01: Scalar còn darkMode trong khung sáng |
| 2026-12-02 | S1 | Sonnet T01 | Shell h-14 nav gạch chân, menu 'Dành cho tổ chức', rail phẳng; Home: H1 + hàng cấp cứu danger + Card công cụ Tabs + danh sách ví dụ divide-y; bỏ 3 card đánh số & badge-pill | tsc sạch, vitest 17✓; theo dõi V01: mobile chưa có lối vào menu tổ chức |
| 2026-12-02 | S1 | Sonnet T05 | Ops: root .ops-dark, xoá màu dark viết tay, dải KPI 1 viền, Tabs, ui/table, xyflow + Recharts dùng var(--token), SIMO sheet dl/ul, icon → Phosphor | tsc sạch, vitest 17✓; theo dõi V01: overlay Cmd+K bg-black/65, Controls xyflow |
| 2026-12-02 | S1 | Sonnet T03 | Shield/Guardian: H1 + Badge trạng thái + 1 nút chính, mã ghép mono; OTP boxes token; modal ngắt GD: destructive lg 'Báo khẩn cấp', bỏ gradient/pulse; onboarding/privacy: hàng divide-y + Switch; lucide → Phosphor | tsc sạch, vitest 17✓; Opus chốt: chấp nhận destructive trong modal ngắt GD (khẩn cấp) |
| 2026-12-02 | S1 | Sonnet T02 | Verdict: 1 Card border-l-4 theo tone, text-figure APR, dl số chính, Separator thay hộp lồng, 1 Alert danger VietQR; ComparisonBars thanh token; NumberTicker reduced-motion; voice drawer token + Phosphor | tsc sạch, vitest 17✓. W1 xong 6/6 → dispatch W2 (T07 Sonnet, sau đó H01 Haiku) |
| 2026-12-02 | S1 | Sonnet T07 | src/test/design-guard.test.ts: 6 test (§2 §3 §4 §5 §8 + phạm vi >10 file), hex rule tránh nhầm href="#…" | vitest 23✓, probe xác nhận guard bắt lỗi |
| 2026-12-02 | S1 | Haiku H01 | Chạy tsc / lint / vitest / next build + grep, đọc log | Tất cả PASS; grep: 0 vi phạm trong file T01–T07; chỉ còn token gốc globals.css (hợp lệ) + 5 file chết ngoài phạm vi |
| 2026-12-02 | S1 | Opus V01 | Duyệt trình duyệt 1280px + 375px: /, verdict (backend :8001), /shield, /triage, /guardian, /workspace, /demo, /developers; không tràn ngang ở 375px | Phát hiện F0 blocker: cn() nuốt text-display/title/heading/figure khi gộp với màu → đổi tên type-*; F1 nhãn lộ tên env ở Ops; F2 Scalar darkMode + khung trống; F3 class deprecated → dispatch R1 (Sonnet) |
| 2026-12-02 | S1 | Sonnet R1 | F0 đổi tên text-display/title/heading/figure → type-* (66 chỗ + DESIGN.md); F1 bỏ tên env ở nhãn Ops + overlay Cmd+K token; F2 Scalar darkMode:false + dòng "Đang tải"; F3 xoá .surface-paper/.tabular-nums-mono | tsc/lint sạch, vitest 23✓ |
| 2026-12-02 | S1 | Opus | Xác minh lại trên trình duyệt: APR 40px màu danger, Scalar sáng hiển thị đủ; thêm luật cấm text-(display…) vào design-guard §3; thêm bài học vào CLAUDE.md §10 | tsc ✓, lint ✓, vitest 23✓. next build chỉ chạy trước R1 (H01 ✓). Chưa commit → chờ người duyệt |

## Việc tiếp theo
- ~~Commit~~ xong (2026-12-02).
- ~~Build lại sau R1~~ xong: /verify next build ✓.
- ~~6 file chết~~: đã xoá (b3081c5) và merge vào branch này (2026-12-02).
- Mobile (<640px) chưa có lối vào menu "Dành cho tổ chức" (giống bản cũ).
- ~~Chạy e2e Playwright thật~~ xong: 6/6 pass (2026-12-02).
| 2026-12-02 | S1 | Opus + /verify (test-runner) | /verify trên working tree: tsc ✓, lint ✓, vitest 23✓, next build ✓ (12/12 trang), không mất handler/API/store/route | Commit trên claude/ui-design-improvement-892cdc → task chuyển merged |
| 2026-12-02 | S1 | Opus + /verify | Merge claude/happy-panini-6f5413 (b3081c5: xoá 6 component chết + 3 test chỉ phủ chúng) | tsc ✓, lint ✓, vitest 20✓ (23 − 3 test đã xoá), next build ✓, không còn import tới file đã xoá |
| 2026-12-02 | S2 | Sonnet R2 | Copy → sentence case (DESIGN.md §7): 9 badgeLabel ALL-CAPS trong microcopy.ts, "Cấp cứu 60 Phút Vàng" → "cấp cứu 60 phút", "KHÔNG BAO GIỜ" → thường, title/description layout.tsx | tsc/lint sạch, vitest 20✓; xem trình duyệt: badge "Nguy hiểm — lừa đảo phí trước" |
| 2026-12-02 | S2 | Sonnet R3 | Sửa 11 selector e2e bị redesign làm hỏng (chưa ai chạy e2e); thêm prompts/R3-scan.js liệt kê selector không còn khớp source/mock | scan sạch (1 false positive regex neo ^$); e2e chạy sau ở S2: 6/6 pass |
| 2026-12-02 | S2 | Opus + /verify | /verify R2+R3: tsc ✓, lint ✓, vitest 20✓, next build ✓, chỉ đổi giá trị chuỗi | Commit trên branch; chưa merge vào main |
| 2026-12-02 | S2 | Opus | Merge 27e4f7d vào main (26fc823); cài Playwright Chromium; next build main; `PLAYWRIGHT_PORT=3300 npx playwright test` (cổng 3000 đang bị app khác chiếm) | build ✓; e2e 6/6 pass (3 luồng × desktop 1440×900 + mobile 390×844, 20.6s) |
