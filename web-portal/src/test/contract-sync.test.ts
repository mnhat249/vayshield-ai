/**
 * EC-CONTRACT-SYNC: public/openapi.yaml (nguồn của trang /developers) phải giống hệt contracts/openapi.yaml.
 * EC-CONTRACT-SYNC-DOCKER: script sync không làm hỏng build ngoài monorepo (thiếu contracts/).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

const script = path.resolve(__dirname, "../../scripts/sync-openapi.mjs");

function runIn(root: string) {
  return spawnSync(process.execPath, [script], {
    env: { ...process.env, SYNC_OPENAPI_ROOT: root },
    encoding: "utf8",
  });
}

function tmpRoot(withPublic: boolean, withContracts = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sync-openapi-"));
  fs.mkdirSync(path.join(root, "web-portal/public"), { recursive: true });
  if (withPublic) fs.writeFileSync(path.join(root, "web-portal/public/openapi.yaml"), "old");
  if (withContracts) {
    fs.mkdirSync(path.join(root, "contracts"));
    fs.writeFileSync(path.join(root, "contracts/openapi.yaml"), "new");
  }
  return root;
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

  it("EC-CONTRACT-SYNC-DOCKER: thiếu contracts/ nhưng có public/openapi.yaml → exit 0 + cảnh báo, giữ file", () => {
    const root = tmpRoot(true);
    const r = runIn(root);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("không thấy contracts/");
    expect(fs.readFileSync(path.join(root, "web-portal/public/openapi.yaml"), "utf8")).toBe("old");
  });

  it("EC-CONTRACT-SYNC-DOCKER: thiếu cả hai → exit ≠ 0", () => {
    expect(runIn(tmpRoot(false)).status).not.toBe(0);
  });

  it("EC-CONTRACT-SYNC-DOCKER: có contracts/ → ghi đè public/openapi.yaml", () => {
    const root = tmpRoot(true, true);
    expect(runIn(root).status).toBe(0);
    expect(fs.readFileSync(path.join(root, "web-portal/public/openapi.yaml"), "utf8")).toBe("new");
  });
});
