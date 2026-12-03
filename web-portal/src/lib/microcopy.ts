/**
 * Từ điển Microcopy Tiếng Việt đời thường cho B2C (File 5 v4.0 §3.2)
 * — Không đưa thuật ngữ kỹ thuật (SSE, APR_VN_365, XIRR, TLV, HSM) lên giao diện người đi vay.
 * — Danh bạ 18 ngân hàng NAPAS đồng bộ 1:1 với backend/app/triage/hotlines.py.
 */
import type { OntologyAxis, ScamChannel, VerdictCode } from "./sse-types";

export type TrafficTone = "red" | "orange" | "amber" | "green";
export type VerdictNextActionKind =
  | "stop_and_triage"
  | "call_official_hotline"
  | "fill_missing_fields"
  | "arm_shield";

export interface VerdictPresentation {
  tone: TrafficTone;
  badgeLabel: string;
  plainTitle: string;
  plainAdvice: string;
  primaryActionLabel: string;
  primaryActionKind: VerdictNextActionKind;
  shouldAutoExpandEditStrip: boolean;
}

export const VERDICT_COPY: Record<VerdictCode, VerdictPresentation> = {
  V_RED_ADVANCE_FEE: {
    tone: "red",
    badgeLabel: "Nguy hiểm — lừa đảo phí trước",
    plainTitle: "Tuyệt đối không chuyển 1 đồng nào!",
    plainAdvice:
      "Ngân hàng và công ty tài chính hợp pháp không bao giờ yêu cầu bạn chuyển tiền đặt cọc, phí bảo hiểm hay phí mở khóa trước khi giải ngân.",
    primaryActionLabel: "Tôi đã lỡ chuyển tiền → Mở cấp cứu 60 phút",
    primaryActionKind: "stop_and_triage",
    shouldAutoExpandEditStrip: false,
  },
  V_RED_BRAND_SPOOF: {
    tone: "red",
    badgeLabel: "Nguy hiểm — mạo danh thương hiệu",
    plainTitle: "Dấu hiệu giả mạo công ty tài chính uy tín!",
    plainAdvice:
      "Hãy dừng ngay trao đổi trên Zalo/ứng dụng lạ và tự gọi lại tổng đài chính thức của tổ chức tài chính để kiểm chứng.",
    primaryActionLabel: "Gọi tổng đài chính thức để kiểm chứng ngay",
    primaryActionKind: "call_official_hotline",
    shouldAutoExpandEditStrip: false,
  },
  V_RED_BNPL_OR_STRAW_SCAM: {
    tone: "red",
    badgeLabel: "Nguy hiểm — bẫy đổi tiền / vay hộ",
    plainTitle: "Cảnh báo bẫy rút tiền ví trả sau hoặc đứng tên vay hộ!",
    plainAdvice:
      "Bạn sẽ phải gánh toàn bộ nợ và phí phạt cắt cổ trong khi tiền thật chảy vào túi người khác. Dừng giao dịch ngay lập tức.",
    primaryActionLabel: "Đã lỡ giao dịch? Mở cấp cứu 60 phút",
    primaryActionKind: "stop_and_triage",
    shouldAutoExpandEditStrip: false,
  },
  V_RED_CRIMINAL_USURY: {
    tone: "red",
    badgeLabel: "Nguy hiểm — lãi suất cắt cổ",
    plainTitle: "Chi phí vay vượt xa mức luật cho phép!",
    plainAdvice:
      "Mức lãi thực tế vượt quá 100%/năm (gấp 5 lần trần luật dân sự 20%/năm). Tuyệt đối không vay, vì chỉ sau vài tuần tiền lãi sẽ phình gấp nhiều lần gốc.",
    primaryActionLabel: "Đã lỡ chuyển tiền? Mở cấp cứu 60 phút",
    primaryActionKind: "stop_and_triage",
    shouldAutoExpandEditStrip: false,
  },
  V_ORANGE_CIVIL_CAP_EXCEEDED: {
    tone: "orange",
    badgeLabel: "Cảnh báo — vượt trần lãi dân sự",
    plainTitle: "Lãi thực tế cao hơn trần 20%/năm của Bộ luật Dân sự",
    plainAdvice:
      "Khoản vay ngoài hệ thống ngân hàng có mức lãi vượt 20%/năm sẽ không được pháp luật bảo vệ phần lãi vượt trần. Hãy cân nhắc kỹ trước khi đồng ý.",
    primaryActionLabel: "Nếu vẫn vay, bật Khiên 24h ngay",
    primaryActionKind: "arm_shield",
    shouldAutoExpandEditStrip: false,
  },
  V_ORANGE_PAWN_HIGH_FEE: {
    tone: "orange",
    badgeLabel: "Cảnh báo — phí cầm cố rất cao",
    plainTitle: "Tổng tiền lãi và các khoản phí quản lý/bảo quản rất cao",
    plainAdvice:
      "Hãy kiểm tra kỹ phụ phí thẩm định, phí giữ tài sản và điều khoản phạt trễ hạn trước khi ký nhận tiền.",
    primaryActionLabel: "Nếu vẫn vay, bật Khiên 24h ngay",
    primaryActionKind: "arm_shield",
    shouldAutoExpandEditStrip: false,
  },
  V_YELLOW_HIGH_COST_LICENSED: {
    tone: "amber",
    badgeLabel: "Lưu ý — chi phí vay khá cao",
    plainTitle: "Đơn vị có giấy phép nhưng tổng chi phí vay cao",
    plainAdvice:
      "Hỏi rõ nhân viên xem có bị cộng kèm bảo hiểm khoản vay tự nguyện hay không (bạn có quyền từ chối mua bảo hiểm kèm theo).",
    primaryActionLabel: "Nếu vẫn vay, bật Khiên 24h ngay",
    primaryActionKind: "arm_shield",
    shouldAutoExpandEditStrip: false,
  },
  V_AMBER_INCOMPLETE_DOC: {
    tone: "amber",
    badgeLabel: "Chưa đủ thông tin — cần bổ sung",
    plainTitle: "Ảnh bị thiếu số tiền trả hoặc số ngày vay",
    plainAdvice:
      "Hãy chụp thêm trang ghi số tháng/số tiền phải trả, hoặc tự gõ 3 con số bên dưới để trợ lý tính ra lãi thật ngay trong 1 giây.",
    primaryActionLabel: "Điền nhanh 3 con số để tính ngay",
    primaryActionKind: "fill_missing_fields",
    shouldAutoExpandEditStrip: true,
  },
  V_GREEN_TRANSPARENT: {
    tone: "green",
    badgeLabel: "Minh bạch — trong ngưỡng an toàn",
    plainTitle: "Các con số rõ ràng, chi phí vay trong mức hợp lý",
    plainAdvice:
      "Vẫn nên kiểm tra kỹ mục bảo hiểm khoản vay tự nguyện trước khi ký, và bật Khiên 24h để tránh kẻ xấu mạo danh gọi điện sau khi bạn nhận tiền.",
    primaryActionLabel: "Bật Khiên 24h bảo vệ sau khi nhận tiền",
    primaryActionKind: "arm_shield",
    shouldAutoExpandEditStrip: false,
  },
};

