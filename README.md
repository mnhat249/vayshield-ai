# VayShield AI — Tầng Phòng Thủ Nhận Thức & Toán Học Tiền-Giao-Dịch

**VayShield AI** là nền tảng bảo vệ người đi vay trực tuyến và tình báo chống gian lận tiền-SIMO (**Pre-SIMO**) cho bài thi **Imagine the Future Workspace (Human Centered. AI Powered)**, kết nối khép kín **Người đi vay ↔ Gia đình ↔ Tổ chức Tài chính ↔ NHNN SIMO**.

---

## 1. Chạy Toàn Bộ Hệ Thống Bằng 1 Lệnh (Dành Cho Giám Khảo Kỹ Thuật)

Yêu cầu: **Docker Desktop** (hỗ trợ `linux/amd64`).

```bash
docker compose up --build
```

Sau khi container khởi động:
- **Web Portal (B2C + PWA Người thân + B2B Fraud Ops):** `http://localhost:3000`
  - `/` — Trạm 2 Soi Hợp đồng vay (1–4 ảnh / Giọng nói) + Khiên Bảo Vệ 24h + Công tắc `Dùng thử` (Sandbox Mode)
  - `/guardian` — PWA Người thân Bảo hộ 2 chiều (**Zero-Amount**: không bao giờ lộ số tiền vay)
  - `/triage` — Cấp cứu 60 Phút Vàng (18 hotline NAPAS chính thức + Xuất Đơn Trình Báo Công An PDF)
  - `/workspace` — Bàn làm việc B2B Fintech Fraud & Trust Ops (`@xyflow/react` Mule Graph + TanStack Table + AI SIMO Copilot)
  - `/developers` — Tài liệu OpenAPI 3.1 sống (`@scalar/api-reference-react`) + Bộ ký thử Webhook B2B HMAC-SHA256
  - `/sandbox-split` — Chế độ xem song song 3 góc nhìn (`Người vay | Người thân | Fraud Ops`)
- **Backend API (FastAPI):** `http://localhost:8000/healthz` & `http://localhost:8000/docs`

*(Mặc định `docker-compose.yml` dùng khóa dev an toàn cho môi trường local và chạy không cần Gemini API key. Để gọi Gemini thật trên local, truyền thêm `GEMINI_API_KEYS=<your-key>` qua biến môi trường shell — tuyệt đối không commit `.env`.)*

---

## 2. Kiến Trúc Tổng Thể (4 Trạm Phòng Thủ Khép Kín)

```mermaid
flowchart LR
    S1["Trạm 1: APK Guard (Android Edge + Ed25519 Policy)"] --> S2["Trạm 2: Neuro-Symbolic Audit (VLM + Adaptive ROI + Conformal Gate + app.finance)"]
    S2 --> S3["Trạm 3: Positive Friction 15s-35s (Bayesian Log-Odds Coercion + Zero-OTP RAM Scrub)"]
    S3 --> G["PWA Người Thân (2-Way Rescue, Zero-Amount)"]
    S2 --> MG["Pre-SIMO Mule Graph (Blind Index + Sybil Quorum + Huber Medoid + SHA-256 Audit Chain)"]
    S3 --> T["Cấp cứu 60 Phút Vàng (18 Hotline NAPAS + PDF)"]
    MG --> B2B["B2B Fraud Ops (/workspace) & Webhook (/developers)"]
```

### Cấu trúc Kho Mã Nguồn
| Thư mục | Vai trò | Công nghệ Cốt lõi |
| --- | --- | --- |
| `backend/` | API FastAPI, hạt nhân tài chính tất định (`app.finance`), pipeline Neuro-Symbolic (`ai_pipeline`), Pre-SIMO Mule Graph, RLS + Hash-Chain | Python 3.12, FastAPI, PostgreSQL 16 + `pgvector`, Redis 7, `google-genai`, OpenCV, `zxing-cpp`, `fpdf2`, `edge-tts` |
| `web-portal/` | Ứng dụng Web/PWA B2C & B2B SaaS (6 route, 100% component chuẩn `ui.shadcn.com`) | Next.js 15, React 19, Tailwind v4, `@xyflow/react`, `@tanstack/react-table`, `@scalar/api-reference-react`, Recharts, Playwright |
| `android-app/` | Ứng dụng Android Native 7 module (API 26–35, 2 flavor `prodHardened` / `stageProjection`) | Kotlin, Jetpack Compose M3, SQLCipher Room, Tink/Keystore, `NotificationListenerService` Zero-OTP |
| `contracts/` | Hợp đồng API nguồn chân lý duy nhất (`openapi.yaml`, `sse-events.schema.json`, `ws-protocol.json`) | OpenAPI 3.1, JSON Schema |
| `benchmark-dataset/` | Bộ đo `VayShield-Bench-340` + runner tái lập + kết quả offline & live Gemini | `VS-Contract-80`, `VS-VoiceTerms-40`, `VS-Coercion-120`, `VS-Notif-100`, Ablation 1–3 |
| `infra/` | Cấu hình Production (Cloud Run, Railway, Caddy TLS 443, `preflight.py`, `secret_scan.py`, `package_clean_zip.py`) | Docker `linux/amd64`, Caddy 2.8, k6 |

