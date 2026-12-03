package vn.vayshield.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DocumentScanner
import androidx.compose.material.icons.filled.LocalHospital
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import dagger.hilt.android.AndroidEntryPoint
import vn.vayshield.app.ui.OnboardingWizardScreen
import vn.vayshield.data.vault.crypto.DeviceKeystoreManager
import vn.vayshield.data.vault.network.VayShieldApiClient
import vn.vayshield.feature.apkguard.RestrictedSettingsWizardSheet
import vn.vayshield.feature.contractaudit.ContractAuditScreen
import vn.vayshield.feature.shield.DisbursementShieldForegroundService
import vn.vayshield.feature.shield.InterceptionActivity

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("vayshield_ui_prefs", Context.MODE_PRIVATE)
        val alreadyOnboarded = prefs.getBoolean("onboarding_done", false)

        setContent {
            // EC-UX01: Giới hạn trần fontScale = 1.35f tránh vỡ khung thẻ khi người lớn tuổi đặt chữ 200%
            val currentDensity = LocalDensity.current
            val cappedDensity = Density(
                density = currentDensity.density,
                fontScale = currentDensity.fontScale.coerceAtMost(1.35f),
            )
            CompositionLocalProvider(LocalDensity provides cappedDensity) {
                MaterialTheme {
                    var onboardingDone by remember { mutableStateOf(alreadyOnboarded) }
                    var showRestrictedWizard by remember { mutableStateOf(false) }

                    if (!onboardingDone) {
                        OnboardingWizardScreen(
                            onOpenRestrictedSettingsGuide = { showRestrictedWizard = true },
                            onFinish = {
                                prefs.edit().putBoolean("onboarding_done", true).apply()
                                onboardingDone = true
                            },
                        )
                    } else {
                        VayShieldMainShell(
                            onOpenRestrictedWizard = { showRestrictedWizard = true },
                        )
                    }

                    if (showRestrictedWizard) {
                        RestrictedSettingsWizardSheet(
                            onDismiss = { showRestrictedWizard = false },
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun VayShieldMainShell(
    onOpenRestrictedWizard: () -> Unit,
) {
    val context = LocalContext.current
    var selectedTab by remember { mutableIntStateOf(0) }
    // Khách mạng SSE + /recalculate ký ECDSA thiết bị; mất mạng thì màn hình tự tính offline.
    val apiClient = remember {
        VayShieldApiClient(BuildConfig.API_BASE_URL, DeviceKeystoreManager(context.applicationContext))
    }
    var shieldArmed by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = if (shieldArmed) "VayShield · Khiên 24h BẬT" else "VayShield AI",
                        fontWeight = FontWeight.ExtraBold,
                    )
                },
            )
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    icon = { Icon(Icons.Filled.DocumentScanner, contentDescription = null) },
                    label = { Text("Kiểm tra vay") },
                )
                NavigationBarItem(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    icon = { Icon(Icons.Filled.Shield, contentDescription = null) },
                    label = { Text("Khiên 24h") },
                )
                NavigationBarItem(
                    selected = selectedTab == 2,
                    onClick = { selectedTab = 2 },
                    icon = { Icon(Icons.Filled.LocalHospital, contentDescription = null) },
                    label = { Text("Cấp cứu 60p") },
                )
            }
        },
    ) { padding ->
        when (selectedTab) {
            0 -> ContractAuditScreen(
                apiClient = apiClient,
                onArmShieldRequested = {
                    DisbursementShieldForegroundService.startShield(
                        context = context,
                        enableFlagSecure = BuildConfig.ENABLE_FLAG_SECURE,
                    )
                    shieldArmed = true
                    selectedTab = 1
                },
                modifier = Modifier.padding(padding),
            )
            1 -> ShieldControlTab(
                shieldArmed = shieldArmed,
                onArmShield = {
                    DisbursementShieldForegroundService.startShield(
                        context = context,
                        enableFlagSecure = BuildConfig.ENABLE_FLAG_SECURE,
                    )
                    shieldArmed = true
                },
                onPreviewInterception = {
                    context.startActivity(
                        Intent(context, InterceptionActivity::class.java).apply {
                            putExtra(InterceptionActivity.EXTRA_FLAG_SECURE, BuildConfig.ENABLE_FLAG_SECURE)
                        },
                    )
                },
                onOpenRestrictedWizard = onOpenRestrictedWizard,
                modifier = Modifier.padding(padding),
            )
            else -> GoldenHourEmergencyTab(modifier = Modifier.padding(padding))
        }
    }
}

@Composable
private fun ShieldControlTab(
    shieldArmed: Boolean,
    onArmShield: () -> Unit,
    onPreviewInterception: () -> Unit,
    onOpenRestrictedWizard: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = "Khiên Bảo Vệ 24 Giờ (Trạm 3)",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.ExtraBold,
        )
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(
                containerColor = if (shieldArmed) Color(0xFFECFDF5) else Color(0xFFF8FAFC),
            ),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = if (shieldArmed) "KHIÊN 24H ĐANG BẬT" else "KHIÊN 24H CHƯA BẬT",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = if (shieldArmed) Color(0xFF065F46) else Color(0xFF334155),
                )
                Text(
                    text = "Tự động thăm dò thích nghi tiết kiệm pin (0 Hz khi tắt màn hình, 300 ms khi đang nghe cuộc gọi) và chặn chia sẻ màn hình bằng FLAG_SECURE.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }

        Button(
            onClick = onArmShield,
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF047857)),
        ) {
            Text(
                text = if (shieldArmed) "Gia hạn Khiên Bảo Vệ 24h" else "Bật Khiên Bảo Vệ 24h ngay",
                fontWeight = FontWeight.Bold,
            )
        }

        OutlinedButton(
            onClick = onPreviewInterception,
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
        ) {
            Text("Mở thử Màn hình Khóa Bình Tĩnh 15s (Offline)", fontWeight = FontWeight.Bold)
        }

        OutlinedButton(
            onClick = onOpenRestrictedWizard,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
        ) {
            Text("Hướng dẫn 3 chạm bật quyền Android 13–15", fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun GoldenHourEmergencyTab(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val hotlines = listOf(
        "Công an khẩn cấp (113)" to "113",
        "Vietcombank 24/7" to "1900545413",
        "VietinBank 24/7" to "1900558868",
        "BIDV 24/7" to "19009247",
        "Agribank 24/7" to "1900558818",
        "Techcombank 24/7" to "1800588822",
        "MB Bank 24/7" to "1900545426",
    )

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = "Cấp cứu 60 Phút Vàng",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.ExtraBold,
            color = Color(0xFF991B1B),
        )
        Text(
            text = "Tuyệt đối KHÔNG chuyển thêm bất kỳ khoản tiền nào nữa. Bấm gọi ngay tổng đài ngân hàng bên dưới để yêu cầu khóa thẻ / tra soát khẩn:",
            style = MaterialTheme.typography.bodyLarge,
        )
        hotlines.forEach { (label, phone) ->
            Button(
                onClick = {
                    context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone")))
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(56.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFB91C1C)),
            ) {
                Icon(Icons.Filled.Phone, contentDescription = null)
                Text("  $label — $phone", fontWeight = FontWeight.Bold)
            }
        }
    }
}
