package vn.vayshield.feature.apkguard

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.ContextCompat
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Trạm 1 — bộ giám sát cài đặt ứng dụng chạy được trên Android 8+.
 *
 * - Android 8+ (API 26) không giao `ACTION_PACKAGE_ADDED/REPLACED` cho receiver khai tĩnh trong
 *   manifest, nên [start] đăng ký ĐỘNG [PackageInstallReceiver] trên `applicationContext`.
 *   Cờ `RECEIVER_NOT_EXPORTED`: đây là broadcast hệ thống được bảo vệ, hệ thống vẫn giao được,
 *   còn app khác không gửi giả vào được.
 * - Receiver động chỉ sống khi tiến trình còn sống, nên mỗi lần [start] được gọi lại (app quay lại
 *   foreground) sẽ quét bù bằng `PackageManager.getChangedPackages(sequenceNumber)` (API 26+), với
 *   `sequenceNumber` lưu trong SharedPreferences riêng của module.
 *
 * Gọi từ `:app` (T05): `ApkInstallMonitor.start(context)` trong `Application.onCreate` / khi về
 * foreground; `stop(context)` khi người dùng tắt Trạm 1.
 */
object ApkInstallMonitor {

    private const val PREFS = "vayshield_apk_guard_monitor"
    private const val KEY_SEQUENCE = "changed_packages_sequence"
    private const val KEY_BOOT_COUNT = "boot_count"
    private const val KEY_BOOT_WALL_MS = "boot_wall_ms"

    private val lock = Any()
    private var receiver: PackageInstallReceiver? = null

    /** Trạm 1 đang bật. [stop] hạ cờ để chặn cả runnable quét bù đã xếp hàng lẫn broadcast còn bay. */
    @Volatile
    private var enabled: Boolean = false

    internal val isEnabled: Boolean
        get() = enabled

    private val worker: ExecutorService by lazy {
        Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "vayshield-apk-guard").apply { isDaemon = true }
        }
    }

    /** Idempotent: gọi nhiều lần chỉ đăng ký một receiver, mỗi lần gọi đều quét bù. */
    fun start(context: Context) {
        val app = context.applicationContext
        synchronized(lock) {
            enabled = true
            if (receiver == null) {
                val r = PackageInstallReceiver()
                val filter = IntentFilter().apply {
                    addAction(Intent.ACTION_PACKAGE_ADDED)
                    addAction(Intent.ACTION_PACKAGE_REPLACED)
                    addDataScheme("package")
                }
                ContextCompat.registerReceiver(app, r, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
                receiver = r
            }
        }
        worker.execute { runCatching { catchUpChangedPackages(app) } }
    }

    fun stop(context: Context) {
        val app = context.applicationContext
        val r = synchronized(lock) {
            enabled = false
            val current = receiver
            receiver = null
            current
        } ?: return
        runCatching { app.unregisterReceiver(r) }
    }

    private fun catchUpChangedPackages(app: Context) {
        if (!enabled) return
        val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val currentBoot = currentBootStamp(app)
        val stored = if (prefs.contains(KEY_SEQUENCE)) {
            CatchUpCursor(
                sequence = prefs.getInt(KEY_SEQUENCE, 0),
                boot = BootStamp(
                    bootCount = prefs.getInt(KEY_BOOT_COUNT, -1),
                    bootWallMs = prefs.getLong(KEY_BOOT_WALL_MS, 0L),
                ),
            )
        } else {
            null
        }

        val startFrom = catchUpStartSequence(stored, currentBoot)
        val changed = app.packageManager.getChangedPackages(startFrom ?: 0)
        if (startFrom != null) {
            for (pkg in changed?.packageNames.orEmpty()) {
                // stop() giữa chừng: thoát KHÔNG lưu con trỏ để lần start() sau quét lại phần còn lại.
                if (!enabled) return
                // Gói đã gỡ cũng nằm trong danh sách: inspect trả null → bỏ qua.
                runCatching { ApkGuardAlerts.onPackageInstalledOrUpdated(app, pkg) }
            }
        }
        if (!enabled) return

        prefs.edit()
            .putInt(KEY_SEQUENCE, nextStoredSequence(startFrom, changed?.sequenceNumber))
            .putInt(KEY_BOOT_COUNT, currentBoot.bootCount)
            .putLong(KEY_BOOT_WALL_MS, currentBoot.bootWallMs)
            .apply()
    }

    private fun currentBootStamp(app: Context): BootStamp = BootStamp(
        bootCount = runCatching {
            Settings.Global.getInt(app.contentResolver, Settings.Global.BOOT_COUNT, -1)
        }.getOrDefault(-1),
        bootWallMs = System.currentTimeMillis() - SystemClock.elapsedRealtime(),
    )
}
