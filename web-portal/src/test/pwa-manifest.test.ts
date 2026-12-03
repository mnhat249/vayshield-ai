/**
 * EC-UX05: PWA người thân (iOS "Thêm vào MH chính") phải mở /guardian, không phải trang chủ người vay.
 * X2: Dockerfile phải nhận build arg NEXT_PUBLIC_VAPID_PUBLIC_KEY trước `npm run build`.
 */
import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { metadata } from "@/app/guardian/layout";

const root = path.resolve(__dirname, "../..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

describe("EC-UX05 manifest PWA người thân", () => {
  const guardian = JSON.parse(read("public/guardian.webmanifest")) as Record<string, string>;

  it("guardian.webmanifest hợp lệ, start_url /guardian, standalone", () => {
    expect(guardian.start_url.startsWith("/guardian")).toBe(true);
    expect(guardian.display).toBe("standalone");
    expect(guardian.name).toBeTruthy();
    expect(guardian.short_name).toBeTruthy();
    expect(guardian.scope === "/" || guardian.scope.startsWith("/guardian")).toBe(true);
  });

  it("layout /guardian gắn đúng manifest riêng", () => {
    expect(metadata.manifest).toBe("/guardian.webmanifest");
  });

  it("manifest.json gốc của người vay không đổi (start_url /)", () => {
    const base = JSON.parse(read("public/manifest.json")) as Record<string, string>;
    expect(base.start_url).toBe("/");
    expect(read("src/app/layout.tsx")).toContain('manifest: "/manifest.json"');
  });
});

describe("X2 Dockerfile nhận khoá VAPID công khai lúc build", () => {
  it("ARG + ENV NEXT_PUBLIC_VAPID_PUBLIC_KEY đứng trước npm run build, mặc định rỗng", () => {
    const docker = read("Dockerfile");
    const arg = docker.indexOf("ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY=\n");
    const env = docker.indexOf("NEXT_PUBLIC_VAPID_PUBLIC_KEY=${NEXT_PUBLIC_VAPID_PUBLIC_KEY}");
    const build = docker.indexOf("RUN npm run build");
    expect(arg).toBeGreaterThan(-1);
    expect(env).toBeGreaterThan(arg);
    expect(build).toBeGreaterThan(env);
  });
});
