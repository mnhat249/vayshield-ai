package vn.vayshield.feature.shield

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Phục hồi Khiên 24h sau khi điện thoại sập nguồn khởi động lại (`BOOT_COMPLETED`)
 * hoặc vừa cập nhật ứng dụng (`MY_PACKAGE_REPLACED`).
 */
class BootAndUpdateRecoveryReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) {
            return
        }
        val prefs = context.getSharedPreferences(PREFS_SHIELD_STATE, Context.MODE_PRIVATE)
        val expiresEpochMs = prefs.getLong(KEY_SHIELD_EXPIRES_EPOCH_MS, 0L)
        if (expiresEpochMs > System.currentTimeMillis()) {
            DisbursementShieldForegroundService.startShield(context)
        }
    }

    companion object {
        const val PREFS_SHIELD_STATE = "vayshield_shield_recovery_prefs"
        const val KEY_SHIELD_EXPIRES_EPOCH_MS = "shield_expires_epoch_ms"
    }
}
