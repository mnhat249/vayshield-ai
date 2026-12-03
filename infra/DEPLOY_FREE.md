# Deploy MIỄN PHÍ để có link nộp bài (Vercel + Render + Neon + Upstash)

Mục tiêu: có link công khai cho Ban giám khảo dùng được ngay, chi phí 0đ, **không cần thẻ, không cần tên miền**.
Thời gian làm: khoảng 45–60 phút. Mọi bước bấm trên web do người trong đội làm (Claude không truy cập được tài khoản của đội).

| Phần | Dịch vụ (gói Free) | Kết quả |
| --- | --- | --- |
| Web Next.js | Vercel Hobby | `https://<tên>.vercel.app` (link in lên tờ A4) |
| Backend FastAPI | Render Free Web Service (`render.yaml` ở gốc repo) | `https://<tên>.onrender.com` |
| PostgreSQL 16 + pgvector | Neon Free | chuỗi kết nối |
| Redis | Upstash Free | `rediss://...` |
| AI | Gemini API key (Google AI Studio, free) | `GEMINI_API_KEYS` (+ `GEMINI_VIP_KEYS` cho giám khảo) |
| Chống ngủ | cron-job.org | ping `/healthz` 10 phút/lần |

Chọn **cùng khu vực Singapore** cho Render, Neon (AWS ap-southeast-1) và Upstash (ap-southeast-1) để độ trễ thấp.

---

## Bước 0. Sinh khoá bí mật (trên máy của bạn)
```bash
python infra/scripts/gen_secrets.py
```
Lưu kết quả vào trình quản lý mật khẩu của đội (KHÔNG commit, KHÔNG dán vào chat). Gồm:
`KMS_MASTER_KEK`, `ED25519_POLICY_PRIVATE_KEY`, `PEPPER_B2B_PHONE`, `PEPPER_MULE_ACCOUNT`, `JWT_OPS_SECRET`,
`JUDGE_OPS_QUICK_LOGIN_CODE` (mã in lên tờ A4 cho giám khảo) và `DB_APP_PASSWORD`.

Sinh thêm `SANDBOX_VIP_CODE` (mã `?vip=` in lên tờ A4, mở làn Sandbox `JUDGE_VIP`): `openssl rand -hex 8`
(chỉ chữ/số để link không bị mã hoá sai; KHÔNG dùng `-base64` vì `+ / =` phá URL).

Lấy thêm 1–3 key Gemini tại Google AI Studio (mỗi thành viên tạo 1 key để tăng hạn mức free).
Nên dành riêng 1 key cho `GEMINI_VIP_KEYS` để giám khảo không dùng chung hạn mức với người thử công khai.

## Bước 1. Database — Neon
1. Đăng ký neon.tech → **Create project**: Postgres 16, Region **AWS Asia Pacific (Singapore)**.
2. Mục **Connect**: TẮT "Connection pooling" để lấy host **không có `-pooler`** (asyncpg dùng prepared statement,
   không chạy qua PgBouncer transaction mode). Copy chuỗi dạng
   `postgresql://neondb_owner:<pw>@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`.
   Đây là **ADMIN_DATABASE_URL** (role owner, chỉ dùng để migrate/seed, KHÔNG đưa lên Render).
   Bỏ phần `&channel_binding=require` nếu có.
3. Migrate + seed từ máy của bạn (cần `uv`, trong thư mục `backend/`):

   macOS/Linux:
   ```bash
   cd backend
   export ADMIN_DATABASE_URL='postgresql://neondb_owner:<pw>@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'
   uv run python -m app.db_schema.migrate
   uv run python -m seeds.run
   ```
   Windows PowerShell:
   ```powershell
   cd backend
   $env:ADMIN_DATABASE_URL = 'postgresql://neondb_owner:<pw>@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'
   uv run python -m app.db_schema.migrate
   uv run python -m seeds.run
   ```
   Migrate tạo role `vayshield_app` (NOSUPERUSER NOBYPASSRLS) và bật extension `vector`, `pg_trgm`, `unaccent`, `pgcrypto`.
   Cả hai lệnh idempotent: chạy lại không sao.
4. Đặt mật khẩu cho role app: Neon → **SQL Editor** → chạy (thay bằng `DB_APP_PASSWORD` ở Bước 0):
   ```sql
   ALTER ROLE vayshield_app WITH LOGIN PASSWORD '${DB_APP_PASSWORD}';
   ```
5. Ghép **DATABASE_URL** cho backend (role app, driver asyncpg, `ssl=require` — KHÔNG dùng `sslmode`):
   ```
   postgresql+asyncpg://vayshield_app:${DB_APP_PASSWORD}@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?ssl=require
   ```

## Bước 2. Redis — Upstash
upstash.com → **Create Database** (Redis), Region **ap-southeast-1 (Singapore)**, bật TLS.
Copy URL dạng `rediss://default:<pw>@xxx.upstash.io:6379` → đây là **REDIS_URL**.

## Bước 3. Backend — Render
1. render.com → đăng nhập bằng GitHub → **New → Blueprint** → chọn repo `vayshield-ai`, branch cần deploy.
   Render đọc `render.yaml`: service `vayshield-api`, Docker, plan **Free**, region Singapore, health check `/healthz`.
