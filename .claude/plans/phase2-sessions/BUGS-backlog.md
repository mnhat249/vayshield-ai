# Backlog lỗi phát hiện trong lúc verify/review S1 (ngoài owns của task đang chạy) — gộp vào T06 cùng BUGS.md của T05

| # | Mức | Vùng | Lỗi | Bằng chứng | Nguồn |
|---|---|---|---|---|---|
| X1 | major | backend `app/services/realtime/senders.py:58-63` (`is_allowed_push_endpoint`) | `urlsplit` ném `ValueError` với host IPv6 sai (`https://[zz/x`, `https://[::1].fcm.googleapis.com/x`); schema `WebPushSubscription.endpoint` chỉ kiểm `^https://` nên lọt; `pair_confirm` gọi trước Lua → nhiều khả năng HTTP 500 thay vì 422 | orchestrator chạy: `is_allowed_push_endpoint('https://[zz/x')` → `ValueError: Invalid IPv6 URL` | review T02 vòng 2 |
| X2 | major (ops) | `web-portal/Dockerfile`, `web-portal/.env.example` | Thiếu `ARG/ENV NEXT_PUBLIC_VAPID_PUBLIC_KEY` → mọi build Docker tắt Web Push | review T02 vòng 1 | cần người duyệt (.env*) |
| X3 | minor | `web-portal/public/manifest.json` | `start_url: "/"` → PWA người thân trên iOS mở trang chủ, không vào `/guardian` | review T02 vòng 1 | |
| X4 | design | `contracts/openapi.yaml` | Không có API cập nhật/gỡ push subscription (pushsubscriptionchange, bật push sau ghép đôi) và không có endpoint trả VAPID public key | review T02 | đổi contract — người duyệt |
| X5 | docs | runbook | Xoay VAPID key phải đồng bộ web (public) + backend (private) + yêu cầu ghép lại | review T02 vòng 2 | |
| X6 | docs | `README.md` §3 | Số liệu gây hiểu lầm — xem `README-numbers.md` | T03 | |
