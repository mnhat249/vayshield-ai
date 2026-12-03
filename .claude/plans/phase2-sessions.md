---
slug: phase2-sessions
title: Giai đoạn 2 — 6 session: Debug → Làm sâu → 2 tính năng đột phá → Đóng gói
status: dispatched        # S1 wave 1 dispatched 2026-12-03 (base thực tế: claude/cool-volta-eavdw7)
base_branch: main
created: 2026-12-03
progress_file: .claude/plans/phase2-sessions/PROGRESS.md
spec_refs: [File 1 §Trạm 1–3, File 3 §3, §5, §6, File 4 §4.1, §4.2(B)(C), File 5 §2.1–2.3, §3.2–3.3, File 6 §1, §3]
work_packages: [WP1-08, WP1-09, WP1-11, WP1-12, WP2-02, WP2-04, WP2-07, WP2-08, WP2-09]
---

# Plan: Giai đoạn 2 — chia theo session

> Ký hiệu: **File N** = `momo/session_0N_*.md`. Mỗi **Session** = 1 phiên Claude Code chạy đúng workflow
> `/write-task-prompts → /dispatch-tasks → /verify → /review-branch → /integrate-branches → /handoff`.
> Session 1 được chi tiết đến từng task (dispatch được ngay). Session 2–6 là **khung**: đầu mỗi session chạy
> `/plan-feature phase2-sessions S<n>` để chi tiết hoá trên code thật lúc đó (code sẽ đổi sau mỗi session).

## 0. Hiện trạng đo được (2026-12-03, `main` = `f566a06`)
| Hạng mục | Kết quả thật |
|---|---|
| Backend `ruff` + `ruff format --check` + `mypy` + `pytest` | PASS — **3241 passed**, 85 skipped (pg/redis, chạy trên CI) |
| Web `tsc --noEmit` / `eslint` / `vitest` | PASS — **49 test** / 12 file (phủ mỏng so với 12 trang) |
| CI `backend-ci` trên main | xanh |
| CI `Android CI` trên main | **ĐỎ** — `:app:lintProdHardenedDebug`: `AndroidManifest.xml:10 QueryAllPackagesPermission` |
| Web Push | `public/sw.js` có handler `push`, nhưng **không chỗ nào trong `src/` gọi `serviceWorker.register` / `pushManager.subscribe`** → chuỗi leo thang WS→Push (File 4 §4.2(C)) không bao giờ tới trình duyệt |
| Nợ review còn mở (PROGRESS backend) | T17: 4 điểm "changes" chưa sửa (LIVE bỏ cảnh báo oracle, Ablation3 tautology, MAE bỏ mẫu giải lỗi, `results/**` lệch sau T19). T21: guard khoá dev lách bằng biến thể, `summary_vi` sai số thiết bị, CI không lint `infra/`, thiếu EC-OPS16. T20: thiếu test erase EC-DB21, race nhánh SĐT |

## 1. Mục tiêu & phạm vi
- **Mục tiêu:** (S1) đưa toàn repo về trạng thái *xanh thật và chạy thật*: CI xanh cả 3 stack, số liệu benchmark trung thực, luồng end-to-end không lỗi runtime. (S2–S3) làm sâu 2 luồng giá trị nhất: *Giải cứu 2 chiều* và *Soi hợp đồng*. (S4–S5) thêm **2 tính năng đột phá**. (S6) đóng gói, đo lại, cập nhật pitch.
- **Ngoài phạm vi:** deploy production, gọi Gemini thật, gửi SMS/push thật tới người thật, sửa `momo/**`. Những việc này luôn dừng lại cho người duyệt (CLAUDE.md §5–6).

