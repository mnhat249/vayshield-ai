# PROGRESS — Giai đoạn 2 (6 session)

Plan: [`../phase2-sessions.md`](../phase2-sessions.md) · Cập nhật %: `node .claude/scripts/progress.js phase2-sessions --write`

<!-- progress:start -->
**Tổng tiến độ: 21.2%** `[████░░░░░░░░░░░░░░░░]` — merged 6/11 task · cập nhật 2026-12-03

| Wave | Tiến độ | | Mốc | Tiến độ |
|---|---|---|---|---|
| W1 | 100% | | S1 | 100% |
| W3 | 10% | | S2 | 0% |
| W4 | 0% | | S3 | 0% |
| W5 | 0% | | S4 | 0% |
|  |  | | S5 | 0% |
|  |  | | S6 | 0% |
<!-- progress:end -->

## Trạng thái & cách tính
`pending` 0% · `running` 20% · `implemented` 50% · `verified` 70% · `reviewed` 85% · `merged` 100% · `blocked` (ghi lý do) · `skip` (loại khỏi mẫu số).
Cột **Mốc** = session (S1..S6). Dòng T20/T30/T40/T50/T60 là khung session, sẽ được tách thành task chi tiết khi chạy `/plan-feature` đầu session đó.

## Bảng task
| ID | WP | Task | Wave | Mốc | Phụ thuộc | Trọng số | Trạng thái | Branch | Verify | Review | Cập nhật | Ghi chú |
|----|----|------|------|-----|-----------|---------:|-----------|--------|--------|--------|----------|---------|
| T01 | WP2-07 | Android CI xanh (lint QueryAllPackages) | 1 | S1 | – | 4 | merged | main e9783f1 | Android CI main xanh (e9783f1) | người làm trực tiếp trên main | 2026-12-03 | tools:ignore + lý do; Play cần Permissions Declaration |
| T02 | WP2-04 | Web Push thật cho /guardian | 1 | S1 | – | 4 | merged | task/phase2-sessions/T02 | pass @715cf7d (tsc ✓, lint ✓, vitest 142✓, build ✓; mutation "Thoát không unsubscribe" → đỏ; screenshot /guardian 1440+390: SW scope /, không tràn, 0 lỗi console) | approve vòng 3 (0/0); 5 minor + 2 nit đã sửa @715cf7d | 2026-12-03 | sw.js chưa được register |
| T03 | WP1-11 | Benchmark trung thực (nợ review T17) | 1 | S1 | – | 4 | merged | task/phase2-sessions/T03 | approve vòng 2 (10 mutation đều đỏ; tái lập từng byte); nit "20 STK" đã sửa @e7beb4f | changes(0/2): test R1/R2 không bắt mutation (bỏ cảnh báo oracle; đọc nhãn) → đang sửa | 2026-12-03 | Không gọi Gemini thật |
| T04 | WP1-12 | Nợ review T20/T21 + CI lint infra | 1 | S1 | – | 3 | merged | task/phase2-sessions/T04 | pass @34734d5 (backend 3341✓/87 skip; infra 34✓; tự thử: base64 0x07×32 & hex 0xFF×32 bị chặn, khoá ngẫu nhiên không; get_settings → RuntimeError không lộ mật khẩu DB; preflight env.sample → 10 lỗi đúng chủ đích) | approve vòng 2 (0/0); 2 minor + nit đã sửa @34734d5 | 2026-12-03 | |
| T05 | WP2-10 | Smoke full-stack tìm lỗi runtime → BUGS.md | 1 | S1 | – | 3 | merged | task/phase2-sessions/T05 | pass (91 passed/2 skip; 25 expected-fail = 14 lỗi × viewport; tsc ✓) | orchestrator xác minh B1 bằng code (matrix.py pct ×100) + ảnh | 2026-12-03 | Chỉ tìm, không sửa |
| T06a | WP2-02 | Thẻ kết quả `/`: APR ×100 (B1 blocker), biểu đồ xoáy nợ, số bịa, recalc 404, voice, audit.error (B1–B5,B11) | 2 | S1 | T05 | 4 | merged | task/phase2-sessions/T06a | pass @0a25238: vitest 177✓, tsc/lint ✓; e2e thật (cùng T07): B1/B5/B11 expected-fail→passed | orchestrator: major rollover ĐÃ SỬA (phí/kỳ = tổng trả − gốc ghi; bất biến mốc=kỳ hạn ⇒ gánh nợ = tổng trả; test đỏ→xanh). Reviewer độc lập chưa chạy | 2026-12-03 | integrate cùng T07 |
| T06b | WP2-05 | Ops/demo/triage: 401 sandbox, tràn 390px, tel:113, 1 chạm gọi backend, nhãn lặp (B6–B10) | 2 | S1 | T05 | 3 | merged | task/phase2-sessions/T06b | pass @ac9adc3: vitest 157✓ tsc/lint ✓; e2e pages.spec 35✓ + 7 expected-fail→passed (B6, B7 quét /workspace 390px, B8, B10); test 273 (1 chạm + Copilot) PASS lại — hết hồi quy; B9 vẫn expected-fail | orchestrator sửa vòng 2: bỏ NEXT_PUBLIC_JUDGE_OPS_CODE, mã chỉ từ ô nhập/#judge=, không mã → không gọi token; 4xx giữ khoá, mất mạng → mô phỏng nói rõ; B6 theo auth.sandboxToken, chỉ dẫn /shield→/guardian. Reviewer độc lập chưa chạy | 2026-12-03 | |
| T06c | WP1-12 | Backend: validator URL 500→422 (X1), cờ chữ tàng hình sai (B13), preflight CLI | 2 | S1 | T05 | 3 | merged | task/phase2-sessions/T06c | pass @c205788 (backend 3430✓/87 skip, infra 41✓, bench 26✓) | orchestrator review + thử tấn công B13: 24+12 biến thể chữ ẩn (cỡ 8–16, ΔY 2–5, nền sáng/tối, chen giữa dòng) đều cờ True, phần dư sau khử = 0; X1 không ném. Reviewer độc lập chưa chạy (hạn mức) | 2026-12-03 | |
| T06d | WP2-10 | Đóng gói/tài liệu: VAPID ARG (X2), manifest người thân (X3), dep yaml, runbook VAPID, README §3 (X6) | 2 | S1 | T03,T05 | 2 | merged | task/phase2-sessions/T06d | pass @2ef3738 (tsc/lint ✓, vitest 146✓, build ✓, infra 34✓; HTML /guardian → guardian.webmanifest, trang khác → manifest.json; lockfile +2 dòng) | orchestrator review (docs/config): README §3 khớp summary.md từng số; .env.example chưa thêm (hook/CLAUDE.md §5 chặn) → người dùng tự thêm | 2026-12-03 | người dùng đã duyệt X2 |
| T06e | WP2-02 | PoW đăng ký thiết bị trong Web Worker (B14) | 2 | S1 | T05 | 3 | merged | task/phase2-sessions/T06e | pass @ee485ab: vitest 170✓, tsc/lint ✓, build ✓ (worker chunk riêng); parity fixture kiểm lại bằng verify_proof_of_work backend ✓; e2e B14 expected-fail→passed (desktop+mobile); Chromium thật 390px: CPU×1 20/20, CPU×4 20/20 request có proof_of_work (trước: ×4 0/2) | orchestrator hoàn tất phần dở của agent (test truyền factory worker; chặn import.meta trong device-crypto). Reviewer độc lập chưa chạy | 2026-12-03 | người dùng chốt: sửa web, giữ 18 bit |
| T07 | – | Contract: 503 cho ops mule-clusters/simo-dossier (B12) + total_repayment_vnd/tenure_days trong audit.fields_extracted (B3) | 3 | S1 | T06a | 3 | merged | task/phase2-sessions/T07 | pass @a1fe20a: backend 3358✓/87 skip (lint/format/mypy ✓), contract_export --check ✓, ws-protocol không đổi; web 181✓ tsc ✓; e2e borrower-home 20✓ + 10 expected-fail→passed (B1,B3,B4,B5,B11 ×2), test 158 "sửa 1 số" PASS lại | orchestrator tự làm (agent hết hạn mức); diff contract = 2 field tuỳ chọn + 2 khai 503. Reviewer độc lập chưa chạy | 2026-12-03 | người dùng đã duyệt đổi contract; nhánh chứa T06a |
| T20 | WP1-08,WP2-04,WP2-09 | S2 — Giải cứu 2 chiều end-to-end (khung) | 3 | S2 | S1 | 14 | pending | – | – | – | 2026-12-03 | /plan-feature đầu S2 |
| T30 | WP2-02,WP2-03,WP2-08 | S3 — Soi hợp đồng + Android ngang Web (khung) | 3 | S3 | S1 | 14 | pending | – | – | – | 2026-12-03 | |
| T40 | mới | S4 — Đột phá #1 Miễn dịch cộng đồng (khung) | 4 | S4 | S1 | 20 | pending | – | – | – | 2026-12-03 | Cần duyệt ý tưởng + contract |
| T50 | mới | S5 — Đột phá #2 Lá chắn Danh bạ (khung) | 4 | S5 | S1 | 20 | pending | – | – | – | 2026-12-03 | Cần duyệt ý tưởng + contract |
| T60 | WP1-11,WP1-12,WP2-11 | S6 — Đóng gói & đo lại (khung) | 5 | S6 | S2–S5 | 10 | pending | – | – | – | 2026-12-03 | |

