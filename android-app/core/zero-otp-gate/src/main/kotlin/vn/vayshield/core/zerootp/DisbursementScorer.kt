package vn.vayshield.core.zerootp

import java.security.MessageDigest

/**
 * Bộ phân loại thông báo giải ngân cục bộ (Offline Zero-OTP Gate — Trạm 3A).
 * Mục tiêu: 0% lộ OTP, phân biệt giải ngân vay vs. lương/chuyển khoản cá nhân/hoàn tiền/trừ tiền
 * với F1 >= 0.94 trên bộ chuẩn `VS-Notif-100`.
 */
object DisbursementScorer {

    enum class GateDecision {
        DROPPED_OTP,
        DROPPED_NON_CREDIT,
        IGNORED_ROUTINE_INFLOW,
        DISBURSEMENT_DETECTED,
    }

    enum class AmountBucketTier {
        TIER_UNDER_3M,
        TIER_3M_10M,
        TIER_10M_30M,
        TIER_30M_100M,
        TIER_OVER_100M,
    }

    data class GateOutcome(
        val decision: GateDecision,
        val confidence: Double,
        val amountBucketTier: AmountBucketTier?,
        val notifDedupeHash: String?,
    )

    private val creditAmountRegex = Regex(
        """(?:\+|\b(?:tang|cong|nhan)\s+)\s*([\d.,]+)\s*(VND|VNĐ|Đ|D)\b""",
        RegexOption.IGNORE_CASE,
    )
    private val debitAmountRegex = Regex(
        """(?:-|\b(?:giam|tru)\s+)\s*([\d.,]+)\s*(VND|VNĐ|Đ|D)\b""",
        RegexOption.IGNORE_CASE,
    )

    private val disbursementKeywords = listOf(
        "giai ngan",
        "khoan vay",
        "cty tc",
        "cong ty tai chinh",
        "finco",
        "credit",
        "vay tieu dung",
        "vay tin chap",
        "hd vay",
        "disbursement",
        "giai ngan hd",
    )

    private val routineExclusionKeywords = listOf(
        "tra luong",
        "tien luong",
        "luong thang",
        "salary",
        "hoan tien",
        "refund",
        "thanh toan",
    )

    /**
     * Đánh giá một thông báo ngân hàng trong bộ nhớ đệm `CharArray` và xóa sạch đệm ngay khi xong.
     */
    fun evaluateNotification(rawChars: CharArray): GateOutcome {
        return try {
            // 1) Cổng Zero-OTP chạy ĐẦU TIÊN: thấy dấu hiệu OTP -> hủy tức thì, trả null hash!
            if (ZeroOtpRamScrubber.containsOtp(rawChars)) {
                return GateOutcome(
                    decision = GateDecision.DROPPED_OTP,
                    confidence = 1.0,
                    amountBucketTier = null,
                    notifDedupeHash = null,
                )
            }

            val raw = String(rawChars)
            val folded = ZeroOtpRamScrubber.foldVietnamese(raw).lowercase()

            // 2) Chỉ giữ thông báo ghi có (+); bỏ qua ngay mọi giao dịch trừ tiền (-)
            val creditMatch = creditAmountRegex.find(folded)
            if (creditMatch == null || debitAmountRegex.containsMatchIn(folded)) {
                return GateOutcome(
                    decision = GateDecision.DROPPED_NON_CREDIT,
                    confidence = 0.0,
                    amountBucketTier = null,
                    notifDedupeHash = null,
                )
            }

            // 3) Loại trừ lương, hoàn tiền giao dịch lỗi, thanh toán
            if (routineExclusionKeywords.any { folded.contains(it) }) {
                return GateOutcome(
                    decision = GateDecision.IGNORED_ROUTINE_INFLOW,
                    confidence = 0.05,
                    amountBucketTier = null,
                    notifDedupeHash = null,
                )
            }

            // 4) Chấm điểm tín hiệu giải ngân tổ chức tài chính
            val hits = disbursementKeywords.count { folded.contains(it) }
            if (hits == 0) {
                return GateOutcome(
                    decision = GateDecision.IGNORED_ROUTINE_INFLOW,
                    confidence = 0.15,
                    amountBucketTier = null,
                    notifDedupeHash = null,
                )
            }

            val amountVnd = parseVndDigits(creditMatch.groupValues[1])
            val bucket = classifyBucket(amountVnd)
            val maskedForHash = ZeroOtpRamScrubber.maskSensitiveSpans(raw)
            val dedupeHash = sha256Hex(maskedForHash)
            val confidence = (0.75 + 0.10 * hits).coerceAtMost(0.99)

            GateOutcome(
                decision = GateDecision.DISBURSEMENT_DETECTED,
                confidence = confidence,
                amountBucketTier = bucket,
                notifDedupeHash = dedupeHash,
            )
        } finally {
            ZeroOtpRamScrubber.wipeBuffer(rawChars)
        }
    }

    fun evaluateNotification(rawText: String): GateOutcome =
        evaluateNotification(rawText.toCharArray())

    private fun parseVndDigits(rawNumber: String): Long {
        val digitsOnly = rawNumber.replace(Regex("[^0-9]"), "")
        return digitsOnly.toLongOrNull() ?: 0L
    }

    private fun classifyBucket(amountVnd: Long): AmountBucketTier = when {
        amountVnd < 3_000_000L -> AmountBucketTier.TIER_UNDER_3M
        amountVnd < 10_000_000L -> AmountBucketTier.TIER_3M_10M
        amountVnd < 30_000_000L -> AmountBucketTier.TIER_10M_30M
        amountVnd < 100_000_000L -> AmountBucketTier.TIER_30M_100M
        else -> AmountBucketTier.TIER_OVER_100M
    }

    private fun sha256Hex(text: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }
}