## 2. Quyết định đã chốt (đề xuất — người duyệt xác nhận)
- **D1 — Debug trước, tính năng sau.** Không mở session tính năng khi CI còn đỏ hoặc số benchmark chưa trung thực (pitch dựa trên các số này).
- **D2 — Debug có bằng chứng.** S1 dùng skill `superpowers:systematic-debugging`: tái hiện → khoanh vùng → test đỏ → sửa → test xanh. Không "sửa mò".
- **D3 — Tính năng đột phá nằm NGOÀI đặc tả gốc.** Chúng phải: (a) được người duyệt ý tưởng trước khi plan chi tiết; (b) có task hợp đồng riêng (đổi `contracts/**` = cần người duyệt, CLAUDE.md §5); (c) tái sử dụng nền có sẵn (blind index, Sybil quorum, hash-chain, policy Ed25519, golden-hour dossier) thay vì dựng hệ mới.
- **D4 — Mỗi session ≤ 6 task, ≤ 3 agent song song/lượt** (bài học giới hạn API ở plan backend 2026-11-25).
- **D5 — Hợp đồng khoá.** S1 không đổi `contracts/**`. Nếu debug phát hiện lệch hợp đồng → ghi vào "Cần quyết định", không tự sửa.

## 3. Hợp đồng chung
- S1: dùng `contracts/` hiện có, **không đổi**.
- S4, S5: mỗi session có task `T?0` wave 0 chạy một mình để thêm endpoint/event mới vào `contracts/openapi.yaml` (+ `ws-protocol.json` nếu cần) → **người + 2 nhóm duyệt** trước wave 1.

---

## 4. SESSION 1 — Debug & ổn định (chi tiết, dispatch được ngay)

| ID | Tên | Wave | Phụ thuộc | Vùng sở hữu (owns) | Agent | Model |
|----|-----|------|-----------|--------------------|-------|-------|
| T01 | ✅ ĐÃ XONG trên main `e9783f1` — Android CI xanh (lint `QueryAllPackagesPermission`) | 1 | – | `android-app/**` | implementer | sonnet |
| T02 | Nối Web Push thật cho `/guardian` (register SW + subscribe VAPID + chặn open-redirect sw.js) | 1 | – | `web-portal/public/sw.js`, `web-portal/src/features/guardian/**`, `web-portal/src/lib/push.ts`, `web-portal/src/lib/__tests__/push.test.ts` | implementer | sonnet |
| T03 | Trả nợ review T17: benchmark trung thực + chạy lại offline | 1 | – | `benchmark-dataset/runner/**`, `benchmark-dataset/results/**`, `benchmark-dataset/README.md` | implementer | opus |
| T04 | Trả nợ review T20/T21 (xác minh trước, sửa sau) | 1 | – | `backend/app/core/config.py` (guard dev-only), `infra/scripts/preflight.py`, `infra/tests/**`, `backend/app/mule_graph/service.py` (summary_vi), `backend/tests/mule_graph/**`, `backend/app/security/phone.py`, `backend/app/services/realtime/{pairing,repository}.py`, `backend/app/api/routes/family.py`, `backend/tests/{security,core,api,db}/**` (chỉ test liên quan), `.github/workflows/backend-ci.yml` (chỉ nếu thiếu) | implementer | sonnet |
| T05 | Smoke full-stack THẬT tìm lỗi runtime (không mock backend) | 1 | – | `web-portal/e2e/fullstack/**`, `web-portal/playwright.fullstack.config.ts`, `.claude/plans/phase2-sessions/BUGS.md`, `.claude/plans/phase2-sessions/evidence/**` | implementer | opus |
| T06 | Sửa lỗi do T05 tìm ra → đã tách T06a (web `/`), T06b (web ops/demo/triage), T06c (backend), T06d (đóng gói/docs), T06e (PoW worker); xem `prompts/T06*.md` cho owns chính xác | 2 | T02,T05 | owns trong prompts, không giao nhau | implementer | sonnet/opus |
| T07 | Đổi contract (người dùng đã duyệt): B12 khai 503 ops; B3 thêm `total_repayment_vnd`,`tenure_days` vào `audit.fields_extracted` (contract + backend phát + web dùng) | 3 | T06a | `contracts/**`, backend SSE fields_extracted, web api-types + useSseContractAudit | implementer | opus |