export const SCAN_PHASE_STEPS = [
  { key: "sanitized", label: "Làm rõ ảnh & ẩn thông tin nhạy cảm" },
  { key: "vietqr", label: "Kiểm tra mã QR chuyển tiền" },
  { key: "fields", label: "Đọc số tiền & các khoản phí ẩn" },
  { key: "verdict", label: "Tính lãi thực tế theo luật Việt Nam" },
  { key: "explained", label: "Soạn lời giải thích & giọng đọc" },
] as const;

export const ONTOLOGY_AXIS_PLAIN_VI: Record<OntologyAxis, string> = {
  C1: "Dụ chuyển tiền để 'hủy khoản vay' hoặc 'hoàn tiền giải ngân nhầm'",
  C2: "Báo tài khoản/hồ sơ bị 'đóng băng', ép chuyển tiền để 'mở khóa lỗi'",
  C3: "Yêu cầu chuyển tiền để 'chứng minh năng lực tài chính / nâng điểm tín dụng'",
  C4: "Dẫn chuyển tiền sang số tài khoản cá nhân / tài khoản 'tạm giữ'",
  C5: "Thúc giục dọa nạt gấp gáp để bạn không kịp hỏi người thân",
  C6: "Đòi đóng 'thuế / phí giải ngân' trước khi được rút tiền",
  C7: "Có dấu hiệu đang nghe cuộc gọi mớm lời hoặc bị xem màn hình từ xa",
  C8: "Dụ rút tiền mặt từ Ví trả sau / mua hàng trả góp hộ rồi giao lại",
  C9: "Dụ đứng tên vay hộ rồi chuyển tiền giải ngân cho người khác",
  C10: "Mạo danh Công an / Tòa án yêu cầu chuyển tiền vào 'tài khoản an toàn'",
};

