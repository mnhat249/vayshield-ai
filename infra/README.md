# infra/ — hạ tầng VayShield AI (T18)

Chỉ là cấu hình. Không file nào ở đây tự deploy; deploy/push image/tạo tài nguyên cloud do người vận hành làm.

| File | Mục đích |
| --- | --- |
| `../docker-compose.yml` | 1 lệnh cho Giám khảo: `docker compose up --build` (demo local, secret giả) |
| `docker-compose.prod.yml` | VPS: Caddy 443 + backend + PG + Redis + keepwarm; secret bắt buộc qua env |
| `docker-compose.dev.yml` | Dev hot-reload (từ T00) |
| `Caddyfile` | TLS, SSE không gom gói, `www` -> domain chuẩn 308 |
| `cloudrun/service.yaml` | Cloud Run: `minScale=1`, `cpu-throttling=false`, probe `/healthz` |
| `railway/railway.json` | Railway: 1 replica, không sleep, healthcheck `/healthz` |
| `scripts/probe.py` | Liveness/readiness/keep-warm 180s (stdlib) |
| `scripts/secret_scan.py` | Quét secret dự phòng khi chưa có gitleaks |
| `ci/release-image.yml.sample` | Mẫu workflow build `linux/amd64` (KHÔNG push) |
| `env.sample` | Mẫu biến môi trường (giá trị giả) |
| `../render.yaml` + `DEPLOY_FREE.md` | Deploy MIỄN PHÍ có link nộp bài: Vercel + Render + Neon + Upstash |
| `scripts/gen_secrets.py` | Sinh bộ khoá ngẫu nhiên qua được preflight + guard production |

## Health / readiness
`GET /healthz` luôn trả 200; `status` là `ok` hoặc `degraded` (DB/Redis hỏng, hoặc registry nhà cho vay /
trust APK / khóa ký Ed25519 chưa nạp — fail-closed). Liveness = HTTP 200; readiness chặt =
`python infra/scripts/probe.py --ready` (exit 0 chỉ khi `status == "ok"`).

## Proxy tin cậy và rate-limit theo IP (QUAN TRỌNG)
Backend KHÔNG tự đọc `X-Forwarded-For`; rate-limit IP dùng `request.client`. Uvicorn chỉ thay
`request.client` bằng IP thật khi kết nối đến từ IP trong `FORWARDED_ALLOW_IPS` (mặc định `127.0.0.1`).
- Không đặt `FORWARDED_ALLOW_IPS` đúng dải proxy => mọi người dùng gom về IP proxy, dùng chung 1 bucket
  (`RATE_LIMIT_IP_RPM`, sandbox theo IP) và dễ tự khóa nhau.
- Đặt `*` khi cổng container còn truy cập trực tiếp => kẻ gian giả `X-Forwarded-For` để né rate-limit.
- Compose prod gán IP cố định `172.28.10.2` cho Caddy và đặt allowlist đúng IP đó (mạng `edge`: Caddy + backend; mạng `internal`: backend + PG + Redis + không ra internet). Với Cloud Run/Railway phải
  tự xác minh dải IP proxy của nền tảng rồi điền `FORWARDED_ALLOW_IPS`.

## Migrate và seed (Cloud Run / Railway, không có compose)
- Compose tự chạy `db-init` (role + migration) và `db-seed` (`python -m seeds.run`, idempotent). Ở prod seed chỉ chạy khi
  có cờ rõ ràng: `docker compose -f infra/docker-compose.prod.yml --env-file infra/prod.env --profile seed run --rm db-seed`.
- Cloud Run/Railway: chạy MỘT LẦN từ máy/job đáng tin cậy với `ADMIN_DATABASE_URL` (role admin, không phải role app):
  `python -m app.db_schema.migrate` rồi (nếu cần dữ liệu mẫu) `python -m seeds.run`, trong `backend/` hoặc từ image.
- Railway: đặt **Root Directory = `backend`** trong dashboard (Dockerfile chỉ build với context `backend/`);
  `railway.json` dùng `dockerfilePath: Dockerfile` tương ứng. Cloud Run: build với `docker buildx build -f backend/Dockerfile backend`.