> Kiểm giao nhau wave 1 (T01 đã xong, không dispatch): T02 chỉ phần guardian/push của web; T03 chỉ `benchmark-dataset/**`; T04 chỉ backend/infra nêu tên + test; T05 chỉ `web-portal/e2e/fullstack/**` + config fullstack + BUGS/evidence. Không file chung (`package.json`, lockfile, `pyproject.toml` đều KHÔNG nằm trong owns nào — task nào cần thêm dependency thì ghi vào "Cần quyết định").
> `README.md` gốc (số liệu §3) **không** giao cho T03 trong wave 1 để tránh đụng; T03 ghi đề xuất số mới vào báo cáo, cập nhật README ở S6.

### T01 — Android CI xanh
- **branch:** `task/phase2-sessions/T01`
- **owns:** `android-app/**`
- **reads:** `.github/workflows/android-ci.yml`, File 5 §3.1–3.2 (APK Guard cần thấy app mới cài)
- **spec:** File 5 §3.2; edge case `EC-UX01..03` không được hồi quy.
- **Yêu cầu:**
  - Tái hiện lỗi: `cd android-app && ./gradlew lintProdHardenedDebug lintStageProjectionDebug` (nếu máy không tải được Gradle → đẩy branch, đọc log CI; việc push cần người duyệt).
  - Xử lý `QueryAllPackagesPermission`: ưu tiên `<queries>` đủ cho APK Guard; nếu APK Guard *thật sự* cần thấy mọi gói (app chống mã độc là trường hợp Play cho phép) thì giữ quyền + `tools:ignore` kèm comment lý do, **không** tắt lint toàn cục, không thêm baseline nuốt lỗi khác.
  - Lint dừng ở lỗi đầu tiên → sửa tiếp các lỗi lint lộ ra sau đó tới khi cả 2 flavor sạch.
- **DoD:** `./gradlew testDebugUnitTest lint` PASS cả 2 flavor (hoặc CI Android xanh trên branch); test APK Guard hiện có vẫn pass; có test/ghi chú chứng minh APK Guard còn phát hiện được gói vừa cài.
- **Rủi ro:** đổi sang `<queries>` có thể làm APK Guard mù với app lạ → phải có test.

### T02 — Web Push thật cho `/guardian`
- **branch:** `task/phase2-sessions/T02`
- **owns:** như bảng.
- **reads:** `contracts/openapi.yaml` (field `webpush_subscription`, luồng ghép đôi family), `contracts/ws-protocol.json` (`PushPayload`), `backend/app/services/realtime/senders.py`, File 4 §4.2(C), File 5 Prompt 3.
- **spec:** WP2-04; edge cases `EC-UX05` (hướng dẫn iOS Add-to-Home-Screen), `S2-EC44`, `S2-EC45`.
- **Yêu cầu:** đăng ký `sw.js` khi vào `/guardian`; xin quyền thông báo **sau một hành động người dùng** (không bật popup ngay khi tải); `pushManager.subscribe` bằng VAPID public key lấy từ nơi hợp đồng quy định; gửi subscription theo đúng tên field trong contract; iOS Safari không ở chế độ standalone → hiện hướng dẫn thêm vào màn hình chính thay vì xin quyền; `notificationclick` mở đúng `open_path`. Zero-Amount: payload push không chứa số tiền.
- **DoD:** vitest mới cho `lib/push.ts` (đã hỗ trợ / chưa hỗ trợ / bị từ chối / iOS không standalone / payload không có số tiền); `tsc`, `lint`, `vitest`, `next build` PASS. Nếu contract thiếu chỗ lấy VAPID key → dừng, ghi "Cần quyết định".

### T03 — Benchmark trung thực (nợ review T17)
- **branch:** `task/phase2-sessions/T03`
- **reads:** PROGRESS backend dòng T17/T19, File 3 §6.1–6.2.
- **spec:** WP1-11; `EC-AI` liên quan benchmark.
- **Yêu cầu:** (1) khôi phục cảnh báo oracle trong báo cáo LIVE; (2) Ablation 3 "chặn ca 1" phải đo được thất bại (không tautology) — viết test chứng minh metric có thể ra < 100%; (3) MAE phải tính/ báo riêng số mẫu giải lỗi (`n_failed`), không âm thầm bỏ; (4) chạy lại `quick` offline, cập nhật `results/**` cho khớp code sau T19. **Không** gọi Gemini thật.
- **DoD:** test runner mới cho 3 điểm trên; chạy offline exit 0; diff `results/**` được giải thích trong báo cáo; liệt kê số nào trong `README.md` §3 phải đổi (để S6 sửa).

