package vn.vayshield.feature.apkguard

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Trạm 1: nhận `ACTION_PACKAGE_ADDED` / `ACTION_PACKAGE_REPLACED` để kiểm tra ngay khi người dùng
 * vừa cài/cập nhật APK.
 *
 * Android 8+ không giao broadcast ngầm này cho receiver khai tĩnh trong manifest, nên receiver được
 * đăng ký ĐỘNG bởi [ApkInstallMonitor.start]. Logic kiểm định nằm ở [ApkGuardAlerts] (dùng chung với
 * lượt quét bù `getChangedPackages`).
 */
class PackageInstallReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action != Intent.ACTION_PACKAGE_ADDED && action != Intent.ACTION_PACKAGE_REPLACED) return
        // Cập nhật gói phát cả ADDED (EXTRA_REPLACING=true) lẫn REPLACED → chỉ xử lý một lần ở REPLACED.
        if (action == Intent.ACTION_PACKAGE_ADDED && intent.getBooleanExtra(Intent.EXTRA_REPLACING, false)) return
        val pkg = intent.data?.schemeSpecificPart ?: return
        ApkGuardAlerts.onPackageInstalledOrUpdated(context, pkg)
    }
}