## Nhật ký
| Ngày | Sự kiện |
|---|---|
| 2026-12-03 | Khảo sát main f566a06: backend 3241 pass, web 49 test pass, Android CI đỏ (lint), Web Push chưa nối. Tạo plan draft chờ duyệt |
| 2026-12-03 | Pull lại: e9783f1 đã sửa T01 trên main, Android CI xanh → T01 merged. Plan S1 approved; bắt đầu /write-task-prompts T02–T05 |
| 2026-12-03 | Viết prompts T02–T05 (/write-task-prompts). Dispatch wave 1: T02 (sonnet), T03 (opus), T04 (sonnet), T05 (opus) song song, mỗi task 1 worktree |
| 2026-12-03 | T02 implemented @ b9926e5: 5 file trong owns, vitest 77✓ (+28), tsc/lint/build PASS (agent tự báo, chờ /verify). Cần quyết định: NEXT_PUBLIC_VAPID_PUBLIC_KEY vào .env.example; endpoint VAPID key (contract). manifest.json đã có display: standalone |
| 2026-12-03 | T04 implemented @ 0d7f67b (7 commit, 8 file trong owns): M1 CÒN LỖI→sửa (12/18 biến thể lọt guard dev-only; nay NFKC+casefold+giải mã đệ quy, preflight đồng bộ); M2/M5/M6 ĐÃ ỔN (có test chứng minh); M3/M4 bổ sung test EC-OPS16, EC-DB21 (pg, cần CI). Backend 3260✓ (agent báo) |
| 2026-12-03 | T03 implemented @ 517655a (3 commit, chỉ benchmark-dataset/**): R1 một phần→sửa (đếm gọi GIẢ/THẬT, cột Nguon); R2 thêm đối chứng ROUTINE + SLA; R3 tái hiện (mẫu lỗi rơi khỏi mẫu số vẫn PASS)→n_ok/n_failed, FAIL nếu lỗi; R4 chạy lại quick+full (tái lập được). 0 FAIL, 1 NOT_MEASURED. README §3 có số gây hiểu lầm (17.000×, F1=1.0) → README-numbers.md, đề xuất T07 |
| 2026-12-03 | /verify T03 PASS (test-runner): 21 test, tái lập results full+quick giống từng byte, ngưỡng SLA không nới, không lộ khoá |
| 2026-12-03 | /verify T02 FAIL (1 major): ký tự điều khiển tab/LF/CR lọt safeOpenPath (WHATWG URL bỏ chúng → //evil). Các mục khác PASS: requestPermission 0 lần khi tải trang, không tràn ngang 1440/390. Gửi lại agent T02 sửa (test đỏ trước, 2 lớp: chặn control char + so origin sau resolve) |
| 2026-12-03 | /verify T04 PASS (M1–M6 đối chiếu đúng, 0 dương tính giả/300k khoá). Phát hiện: pydantic input_value lộ đuôi bí mật trong log khởi động + Cyrillic lookalike lọt → gửi lại agent T04 sửa |
| 2026-12-03 | T02 sửa open redirect @ 65bef6a (8 test đỏ trước → xanh, test chạy sw.js thật trong node:vm, biên độ dài contract). Verify lại PASS → /review-branch T02 (opus) |
| 2026-12-03 | T04 sửa @ 0485d06: hide_input_in_errors (test 13 field × 4 vị trí, đỏ 39 → xanh) + bảng confusable. Orchestrator thử lại: không lộ. → /review-branch T04 (opus) |
| 2026-12-03 | /review-branch T03: changes(0/2). Reviewer chạy mutation: xoá cảnh báo oracle LIVE và thay Trạm 3 bằng đọc nhãn — test vẫn xanh. + minor: LIMITATIONS số cứng, live/ thiếu banner, quick 15 vs 20 STK. Gửi lại agent T03 |
| 2026-12-03 | /review-branch T02: changes(1/2). Blocker: bật push ở màn đã ghép đôi không gửi backend (contract không có endpoint cập nhật) mà UI báo đã bật. Major: subscription VAPID key cũ; endpoint ngoài allowlist 5 host → 422 tính là đoán sai → khoá mã (orchestrator xác minh senders.py/pairing.py). Sửa nhầm EC-UX15→EC-UX05 trong prompt/plan + bài học CLAUDE.md §10. Gửi lại agent T02 |
| 2026-12-03 | /review-branch T04: approve (0/0), 3320✓. 2 minor có thể chặn khởi động production (guard khớp 'replacement'/'LocalDevice…'; preflight không kiểm SANDBOX_VIP_CODE/JUDGE_OPS…/VAPID/SMS/EMAIL) → sửa trước merge + gộp luật vào backend/app/core/devonly_rules.py |
| 2026-12-03 | T03 sửa vòng 2 @ 42d201b: 26✓; orchestrator chạy lại mutation đọc nhãn → 8 đỏ (trước: 0). Minor 3–7 xong (giới hạn đo sinh từ metric, banner live, quick 15/15, no_network autouse, SLA > 0.93). → re-review |
| 2026-12-03 | T02 sửa vòng 2 @ ec1d2a3: bỏ subscribe giả sau ghép đôi (cờ push-sent theo linkId), đổi VAPID key → subscribe lại, allowlist 5 host + retry 422 với null, timeout 8s, EC-UX05. Orchestrator: vitest 109✓, tsc ✓ → re-review |
| 2026-12-03 | Re-review T03: APPROVE. Reviewer chạy 10 mutation (bỏ cảnh báo, đọc nhãn, bỏ n_failed, số cứng, bỏ mẫu lỗi…) đều làm test đỏ. Nit note '20 STK' ở quick → đang sửa |
| 2026-12-03 | T03 sửa nit @ e7beb4f (26✓, tái lập full+quick). T03 sẵn sàng /integrate-branches — chờ người duyệt |
| 2026-12-03 | Re-review T02 v2: changes(0/1) — timeout nuốt thời gian đọc hộp thoại quyền. Gửi sửa. Lỗi backend ValueError (X1, đã tái hiện) + các mục ngoài owns ghi vào BUGS-backlog.md cho T06 |
| 2026-12-03 | Hết hạn mức API giữa chừng → resume T02/T05. T02 v3 @e55352f và T04 v3 @2b4e169 tự verify pass; gửi re-review song song |
| 2026-12-03 | T02 re-review v3: approve (0/0, 5 minor). Gửi sửa minor trước merge (m5 ưu tiên: Thoát phải unsubscribe push) |
| 2026-12-03 | T02 vòng 4 @715cf7d: minor đã sửa (Thoát unsubscribe, hasValidSubscription 3 trạng thái, đã bật chỉ khi granted, chặn %); orchestrator tự verify + mutation + screenshot → sẵn sàng integrate (chờ người duyệt) |
| 2026-12-03 | T04 re-review v2: approve (2 minor, 3 nit). Gửi sửa trước merge — minor 1 là lỗ hổng thật (khoá yếu lặp byte lọt guard) |
| 2026-12-03 | T04 vòng 4 @34734d5: minor đã sửa + orchestrator tự verify → sẵn sàng integrate (chờ người duyệt). Nit còn: preflight `--help`/file thiếu ra traceback |
| 2026-12-03 | Người dùng duyệt merge. Merge --no-ff T03 → T04 → T02 vào claude/cool-volta-eavdw7: backend 4/4 PASS, infra 34✓, bench 26✓, web lint/typecheck/test PASS + build PASS. Android FAIL do môi trường (không resolve được AGP 8.7.3, không SDK) — diff không chạm android; CI GitHub kiểm. Người dùng cũng duyệt thêm ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY vào Dockerfile + .env.example (giá trị giả) → đưa vào T06 |
| 2026-12-03 | T05 xong: 14 lỗi (1 blocker B1 APR ×100, 7 major, 6 minor). Người dùng duyệt: merge T05 (đã merge), B14 sửa ở web giữ 18 bit, cho phép đổi contract B3+B12 (T07 wave 3). Tách T06a–e owns không giao nhau, viết prompt |
| 2026-12-03 | Dispatch wave 2: T06a (sonnet), T06b (sonnet), T06c (opus), T06e (opus) song song, mỗi task 1 worktree. T06d chờ lượt sau (max 4) |
| 2026-12-03 | T06b xong (B6–B10). Phát hiện worktree T06a/T06b tạo từ main cũ e9783f1 → orchestrator gộp base vào T06b, báo T06a gộp base; thêm bài học CLAUDE.md §10. Dispatch T06d (có bước 0 kiểm base) |
| 2026-12-03 | T06b review changes(1/2) + hồi quy e2e đã xác nhận bằng chạy thật → gửi sửa. T06d xong, orchestrator review đạt; dòng NEXT_PUBLIC_VAPID_PUBLIC_KEY cho web-portal/.env.example cần người dùng tự thêm |
| 2026-12-03 | Hạn mức API agent hết tới 17:30 UTC: T06a/T06b/T06e dừng. Orchestrator tự verify+review T06c (đạt, có thử tấn công B13) và T06a (e2e thật: B1/B5/B11 đã sửa; major rollover; T06a phải integrate cùng T07) |
| 2026-12-03 | Người dùng bảo orchestrator tự làm, không chờ agent. Sửa major rollover T06a (TDD); làm T07 trên nhánh T06a+base (contract qua contract_export); hoàn tất T06b vòng 2 và T06e (đo Chromium CPU×4: 20/20 có PoW). E2E thật: B1/B3/B4/B5/B11/B14 expected-fail→passed; B2 vẫn expected-fail vì spec tìm SVG khi accordion đóng (sửa spec khi lật known-bugs) |
| 2026-12-03 | Người dùng duyệt merge. Merge --no-ff T06c→T06d→T07(gồm T06a)→T06b→T06e vào claude/cool-volta-eavdw7, check xanh sau mỗi merge. Lật known-bugs (B9 chốt thiết kế). E2E STRICT 93✓/0✗. Người dùng yêu cầu merge vào main: main có session-2/3 (8 commit), 1 xung đột useSseContractAudit.ts (giữ cả 2 phía) → backend 3449✓, contract ✓, infra 41✓, web 268✓ + build ✓, e2e STRICT 93✓/0✗ → main 404e96d. Android chưa build được ở máy dev (AGP) |