## Secret và preflight
`${VAR:?}` trong compose chỉ chặn biến rỗng, không kiểm định dạng. Chạy `python infra/scripts/preflight.py infra/prod.env`
trước khi `up`: kiểm KEK/Ed25519 = base64 đúng 32 byte, pepper và `JWT_OPS_SECRET` >= 32 byte, từ chối `change-me`/`DEV-ONLY`.
Khóa dev trong `docker-compose.yml` gốc (giải base64 ra `DEV-ONLY...`) CHỈ dùng local; preflight từ chối chúng.
Redis prod dùng `requirepass` (`REDIS_URL=redis://:<pw>@redis-hub:6379/0`). Biến tùy chọn (VAPID, SMS, mã judge): xem `env.sample`.

## Web Push VAPID: cấp khoá và xoay khoá
- Cặp khoá: **public** (`VAPID_PUBLIC_KEY` ở backend, VÀ `NEXT_PUBLIC_VAPID_PUBLIC_KEY` ở web, cùng giá trị) và **private**
  (`VAPID_PRIVATE_KEY`, chỉ backend, secret). `VAPID_SUBJECT` phải là `mailto:`/`https:` thật của đội bảo mật
  (giá trị `...example.invalid` bị guard dev-only coi là marker mẫu).
- Public key của web là biến **build-time**: Next.js nhúng vào bundle. Truyền khi build image:
  `docker buildx build --platform linux/amd64 --build-arg NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public key> -f web-portal/Dockerfile web-portal`.
  Không truyền = rỗng = web tắt êm Web Push (trạng thái `no-vapid-key`), không lỗi build. Đổi biến môi trường lúc chạy KHÔNG có tác dụng.
- Sinh khoá (không lộ bí mật, chạy trên máy đáng tin, lưu thẳng vào Secret Manager / `infra/prod.env`, không dán vào chat/commit):
  `npx web-push generate-vapid-keys --json` (hoặc `vapid --gen` của `py-vapid`). Public key là base64url ~87 ký tự, private ~43 ký tự.
- Backend chỉ có MỘT private key (`vapid_private_key`), KHÔNG có biến `*_PREV` cho VAPID như pepper/KEK: không có giai đoạn chạy song song hai khoá.
- **Xoay khoá**: (1) sinh cặp mới; (2) cập nhật `VAPID_PRIVATE_KEY` + `VAPID_PUBLIC_KEY` ở backend; (3) **rebuild và deploy lại web** với
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY` mới; (4) subscription cũ gắn khoá cũ nên vô hiệu: khi người thân mở lại `/guardian`, web phát hiện khoá đổi, tự
  huỷ subscription cũ (`web-portal/src/lib/push.ts`) và cần người thân bật lại thông báo / **ghép đôi lại** (iPhone: vẫn cần "Thêm vào MH chính",
  EC-UX05). Trước khi ghép đôi lại, cảnh báo rơi về SMS nếu đã cấu hình. Triển khai ngoài giờ cao điểm; thông báo cho người thân đang dùng Khiên 24h.
- Đối chiếu sau xoay: bundle JS production phải chứa public key MỚI; backend `push_not_configured` không xuất hiện trong log.

## Chạy test cấu hình
`infra/tests` không nằm trong `testpaths` của backend: `cd backend && uv run pytest -c pyproject.toml ../infra/tests -q`
(hoặc `uv run --project backend pytest infra/tests`). Mẫu bước CI: `infra/ci/infra-tests.yml.sample`.

## Việc người vận hành phải làm thủ công
1. Tạo secret thật (Secret Manager / `infra/prod.env`), không commit.
2. Trỏ DNS domain, cấu hình `PUBLIC_DOMAIN`, `CORS_ORIGINS` (canonical, không `www`).
3. Đăng ký Cloudflare Turnstile (nếu dùng) và nạp khóa theo cấu hình đã duyệt.
4. Build `docker buildx build --platform linux/amd64`, push image, `gcloud run services replace ...`.
5. Chạy `gitleaks detect --config .gitleaks.toml` trước khi nén `.zip`; chạy k6 trên staging.
6. DB serverless (Neon/Supabase): dùng gói không ngủ đông + giữ `keepwarm` 180s (EC-OPS11).
