# VayShield AI — Web Portal (Next.js 15 + Shadcn UI)

Giao diện sản phẩm thật B2C/PWA cho VayShield AI:

- `/` — Trợ lý Người đi vay (Chào mừng 15s, Soi hợp đồng SSE 5 pha, Đọc miệng Voice-to-Cashflow, Khiên 24h & Ghép đôi gia đình, Công tắc Dùng thử Giám khảo `Sandbox Mode`).
- `/triage` — Cấp cứu 60 Phút Vàng (18 hotline khóa thẻ NAPAS 24/7 + tải Đơn trình báo Công an PDF).
- `/guardian` — PWA Người Thân Bảo Hộ (Zero-Amount Privacy, WebSocket Worker 2 chiều & Thẻ Giải cứu ngược).

## Chạy cục bộ

```bash
cp .env.example .env.local
npm install
npm run dev
```

Mở `http://localhost:3000` (cần Backend FastAPI chạy tại `NEXT_PUBLIC_API_BASE_URL`, mặc định `http://localhost:8000`).

## Kiểm chuẩn

```bash
npm run lint
npm run typecheck
npm test -- --run
npm run build
```
