// Copy byte-for-byte contracts/openapi.yaml -> public/openapi.yaml (nguồn của trang /developers).
import { copyFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, "../../contracts/openapi.yaml");
const dst = resolve(here, "../public/openapi.yaml");
copyFileSync(src, dst);
console.log(`sync:openapi ${src} -> ${dst}`);
