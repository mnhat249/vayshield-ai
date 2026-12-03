import { describe, expect, it } from "vitest";
import { BORROWER_EMBED_SRC, resolveHomeRedirect } from "../home-redirect";
import { ROLE_LINKS } from "../role-links";

const p = (q: string) => new URLSearchParams(q);

describe("resolveHomeRedirect", () => {
  it("EC-UX19: /?sandbox=1 thường vẫn chuyển sang /demo", () => {
    expect(resolveHomeRedirect(p("sandbox=1"))).toBe("/demo");
  });
  it("EC-UX19: iframe người vay của sandbox-split KHÔNG bị chuyển sang /demo", () => {
    const query = BORROWER_EMBED_SRC.split("?")[1];
    expect(resolveHomeRedirect(p(query))).toBeNull();
  });
  it("link giám khảo /?vip=<mã> → /demo (mã được cất + xoá khỏi URL ở trang chủ)", () => {
    expect(resolveHomeRedirect(p("vip=abc"))).toBe("/demo");
    expect(resolveHomeRedirect(p("vip="))).toBeNull();
  });
  it("giữ tương thích ?tab=shield", () => {
    expect(resolveHomeRedirect(p("tab=shield"))).toBe("/shield");
  });
  it("trang chủ trơn không chuyển hướng", () => {
    expect(resolveHomeRedirect(p(""))).toBeNull();
  });
});

describe("ROLE_LINKS", () => {
  it("menu Dành cho tổ chức có /workspace và /developers", () => {
    const hrefs = ROLE_LINKS.map((l) => l.href);
    expect(hrefs).toContain("/workspace");
    expect(hrefs).toContain("/developers");
  });
});
