# Review T06a (orchestrator, 2026-12-03 ~15:10 UTC) — changes(0/1), chờ agent sửa sau khi hạn mức API mở (17:30 UTC)

Branch `task/phase2-sessions/T06a` @ dd6b195 (đã gộp base 520e9a2). Agent dừng do hạn mức trước khi viết báo cáo; mọi thay đổi đã commit.

## Verify (orchestrator tự chạy)
- tsc ✓ · lint ✓ · vitest 172/172 ✓ (19 file)
- E2E full-stack thật `borrower-home.spec.ts` (cổng 8051/3150): 20 passed, 10 "failed" gồm:
  - B1, B5, B11 × 2 viewport: **"Expected to fail, but passed"** → ĐÃ SỬA THẬT.
  - B2, B3: vẫn expected-fail (B2: selector spec tìm `.recharts-surface` khi accordion đóng; B3: cần T07 — contract chưa có tổng trả/số ngày).
  - `sửa 1 số trong ô → tính lại` (158) và B4 (213) × 2 viewport: TIMEOUT thật — nút "Tính lại" disabled vì mẫu 1 chạm không có tổng trả/số ngày (đúng chủ đích B3 "không bịa số"). Backend có dữ liệu (`journey.py` `_SAMPLES[...].facts.regimes`) nhưng `audit.fields_extracted` không phát → **T07 sửa gốc**. ⇒ T06a và T07 phải integrate cùng nhau; orchestrator cập nhật 2 test e2e này khi lật known-bugs.

## Phát hiện
| Sev | file:line | Vấn đề | Kịch bản | Đề xuất |
|---|---|---|---|---|
| major | web-portal/src/lib/rollover.ts (fee = total − net) | Khoản khấu trừ đầu kỳ bị tính như phí lặp và cộng vào gánh nợ | Ghi 10tr, nhận 8,5tr, trả 11tr/30 ngày → mốc 30 ngày hiện 12,5tr trong khi thẻ ghi tổng trả 11tr (phóng đại 1,5tr, mâu thuẫn trên cùng màn hình) | Phí mỗi kỳ = tổng trả − gốc ghi hợp đồng (nominal; thiếu nominal thì dùng net). Bất biến test: horizon == tenure ⇒ totalBurden == totalRepayment. Ghi khấu trừ đầu kỳ riêng (đã mất 1 lần), không cộng lặp |
| minor | web-portal/src/components/craft/debt-spiral-chart.tsx (thông điệp thiếu số) | "Bạn nhập ở ô 'Sửa nhanh 3 ô' phía trên" nhưng dải sửa nằm DƯỚI biểu đồ; biểu đồ đọc `result.terms`, không phản ánh số người dùng vừa gõ | Người dùng gõ số nhưng biểu đồ vẫn báo thiếu số | Sửa vị trí trong microcopy; biểu đồ dùng số sau khi tính lại (kết quả quick-calc/recalc) — test |
| nit | spec B2 (orchestrator) | Spec e2e B2 tìm `.recharts-surface` khi accordion đóng | — | Orchestrator sửa spec khi lật known-bugs (mở accordion trước) |
