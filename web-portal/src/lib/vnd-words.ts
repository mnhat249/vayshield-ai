/**
 * Chuyển đổi số tiền VND sang định dạng hiển thị và đọc thành chữ tiếng Việt tức thì
 * (File 5 v4.0 — EC-UX26: chống gõ nhầm số 0 tiền tệ).
 */

const DIGITS = [
  "không",
  "một",
  "hai",
  "ba",
  "bốn",
  "năm",
  "sáu",
  "bảy",
  "tám",
  "chín",
] as const;

const SCALES = ["", "nghìn", "triệu", "tỷ"] as const;

function readThreeDigits(num: number, fullHundreds: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const ones = num % 10;
  const parts: string[] = [];

  if (hundreds > 0 || fullHundreds) {
    parts.push(`${DIGITS[hundreds]} trăm`);
  }

  if (tens > 1) {
    parts.push(`${DIGITS[tens]} mươi`);
    if (ones === 1) {
      parts.push("mốt");
    } else if (ones === 4) {
      parts.push("tư");
    } else if (ones === 5) {
      parts.push("lăm");
    } else if (ones > 0) {
      parts.push(DIGITS[ones]);
    }
  } else if (tens === 1) {
    parts.push("mười");
    if (ones === 5) {
      parts.push("lăm");
    } else if (ones > 0) {
      parts.push(DIGITS[ones]);
    }
  } else if (ones > 0) {
    if (hundreds > 0 || fullHundreds) {
      parts.push("lẻ");
    }
    parts.push(DIGITS[ones]);
  }

  return parts.join(" ");
}

export function vndToVietnameseWords(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return "";
  const n = Math.floor(amount);
  if (n === 0) return "Không đồng";
  if (n > 1_000_000_000_000) return "Hơn một nghìn tỷ đồng";

  const groups: number[] = [];
  let remaining = n;
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const g = groups[i];
    if (g === 0) continue;
    const isHighest = i === groups.length - 1;
    const chunk = readThreeDigits(g, !isHighest);
    const scale = SCALES[i] ?? "";
    parts.push(scale ? `${chunk} ${scale}` : chunk);
  }

  const sentence = `${parts.join(" ")} đồng`.trim();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

export function formatVnd(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return "—";
  return `${new Intl.NumberFormat("vi-VN").format(Math.round(amount))} ₫`;
}

export function formatDaysToVietnamese(days: number | null | undefined): string {
  if (days == null || !Number.isFinite(days) || days <= 0) return "Chưa rõ kỳ hạn";
  if (days === 7) return "7 ngày (1 tuần)";
  if (days === 14) return "14 ngày (2 tuần)";
  if (days % 30 === 0 && days <= 360) {
    return `${days} ngày (${days / 30} tháng)`;
  }
  if (days === 365) return "365 ngày (1 năm)";
  return `${days} ngày`;
}
