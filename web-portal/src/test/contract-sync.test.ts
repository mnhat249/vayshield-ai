/**
 * EC-CONTRACT-SYNC: public/openapi.yaml (nguồn của trang /developers) phải giống hệt contracts/openapi.yaml.
 */
import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("contract-sync", () => {
  it("EC-CONTRACT-SYNC: public/openapi.yaml khớp contracts/openapi.yaml", () => {
    const contract = fs.readFileSync(path.resolve(__dirname, "../../../contracts/openapi.yaml"));
    const published = fs.readFileSync(path.resolve(__dirname, "../../public/openapi.yaml"));
    expect(
      contract.equals(published),
      "public/openapi.yaml lệch contracts/openapi.yaml. Chạy: npm run sync:openapi",
    ).toBe(true);
  });
});
