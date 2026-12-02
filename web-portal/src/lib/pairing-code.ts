/**
 * Mã ghép đôi Gia đình: 6 ký tự, bỏ I/O/0/1 dễ nhầm.
 * Phải khớp `contracts/openapi.yaml` (`pairing_code: ^[A-HJ-NP-Z2-9]{6}$`)
 * và `backend/app/core/schemas/family.py` (PAIRING_CODE_PATTERN).
 */
export const PAIRING_CODE_LENGTH = 6;

export const PAIRING_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

const NOT_IN_ALPHABET = /[^A-HJ-NP-Z2-9]/g;

/** Chuyển chữ hoa, bỏ mọi ký tự ngoài bảng chữ của mã, rồi cắt còn `maxLength`. */
export function cleanPairingCode(raw: string, maxLength: number = PAIRING_CODE_LENGTH): string {
  return raw.toUpperCase().replace(NOT_IN_ALPHABET, "").slice(0, maxLength);
}

export function isValidPairingCode(code: string): boolean {
  return PAIRING_CODE_PATTERN.test(code);
}
