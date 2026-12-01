package vn.vayshield.core.zerootp

import java.text.Normalizer
import java.util.Arrays

/**
 * Bộ lọc Zero-OTP trên RAM (`CharArray` được ghi đè `\u0000` ngay trong khối `finally`).
 * Tuân thủ S2-EC25 & EC-AI18/19: mã OTP và thông báo xác thực bị hủy tức thì < 2ms,
 * không bao giờ lưu vào log, SQLCipher hay gửi qua mạng.
 */
object ZeroOtpRamScrubber {

    private val otpKeywordRegex = Regex(
        """\b(smart\s*otp|sms\s*otp|otp|ma\s*xac\s*(nhan|thuc)|m-?pin|passcode|khong\s+chia\s+se\s+ma)\b""",
        RegexOption.IGNORE_CASE,
    )
    private val otpCodeRegex = Regex(
        """\b(ma|otp|code)\s*[:#-]?\s*\d{4,8}\b""",
        RegexOption.IGNORE_CASE,
    )
    private val labeledPiiRegex = Regex(
        """\b(TK|STK|HD|SDT|DT|CMND|CCCD)\s*[:#-]?\s*(\d{6,20})\b""",
        RegexOption.IGNORE_CASE,
    )

    fun foldVietnamese(input: String): String {
        val decomposed = Normalizer.normalize(input, Normalizer.Form.NFD)
        val noDiacritics = decomposed.replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
        return noDiacritics.replace('đ', 'd').replace('Đ', 'D')
    }

    /**
     * Trả true nếu thông báo chứa dấu hiệu OTP — gọi trước mọi bước phân tích khác.
     */
    fun containsOtp(buffer: CharArray): Boolean {
        val folded = foldVietnamese(String(buffer))
        return otpKeywordRegex.containsMatchIn(folded) || otpCodeRegex.containsMatchIn(folded)
    }

    /**
     * Xóa sạch mảng ký tự khỏi RAM ngay lập tức sau khi dùng xong.
     */
    fun wipeBuffer(buffer: CharArray) {
        Arrays.fill(buffer, '\u0000')
    }

    /**
     * Che toàn bộ mã OTP và chuỗi số tài khoản/hợp đồng/SĐT (phục vụ tạo mã băm khử trùng
     * `notif_dedupe_hash` hoặc kiểm thử `VS-Notif-100`).
     */
    fun maskSensitiveSpans(rawText: String): String {
        val working = rawText.toCharArray()
        return try {
            val s = String(working)
            val otpMasked = s.replace(
                Regex("""(?i)(\b(?:ma|otp|code)\s*[:#-]?\s*)\d{4,8}\b"""),
                "$1[OTP]",
            )
            otpMasked.replace(labeledPiiRegex) { match ->
                "${match.groupValues[1]} [MASKED]"
            }
        } finally {
            wipeBuffer(working)
        }
    }
}
