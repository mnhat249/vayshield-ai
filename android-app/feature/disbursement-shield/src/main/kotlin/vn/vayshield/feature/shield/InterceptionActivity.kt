package vn.vayshield.feature.shield

import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Report
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.util.Locale
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import vn.vayshield.feature.shield.ShieldRealtimeProtocol.AudioCallState
import vn.vayshield.feature.shield.ShieldRealtimeProtocol.Choice
import vn.vayshield.feature.shield.ShieldRealtimeProtocol.ServerEvent

/**
 * Trạm 3C — Màn hình Chắn Độc Lập Khóa Bình Tĩnh 15 Giây (100% Material 3 Compose).
 *
 * 3 chốt chặn sống còn (File 5 §5.3):
 * 1. `FLAG_SECURE` làm mù chia sẻ màn hình Zalo/AnyDesk (`prodHardened=true`, `stageProjection=false`, EC-OPS02).
 * 2. `BackHandler(enabled = remainingMs > 0L)` khóa vuốt cạnh Android 14/15 suốt 15s (EC-UX02).
 * 3. Đồng hồ đơn điệu `SystemClock.elapsedRealtime()` chống tắt animation tiết kiệm pin (EC-UX03).
 * + Chạy 100% offline kèm giọng đọc `TextToSpeech` tiếng Việt (tự tắt nếu bật TalkBack — EC-UX16).
 *
 * Nối backend thật (WP2-09 ↔ WP1-08): câu trả lời gửi `POST /shield/evaluate-response` (cảnh báo
 * offline hiện ngay, câu của server thay vào khi về), nút "Báo khẩn cấp cho người thân" gọi
 * `POST /shield/escalate`, WebSocket nhận Thẻ Giải cứu (banner xanh + đọc to) và ACK của người thân.
 * Thẻ cũ > 45 phút (phát lại sau khi mất mạng) chỉ gom thành 1 dòng im lặng — S2-EC45.
 */
class InterceptionActivity : ComponentActivity(), TextToSpeech.OnInitListener {

    private var tts: TextToSpeech? = null
    private var reasonText: String = DEFAULT_REASON_VI
    private var isTalkBackActive: Boolean = false
    private var realtime: ShieldBackend.RealtimeConnection? = null

    private val rescueBanner = mutableStateOf<ServerEvent.RescueCard?>(null)
    private val staleRescueCount = mutableIntStateOf(0)
    private val escalation = mutableStateOf<EscalationStatus?>(null)

    // ACK/fallback qua WS có thể tới TRƯỚC phản hồi HTTP 202 của /shield/escalate (server phát
    // trước khi trả lời) → giữ lại rồi áp khi biết escalation_id.
    private val earlyEscalationEvents = ArrayDeque<ServerEvent>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // EC-OPS02: Bật cứng FLAG_SECURE ở bản production; chỉ tắt ở bản stageProjection để quay Video Demo
        val enableFlagSecure = intent.getBooleanExtra(EXTRA_FLAG_SECURE, true)
        if (enableFlagSecure) {
            window.setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE,
            )
        }

        // EC-UX08: Hiển thị ngay trên màn hình khóa & bật sáng màn hình khi hạ điện thoại khỏi tai
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }

        reasonText = intent.getStringExtra(EXTRA_REASON_VI) ?: DEFAULT_REASON_VI
        val screenShareDetected = intent.getBooleanExtra(EXTRA_SCREEN_SHARE, false)
        val audioCallState = AudioCallState.parse(intent.getStringExtra(EXTRA_AUDIO_CALL_STATE))

        val am = getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
        isTalkBackActive = am?.isTouchExplorationEnabled == true
        if (!isTalkBackActive) {
            tts = TextToSpeech(this, this)
        }

        realtime = ShieldBackend.connect(this) { event -> runOnUiThread { onServerEvent(event) } }

        setContent {
            MaterialTheme {
                CalmDownLockScreen(
                    reasonHeadline = reasonText,
                    screenShareDetected = screenShareDetected,
                    audioCallState = audioCallState,
                    rescueCard = rescueBanner.value,
                    staleRescueCount = staleRescueCount.intValue,
                    escalation = escalation.value,
                    onEscalated = { status ->
                        escalation.value = earlyEscalationEvents.fold(status) { acc, e -> acc.apply(e) }
                        earlyEscalationEvents.clear()
                    },
                    onSpeak = { speak(it) },
                    onReplayVoice = { speakWarning() },
                    onDismissSafe = { finish() },
                )
            }
        }
    }

    private fun onServerEvent(event: ServerEvent) {
        when (event) {
            is ServerEvent.RescueCard -> {
                if (StaleAlertPolicy.isStale(event.sentAt, System.currentTimeMillis())) {
                    // S2-EC45: thẻ cũ phát lại sau khi mất mạng lâu → không đọc to giữa đêm.
                    staleRescueCount.intValue += 1
                } else {
                    rescueBanner.value = event
                    speak(event.ttsScriptVi.ifBlank { event.messageVi })
                }
            }
            is ServerEvent.EscalationAcknowledged,
            is ServerEvent.EscalationFallback,
            -> {
                val current = escalation.value
                if (current != null) {
                    escalation.value = current.apply(event)
                } else {
                    if (earlyEscalationEvents.size >= MAX_EARLY_EVENTS) earlyEscalationEvents.removeAt(0)
                    earlyEscalationEvents.addLast(event)
                }
            }
            else -> Unit
        }
    }

    private fun speak(text: String) {
        if (isTalkBackActive || text.isBlank()) return
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "vayshield_${text.hashCode()}")
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts?.language = Locale("vi", "VN")
            tts?.setSpeechRate(0.92f)
            speakWarning()
        }
    }

    private fun speakWarning() {
        if (isTalkBackActive) return
        tts?.speak(
            "Khoan đã! Bạn vừa nhận tiền giải ngân và đang có cuộc gọi. Tuyệt đối không chuyển tiền để hủy vay hay mở khóa hồ sơ. Hãy bình tĩnh chờ hết 15 giây.",
            TextToSpeech.QUEUE_FLUSH,
            null,
            "vayshield_calm_lock",
        )
    }

    override fun onDestroy() {
        realtime?.close()
        realtime = null
        tts?.stop()
        tts?.shutdown()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_FLAG_SECURE = "extra_flag_secure"
        const val EXTRA_SCREEN_SHARE = "extra_screen_share"
        const val EXTRA_REASON_VI = "extra_reason_vi"
        const val EXTRA_AUDIO_CALL_STATE = "extra_audio_call_state"
        private const val COOLDOWN_MS = 15_000L
        private const val MAX_EARLY_EVENTS = 10
        private const val DEFAULT_REASON_VI =
            "Phát hiện mở App Ngân hàng khi đang nghe điện thoại ngay sau khi nhận tiền giải ngân"
    }
}

