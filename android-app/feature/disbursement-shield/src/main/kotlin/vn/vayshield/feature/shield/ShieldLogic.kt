package vn.vayshield.feature.shield

import vn.vayshield.core.hsm.HsmTransitionTable

/**
 * Các nguồn bật Khiên hợp lệ.
 * - [MANUAL] và [CONTRACT_AUDIT] (bật từ màn quét hợp đồng) được xử lý như nhau: bật/gia hạn thủ công.
 * - [DISBURSEMENT_NOTIFICATION]: phát hiện thông báo giải ngân thật.
 * - [RESTORE]: khôi phục sau reboot/cập nhật (cũng là cách xử lý intent null khi hệ thống khởi động lại service).
 */
object ShieldSource {
    const val MANUAL = "manual"
    const val CONTRACT_AUDIT = "contract_audit"
    const val DISBURSEMENT_NOTIFICATION = "disbursement_notification"
    const val RESTORE = "restore"
}

/**
 * Có cần nạp 1 bằng chứng DISBURSEMENT vào bộ chấm điểm không.
 * Thông báo giải ngân thật: luôn nạp. Bật thủ công/khôi phục: chỉ nạp khi CHƯA có bằng chứng còn hiệu lực
 * (để khiên vẫn chặn được); nếu đã có thì 'Gia hạn' chỉ kéo dài hạn.
 */
fun shouldAddDisbursementEvidence(source: String?, hasActiveDisbursementEvidence: Boolean): Boolean =
    if (source == ShieldSource.DISBURSEMENT_NOTIFICATION) true else !hasActiveDisbursementEvidence

/**
 * Hạn khiên (epoch ms) cần dùng, hoặc null = dừng service (không ghi hạn mới).
 * Chỉ nguồn MANUAL/CONTRACT_AUDIT/DISBURSEMENT_NOTIFICATION mới ghi hạn mới (now + [durationMs]).
 * Nguồn RESTORE, intent null hoặc nguồn lạ: giữ hạn đã lưu nếu còn hiệu lực, ngược lại null.
 */
fun resolveExpiry(
    source: String?,
    savedExpiresAt: Long?,
    now: Long,
    durationMs: Long = HsmTransitionTable.SHIELD_DEFAULT_MS,
): Long? = when (source) {
    ShieldSource.MANUAL,
    ShieldSource.CONTRACT_AUDIT,
    ShieldSource.DISBURSEMENT_NOTIFICATION,
    -> now + durationMs
    else -> savedExpiresAt?.takeIf { it > now }
}

/** Nguồn có thuộc [ShieldSource] không (nguồn lạ thì `ShieldController.arm` trả false). */
fun isValidShieldSource(source: String): Boolean = source in setOf(
    ShieldSource.MANUAL,
    ShieldSource.CONTRACT_AUDIT,
    ShieldSource.DISBURSEMENT_NOTIFICATION,
    ShieldSource.RESTORE,
)

/**
 * Khoá fiber để nạp bằng chứng DISBURSEMENT. Fiber "default" đã ở S4 sẽ từ chối E4 (core không có
 * cặp (S4,E4)), nên mỗi bằng chứng đi vào một fiber mới ở S0.
 * - Thông báo giải ngân: `disb-<hash>` (cùng một thông báo cập nhật nhiều lần không nạp trùng),
 *   không có hash thì `disb-<nowMs>`.
 * - Bật thủ công/khôi phục: `manual-<nowMs>`.
 */
fun disbursementFiberKey(source: String?, notifDedupeHash: String?, nowMs: Long): String =
    if (source == ShieldSource.DISBURSEMENT_NOTIFICATION) "disb-${notifDedupeHash ?: nowMs}" else "manual-$nowMs"

/**
 * Mốc (đồng hồ monotonic) của bằng chứng. Bật mới: [nowMs]. Khôi phục (RESTORE/intent null): lùi về
 * đúng thời điểm bật gốc = hạn - [durationMs], để Golden Hour không bị tính lại (có thể âm, vẫn hợp lệ).
 */
fun evidenceAtMonotonic(
    source: String?,
    nowMs: Long,
    nowEpochMs: Long,
    expiresEpochMs: Long,
    durationMs: Long = HsmTransitionTable.SHIELD_DEFAULT_MS,
): Long = when (source) {
    ShieldSource.MANUAL,
    ShieldSource.CONTRACT_AUDIT,
    ShieldSource.DISBURSEMENT_NOTIFICATION,
    -> nowMs
    else -> nowMs - (nowEpochMs - (expiresEpochMs - durationMs))
}

/**
 * Đếm số lần QUAY LẠI app ngân hàng (File 2 Ω_smurf, m15m), không đếm chuyển màn hình trong app.
 * Gọi với MỌI sự kiện ACTIVITY_RESUMED (kể cả gói không phải ngân hàng) theo thứ tự thời gian.
 * Đếm khi gói foreground đổi sang một gói ngân hàng khác gói trước đó. Chọn: ngân hàng A -> ngân hàng B
 * đếm 1 lần (mở một app ngân hàng khác là một lần mở mới). Cùng `timeStamp` thấy lại ở vòng quét sau
 * thì bỏ qua.
 */
class BankReturnCounter {
    private var lastTimestamp: Long = Long.MIN_VALUE
    private var lastPackage: String? = null

    @Synchronized
    fun onResumed(pkg: String, isBank: Boolean, eventTimestamp: Long): Boolean {
        if (eventTimestamp <= lastTimestamp) return false
        lastTimestamp = eventTimestamp
        val counts = isBank && pkg != lastPackage
        lastPackage = pkg
        return counts
    }
}
