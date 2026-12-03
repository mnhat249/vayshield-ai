package vn.vayshield.feature.shield

import android.content.Context
import android.content.Intent

/** Còn hạn (now < expiresAt) thì mới khôi phục Khiên; null/hết hạn → không. */
fun shouldRestore(nowMs: Long, expiresAtMs: Long?): Boolean =
    expiresAtMs != null && nowMs < expiresAtMs

/** Điểm vào duy nhất để bật/tắt Khiên 24h và đọc hạn khiên. */
object ShieldController {
    const val PREFS_SHIELD_STATE = "vayshield_shield_recovery_prefs"
    const val KEY_SHIELD_EXPIRES_EPOCH_MS = "shield_expires_epoch_ms"

    /**
     * Bật Khiên. [source] là một trong các hằng của [ShieldSource]; `contract_audit` được xử lý như bật thủ công.
     * Hạn khiên do service ghi sau khi khởi động thành công (không ghi trước).
     * @return true nếu hệ thống chấp nhận khởi động service; false nếu bị chặn (vd. bật từ nền API 31+)
     *   hoặc [source] không thuộc [ShieldSource].
     *
     * Lưu ý cho UI: hạn được ghi bất đồng bộ bởi service, nên đừng đọc [isArmed]/[expiresAtEpochMs]
     * ngay sau `arm`; hãy quan sát lại các giá trị đó.
     *
     * Giới hạn đã biết: 'Gia hạn' (bật thủ công khi bằng chứng còn hiệu lực) không nạp bằng chứng mới,
     * nên sau 24h tính từ bằng chứng gốc, khiên mất callSynergy. Người duyệt quyết định sau.
     */
    fun arm(context: Context, source: String, enableFlagSecure: Boolean = true): Boolean {
        if (!isValidShieldSource(source)) return false
        val started = runCatching {
            DisbursementShieldForegroundService.startShield(
                context.applicationContext,
                enableFlagSecure = enableFlagSecure,
                source = source,
            )
        }.isSuccess
        // Đồng bộ phiên khiên lên server (lấy session_id cho evaluate-response/escalate). Khôi phục sau
        // reboot thì giữ session cũ, không tạo phiên mới.
        if (started && source != ShieldSource.RESTORE) ShieldBackend.armAsync(context)
        return started
    }

    fun disarm(context: Context) {
        val app = context.applicationContext
        clearExpiry(app)
        ShieldBackend.clearSession(app)
        app.stopService(Intent(app, DisbursementShieldForegroundService::class.java))
    }

    fun expiresAtEpochMs(context: Context): Long? {
        val prefs = context.applicationContext.getSharedPreferences(PREFS_SHIELD_STATE, Context.MODE_PRIVATE)
        return if (prefs.contains(KEY_SHIELD_EXPIRES_EPOCH_MS)) {
            prefs.getLong(KEY_SHIELD_EXPIRES_EPOCH_MS, 0L)
        } else {
            null
        }
    }

    fun isArmed(context: Context): Boolean =
        shouldRestore(System.currentTimeMillis(), expiresAtEpochMs(context))

    internal fun writeExpiry(context: Context, expiresAtMs: Long) {
        context.getSharedPreferences(PREFS_SHIELD_STATE, Context.MODE_PRIVATE)
            .edit().putLong(KEY_SHIELD_EXPIRES_EPOCH_MS, expiresAtMs).apply()
    }

    internal fun clearExpiry(context: Context) {
        context.getSharedPreferences(PREFS_SHIELD_STATE, Context.MODE_PRIVATE)
            .edit().remove(KEY_SHIELD_EXPIRES_EPOCH_MS).apply()
    }
}