@Composable
private fun CalmDownLockScreen(
    reasonHeadline: String,
    screenShareDetected: Boolean,
    audioCallState: AudioCallState,
    rescueCard: ServerEvent.RescueCard?,
    staleRescueCount: Int,
    escalation: EscalationStatus?,
    onEscalated: (EscalationStatus) -> Unit,
    onSpeak: (String) -> Unit,
    onReplayVoice: () -> Unit,
    onDismissSafe: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val startRealtime = remember { SystemClock.elapsedRealtime() }
    var remainingMs by remember { mutableLongStateOf(15_000L) }
    var selectedWarning by remember { mutableStateOf<String?>(null) }
    var serverHint by remember { mutableStateOf<String?>(null) }
    var evaluating by remember { mutableStateOf(false) }
    var lastEval by remember { mutableStateOf<ShieldRealtimeProtocol.EvaluateResult?>(null) }
    var escalating by remember { mutableStateOf(false) }
    var escalateError by remember { mutableStateOf<String?>(null) }

    val onChoice: (Choice) -> Unit = { choice ->
        // Cảnh báo offline hiện NGAY (an toàn trước), câu của server thay vào khi về.
        selectedWarning = choice.offlineWarningVi
        serverHint = null
        evaluating = true
        val hesitationMs = SystemClock.elapsedRealtime() - startRealtime
        scope.launch {
            val res = ShieldBackend.evaluate(context, choice, audioCallState, screenShareDetected, hesitationMs)
            evaluating = false
            if (res != null) {
                lastEval = res
                selectedWarning = res.messageVi
                serverHint = res.callbackHotlineHintVi
                if (res.ttsScriptVi.isNotBlank()) onSpeak(res.ttsScriptVi)
            }
        }
    }

    val onEscalate: () -> Unit = {
        escalating = true
        escalateError = null
        scope.launch {
            ShieldBackend.escalate(
                context,
                hsmState = lastEval?.nextHsmState ?: "S7_ESCALATED_SCAM_CONFIRMED",
                detectedAxes = lastEval?.detectedAxes.orEmpty(),
            ).onSuccess { res ->
                onEscalated(EscalationStatus(res.escalationId, res.guardiansTargeted))
            }.onFailure {
                escalateError = "Chưa gửi được báo động — hãy gọi trực tiếp cho người thân ngay."
            }
            escalating = false
        }
    }

    // EC-UX02: Chặn vuốt cạnh Android 14/15 suốt 15 giây bình tĩnh
    BackHandler(enabled = remainingMs > 0L) {
        // Cố ý chặn thoát theo phản xạ giật mình
    }

    // EC-UX03: Đếm ngược bằng đồng hồ đơn điệu elapsedRealtime (miễn nhiễm ANIMATOR_DURATION_SCALE = 0)
    LaunchedEffect(Unit) {
        while (remainingMs > 0L) {
            val elapsed = SystemClock.elapsedRealtime() - startRealtime
            remainingMs = (15_000L - elapsed).coerceAtLeast(0L)
            delay(100L)
        }
    }

    val remainingSec = ((remainingMs + 999L) / 1000L).toInt()
    val progress = ((15_000L - remainingMs).toFloat() / 15_000f).coerceIn(0f, 1f)

    Scaffold(
        containerColor = Color(0xFFFFFFFF),
        bottomBar = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
            ) {
                OutlinedButton(
                    onClick = onDismissSafe,
                    enabled = remainingMs <= 0L,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp),
                ) {
                    Text(
                        text = if (remainingMs > 0L) {
                            "Chờ ${remainingSec} giây để bình tĩnh..."
                        } else {
                            "Tôi đã bình tĩnh — Đóng màn hình này"
                        },
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            rescueCard?.let { card ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = Color(0xFFECFDF5)),
                ) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = "Tin nhắn khẩn từ ${card.guardianAlias}",
                            fontWeight = FontWeight.ExtraBold,
                            color = Color(0xFF065F46),
                        )
                        Text(text = card.messageVi, color = Color(0xFF064E3B), fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            if (staleRescueCount > 0) {
                Text(
                    text = StaleAlertPolicy.silentSummaryVi(staleRescueCount),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Color(0xFF475569),
                )
            }
            Icon(
                imageVector = Icons.Filled.Report,
                contentDescription = null,
                tint = Color(0xFFB91C1C),
            )
            Text(
                text = "KHÓA BÌNH TĨNH 15 GIÂY",
                style = MaterialTheme.typography.labelLarge,
                color = Color(0xFFB91C1C),
                fontWeight = FontWeight.ExtraBold,
            )
            Text(
                text = reasonHeadline,
                style = MaterialTheme.typography.headlineSmall,
                color = Color(0xFF7F1D1D),
                fontWeight = FontWeight.ExtraBold,
            )

            OutlinedButton(
                onClick = onReplayVoice,
                modifier = Modifier.height(48.dp),
            ) {
                Icon(Icons.Filled.VolumeUp, contentDescription = null)
                Spacer(Modifier.padding(horizontal = 4.dp))
                Text("Nghe lại giọng cảnh báo", fontWeight = FontWeight.Bold)
            }

            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF2F2)),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = if (remainingMs > 0L) "Còn lại: ${remainingSec} giây" else "Đã hết 15 giây bình tĩnh",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF991B1B),
                    )
                    LinearProgressIndicator(
                        progress = { progress },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(10.dp),
                        color = Color(0xFFB91C1C),
                    )
                    if (screenShareDetected) {
                        Text(
                            text = "Đang có ứng dụng xem màn hình — hãy TẮT chia sẻ màn hình ngay!",
                            color = Color(0xFFB91C1C),
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            Text(
                text = "Giao dịch chuyển tiền lúc này dùng để làm gì?",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )

            Choice.entries.forEach { choice ->
                ChoiceButton(label = choice.labelVi, enabled = !evaluating, onClick = { onChoice(choice) })
            }

            selectedWarning?.let { msg ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF2F2)),
                ) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(text = msg, color = Color(0xFF7F1D1D), fontWeight = FontWeight.Bold)
                        serverHint?.let { Text(text = it, color = Color(0xFF7F1D1D)) }
                    }
                }
            }

            Button(
                onClick = onEscalate,
                enabled = !escalating,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(56.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(0xFFB91C1C),
                    contentColor = Color.White,
                ),
            ) {
                Text(
                    text = if (escalating) "Đang gửi báo động..." else "Báo khẩn cấp cho người thân",
                    fontWeight = FontWeight.Bold,
                )
            }
            escalation?.let {
                Text(text = it.summaryVi(), color = Color(0xFF065F46), fontWeight = FontWeight.SemiBold)
            }
            escalateError?.let { Text(text = it, color = Color(0xFFB91C1C), fontWeight = FontWeight.SemiBold) }
        }
    }
}

@Composable
private fun ChoiceButton(label: String, enabled: Boolean = true, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier
            .fillMaxWidth()
            .height(60.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = Color(0xFF0F172A),
            contentColor = Color.White,
        ),
    ) {
        Text(label, fontWeight = FontWeight.SemiBold)
    }
}
