import { describe, expect, it } from "vitest";
import {
  cleanPairingCode,
  isValidPairingCode,
  PAIRING_CODE_PATTERN,
} from "@/lib/pairing-code";

describe("cleanPairingCode (khớp contracts/openapi.yaml ^[A-HJ-NP-Z2-9]{6}$)", () => {
  it("chuyển chữ hoa và bỏ I/O/0/1 dễ nhầm trước khi cắt 6 ký tự", () => {
    expect(cleanPairingCode("k7m0i9p2")).toBe("K7M9P2");
  });

  it("bỏ khoảng trắng, gạch nối và ký tự lạ khi dán mã", () => {
    expect(cleanPairingCode(" abc-def ")).toBe("ABCDEF");
    expect(cleanPairingCode("o1O1lL")).toBe("LL");
  });

  it("tôn trọng maxLength tùy chỉnh", () => {
    expect(cleanPairingCode("ABCDEFGH", 4)).toBe("ABCD");
  });

  it("mọi mã đã làm sạch đủ 6 ký tự đều qua được pattern của hợp đồng", () => {
    const cleaned = cleanPairingCode("zz22-yy33-xx");
    expect(cleaned).toBe("ZZ22YY");
    expect(PAIRING_CODE_PATTERN.test(cleaned)).toBe(true);
  });

  it("isValidPairingCode từ chối mã thiếu ký tự hoặc chứa I/O/0/1", () => {
    expect(isValidPairingCode("K7M9P2")).toBe(true);
    expect(isValidPairingCode("K7M9P")).toBe(false);
    expect(isValidPairingCode("K7M0I9")).toBe(false);
    expect(isValidPairingCode("k7m9p2")).toBe(false);
  });
});
