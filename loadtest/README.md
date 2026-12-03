# loadtest/

`k6_judges.js`: 20 phiên đồng thời (File 6 §2 hàng 4). Chưa chạy trên máy dev vì thiếu `k6`; chưa có số p95 nào.

```bash
k6 run -e BASE_URL=https://<staging> loadtest/k6_judges.js
```

Ngưỡng trong script: `namespace_leak == 0`, `http_req_failed < 1%`, `simulate_event_ms p95 < 250ms` (tạm),
`healthz p95 < 150ms`.

- Mỗi VU dùng đúng 1 phiên sandbox tạo ở `setup()`. Chạy 20 VU từ MỘT IP tiêu tốn 20 phiên trong trần
  `SANDBOX_MAX_SESSIONS_PER_IP_PER_HOUR` (mặc định 30): chạy lần 2 trong cùng giờ sẽ bị 429 ở `setup()`.
  Ở staging hãy nâng biến này (>= số VU x số lần chạy mỗi giờ) hoặc chờ hết cửa sổ.
- Phép kiểm namespace chỉ là kiểm tạm trên phản hồi REST của chính VU; chưa chứng minh cô lập qua SSE/WS.
- CHƯA bao phủ (cần task bổ sung, vì phải đăng ký thiết bị ECDSA + ws-ticket): quét hợp đồng SSE
  `P95 < 4.2s` và WebSocket `P95 < 250ms`.
- Không chạy vào production thật.

## `k6_rescue_card.js` + `rescue_probe.py` — Giải cứu 2 chiều (`send-rescue-card < 150ms`)

Mỗi VU/cặp = máy người vay thật (khóa ECDSA P-256 + PoW đăng ký) ↔ người thân ghép đôi bằng mã 6 ký tự,
người vay giữ WebSocket `/ws/v1/guardian`. Đo HTTP 202 của `POST /family/send-rescue-card` **và** đầu-cuối
tới lúc socket người vay nhận `EVENT_RESCUE_CARD`. `rescue_probe.py` đo thêm chuỗi leo thang:
`/shield/escalate` → người thân nhận `EVENT_EMERGENCY_ALERT` → `CLIENT_ALERT_ACK` → người vay nhận
`EVENT_ESCALATION_ACKNOWLEDGED`.

**Không dùng được phiên Sandbox**: backend cố ý chặn phiên Sandbox ở `/family/*`, `/ws-ticket`,
`/shield/escalate` (`app/sandbox/deps.py` `ALLOWED_PATHS`, T16) để Sandbox không bao giờ gửi WS/Push/SMS thật.
Vì vậy phép đo chạy trên backend `APP_ENV=local` (fakeredis, Push/SMS chưa cấu hình → không gửi gì ra ngoài).

```bash
# k6 >= v1.0 (staging/CI):
k6 run -e BASE_URL=https://<staging> -e PAIRS=8 -e CARDS=40 loadtest/k6_rescue_card.js
# Máy dev không có k6 — cùng kịch bản bằng Python:
cd backend && uv run python ../loadtest/rescue_probe.py --pairs 8 --cards 40 --escalations 3
```

Giới hạn: 60 req/phút/thiết bị → mỗi cặp 1 thẻ / 1,1 s; `pair-confirm` 10/phút/IP; đăng ký thiết bị cần PoW
(không PoW chỉ 10/giờ/IP).

### Số đo thật — 2026-12-03, máy dev Windows, backend local 1 tiến trình uvicorn + fakeredis, client cùng máy

`k6` **chưa có trên máy dev** → số dưới đây từ `rescue_probe.py` (bản gốc: `results/2026-12-03-local-rescue-probe.json`).
8 cặp × 40 thẻ (bỏ thẻ khởi động) + 3 lần leo thang/cặp, 0 lỗi, 0 thẻ bị xếp hàng:

| Chỉ số | n | p50 | p95 | p99 | max |
| --- | ---: | ---: | ---: | ---: | ---: |
| `send-rescue-card` HTTP 202 | 320 | 26,3 ms | **53,0 ms** | 64,9 ms | 275,2 ms |
| Thẻ tới socket người vay (đầu-cuối) | 320 | 27,6 ms | **52,2 ms** | 65,7 ms | 274,8 ms |
| `/escalate` → người thân nhận báo động | 24 | 86,9 ms | 99,9 ms | 106,3 ms | 106,3 ms |
| `ack_latency_ms` (server báo) | 24 | 38 ms | **44 ms** | 49 ms | 49 ms |
| `/escalate` → người vay nhận ACK | 24 | 106,5 ms | **127,2 ms** | 127,7 ms | 127,7 ms |

Lưu ý: chưa có Postgres/Redis thật và mạng thật (client + server cùng máy) — số staging qua TLS 443 sẽ cao hơn;
cần chạy lại `k6_rescue_card.js` trên staging trước khi đưa lên slide. Max 275 ms là 1 lần lẻ (GC/lần đầu của 1 cặp).