2. Render hỏi các biến `sync: false`. Điền:
   - `DATABASE_URL` (Bước 1.5), `REDIS_URL` (Bước 2)
   - 6 khoá ở Bước 0 (không cần `DB_APP_PASSWORD` ở đây)
   - `GEMINI_API_KEYS` = các key cách nhau dấu phẩy
   - `GEMINI_VIP_KEYS` = key riêng cho giám khảo (có thể để trống → dùng chung pool trên)
   - `SANDBOX_VIP_CODE` = mã VIP ở Bước 0 (trống = không có làn `JUDGE_VIP`)
   - `CORS_ORIGINS` = tạm điền `https://vayshield.vercel.app` (sửa lại ở Bước 5 nếu Vercel cho tên khác)
   - `APP_PUBLIC_BASE_URL` = `https://vayshield-api.onrender.com` (đúng tên Render cấp)
3. **Apply**. Chờ build xong (5–10 phút), mở `https://<tên>.onrender.com/healthz`:
   phải thấy `"status":"ok"`. Nếu `degraded`: xem `checks` để biết phần nào hỏng (DB/Redis/khoá).

## Bước 4. Web — Vercel
1. vercel.com → đăng nhập bằng GitHub → **Add New → Project** → chọn repo.
2. **Root Directory = `web-portal`** (Framework tự nhận Next.js; `web-portal/vercel.json` đã đặt region Singapore).
3. **Environment Variables**: `NEXT_PUBLIC_API_BASE_URL` = `https://<tên>.onrender.com` (không có `/` cuối).
   Biến này nhúng lúc build — đổi giá trị thì phải **Redeploy**. Thiếu biến này web sẽ gọi `localhost:8000` và hỏng.
4. **Deploy**. Có thể đổi tên miền con miễn phí trong Settings → Domains (vd `vayshield.vercel.app` nếu còn trống).

## Bước 5. Nối hai bên
- Render → service → Environment → sửa `CORS_ORIGINS` đúng **chính xác** domain Vercel (vd `https://vayshield.vercel.app`, không `/` cuối,
  không `www`) → Save (Render tự deploy lại).

## Bước 6. Chống ngủ (Render Free ngủ sau ~15 phút không có truy cập)
cron-job.org → tạo job GET `https://<tên>.onrender.com/healthz`, mỗi **10 phút**.
Bật suốt thời gian chấm. (Render Free cho ~750 giờ/tháng, đủ cho 1 service chạy liên tục.)
Neon Free có giới hạn giờ compute mỗi tháng: ngoài thời gian chấm có thể tắt job để tiết kiệm.

## Bước 7. Kiểm tra trước khi in tờ A4 (bắt buộc)
Mở bằng cửa sổ ẩn danh, trên cả máy tính và điện thoại (4G, không dùng wifi đội):
- [ ] `/` → bấm một hợp đồng mẫu → ra kết quả APR/cảnh báo
- [ ] `/demo` → chạy đủ 3 bước kịch bản
- [ ] `/demo?vip=<SANDBOX_VIP_CODE>` → thanh địa chỉ tự xoá `?vip=`; bấm **Chạy kịch bản lừa đảo** → huy hiệu **Làn JUDGE_VIP**
  (thấy **Làn PUBLIC** = sai mã hoặc Render chưa có `SANDBOX_VIP_CODE`)
- [ ] `/sandbox-split` hiển thị 3 góc nhìn
- [ ] `/workspace#judge=<JUDGE_OPS_QUICK_LOGIN_CODE>` → vào được bàn làm việc Fraud Ops
- [ ] `/developers` mở được tài liệu API
- [ ] Gõ đúng như trên tờ A4 in ra (thử gõ tay mã giám khảo và VIP link)
Rồi chạy `gitleaks detect` trước khi nén `.zip` nộp bài.

## Sự cố thường gặp
| Triệu chứng | Nguyên nhân / cách sửa |
| --- | --- |
| Web báo "Chưa kết nối được Backend" | Thiếu/ sai `NEXT_PUBLIC_API_BASE_URL` (redeploy Vercel), hoặc `CORS_ORIGINS` không khớp domain, hoặc Render đang ngủ (chờ ~1 phút) |
| Render deploy fail, log `Thiếu biến môi trường bắt buộc` | Chưa điền đủ biến ở Bước 3 |
| Log `Giá trị dev-only/mẫu không được dùng` | Dùng nhầm khoá mẫu (`change-me`, khoá trong `docker-compose.yml`) → sinh lại bằng `gen_secrets.py` |
| `unexpected keyword argument 'sslmode'` | `DATABASE_URL` phải dùng `?ssl=require` |
| `prepared statement ... does not exist` | Đang dùng host `-pooler` của Neon → đổi sang host thường |
| `/healthz` báo `redis: down` | Sai `REDIS_URL` (phải `rediss://` có 2 chữ s) |
| AI trả kết quả dự phòng / chậm | Hết hạn mức Gemini free → thêm key vào `GEMINI_API_KEYS` |

## Giới hạn của bản free (nói trước với đội)
- Nếu cron chống ngủ lỡ nhịp, lần mở đầu chờ ~1 phút.
- Gemini free giới hạn lượt/phút và lượt/ngày; nhiều giám khảo cùng lúc có thể bị chậm.
- Không có Web Push (chưa cấu hình VAPID) và SMS/Email ở chế độ giả lập — phù hợp Sandbox.
