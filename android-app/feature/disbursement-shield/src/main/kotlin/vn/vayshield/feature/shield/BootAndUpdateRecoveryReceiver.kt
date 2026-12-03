package vn.vayshield.feature.shield

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Phục hồi Khiên 24h sau khi điện thoại sập nguồn khởi động lại (`BOOT_COMPLETED`)
 * hoặc vừa cập nhật ứng dụng (`MY_PACKAGE_REPLACED`). Hạn khiên do [ShieldController] ghi.
 */
class BootAndUpdateRecoveryReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) {
            return
        }
        val expiresAt = ShieldController.expiresAtEpochMs(context)
        if (shouldRestore(System.currentTimeMillis(), expiresAt)) {
            // Giữ nguyên hạn đã lưu; không nạp lại bằng chứng giải ngân.
            DisbursementShieldForegroundService.startShield(
                context,
                source = DisbursementShieldForegroundService.SOURCE_RESTORE,
            )
        } else {
            ShieldController.clearExpiry(context)
        }
    }
}