### T04 — Nợ review backend T20/T21 + CI lint `infra/`
- **branch:** `task/phase2-sessions/T04`
- **Yêu cầu (mỗi mục một commit + test đỏ trước):**
  - Guard khoá dev bắt được biến thể (hoa/thường, khoảng trắng, tiền tố/hậu tố) — `EC-OPS16`.
  - `summary_vi` báo đúng số thiết bị (escalation).
  - Test erase cho `EC-DB21`.
  - Race nhánh SĐT khi ghép đôi (T20 minor): tái hiện bằng test đồng thời, sửa nếu có thật.
  - CI backend chạy `ruff` cho `infra/`.
- **DoD:** `node .claude/scripts/run-checks.js all backend` PASS; mỗi mục có test mang mã EC nếu có; không sửa migration cũ.
- **Lưu ý:** file cụ thể có thể khác tên dự đoán ở owns — agent xác nhận bằng `grep` rồi báo nếu phải chạm file ngoài owns.

### T05 — Smoke full-stack tìm lỗi runtime
- **branch:** `task/phase2-sessions/T05`
- **Yêu cầu:** chạy backend chế độ zero-infra local (`APP_ENV=local`, như CI) + `next dev`; viết Playwright spec đi hết: `/` (upload ảnh mẫu `public/sandbox-samples` → 5 pha SSE → kết quả → sửa số `recalculate`), voice drawer, `/shield`, `/guardian` (ghép đôi), `/triage` (tải PDF), `/workspace` (đồ thị + Copilot), `/developers`, `/sandbox-split`, `/demo`; ở 1440×900 và 390×844. Thu: lỗi console, request 4xx/5xx, hydration, tràn ngang, SSE không kết thúc.
- **Đầu ra:** `BUGS.md` — mỗi lỗi: bước tái hiện, bằng chứng (log/screenshot), mức độ, vùng file nghi ngờ. **Không sửa code sản phẩm** (để T06).
- **DoD:** spec e2e mới chạy được (`npx playwright test --trace off`), BUGS.md có ≥ 1 dòng hoặc ghi rõ "0 lỗi" kèm danh sách luồng đã đi.

### T06 — Sửa lỗi từ BUGS.md
- Tách thành T06a/b/c theo vùng (backend / web / android) lúc dispatch; mỗi lỗi: test đỏ → sửa → test xanh. Lỗi đụng `contracts/**` → dừng hỏi người.

**Thứ tự tích hợp S1:** T01 → T04 → T03 → T02 → T05 → T06*. Sau mỗi merge: `node .claude/scripts/run-checks.js all`.

---