export const SCAM_CHANNEL_LABELS: Record<ScamChannel, string> = {
  ZALO_OR_OTT: "Nhắn tin / gọi qua Zalo, Telegram, Messenger",
  PHONE_CALL: "Cuộc gọi điện thoại trực tiếp",
  FAKE_LOAN_APP: "Ứng dụng vay cài trên điện thoại",
  SOCIAL_MEDIA: "Quảng cáo Facebook / TikTok",
  SMS: "Tin nhắn SMS có đường link lạ",
  OTHER: "Kênh khác",
};

export const DAILY_WAGE_PRESETS = [
  { value: 250_000, label: "250 nghìn / ngày" },
  { value: 350_000, label: "350 nghìn / ngày" },
  { value: 500_000, label: "500 nghìn / ngày" },
] as const;

export interface VerifiedBankOption {
  bin: string;
  shortName: string;
  hotline: string;
}

/** Khớp 100% với DEFAULT_VERIFIED_BANK_HOTLINES trong backend/app/triage/hotlines.py */
export const VERIFIED_NAPAS_BANKS: readonly VerifiedBankOption[] = [
  { bin: "970436", shortName: "Vietcombank", hotline: "1900 54 54 13" },
  { bin: "970415", shortName: "VietinBank", hotline: "1900 55 88 68" },
  { bin: "970418", shortName: "BIDV", hotline: "1900 92 47" },
  { bin: "970405", shortName: "Agribank", hotline: "1900 55 88 18" },
  { bin: "970407", shortName: "Techcombank", hotline: "1800 588 822" },
  { bin: "970422", shortName: "MB Bank", hotline: "1900 54 54 26" },
  { bin: "970416", shortName: "ACB", hotline: "1900 54 54 86" },
  { bin: "970432", shortName: "VPBank", hotline: "1900 54 54 15" },
  { bin: "970403", shortName: "Sacombank", hotline: "1900 55 55 88" },
  { bin: "970423", shortName: "TPBank", hotline: "1900 58 58 85" },
  { bin: "970437", shortName: "HDBank", hotline: "1900 6060" },
  { bin: "970441", shortName: "VIB", hotline: "1800 8180" },
  { bin: "970443", shortName: "SHB", hotline: "1800 588 856" },
  { bin: "970448", shortName: "OCB", hotline: "1800 6678" },
  { bin: "970426", shortName: "MSB", hotline: "1900 6083" },
  { bin: "970440", shortName: "SeABank", hotline: "1900 555 587" },
  { bin: "970449", shortName: "LPBank", hotline: "1800 577 758" },
  { bin: "970431", shortName: "Eximbank", hotline: "1800 1199" },
] as const;

export interface SandboxSampleItem {
  id: string;
  benchmarkId: string;
  title: string;
  subtitle: string;
  fileUrl: string;
  tone: TrafficTone;
}

/** 4 ảnh mẫu xuất trực tiếp từ benchmark-dataset/data/images/contract/ */
export const SANDBOX_CONTRACT_SAMPLES: readonly SandboxSampleItem[] = [
  {
    id: "CT-031",
    benchmarkId: "CT-031",
    title: "Giả mạo đòi phí ứng trước + mã VietQR",
    subtitle: "Mẫu benchmark CT-031 (FakeFinCo-1) — kịch bản thu phí trước",
    fileUrl: "/sandbox-samples/sample-advance-fee-spoof.webp",
    tone: "red",
  },
  {
    id: "CT-021",
    benchmarkId: "CT-021",
    title: "App tín dụng đen lãi cắt cổ (~333%/năm)",
    subtitle: "Mẫu benchmark CT-021 (TiaChopTest-1) — lãi vượt xa trần luật",
    fileUrl: "/sandbox-samples/sample-usury-black-credit.webp",
    tone: "red",
  },
  {
    id: "CT-061",
    benchmarkId: "CT-061",
    title: "Bẫy rút tiền Ví trả sau (BNPL Cash-out)",
    subtitle: "Mẫu benchmark CT-061 (BNPLShop-1) — cắt phế cao",
    fileUrl: "/sandbox-samples/sample-bnpl-cashout.webp",
    tone: "red",
  },
  {
    id: "CT-001",
    benchmarkId: "CT-001",
    title: "Hợp đồng ngân hàng minh bạch (~11%/năm)",
    subtitle: "Mẫu benchmark CT-001 (DemoBank-1) — an toàn, rõ ràng",
    fileUrl: "/sandbox-samples/sample-legit-transparent.webp",
    tone: "green",
  },
] as const;

