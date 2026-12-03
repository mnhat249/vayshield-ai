package vn.vayshield.feature.shield

import android.app.Notification
import android.content.ComponentName
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import vn.vayshield.core.zerootp.DisbursementScorer

/**
 * Trạm 3A — Cổng Zero-OTP lọc thông báo biến động giải ngân cục bộ trên RAM (< 2ms).
 *
 * - Chỉ kiểm tra gói ngân hàng/ví/SMS trong danh sách trắng.
 * - Mọi mã OTP bị hủy ngay trong `CharArray` (`DisbursementScorer.evaluateNotification`), không lưu log/DB.
 * - EC-UX09: Tự gọi `requestRebind` khi Oppo/Vivo dọn RAM ngắt listener.
 */
class ZeroOtpNotificationGateService : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val pkg = sbn?.packageName ?: return
        if (pkg !in MONITORED_FINANCIAL_PACKAGES) return

        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        if (title.isBlank() && text.isBlank()) return

        // Đưa thẳng vào mảng ký tự có thể xóa sạch trong RAM (S2-EC25)
        val combinedBuffer = "$title $text".toCharArray()
        val outcome = DisbursementScorer.evaluateNotification(combinedBuffer)

        if (outcome.decision == DisbursementScorer.GateDecision.DISBURSEMENT_DETECTED) {
            DisbursementShieldForegroundService.startShield(
                context = applicationContext,
                amountBucketTier = outcome.amountBucketTier?.name ?: "TIER_10M_30M",
                notifDedupeHash = outcome.notifDedupeHash,
                source = DisbursementShieldForegroundService.SOURCE_DISBURSEMENT_NOTIFICATION,
            )
        }
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        // EC-UX09: Yêu cầu HĐH gắn lại NotificationListenerService sau khi bị dọn nền
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            runCatching {
                requestRebind(ComponentName(this, ZeroOtpNotificationGateService::class.java))
            }
        }
    }

    companion object {
        val MONITORED_FINANCIAL_PACKAGES: Set<String> = setOf(
            "com.VCB",
            "com.vietinbank.ipay",
            "com.vnpay.bidv",
            "com.vnpay.Agribank3g",
            "vn.com.techcombank.bb.app",
            "com.mbmobile",
            "com.acb.mb.online",
            "com.vpbank.online",
            "com.sacombank.scom",
            "tpb.mb.gprsandroid",
            "com.mservice.momotransfer",
            "vn.com.vng.zalopay",
            "com.google.android.apps.messaging",
            "com.samsung.android.messaging",
        )
    }
}
