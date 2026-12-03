/**
 * EC-CONTRACT-SYNC: public/openapi.yaml (nguồn của trang /developers) phải giống hệt contracts/openapi.yaml.
 * EC-CONTRACT-SYNC-DOCKER: script sync không làm hỏng build ngoài monorepo (thiếu ../contracts),
 * kể cả khi thư mục web không tên `web-portal` (Docker: /app).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

const script = path.resolve(__dirname, "../../scripts/sync-openapi.mjs");
const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function runIn(webRoot: string) {
  return spawnSync(process.execPath, [script], {
    env: { ...process.env, SYNC_OPENAPI_WEB_ROOT: webRoot },
    encoding: "utf8",
  });
}

/** Tạo `<tmp>/<webName>/public[/openapi.yaml]` và (tùy chọn) `<tmp>/contracts/openapi.yaml`. */
function layout(webName: string, withPublic: boolean, withContracts = false) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sync-openapi-"));
  dirs.push(tmp);
  const web = path.join(tmp, webName);
  fs.mkdirSync(path.join(web, "public"), { recursive: true });
  if (withPublic) fs.writeFileSync(path.join(web, "public/openapi.yaml"), "old");
  if (withContracts) {
    fs.mkdirSync(path.join(tmp, "contracts"));
    fs.writeFileSync(path.join(tmp, "contracts/openapi.yaml"), "new");
  }
  return web;
}

describe("contract-sync", () => {
  it("EC-CONTRACT-SYNC: public/openapi.yaml khớp contracts/openapi.yaml", () => {
    const contract = fs.readFileSync(path.resolve(__dirname, "../../../contracts/openapi.yaml"));
    const published = fs.readFileSync(path.resolve(__dirname, "../../public/openapi.yaml"));
    expect(
      contract.equals(published),
      "public/openapi.yaml lệch contracts/openapi.yaml. Chạy: npm run sync:openapi",
    ).toBe(true);
  });

  it("EC-CONTRACT-SYNC-DOCKER: thư mục web tên `app`, thiếu ../contracts → exit 0 + cảnh báo, giữ file", () => {
    const web = layout("app", true);
    const r = runIn(web);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("không thấy contracts/");
    expect(fs.readFileSync(path.join(web, "public/openapi.yaml"), "utf8")).toBe("old");
  });

  it("EC-CONTRACT-SYNC-DOCKER: thiếu cả hai → exit ≠ 0", () => {
    expect(runIn(layout("app", false)).status).not.toBe(0);
  });

  it("EC-CONTRACT-SYNC-DOCKER: có ../contracts → ghi đè public/openapi.yaml", () => {
    const web = layout("web-portal", true, true);
    expect(runIn(web).status).toBe(0);
    expect(fs.readFileSync(path.join(web, "public/openapi.yaml"), "utf8")).toBe("new");
  });
});
