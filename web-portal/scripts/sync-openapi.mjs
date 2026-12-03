// Copy byte-for-byte contracts/openapi.yaml -> public/openapi.yaml (nguồn của trang /developers).
// SYNC_OPENAPI_ROOT (tùy chọn, dùng cho test) = gốc monorepo chứa contracts/ và web-portal/.
// Build ngoài monorepo (Docker context ./web-portal) không có contracts/: giữ bản public đã commit.
import { copyFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.env.SYNC_OPENAPI_ROOT ? resolve(process.env.SYNC_OPENAPI_ROOT) : resolve(here, "../..");
const src = resolve(root, "contracts/openapi.yaml");
const dst = resolve(root, "web-portal/public/openapi.yaml");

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