## 5. SESSION 2 — Làm sâu: "Giải cứu 2 chiều" chạy thật end-to-end (khung)
- **Spec:** WP1-08, WP2-04, WP2-09; File 4 §4.2(C); File 5 Prompt 2–3, §3.3.
- **Hướng task:**
  1. Dòng thời gian leo thang hiển thị cho người thân: WS → Push → SMS, ai đã ACK, lúc nào (dùng `CLIENT_ALERT_ACK`).
  2. Android Khiên 24h ↔ backend `POST /shield/evaluate-response` + nhận thẻ giải cứu: kiểm còn chỗ nào mock, nối thật.
  3. Chế độ đêm `S2-EC45` (gom tin cũ > 45') hiển thị đúng ở web + Android.
  4. Đo `send-rescue-card < 150ms` bằng `loadtest/` (k6) trong sandbox; ghi số.
  5. Tăng phủ test web cho guardian/shield (hiện chỉ 1 test guardian).
- **DoD session:** demo 2 trình duyệt (Con ↔ Mẹ) trên sandbox: cảnh báo → ACK < 150ms, có video/screenshot.

## 6. SESSION 3 — Làm sâu: "Soi hợp đồng" + Android ngang hàng Web (khung)
- **Spec:** WP2-02, WP2-03, WP2-08; File 5 §2.1–2.3, §3.2; `EC-UX06/13/17/18/26`.
- **Hướng task:**
  1. Android thẻ kết quả ngang Web: sửa số tính lại (`/recalculate`), biểu đồ xoáy nợ bằng thư viện chart Compose (không Canvas tự vẽ), đọc miệng điều khoản.
  2. "Lối thoát an toàn" *(mở rộng, cần người duyệt)*: khi phán quyết ĐỎ/VÀNG, gợi ý tổ chức **có giấy phép** từ seed registry (WP1-02) + so tổng chi phí bằng kernel `app.finance` (thuần, không LLM). Không quảng cáo, không xếp hạng thương mại.
  3. Độ bền ảnh: HEIC/ảnh cuộn dài/clipboard trên web (EC-UX06/13/18/26) — test worker.
  4. Hiệu năng: đo `recalculate < 15ms` và SSE `< 3.5s` với ảnh mẫu.

## 7. SESSION 4 — ĐỘT PHÁ #1: "Miễn dịch cộng đồng" (VayShield Herd Immunity Network)
- **Ý tưởng:** nạn nhân đầu tiên "tiêm vắc-xin" cho cả mạng. Mỗi lần soi hợp đồng/APK/thẻ giải cứu sinh ra **dấu vân tay mối đe doạ không chứa PII**: blind-index HMAC của STK nhận tiền (VietQR tag 38), hash chứng chỉ ký APK, cụm tên nhái (lookalike), perceptual-hash mẫu hợp đồng, SimHash kịch bản thao túng (C1–C10). Khi ≥ k thiết bị độc lập (Sybil-weighted quorum đã có ở `mule_graph`) cùng báo → dấu vân tay chuyển trạng thái **"đã miễn dịch"**:
  - Lần soi kế tiếp ở *bất kỳ* người dùng nào khớp → ĐỎ ngay (< 200ms, trước khi gọi LLM).
  - Android APK Guard nhận **policy delta ký Ed25519** (hạ tầng policy đã có) → máy offline vẫn được bảo vệ.
  - B2B nhận webhook `threat.immunized` (HMAC) để chặn giải ngân vào STK đó.
  - Bảng "dịch tễ lừa đảo" công khai, chỉ số tổng hợp (k-anonymity), chỉ số mới: **time-to-immunity** và **số người được che chắn**.
- **Tái sử dụng:** `app/security/blind_index.py`, `app/mule_graph/**` (quorum, live feed), `app/security/signing.py`, policies, `/workspace` live feed.
- **Chống lạm dụng (bắt buộc có test):** đầu độc (đối thủ báo xấu tổ chức hợp pháp) → tổ chức trong registry cấp phép **không thể** tự động bị miễn dịch, phải người duyệt; đường kháng nghị; TTL/giải miễn dịch; không lưu ảnh/văn bản gốc (Luật BVDLCN 91/2025).
- **Task khung:** T40 hợp đồng (wave 0, người duyệt) → T41 backend fingerprint + aggregator + policy delta → T42 web dashboard dịch tễ + badge "đã có người cảnh báo" ở kết quả → T43 Android nhận policy delta → T44 red-team đầu độc/Sybil + benchmark time-to-immunity.

## 8. SESSION 5 — ĐỘT PHÁ #2: "Lá chắn Danh bạ" (chống khủng bố người quen)
- **Gốc vấn đề (File 1, Trạm 1):** app tín dụng đen lấy quyền Danh bạ & Ảnh rồi khủng bố, bôi nhọ người quen. Hiện VayShield chỉ *cảnh báo lúc cài*; chưa có gì khi việc đã xảy ra.
- **Ý tưởng:**
  1. **Tiêm chủng vòng tròn xã hội:** khi APK Guard thấy app vay đáng ngờ đã được cấp quyền Danh bạ, người dùng 1 chạm gửi **thông báo phòng ngừa** (soạn sẵn, gửi từ máy người dùng, chỉ tới người họ chọn) qua mạng Người thân/SMS: "Nếu có ai nhắn đòi nợ hay gửi ảnh ghép về tôi, đó là lừa đảo — đừng chuyển tiền". Danh bạ **không bao giờ** rời máy.
  2. **Két bằng chứng** trên Android: ghi nhật ký cuộc gọi/SMS quấy rối (đã redact OTP/PII bằng Zero-OTP gate), ảnh chụp nhập tay; lưu SQLCipher, nối hash-chain để chứng minh không sửa.
  3. **Hồ sơ tố giác 1 chạm:** tái dùng `golden-hour-dossier` + Legal GraphRAG để sinh PDF trình báo có trích điều luật; số quấy rối (blind-index) đẩy sang Miễn dịch cộng đồng (S4).
- **Task khung:** T50 hợp đồng → T51 Android két bằng chứng + tiêm chủng danh bạ → T52 backend dossier quấy rối + legal RAG → T53 web `/triage` nhánh "bị khủng bố đòi nợ" → T54 test riêng tư (0 rò rỉ danh bạ/OTP, fuzz).
- **Dự phòng (nếu người duyệt chọn thay #2):** "Diễn tập miễn nhiễm" — người thân lên lịch kịch bản lừa đảo giả an toàn dựa trên ontology C1–C10 để luyện phản xạ (prebunking), chấm điểm và theo dõi tiến bộ.

## 9. SESSION 6 — Đóng gói & đo lại (khung)
- Chạy lại benchmark offline (+ chỉ số mới S4/S5), cập nhật `README.md` §3 bằng số thật (danh sách từ T03).
- e2e Playwright đầy đủ, `gitleaks detect`, `docker compose up --build` smoke (CI), `package_clean_zip.py`.
- Cập nhật slide/A4 số liệu (WP2-11) — chỉ bản nháp, người duyệt.
- `/handoff` cuối giai đoạn.

## 10. Cách chạy từng session (skill dùng)
| Bước | Skill / agent |
|---|---|
| Lập/chi tiết plan session | `/plan-feature` (+ agent `planner`); ý tưởng đột phá: `superpowers:brainstorming` trước |
| Sinh prompt task | `/write-task-prompts phase2-sessions` |
| Chạy song song | `/dispatch-tasks phase2-sessions <wave>` (agent `implementer`, worktree riêng) |
| Debug (S1, T06) | `superpowers:systematic-debugging` + `superpowers:test-driven-development` |
| Kiểm chứng | `/verify` (agent `test-runner`) + `superpowers:verification-before-completion` |
| Review độc lập | `/review-branch` (agent `reviewer`); S4/S5 thêm `security-review` |
| Tích hợp | `/integrate-branches phase2-sessions` (người duyệt merge/push) |
| Bàn giao | `/handoff` cuối mỗi session |

## 11. Rủi ro chính
- Máy dev có thể không tải được Gradle → T01 phải dựa vào CI (push cần người duyệt).
- T05 có thể tìm ra lỗi đụng hợp đồng → dừng, không tự đổi `contracts/**`.
- S4: đầu độc dữ liệu cộng đồng là rủi ro pháp lý/uy tín lớn nhất → chống lạm dụng là DoD, không phải phần thêm.
- S5: gửi tin nhắn thay người dùng = hành động ra ngoài → luôn do người dùng tự bấm gửi; test và demo chỉ dùng sandbox.

## 12. Trạng thái thực thi
Xem `.claude/plans/phase2-sessions/PROGRESS.md` (`node .claude/scripts/progress.js phase2-sessions --write`).

## Cần quyết định (người duyệt)
1. Chọn 2 tính năng đột phá: **Miễn dịch cộng đồng** + **Lá chắn Danh bạ** (đề xuất) hay thay bằng **Diễn tập miễn nhiễm**?
2. "Lối thoát an toàn" ở S3 có làm không (ngoài đặc tả gốc)?
3. T01: chấp nhận giữ `QUERY_ALL_PACKAGES` + `tools:ignore` có lý do nếu `<queries>` không đủ cho APK Guard?
