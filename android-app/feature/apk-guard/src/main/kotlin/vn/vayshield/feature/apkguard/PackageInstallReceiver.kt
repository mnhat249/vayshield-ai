package vn.vayshield.feature.apkguard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * Trạm 1: Lắng nghe `ACTION_PACKAGE_ADDED` để kiểm tra ngay khi người dùng vừa cài APK ngoài luồng.
 */
class PackageInstallReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_PACKAGE_ADDED) return
        val pkg = intent.data?.schemeSpecificPart ?: return
        if (pkg == context.packageName) return

        val inspection = ApkGuardEvaluator.inspectInstalledPackage(context, pkg) ?: return
        if (inspection.verdict == ApkGuardEvaluator.ApkVerdict.LOOKALIKE_SPOOF ||
            inspection.verdict == ApkGuardEvaluator.ApkVerdict.UNLICENSED_HIGH_RISK
        ) {
            postHighRiskAlert(context, inspection)
        }
    }

    private fun postHighRiskAlert(
        context: Context,
        result: ApkGuardEvaluator.ApkInspectionResult,
    ) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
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
        val notif = NotificationCompat.Builder(context, CHANNEL_APK_GUARD)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(result.reasonsVi.joinToString("\n• ", prefix = "• ")))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        nm.notify(result.packageName.hashCode(), notif)
    }

    companion object {
        private const val CHANNEL_APK_GUARD = "vayshield_apk_guard_alerts"
    }
}
