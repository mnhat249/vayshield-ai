// Copy byte-for-byte ../contracts/openapi.yaml -> public/openapi.yaml (nguồn của trang /developers).
// Đường dẫn tính theo thư mục web của chính script (không giả định tên `web-portal`).
// SYNC_OPENAPI_WEB_ROOT (tùy chọn, dùng cho test) = thư mục web thay cho cha của scripts/.
// Build ngoài monorepo (Docker WORKDIR /app) không có ../contracts: giữ bản public đã commit.
import { copyFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = process.env.SYNC_OPENAPI_WEB_ROOT ? resolve(process.env.SYNC_OPENAPI_WEB_ROOT) : resolve(here, "..");
const src = resolve(webRoot, "../contracts/openapi.yaml");
const dst = resolve(webRoot, "public/openapi.yaml");

if (!existsSync(src)) {
  if (existsSync(dst)) {
    console.warn(
      "sync:openapi: không thấy contracts/ (build ngoài monorepo?), giữ bản public/openapi.yaml đã commit",
    );
    process.exit(0);
  }
  console.error("sync:openapi: thiếu cả contracts/openapi.yaml lẫn public/openapi.yaml");
  process.exit(1);
}
copyFileSync(src, dst);
console.log(`sync:openapi ${src} -> ${dst}`);
