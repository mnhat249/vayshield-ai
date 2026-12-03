package vn.vayshield.feature.contractaudit

import android.content.Context
import android.speech.tts.TextToSpeech
import android.view.accessibility.AccessibilityManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.text.NumberFormat
import java.util.Locale
import vn.vayshield.core.hsm.RolloverSpiral

private val VI_LOCALE = Locale("vi", "VN")

internal fun formatVnd(amount: Long): String = "${NumberFormat.getIntegerInstance(VI_LOCALE).format(amount)} đ"

/**
 * Dự phóng xoáy nợ khi không trả nổi gốc và phải gia hạn mỗi kỳ (File 2 §4.3, S2-EC15).
 * Kỳ gia hạn = thời hạn vay, phí gia hạn = tiền lãi + phí của 1 kỳ.
 * @return `null` khi không đủ số hoặc khoản vay không tốn chi phí.
 */
internal fun spiralFor(netDisbursedVnd: Long, totalRepaymentVnd: Long, upfrontFeeVnd: Long, tenureDays: Int) =
    (totalRepaymentVnd + upfrontFeeVnd - netDisbursedVnd)
        .takeIf { it > 0L && netDisbursedVnd > 0L && tenureDays > 0 }
        ?.let { RolloverSpiral.project(netDisbursedVnd, it, tenureDays) }

/**
 * Biểu đồ cột ngang 30–60–90 ngày bằng `LinearProgressIndicator` Material 3 (không tự vẽ Canvas — CLAUDE.md §4).
 * Mỗi cột có mô tả đầy đủ cho TalkBack.
 */
@Composable
fun DebtSpiralCard(spiral: RolloverSpiral.Result, tint: Color, modifier: Modifier = Modifier) {
    val maxBurden = spiral.projections.maxOf { it.totalBurdenVnd }.coerceAtLeast(1L)
    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Color(0xFFFFFFFF)),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                "Nếu không trả nổi và phải gia hạn liên tục",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            spiral.projections.forEach { p ->
                val label = "Sau ${p.horizonDays} ngày (${p.extensions} lần gia hạn): " +
                    "tổng phải trả ${formatVnd(p.totalBurdenVnd)}"
                Column(
                    Modifier.semantics(mergeDescendants = true) { contentDescription = label },
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(label, style = MaterialTheme.typography.bodyLarge)
                    LinearProgressIndicator(
                        progress = { (p.totalBurdenVnd.toFloat() / maxBurden.toFloat()).coerceIn(0f, 1f) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 12.dp),
                        color = tint,
                    )
                }
            }
            Text(
                "Riêng tiền phí đã bằng ${formatVnd(spiral.projections.last().cumulativeFeesVnd)} " +
                    "mà nợ gốc vẫn còn nguyên.",
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Bold,
                color = tint,
            )
        }
    }
}

/** Đọc to kết quả bằng TextToSpeech tiếng Việt; tự ẩn khi TalkBack đang bật (EC-UX16). */
@Composable
fun ListenVerdictButton(script: String, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val talkBackOn = remember { isTalkBackOn(context) }
    if (talkBackOn || script.isBlank()) return

    var ready by remember { mutableStateOf(false) }
    val tts = remember {
        var engine: TextToSpeech? = null
        engine = TextToSpeech(context.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                val lang = engine?.setLanguage(VI_LOCALE)
                ready = lang != TextToSpeech.LANG_MISSING_DATA && lang != TextToSpeech.LANG_NOT_SUPPORTED
                engine?.setSpeechRate(0.92f)
            }
        }
        checkNotNull(engine)
    }
    DisposableEffect(tts) {
        onDispose {
            tts.stop()
            tts.shutdown()
        }
    }

    OutlinedButton(
        onClick = { tts.speak(script, TextToSpeech.QUEUE_FLUSH, null, "vayshield_verdict") },
        enabled = ready,
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = null)
            Text(
                if (ready) "Nghe đọc kết quả" else "Máy chưa có giọng đọc tiếng Việt",
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

private fun isTalkBackOn(context: Context): Boolean {
    val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
    return am?.isTouchExplorationEnabled == true
}
