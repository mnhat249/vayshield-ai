package vn.vayshield.feature.shield

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.hardware.display.DisplayManager
import android.media.AudioManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.view.Display
import androidx.core.app.NotificationCompat
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import vn.vayshield.core.hsm.BayesianRiskKernel
import vn.vayshield.core.hsm.HsmEvent
import vn.vayshield.core.hsm.MultiFiberSupervisor

/**
 * Trạm 3B — Dịch vụ Khiên 24 Giờ Thích Nghi (`foregroundServiceType="specialUse"`).
 *
 * Tiết kiệm pin < 1.2% / 24h (File 5 §5.3):
 * - Màn hình TẮT (`ACTION_SCREEN_OFF`): 0 Hz (tạm dừng hoàn toàn vòng lặp).
 * - Màn hình BẬT + `MODE_NORMAL`: quét `UsageStatsManager` mỗi 1.200 ms.
 * - Màn hình BẬT + Đang gọi (`IN_CALL`/`IN_COMM`) hoặc vừa cúp máy <= 180s hoặc `MediaProjection`:
 *   phản xạ nhanh mỗi 300 ms.
 */
class DisbursementShieldForegroundService : Service() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var tickerJob: Job? = null

    private val supervisor = MultiFiberSupervisor()
    private val sessionId: String = UUID.randomUUID().toString()

    @Volatile
    private var screenInteractive: Boolean = true

    @Volatile
    private var lastCallActiveMonotonicMs: Long? = null

    private val bankReturns = BankReturnCounter()
    private val bankOpens = SlidingWindowCounter(
        BANK_OPEN_WINDOW_MS,
    ) { SystemClock.elapsedRealtime() }
    private var lastInterceptMonotonicMs: Long = 0L
    private var shieldExpiresMonotonicMs: Long = 0L
    private var enableFlagSecure: Boolean = true

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    screenInteractive = false
                    stopAdaptiveTicker()
                }
                Intent.ACTION_SCREEN_ON -> {
                    screenInteractive = true
                    startAdaptiveTicker()
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        screenInteractive = pm.isInteractive

        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(screenReceiver, filter, RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(screenReceiver, filter)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_DISARM) {
            ShieldController.clearExpiry(this)
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }
        enableFlagSecure = intent?.getBooleanExtra(EXTRA_FLAG_SECURE, true) ?: true
        // Intent null (hệ thống tự khởi động lại service STICKY) → source null → xử lý như RESTORE.
        val source = intent?.getStringExtra(EXTRA_SOURCE)
        val nowMs = SystemClock.elapsedRealtime()
        val nowEpochMs = System.currentTimeMillis()
        val expiresEpochMs = resolveExpiry(source, ShieldController.expiresAtEpochMs(this), nowEpochMs)
        if (expiresEpochMs == null) {
            // Hết hạn/không có hạn: không tạo hạn mới. Vẫn phải startForeground trước khi dừng
            // để không vi phạm hợp đồng startForegroundService.
            ShieldController.clearExpiry(this)
            if (intent != null) {
                // Do startForegroundService: bắt buộc startForeground trước khi dừng.
                runCatching { startShieldForeground() }
                stopForeground(STOP_FOREGROUND_REMOVE)
            }
            stopSelf()
            return START_NOT_STICKY
        }
        if (source != null && source != ShieldSource.RESTORE) {
            ShieldController.writeExpiry(this, expiresEpochMs)
        }
        shieldExpiresMonotonicMs = nowMs + (expiresEpochMs - nowEpochMs)

        // Lần bật đầu/khôi phục phải có đúng 1 bằng chứng để khiên chặn được; 'Gia hạn' khi bằng
        // chứng còn hiệu lực thì chỉ kéo dài hạn.
        val hasActiveEvidence = BayesianRiskKernel.disbursementActive(
            supervisor.allFibers().flatMap { it.evidence },
            nowMs,
        )
        if (shouldAddDisbursementEvidence(source, hasActiveEvidence)) {
            // Fiber S4 từ chối E4 (không có cặp (S4,E4)) nên mỗi bằng chứng đi vào fiber mới ở S0.
            val key = disbursementFiberKey(source, intent?.getStringExtra(EXTRA_DEDUPE_HASH), nowMs)
            val atMs = evidenceAtMonotonic(source, nowMs, nowEpochMs, expiresEpochMs)
            // Bị từ chối (vd. cùng hash thông báo) thì không nạp thêm, không coi là đã nạp.
            supervisor.applyEvent(
                fiberKey = key,
                sessionId = sessionId,
                event = HsmEvent.E4_HIGH_CONF_DISBURSEMENT_NOTIF,
                nowMonotonicMs = atMs,
                newEvidence = BayesianRiskKernel.Evidence(
                    kind = BayesianRiskKernel.EvidenceKind.DISBURSEMENT,
                    atMonotonicMs = atMs,
                    eventId = key,
                ),
            )
        }

        if (intent == null) {
            // Hệ thống khởi động lại service: không vào được foreground thì dừng hẳn.
            if (runCatching { startShieldForeground() }.isFailure) {
                stopSelf()
                return START_NOT_STICKY
            }
        } else {
            startShieldForeground()
        }

        if (screenInteractive) {
            startAdaptiveTicker()
        }
        return START_STICKY
    }

    private fun startShieldForeground() {
        val notif = buildOngoingNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID_SHIELD,
                notif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
            )
        } else {
            startForeground(NOTIFICATION_ID_SHIELD, notif)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        stopAdaptiveTicker()
        runCatching { unregisterReceiver(screenReceiver) }
        scope.cancel()
        super.onDestroy()
    }

    private fun startAdaptiveTicker() {
        if (tickerJob?.isActive == true) return
        tickerJob = scope.launch {
            while (isActive && screenInteractive) {
                val nowMs = SystemClock.elapsedRealtime()
                if (nowMs >= shieldExpiresMonotonicMs) {
                    stopSelf()
                    break
                }

                val sensors = readSensorContext(nowMs)
                val highAlertMode = sensors.audioMode != BayesianRiskKernel.AudioMode.NORMAL ||
                    sensors.msSinceCallEnd != null ||
                    sensors.mediaProjectionActive

                val resumes = detectResumeEvents(windowMs = 2_500L)
                // Đếm lần QUAY LẠI app ngân hàng (đổi gói), không đếm chuyển màn hình trong app.
                for ((pkg, ts) in resumes) {
                    if (bankReturns.onResumed(pkg, pkg in BANKING_WALLET_PACKAGES, ts)) bankOpens.record()
                }
                val fgPackage = resumes.lastOrNull()?.first
                if (fgPackage != null && fgPackage in BANKING_WALLET_PACKAGES) {
                    handleBankingAppForeground(nowMs, sensors)
                }

                delay(if (highAlertMode) POLL_FAST_MS else POLL_NORMAL_MS)
            }
        }
    }

    private fun stopAdaptiveTicker() {
        tickerJob?.cancel()
        tickerJob = null
    }

    private fun readSensorContext(nowMs: Long): BayesianRiskKernel.SensorContext {
        val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val audioMode = when (am.mode) {
            AudioManager.MODE_IN_CALL -> BayesianRiskKernel.AudioMode.IN_CALL
            AudioManager.MODE_IN_COMMUNICATION -> BayesianRiskKernel.AudioMode.IN_COMM
            else -> BayesianRiskKernel.AudioMode.NORMAL
        }
        if (audioMode != BayesianRiskKernel.AudioMode.NORMAL) {
            lastCallActiveMonotonicMs = nowMs
        }
        val msSinceEnd = if (audioMode == BayesianRiskKernel.AudioMode.NORMAL) {
            lastCallActiveMonotonicMs?.let { (nowMs - it).takeIf { d -> d in 0L..BayesianRiskKernel.RECENT_CALL_WINDOW_MS } }
        } else {
            null
        }
        val projectionActive = isVirtualDisplayProjectionActive()
        return BayesianRiskKernel.SensorContext(
            audioMode = audioMode,
            msSinceCallEnd = msSinceEnd,
            mediaProjectionActive = projectionActive,
            bankOpenCount15m = bankOpens.count(),
        )
    }

    private fun isVirtualDisplayProjectionActive(): Boolean {
        val dm = getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
        return dm.displays.any { d ->
            d.displayId != Display.DEFAULT_DISPLAY &&
                (d.flags and Display.FLAG_PRESENTATION) != 0
        }
    }

    /** Mọi sự kiện RESUMED (package, timeStamp) trong cửa sổ, theo thứ tự thời gian. */
    private fun detectResumeEvents(windowMs: Long): List<Pair<String, Long>> {
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return emptyList()
        val end = System.currentTimeMillis()
        val events = runCatching { usm.queryEvents(end - windowMs, end) }.getOrNull() ?: return emptyList()
        val evt = UsageEvents.Event()
        val out = ArrayList<Pair<String, Long>>()
        while (events.hasNextEvent()) {
            events.getNextEvent(evt)
            @Suppress("DEPRECATION")
            if (evt.eventType == UsageEvents.Event.ACTIVITY_RESUMED ||
                evt.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND
            ) {
                out.add(evt.packageName to evt.timeStamp)
            }
        }
        return out
    }

    private fun handleBankingAppForeground(
        nowMs: Long,
        sensors: BayesianRiskKernel.SensorContext,
    ) {
        if (nowMs - lastInterceptMonotonicMs < INTERCEPT_DEBOUNCE_MS) return
        val eval = supervisor.evaluateDeviceRisk(nowMs, sensors.copy(bankOpenCount15m = bankOpens.count()))
        if (eval.tier == BayesianRiskKernel.RiskTier.RED_HARD_INTERCEPTION) {
            lastInterceptMonotonicMs = nowMs
            launchInterceptionAlert(sensors)
        }
    }

    private fun launchInterceptionAlert(sensors: BayesianRiskKernel.SensorContext) {
        val intent = Intent(this, InterceptionActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(InterceptionActivity.EXTRA_FLAG_SECURE, enableFlagSecure)
            putExtra(InterceptionActivity.EXTRA_SCREEN_SHARE, sensors.mediaProjectionActive)
            putExtra(
                InterceptionActivity.EXTRA_AUDIO_CALL_STATE,
                ShieldRealtimeProtocol.AudioCallState.from(sensors.audioMode.name, sensors.msSinceCallEnd).name,
            )
            putExtra(
                InterceptionActivity.EXTRA_REASON_VI,
                if (sensors.mediaProjectionActive) {
                    "Phát hiện mở App Ngân hàng khi đang chia sẻ màn hình ngay sau lúc nhận tiền vay!"
                } else {
                    "Phát hiện mở App Ngân hàng khi đang nghe gọi ngay sau lúc nhận tiền giải ngân!"
                },
            )
        }
        val pi = PendingIntent.getActivity(
            this,
            REQ_CODE_INTERCEPT,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        ensureChannels(nm)
        val builder = NotificationCompat.Builder(this, CHANNEL_INTERCEPT)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("KHOAN ĐÃ! DỪNG CHUYỂN TIỀN 15 GIÂY")
            .setContentText("Bạn vừa nhận tiền giải ngân và đang có cuộc gọi. Bấm để kiểm tra an toàn.")
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setAutoCancel(true)
            .setContentIntent(pi)

        // EC-UX20: Kiểm tra quyền USE_FULL_SCREEN_INTENT trên API 34+, luôn giữ Heads-Up fallback
        val canFullScreen = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            nm.canUseFullScreenIntent()
        } else {
            true
        }
        if (canFullScreen) {
            builder.setFullScreenIntent(pi, true)
        }
        nm.notify(NOTIFICATION_ID_INTERCEPT, builder.build())
        runCatching { startActivity(intent) }
    }

    private fun buildOngoingNotification(): Notification {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        ensureChannels(nm)
        val disarmIntent = Intent(this, DisbursementShieldForegroundService::class.java).apply {
            action = ACTION_DISARM
        }
        val disarmPi = PendingIntent.getService(
            this,
            REQ_CODE_DISARM,
            disarmIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_SHIELD)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("Khiên Bảo Vệ 24h VayShield: ĐANG BẬT")
            .setContentText("Đang trông chừng giúp bạn sau khi nhận tiền vay. Không lưu mã OTP.")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Tắt khiên", disarmPi)
            .build()
    }

    private fun ensureChannels(nm: NotificationManager) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_SHIELD, "Khiên Bảo Vệ 24 Giờ", NotificationManager.IMPORTANCE_LOW),
        )
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_INTERCEPT, "Cảnh Báo Khóa Bình Tĩnh 15s", NotificationManager.IMPORTANCE_HIGH),
        )
    }

    companion object {
        private const val POLL_NORMAL_MS = 1_200L
        private const val POLL_FAST_MS = 300L
        private const val INTERCEPT_DEBOUNCE_MS = 25_000L
        private const val NOTIFICATION_ID_SHIELD = 3001
        private const val NOTIFICATION_ID_INTERCEPT = 3002
        private const val REQ_CODE_INTERCEPT = 3100
        private const val REQ_CODE_DISARM = 3101
        private const val BANK_OPEN_WINDOW_MS = 15L * 60L * 1000L
        private const val ACTION_DISARM = "vn.vayshield.feature.shield.ACTION_DISARM"
        private const val EXTRA_SOURCE = "extra_source"
        const val SOURCE_MANUAL = ShieldSource.MANUAL
        const val SOURCE_CONTRACT_AUDIT = ShieldSource.CONTRACT_AUDIT
        const val SOURCE_RESTORE = ShieldSource.RESTORE
        const val SOURCE_DISBURSEMENT_NOTIFICATION = ShieldSource.DISBURSEMENT_NOTIFICATION
        private const val CHANNEL_SHIELD = "vayshield_shield_24h"
        private const val CHANNEL_INTERCEPT = "vayshield_intercept_alarm"
        private const val EXTRA_AMOUNT_BUCKET = "extra_amount_bucket"
        private const val EXTRA_DEDUPE_HASH = "extra_dedupe_hash"
        const val EXTRA_FLAG_SECURE = "extra_flag_secure"

        val BANKING_WALLET_PACKAGES: Set<String> = ZeroOtpNotificationGateService.MONITORED_FINANCIAL_PACKAGES -
            setOf("com.google.android.apps.messaging", "com.samsung.android.messaging")

        fun startShield(
            context: Context,
            amountBucketTier: String = "TIER_10M_30M",
            notifDedupeHash: String? = null,
            enableFlagSecure: Boolean = true,
            source: String = SOURCE_MANUAL,
        ) {
            val intent = Intent(context, DisbursementShieldForegroundService::class.java).apply {
                putExtra(EXTRA_AMOUNT_BUCKET, amountBucketTier)
                putExtra(EXTRA_DEDUPE_HASH, notifDedupeHash)
                putExtra(EXTRA_FLAG_SECURE, enableFlagSecure)
                putExtra(EXTRA_SOURCE, source)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }
    }
}
