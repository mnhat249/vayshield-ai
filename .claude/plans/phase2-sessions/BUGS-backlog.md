# Backlog lỗi phát hiện trong lúc verify/review S1 (ngoài owns của task đang chạy) — gộp vào T06 cùng BUGS.md của T05

| # | Mức | Vùng | Lỗi | Bằng chứng | Nguồn |
|---|---|---|---|---|---|
| X1 | major | backend `app/services/realtime/senders.py:58-75` (`is_allowed_push_endpoint` VÀ `is_allowed_webhook_url`) | `urlsplit().port`/`.hostname` ném `ValueError` với IPv6 sai (`https://[zz/x`), cổng ngoài 0-65535 (`:99999`), cổng không phải số (`:abc`). Schema `WebPushSubscription.endpoint` chỉ kiểm `^https://` → `POST /api/v1/family/pair-confirm` trả **HTTP 500 INTERNAL_ERROR** thay vì 422 (và không tăng fail_attempts). `is_allowed_webhook_url` (guard SSRF cho webhook B2B/SMS base URL) cùng lỗi. Sửa: bọc `try/except ValueError: return False` + test tham số hoá các ca trên ở cả 2 hàm + test API pair-confirm → 422 | ĐÃ TÁI HIỆN 2026-12-03 bằng test tạm qua httpx client: cả `https://[zz/x` và `https://fcm.googleapis.com:99999/x` → 500 | review T02 v2 + orchestrator |
| X2 | major (ops) | `web-portal/Dockerfile`, `web-portal/.env.example` | Thiếu `ARG/ENV NEXT_PUBLIC_VAPID_PUBLIC_KEY` → mọi build Docker tắt Web Push | review T02 vòng 1 | cần người duyệt (.env*) |
| X3 | minor | `web-portal/public/manifest.json` | `start_url: "/"` → PWA người thân trên iOS mở trang chủ, không vào `/guardian` | review T02 vòng 1 | |
| X4 | design | `contracts/openapi.yaml` | Không có API cập nhật/gỡ push subscription (pushsubscriptionchange, bật push sau ghép đôi) và không có endpoint trả VAPID public key | review T02 | đổi contract — người duyệt |
| X5 | docs | runbook | Xoay VAPID key phải đồng bộ web (public) + backend (private) + yêu cầu ghép lại | review T02 vòng 2 | |
| X6 | docs | `README.md` §3 | Số liệu gây hiểu lầm — xem `README-numbers.md` | T03 | |