---

## 3. Bằng Chứng Thực Nghiệm & Kiểm Chứng Tự Động

| Chỉ số / Cổng kiểm định | Kết quả Đo thật | Ghi chú Minh bạch |
| --- | --- | --- |
| **Ablation 1-LIVE (Pure Gemini `gemini-3.5-flash-lite`, không công cụ)** | Sai số tương đối TB **`89,0346%`** (`n=19/20`) | Đo thật qua Gemini API (`benchmark-dataset/results/live/summary.md`) |
| **Ablation 1 (VayShield Neuro-Symbolic `app.finance`)** | Sai số tương đối TB **`0,0051%`** (`n=63`, SLA `< 0,05%`) | Hạt nhân tất định `< 15ms`, giảm sai số `> 17.000×` |
| **Chứng minh Toán học Hình thức (`Hypothesis`)** | **6/6 bất biến PASS** (`1.500+` ca ngẫu nhiên, `0` phản ví dụ) | Đơn điệu phí/kỳ hạn, Bẫy 1 `APR=∞`, biên 20%/100%, nguyên VND, xoáy nợ |
| **Spoof (brand) Recall (`lookalike.py` × `LENDERS`)** | **`100%`** (`16/16`), benign FPR **`0%`** (`0/8`) | Đo trực tiếp trên 16 FinCo + 10 NHTM thật tại Việt Nam |
| **Ablation 2 (Coached-Victim Detection)** | Text-only bỏ sót **`75%`** → Multimodal VayShield chặn **`100%`** (`0%` FPR) | Bộ phân loại Log-Odds đa tín hiệu `< 1ms` (`VS-Coercion-120`) |
| **VS-Notif-100 (Android Zero-OTP & Disbursement)** | **`F1 = 1.0000`**, **`0`** rò rỉ OTP, **`0`** rò rỉ PII | Kết hợp fuzzing **`0/500`** rò rỉ trên `redact()` backend |
| **Red-Team 5 Mặt Trận (`test_red_team_adversarial.py`)** | **100% PASS** | Injection ảnh/QR, Log-Odds, Sybil + 40% Vector Poisoning, HMAC Replay, Zero-OTP |
| **Playwright E2E (`web-portal/`)** | **`6/6 PASS`** (Desktop `1440×900` & Mobile `390×844`) | `0` lỗi console, `0` lỗi hydration |
| **Kiểm định tĩnh & Bảo mật** | `ruff` PASS · `mypy --strict` (177 file) PASS · `secret_scan` **`0 findings`** | Tuân thủ Thông tư 50/2024/TT-NHNN & Luật BVDLCN 91/2025/QH15 |

---

## 4. Triển Khai Production (Zero-Cold-Start `HTTPS 443`)

1. **Backend (Cloud Run `asia-southeast1` hoặc Railway Pro):**
   - Kiểm tra biến môi trường thật trước khi chạy: `python infra/scripts/preflight.py infra/prod.env`
   - Dùng `infra/cloudrun/service.yaml` (`minScale=1`, `cpu-throttling=false`) hoặc `infra/railway/railway.json` (`Root Directory = backend`).
   - Hoặc triển khai VPS 1 lệnh: `docker compose -f infra/docker-compose.prod.yml --env-file infra/prod.env up -d --build`.
2. **Web Portal (Vercel `sin1` — Singapore):**
   - Cấu hình sẵn tại `web-portal/vercel.json` (`Root Directory = web-portal`).
   - Khai báo biến môi trường `NEXT_PUBLIC_API_BASE_URL=https://api.<domain>` (tự động nâng cấp `wss://`).
3. **Đóng gói mã nguồn sạch nộp bài (`< 25 MB`, 0 secret):**
   ```bash
   uv run --project backend python infra/scripts/package_clean_zip.py --out ../vayshield-ai-submission.zip
   ```

---

## 5. Minh Bạch Thư Viện Mã Nguồn Mở & Công Cụ AI

- **Thư viện mã nguồn mở chính:** FastAPI (MIT), Next.js (MIT), Shadcn UI / Base UI (MIT), `@xyflow/react` (MIT), `@tanstack/react-table` (MIT), `@scalar/api-reference-react` (MIT), Recharts (MIT), OpenCV (Apache 2.0), `zxing-cpp` (Apache 2.0), SQLCipher (BSD), Jetpack Compose (Apache 2.0), Playwright (Apache 2.0), Hypothesis (MPL-2.0).
- **Công cụ AI sử dụng:** Google Gemini API (`google-genai`) cho trích xuất tài liệu đa phương thức trong Trạm 2; trợ lý lập trình AI hỗ trợ rà soát mã nguồn, sinh test tự động và kiểm định bảo mật.
