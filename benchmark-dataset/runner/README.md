# Runner benchmark VayShield-Bench-340 + 3 ablation (T17, sửa review T03)

```bash
# từ gốc repo; 1 lệnh, OFFLINE (Gemini giả), tái lập (không dấu thời gian)
uv run --project backend python benchmark-dataset/runner/run_all.py --quick   # -> results/quick/
uv run --project backend python benchmark-dataset/runner/run_all.py           # -> results/
uv run --project backend pytest benchmark-dataset/runner -q -p no:cacheprovider   # test runner
```

Đầu ra: `summary.md` (bảng metric + SLA + mục "chỗ chưa đạt/chưa đo" + "giới hạn đo lường"),
`metrics.csv` (Nhóm 2 dùng cho slide 8), `contract_per_sample.csv`.

Cột `metrics.csv` (9 cột cũ giữ nguyên vị trí, 5 cột mới nối ở cuối):
`mode,dataset,metric,value,unit,n,sla,status,note,n_ok,n_failed,source,gemini_fake_calls,gemini_real_calls`.
- `n` = mẫu số đầy đủ, GỒM mẫu lỗi; `n_failed` = mẫu không cho ra kết quả (bộ giải APR trả None,
  API lỗi...); `n_ok = n - n_failed` (trống nếu NOT_MEASURED). Metric có SLA mà `n_failed > 0` luôn `FAIL`.
- `source`: `oracle-gia` (Gemini GIẢ dựng từ nhãn), `gemini-that` (gọi Gemini thật), `tat-dinh`
  (code backend tất định, không LLM), `mo-phong` (baseline công thức).
- `gemini_fake_calls` / `gemini_real_calls`: số lần gọi Gemini GIẢ / THẬT của cả lần chạy.

## Quy tắc trung thực
- Mặc định **không gọi mạng**. Bước "đọc ảnh" của Gemini được thay bằng *oracle* dựng từ nhãn chuẩn
  (`FakeGeminiClient`) -> số liệu hợp đồng chỉ kiểm hạ tầng + bộ giải tài chính tất định, **không phải
  độ chính xác của Gemini thật**. Baseline "Pure LLM" ở Ablation 1 là mô phỏng công thức ngây thơ.
- Voice/Coercion/Notif/QR/Mule chạy trên code backend tất định thật (không LLM).
- Chế độ LIVE chỉ bật khi `BENCH_LIVE=1` **và** `BENCH_GEMINI_API_KEY` có trong môi trường process
  (runner không đọc `.env*`). Khi bật in cảnh báo chi phí/gửi dữ liệu; tối đa `BENCH_LIVE_MAX_CALLS`
  (mặc định 20) lần gọi, chỉ Ablation 1 (dòng tiền tổng hợp). Báo cáo LIVE luôn giữ cảnh báo oracle
  cho phần `VS-Contract-80` và ghi số lần gọi THẬT.
- Ablation 2 có đối chứng rò rỉ nhãn "Baseline chỉ cảm biến" (không đọc lời khai): trên dữ liệu tổng
  hợp hiện tại nó đạt gần bằng multimodal -> không dùng Ablation 2 làm bằng chứng "hiểu lời khai".
- Ablation 3: Trạm 3 (`classify_response` thật, có thể thay bằng tham số `station3`) chấm theo nhãn
  trên 20 kịch bản SCAM + 20 kịch bản ROUTINE (đối chứng âm); "Static blacklist 0/20" là minh hoạ theo
  thiết kế thí nghiệm, không phải phép đo.
- Chỉ số không đo được hiển thị `NOT_MEASURED` kèm lý do (Disbursement F1 nằm ở Android edge).
- SLA chưa đạt không làm lệnh thất bại (exit 0); xem `summary.md`. Không nới ngưỡng để PASS.
- `results/live/` là ảnh chụp lần chạy LIVE (Gemini thật, commit `5e3628f`, 2026-12-01) với code CŨ
  (Spoof còn NOT_MEASURED, chưa có cột n_failed/nguồn). Không tái lập offline được; chỉ dòng
  `Ablation1-LIVE` (20 lần gọi thật, 1 lỗi, n_ok=19) là thông tin riêng của nó; các dòng khác xem `results/summary.md`.
