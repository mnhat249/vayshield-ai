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

/**
 * Khử trùng lặp lần mở app ngân hàng: mỗi sự kiện RESUMED (theo `timeStamp`) chỉ đếm 1 lần,
 * dù được thấy lại ở nhiều vòng quét liên tiếp.
 */
class ResumeEventDeduper {
    private var lastCountedTimestamp: Long = Long.MIN_VALUE

    @Synchronized
    fun shouldCount(eventTimestamp: Long): Boolean {
        if (eventTimestamp <= lastCountedTimestamp) return false
        lastCountedTimestamp = eventTimestamp
        return true
    }
}
