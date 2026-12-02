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
    const val SHIELD_DURATION_MS = 24L * 60L * 60L * 1000L

    fun arm(context: Context, source: String) {
        val app = context.applicationContext
        writeExpiry(app, System.currentTimeMillis() + SHIELD_DURATION_MS)
        DisbursementShieldForegroundService.startShield(app, source = source)
    }

    fun disarm(context: Context) {
        val app = context.applicationContext
        clearExpiry(app)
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
