# Đề xuất sửa `README.md` §3 (từ báo cáo T03, 2026-12-03) — chờ áp dụng ở T07 (wave 2) sau khi T03 merge

Nguồn: `benchmark-dataset/results/summary.md` sau T03 (offline: 92 lần gọi Gemini GIẢ, 0 THẬT; 0 FAIL, 1 NOT_MEASURED).

| Dòng README hiện tại | Vấn đề | Đề xuất |
|---|---|---|
| Ablation 1-LIVE 89,0346% `(n=19/20)` | Mẫu số khác dòng VayShield (n=63) | `(20 lần gọi Gemini THẬT, 1 lỗi → n_ok=19; chỉ 20 ca đầu, KHÁC mẫu số dòng VayShield n=63)` |
| Ablation 1 VayShield 0,0051% `(n=63)`, "giảm sai số > 17.000×", "< 15ms" | Đầu vào là oracle dựng từ nhãn chuẩn → đo bộ giải, không đo OCR; so 2 tập khác nhau; runner không đo thời gian | `0,0051% (n=63, n_lỗi=0) — đầu vào oracle từ nhãn chuẩn, đo BỘ GIẢI tất định, KHÔNG đo OCR/Gemini`; bỏ "17.000×" và "< 15ms" |
| Spoof recall "Đo trực tiếp trên 16 FinCo + 10 NHTM thật" | Mẫu do runner tự soạn | `16 mẫu mạo danh + 8 mẫu vô hại do runner tự soạn, đối chiếu registry 16 FinCo + 10 NHTM thật (không lấy từ VS-Contract-80)` |
| Ablation 2: 75% → 100% (0% FPR), "< 1ms" | Đối chứng chỉ-cảm-biến cũng chặn 100% → dữ liệu tổng hợp tự lộ nhãn; thời gian không đo | giữ số, thêm `(n=12 coached); đối chứng chỉ cảm biến cũng chặn 100% coached, Scam Recall 98,9%, FPR 0% → dữ liệu tổng hợp`; bỏ "< 1ms" |
| VS-Notif-100 "F1 = 1.0000" | Runner báo NOT_MEASURED; test Android chỉ assert F1 ≥ 0,94 | ghi nguồn `ZeroOtpAndNotifBenchmarkTest.kt` (assert ≥ 0,94) hoặc NOT_MEASURED |
| (thiếu) Ablation 3 | — | `Static blacklist 0/20 (minh hoạ theo thiết kế) · Trạm 3 chặn ca 1 20/20 SCAM, chặn nhầm 0/20 ROUTINE · Mule quorum ca 2 20/20 (dữ liệu tổng hợp)` |
| Red-Team / injection (nếu nhắc) | held-out thật 72,5% | `benchmark 10/10; held-out thật (test_prompts_injection_heldout2.py) recall 29/40 = 72,5%` — không ghi "chống injection 100%" |
| (thiếu) | — | `Bench offline: 92 lần gọi Gemini GIẢ, 0 THẬT; LIVE: 20 lần THẬT` |

Cần người quyết định: (1) bổ sung `labels/coercion.json` (ROUTINE đang gọi điện, SCAM không cảm biến) để Ablation 2/3 có ý nghĩa; (2) giữ dòng LIVE 89% trên slide hay chạy LIVE ≥ 63 mẫu (tốn phí).
