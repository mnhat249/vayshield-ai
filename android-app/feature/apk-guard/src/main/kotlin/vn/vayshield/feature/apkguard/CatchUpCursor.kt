package vn.vayshield.feature.apkguard

import kotlin.math.abs

/*
 * Phần thuần của lượt quét bù `PackageManager.getChangedPackages(sequenceNumber)` (API 26+).
 * `sequenceNumber` reset về 0 sau mỗi lần khởi động máy, nên con trỏ lưu kèm dấu vết lần boot.
 *
 * Giới hạn đã biết: gói được cài trong lúc tiến trình VayShield đã chết (receiver động không sống)
 * rồi máy khởi động lại TRƯỚC khi `ApkInstallMonitor.start()` chạy lại sẽ bị bỏ sót — hệ thống chỉ
 * báo các gói đổi kể từ lần boot hiện tại. Lần sau `start()` vẫn quét từ 0 của boot mới.
 */

/** Dấu vết một lần boot: `Settings.Global.BOOT_COUNT` (-1 nếu không đọc được) + giờ boot ước lượng. */
internal data class BootStamp(val bootCount: Int, val bootWallMs: Long)

/** Con trỏ đã lưu: lần quét trước dừng ở [sequence] trong lần boot [boot]. */
internal data class CatchUpCursor(val sequence: Int, val boot: BootStamp)

/** Sai lệch giờ boot ước lượng (đồng hồ NTP trôi) vẫn coi là cùng một lần boot. */
internal const val BOOT_WALL_TOLERANCE_MS: Long = 5 * 60 * 1000L

internal fun isSameBoot(a: BootStamp, b: BootStamp): Boolean =
    if (a.bootCount >= 0 && b.bootCount >= 0) {
        a.bootCount == b.bootCount
    } else {
        abs(a.bootWallMs - b.bootWallMs) <= BOOT_WALL_TOLERANCE_MS
    }

/**
 * Sequence cần truyền cho `getChangedPackages`, hoặc `null` = lần chạy đầu tiên: chỉ lấy mốc,
 * không cảnh báo lại toàn bộ gói đã có trước khi cài VayShield.
 * Khác lần boot → 0 (sequence của hệ thống đã reset, quét mọi gói đổi từ lúc khởi động).
 */
internal fun catchUpStartSequence(stored: CatchUpCursor?, current: BootStamp): Int? = when {
    stored == null -> null
    !isSameBoot(stored.boot, current) -> 0
    else -> stored.sequence.coerceAtLeast(0)
}

/** Sequence lưu lại sau khi quét: hệ thống trả `null` khi không có gói nào đổi → giữ mốc cũ. */
internal fun nextStoredSequence(startedFrom: Int?, returnedSequence: Int?): Int =
    returnedSequence ?: startedFrom ?: 0