export interface ShieldChoiceItem {
  choice_id: "ch_reversal" | "ch_verify" | "ch_personal";
  label_vi: string;
  hint_vi: string;
}

/** Khớp 1:1 với backend/ai_pipeline/ontology/challenge.py */
const SHIELD_CHOICES: readonly ShieldChoiceItem[] = [
  {
    choice_id: "ch_reversal",
    label_vi: "Hoàn trả / Hủy khoản vay vừa nhận theo hướng dẫn của nhân viên",
    hint_vi: "Nhân viên gọi bảo giải ngân nhầm hoặc cần chuyển lại để hủy",
  },
  {
    choice_id: "ch_verify",
    label_vi: "Xác minh tài khoản / Mở khóa lỗi hồ sơ để nhận lại tiền",
    hint_vi: "Bị báo sai số tài khoản, đóng băng hồ sơ hoặc cần nâng điểm",
  },
  {
    choice_id: "ch_personal",
    label_vi: "Mua sắm / Trả tiền sinh hoạt cá nhân (không liên quan khoản vay)",
    hint_vi: "Chuyển tiền cho người nhà, tiền trọ, tiền điện nước bình thường",
  },
];

/** Trộn thứ tự 3 nút tất định theo sessionId để chống kẻ gian đọc vẹt vị trí nút (File 3 §3.2) */
export function buildShuffledShieldChoices(sessionId: string): ShieldChoiceItem[] {
  const items = [...SHIELD_CHOICES];
  let seed = 2166136261;
  for (let i = 0; i < sessionId.length; i += 1) {
    seed ^= sessionId.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  for (let i = items.length - 1; i > 0; i -= 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

/**
 * 429 khi đăng ký thiết bị (POST /api/v1/devices/register): backend giới hạn số thiết bị MỚI
 * theo mạng (IP) mỗi giờ — nhiều máy chung Wi-Fi/4G (CGNAT) có thể chạm hạn mức dù người dùng
 * không làm gì sai. Nói đúng sự thật, trung tính, chỉ cách làm tiếp (B14) — KHÔNG "thao tác quá nhanh".
 */
export function deviceRegistrationRateLimitedMessage(retryAfterSeconds?: number | null): string {
  const base = "Mạng bạn đang dùng có nhiều thiết bị mới đăng ký cùng lúc nên hệ thống tạm giới hạn.";
  const howToContinue =
    "Bạn vẫn có thể làm tiếp ngay bằng cách đổi sang mạng khác (ví dụ tắt Wi-Fi, dùng 4G), dữ liệu của bạn vẫn còn nguyên.";
  if (retryAfterSeconds == null || !Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0) {
    return `${base} ${howToContinue} Hoặc thử lại sau ít phút.`;
  }
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const wait = minutes >= 60 ? `khoảng ${Math.ceil(minutes / 60)} giờ` : `khoảng ${minutes} phút`;
  return `${base} ${howToContinue} Hoặc thử lại sau ${wait}.`;
}

export function friendlyErrorMessage(code?: string, serverMessage?: string): string {
  if (serverMessage && serverMessage.trim().length > 0) return serverMessage;
  switch (code) {
    case "RATE_LIMITED":
      return "Bạn thao tác hơi nhanh. Vui lòng đợi vài giây rồi thử lại nhé.";
    case "PAYLOAD_TOO_LARGE":
      return "Ảnh dung lượng quá lớn. Hãy chọn ảnh rõ gọn hơn (tối đa 4 ảnh).";
    case "UNSUPPORTED_MEDIA_TYPE":
      return "Định dạng tệp chưa hỗ trợ. Hãy chọn ảnh chụp màn hình (JPG/PNG/WebP/HEIC).";
    case "PAIRING_CODE_INVALID":
      return "Mã 6 ký tự chưa đúng hoặc đã hết hạn 10 phút. Nhờ người thân tạo mã mới nhé.";
    case "PAIRING_LOCKED":
      return "Mã ghép đôi đã bị khóa do nhập sai quá số lần quy định. Hãy tạo mã mới trên máy người vay.";
    case "SERVICE_DEGRADED":
    case "UPSTREAM_TIMEOUT":
      return "Kết nối đang bận, dữ liệu của bạn vẫn còn nguyên. Hãy thử lại sau giây lát nhé.";
    default:
      return "Kết nối tạm gián đoạn, dữ liệu của bạn vẫn còn nguyên. Hãy thử lại sau giây lát nhé.";
  }
}
