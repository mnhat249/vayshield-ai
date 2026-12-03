package vn.vayshield.feature.apkguard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * Logic xử lý "có gói vừa được cài/cập nhật" dùng chung cho [PackageInstallReceiver]
 * (broadcast động qua [ApkInstallMonitor]) và lượt quét bù `getChangedPackages`.
 */
internal object ApkGuardAlerts {

    private const val CHANNEL_APK_GUARD = "vayshield_apk_guard_alerts"

    /** Prefs riêng của module: `alerted_update_time.<packageName>` → `lastUpdateTime` đã cảnh báo. */
    private const val PREFS_ALERTED = "vayshield_apk_guard_alerted"
    private const val KEY_PREFIX_ALERTED = "alerted_update_time."

    /** Receiver (main thread) và quét bù (worker) có thể bắt cùng một gói: kiểm-rồi-ghi phải nguyên tử. */
    private val alertLock = Any()

    /**
     * Kiểm định [packageName]; nếu rủi ro cao và chưa từng cảnh báo cho đúng bản cài này thì đăng
     * thông báo mở [ApkWarningActivity]. Không làm gì khi Trạm 1 đang tắt ([ApkInstallMonitor.stop]).
     */
    fun onPackageInstalledOrUpdated(context: Context, packageName: String) {
        if (!ApkInstallMonitor.isEnabled) return
        if (packageName == context.packageName) return
        if (!isPlausiblePackageName(packageName)) return
        val inspection = ApkGuardEvaluator.inspectInstalledPackage(context, packageName) ?: return
        if (!isHighRisk(inspection.verdict)) return

        val prefs = context.applicationContext.getSharedPreferences(PREFS_ALERTED, Context.MODE_PRIVATE)
        val key = KEY_PREFIX_ALERTED + packageName
        synchronized(alertLock) {
            if (!ApkInstallMonitor.isEnabled) return
            val previous = if (prefs.contains(key)) prefs.getLong(key, 0L) else null
            if (!shouldPostAlert(inspection.verdict, previous, inspection.lastUpdateTimeMs)) return
            // Ghi trước (apply cập nhật bộ nhớ ngay) để lượt song song thấy và bỏ qua.
            prefs.edit().putLong(key, inspection.lastUpdateTimeMs).apply()
        }
        postHighRiskAlert(context, inspection)
    }

    fun isHighRisk(verdict: ApkGuardEvaluator.ApkVerdict): Boolean = isHighRiskVerdict(verdict)

    private fun postHighRiskAlert(
        context: Context,
        result: ApkGuardEvaluator.ApkInspectionResult,
    ) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_APK_GUARD,
                "Cảnh báo ứng dụng vay nguy hiểm",
                NotificationManager.IMPORTANCE_HIGH,
            )
            nm.createNotificationChannel(channel)
        }
        val title = if (result.verdict == ApkGuardEvaluator.ApkVerdict.LOOKALIKE_SPOOF) {
            "CẢNH BÁO GIẢ MẠO: ${result.appLabel}"
        } else {
            "CẢNH BÁO ỨNG DỤNG VAY RỦI RO: ${result.appLabel}"
        }
        val body = result.reasonsVi.firstOrNull()
            ?: "Ứng dụng cài ngoài CH Play đòi quyền nhạy cảm. Không cấp quyền Danh bạ!"

        val notificationId = result.packageName.hashCode()
        val openSheet = Intent(context, ApkWarningActivity::class.java).apply {
            putExtra(ApkWarningActivity.EXTRA_PACKAGE_NAME, result.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        }
        // requestCode theo từng gói để extra của gói này không bị gói khác ghi đè.
        val contentIntent = PendingIntent.getActivity(
            context,
            notificationId,
            openSheet,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        val notif = NotificationCompat.Builder(context, CHANNEL_APK_GUARD)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(result.reasonsVi.joinToString("\n• ", prefix = "• ")))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setContentIntent(contentIntent)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .build()
        // stop() có thể chạy trong lúc dựng thông báo (receiver/worker khác luồng) → kiểm lại ngay trước khi đăng.
        if (!ApkInstallMonitor.isEnabled) return
        // Thiếu POST_NOTIFICATIONS (API 33+) thì hệ thống bỏ qua lặng lẽ; xin quyền là việc của :app (T05).
        runCatching { nm.notify(notificationId, notif) }
    }
}
