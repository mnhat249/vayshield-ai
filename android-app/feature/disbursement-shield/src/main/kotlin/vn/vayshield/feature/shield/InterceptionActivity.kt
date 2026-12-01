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
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.util.Locale
import kotlinx.coroutines.delay

/**
 * Trạm 3C — Màn hình Chắn Độc Lập Khóa Bình Tĩnh 15 Giây (100% Material 3 Compose).
 *
 * 3 chốt chặn sống còn (File 5 §5.3):
 * 1. `FLAG_SECURE` làm mù chia sẻ màn hình Zalo/AnyDesk (`prodHardened=true`, `stageProjection=false`, EC-OPS02).
 * 2. `BackHandler(enabled = remainingMs > 0L)` khóa vuốt cạnh Android 14/15 suốt 15s (EC-UX02).
 * 3. Đồng hồ đơn điệu `SystemClock.elapsedRealtime()` chống tắt animation tiết kiệm pin (EC-UX03).
 * + Chạy 100% offline kèm giọng đọc `TextToSpeech` tiếng Việt (tự tắt nếu bật TalkBack — EC-UX16).
 */
class InterceptionActivity : ComponentActivity(), TextToSpeech.OnInitListener {

    private var tts: TextToSpeech? = null
    private var reasonText: String = DEFAULT_REASON_VI
    private var isTalkBackActive: Boolean = false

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

        val am = getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
        isTalkBackActive = am?.isTouchExplorationEnabled == true
        if (!isTalkBackActive) {
            tts = TextToSpeech(this, this)
        }

        setContent {
            MaterialTheme {
                CalmDownLockScreen(
                    reasonHeadline = reasonText,
                    screenShareDetected = screenShareDetected,
                    onReplayVoice = { speakWarning() },
                    onDismissSafe = { finish() },
                )
            }
        }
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
        tts?.stop()
        tts?.shutdown()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_FLAG_SECURE = "extra_flag_secure"
        const val EXTRA_SCREEN_SHARE = "extra_screen_share"
        const val EXTRA_REASON_VI = "extra_reason_vi"
        private const val COOLDOWN_MS = 15_000L
        private const val DEFAULT_REASON_VI =
            "Phát hiện mở App Ngân hàng khi đang nghe điện thoại ngay sau khi nhận tiền giải ngân"
    }
}

@Composable
private fun CalmDownLockScreen(
    reasonHeadline: String,
    screenShareDetected: Boolean,
    onReplayVoice: () -> Unit,
    onDismissSafe: () -> Unit,
) {
    val startRealtime = remember { SystemClock.elapsedRealtime() }
    var remainingMs by remember { mutableLongStateOf(15_000L) }
    var selectedWarning by remember { mutableStateOf<String?>(null) }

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

            ChoiceButton(
                label = "Hoàn trả / Hủy khoản vay vừa nhận theo hướng dẫn của nhân viên",
                onClick = {
                    selectedWarning = "CẢNH BÁO ĐỎ: Ngân hàng KHÔNG BAO GIỜ gọi yêu cầu bạn chuyển tiền sang tài khoản khác để hủy khoản vay. Cúp máy ngay lập tức!"
                },
            )
            ChoiceButton(
                label = "Xác minh tài khoản / Mở khóa lỗi hồ sơ để nhận lại tiền",
                onClick = {
                    selectedWarning = "CẢNH BÁO ĐỎ: Đây là kịch bản lừa đảo đóng băng giả mạo cực kỳ phổ biến. Tuyệt đối KHÔNG chuyển tiền!"
                },
            )
            ChoiceButton(
                label = "Mua sắm / Trả tiền sinh hoạt cá nhân (không liên quan khoản vay)",
                onClick = {
                    selectedWarning = "Hãy tự kiểm chứng lại người nhận tiền trước khi chuyển và tuyệt đối không làm theo hướng dẫn của người lạ qua điện thoại."
                },
            )

            selectedWarning?.let { msg ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF2F2)),
                ) {
                    Text(
                        text = msg,
                        modifier = Modifier.padding(14.dp),
                        color = Color(0xFF7F1D1D),
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun ChoiceButton(label: String, onClick: () -> Unit) {
    Button(
        onClick = onClick,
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
