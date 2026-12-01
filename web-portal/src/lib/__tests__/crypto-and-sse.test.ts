import { describe, expect, it } from "vitest";
import { consumeSseChunk } from "@/lib/api-client";
import {
  clearStoredDeviceIdentity,
  countLeadingZeroBits,
  getOrCreateDeviceKeyPair,
  saveRegisteredDeviceId,
  sha256Bytes,
  signDeviceRequestHeader,
  solveProofOfWork,
} from "@/lib/device-crypto";

describe("device-crypto (ECDSA P-256 + Hashcash PoW khớp backend device_auth.py)", () => {
  it("tạo khóa ECDSA P-256 và ký header X-VayShield-Device-Signature đúng định dạng", async () => {
    await clearStoredDeviceIdentity();
    const pair = await getOrCreateDeviceKeyPair();
    expect(pair.publicKeySpkiB64.length).toBeGreaterThan(80);

    const uuid = "01945000-1111-7222-8333-444455556666";
    const saved = await saveRegisteredDeviceId(uuid);
    const header = await signDeviceRequestHeader({
      identity: saved,
      method: "POST",
      pathAndQuery: "/api/v1/shield/arm",
      bodyBytes: new TextEncoder().encode('{"fiber_key":"default"}'),
      timestampSeconds: 1_760_000_000,
    });

    // Khớp chính xác _HEADER_RE trong backend/app/security/device_auth.py
    expect(header).toMatch(
      /^v1;device_id=[0-9a-fA-F-]{36};ts=\d{1,12};sig=[A-Za-z0-9_\-+/=]{16,200}$/
    );
    expect(header).toContain(`device_id=${uuid}`);
    expect(header).toContain("ts=1760000000");
  });

  it("giải Proof-of-Work với số bit 0 đầu hợp lệ", async () => {
    const spki = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEtest";
    const pow = await solveProofOfWork(spki, 8, 2000);
    expect(pow).not.toBeNull();
    const digest = await sha256Bytes(
      new TextEncoder().encode(`${spki}:${pow!.timestamp}:${pow!.nonce}`)
    );
    expect(countLeadingZeroBits(digest)).toBeGreaterThanOrEqual(8);
  });
});

describe("consumeSseChunk (hợp đồng SSE 5 pha + ping keepalive)", () => {
  it("tách đúng các khung SSE bị cắt nửa giữa chừng và CRLF", () => {
    const received: Array<{ event: string; data: string }> = [];
    const emit = (event: string, data: string) => received.push({ event, data });

    const chunk1 =
      'event: audit.sanitized\r\ndata: {"audit_id":"a1","image_count":1,"blur_ok":true,"elapsed_ms":42}\r\n\r\n' +
      'event: ping\ndata: {"elapsed_ms":2500}\n\n' +
      'event: audit.vietqr_decoded\ndata: {"fou';

    const rem1 = consumeSseChunk(chunk1, emit);
    expect(received).toHaveLength(2);
    expect(received[0].event).toBe("audit.sanitized");
    expect(received[1].event).toBe("ping");
    expect(rem1).toContain("audit.vietqr_decoded");

    const rem2 = consumeSseChunk(`${rem1}nd":false}\n\n`, emit);
    expect(rem2).toBe("");
    expect(received).toHaveLength(3);
    expect(received[2].event).toBe("audit.vietqr_decoded");
    expect(JSON.parse(received[2].data)).toEqual({ found: false });
  });
});
