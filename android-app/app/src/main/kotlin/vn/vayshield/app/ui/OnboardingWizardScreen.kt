package vn.vayshield.app.ui

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Security
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * Onboarding Wizard 3 bước Value-First cho người mới trên Android (File 5 v4.0 §2.5):
 * - Bước 1: Cam kết "3 Không" (Không lưu OTP, Không giữ tiền, Không báo số tiền vay)
 * - Bước 2: Dùng ngay Trạm 2 (Chia sẻ ảnh Zalo → VayShield & ô Soi Vay Khẩn) — không cần quyền nhạy cảm!
 * - Bước 3: Bật Khiên 24h tự động (tùy chọn, có hướng dẫn 3 chạm vượt Restricted Settings Android 13–15)
 */
@Composable
fun OnboardingWizardScreen(
    onOpenRestrictedSettingsGuide: () -> Unit,
    onFinish: () -> Unit,
) {
    val context = LocalContext.current
    var step by remember { mutableIntStateOf(1) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(20.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            TextButton(onClick = onFinish) {
                Text("Bỏ qua, vào soi hợp đồng ngay →", fontWeight = FontWeight.Bold)
            }

            Text(
                text = "Bước $step / 3",
                style = MaterialTheme.typography.labelLarge,
                color = Color(0xFF047857),
                fontWeight = FontWeight.Bold,
            )

            when (step) {
                1 -> {
                    Icon(Icons.Filled.Lock, contentDescription = null, tint = Color(0xFF047857))
                    Text(
                        text = "Cam kết \"3 Không\" của VayShield",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.ExtraBold,
                    )
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(containerColor = Color(0xFFECFDF5)),
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text("• Không đọc hay lưu mã OTP ngân hàng.", style = MaterialTheme.typography.bodyLarge)
                            Text("• Không giữ hay yêu cầu chuyển tiền của bạn.", style = MaterialTheme.typography.bodyLarge)
                            Text("• Không báo số tiền vay cho bất kỳ ai.", style = MaterialTheme.typography.bodyLarge)
                        }
                    }
                }
                2 -> {
                    Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = Color(0xFF047857))
                    Text(
                        text = "Soi hợp đồng vay ngay — không cần cấp quyền phức tạp",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.ExtraBold,
                    )
                    Text(
                        text = "Bất cứ khi nào nhận ảnh hợp đồng hoặc mã QR trên Zalo, bạn chỉ cần bấm Chia sẻ → chọn VayShield, hoặc kéo thanh trên cùng bấm ô 'Soi Vay Khẩn'.",
                        style = MaterialTheme.typography.bodyLarge,
                    )
                }
                else -> {
                    Icon(Icons.Filled.Security, contentDescription = null, tint = Color(0xFF047857))
                    Text(
                        text = "Bật Khiên 24h tự động sau khi nhận tiền (Tùy chọn)",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.ExtraBold,
                    )
                    Text(
                        text = "Chỉ bật khi bạn muốn máy tự nhắc bình tĩnh 15 giây nếu có kẻ xấu gọi điện dụ chuyển tiền sau khi vay.",
                        style = MaterialTheme.typography.bodyLarge,
                    )
                    OutlinedButton(
                        onClick = {
                            runCatching {
                                context.startActivity(
                                    Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                    },
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                    ) {
                        Text("Mở quyền lọc thông báo giải ngân (Zero-OTP)", fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = onOpenRestrictedSettingsGuide,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                    ) {
                        Text("Máy báo 'Cài đặt bị hạn chế'? Xem hướng dẫn 3 chạm", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = {
                    if (step < 3) step += 1 else onFinish()
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(58.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF047857)),
            ) {
                Text(
                    text = when (step) {
                        1 -> "Bắt đầu thiết lập (1 phút)"
                        2 -> "Tiếp tục"
                        else -> "Hoàn tất — Vào VayShield ngay"
                    },
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
        }
    }
}
