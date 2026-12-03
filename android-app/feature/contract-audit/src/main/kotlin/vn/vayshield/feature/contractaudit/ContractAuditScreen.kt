package vn.vayshield.feature.contractaudit

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.Report
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import vn.vayshield.core.hsm.CashFlowRecalculator

/**
 * Trạm 2 — Màn hình Soi hợp đồng & Tính lãi tất định cục bộ (100% Jetpack Compose Material 3).
 *
 * - Dùng `ActivityResultContracts.PickMultipleVisualMedia(4)` (EC-UX17, không cần quyền kho ảnh).
 * - Hỗ trợ `imePadding()` chống bàn phím che nút Tính lại (EC-UX10).
 * - Phân biệt cảnh báo bằng cả hình khối icon + chữ đậm AAA (EC-UX07).
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ContractAuditScreen(
    sharedImages: List<Uri> = emptyList(),
    dailyWageVnd: Long = CashFlowRecalculator.DEFAULT_DAILY_WAGE_VND,
    onArmShieldRequested: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var pickedUris by remember(sharedImages) { mutableStateOf(sharedImages) }
    var showManualCalculator by remember { mutableStateOf(false) }

    var netText by remember { mutableStateOf("") }
    var repayText by remember { mutableStateOf("") }
    var daysText by remember { mutableStateOf("30") }
    var upfrontText by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<CashFlowRecalculator.RecalculationResult?>(null) }

    var showStopDialog by remember { mutableStateOf(false) }
    var dialFailed by remember { mutableStateOf(false) }
    var recalcTick by remember { mutableIntStateOf(0) }
    val bringIntoViewRequester = remember { BringIntoViewRequester() }
    val focusRequester = remember { FocusRequester() }

    // "Sửa lại số liệu": cuộn tới form rồi focus ô đầu tiên (form đã được hiện trước khi tick đổi).
    LaunchedEffect(recalcTick) {
        if (recalcTick > 0) {
            bringIntoViewRequester.bringIntoView()
            focusRequester.requestFocus()
        }
    }

    val mediaPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickMultipleVisualMedia(maxItems = 4),
    ) { uris ->
        if (uris.isNotEmpty()) {
            pickedUris = uris.take(4)
        }
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(
            text = "Kiểm tra hợp đồng vay trước khi ký",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.ExtraBold,
        )
        Text(
            text = "Chọn 1–4 ảnh chụp hợp đồng hoặc tin nhắn Zalo. Không lưu ảnh nhạy cảm hay mã OTP.",
            style = MaterialTheme.typography.bodyLarge,
            color = Color(0xFF334155),
        )

        // 1 NÚT CHÍNH KHỔNG LỒ (One Primary Action Per Screen — File 5 v4.0 §1.1)
        Button(
            onClick = {
                mediaPicker.launch(
                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                )
            },
            modifier = Modifier
                .fillMaxWidth()
                .height(60.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF047857)),
        ) {
            Icon(Icons.Filled.PhotoLibrary, contentDescription = null)
            Spacer(Modifier.padding(horizontal = 4.dp))
            Text(
                text = if (pickedUris.isEmpty()) {
                    "Chọn 1–4 ảnh hợp đồng vay"
                } else {
                    "Đã chọn ${pickedUris.size}/4 ảnh — Bấm đổi ảnh"
                },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
        }

        OutlinedButton(
            onClick = { showManualCalculator = !showManualCalculator },
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
        ) {
            Icon(Icons.Filled.Calculate, contentDescription = null)
            Spacer(Modifier.padding(horizontal = 4.dp))
            Text(
                text = "App vay chặn chụp ảnh? Tự nhập 3 con số tính ngay",
                fontWeight = FontWeight.Bold,
            )
        }

        if (showManualCalculator || pickedUris.isNotEmpty()) {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .bringIntoViewRequester(bringIntoViewRequester),
                colors = CardDefaults.cardColors(containerColor = Color(0xFFF8FAFC)),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "Tính lãi thực tế tức thì trên máy (hoạt động cả khi mất mạng)",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    OutlinedTextField(
                        value = netText,
                        onValueChange = { netText = it.filter(Char::isDigit) },
                        label = { Text("Tiền thực nhận về tài khoản (VND)") },
                        placeholder = { Text("Ví dụ: 8500000") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .focusRequester(focusRequester),
                    )
                    OutlinedTextField(
                        value = repayText,
                        onValueChange = { repayText = it.filter(Char::isDigit) },
                        label = { Text("Tổng số tiền phải trả lại (VND)") },
                        placeholder = { Text("Ví dụ: 12000000") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = daysText,
                        onValueChange = { daysText = it.filter(Char::isDigit) },
                        label = { Text("Số ngày vay") },
                        placeholder = { Text("Ví dụ: 30") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = upfrontText,
                        onValueChange = { upfrontText = it.filter(Char::isDigit) },
                        label = { Text("Phí đòi đóng trước (nếu có, VND)") },
                        placeholder = { Text("Bỏ trống nếu không có") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            result = CashFlowRecalculator.calculateSimpleLoan(
                                netDisbursedVnd = netText.toLongOrNull() ?: 0L,
                                totalRepaymentVnd = repayText.toLongOrNull() ?: 0L,
                                tenureDays = daysText.toIntOrNull() ?: 0,
                                upfrontFeeVnd = upfrontText.toLongOrNull() ?: 0L,
                                dailyWageVnd = dailyWageVnd,
                            )
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp),
                    ) {
                        Text("Tính lãi suất thật ngay (<2ms)", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        result?.let { r ->
            val isRed = r.verdictCode == CashFlowRecalculator.OfflineVerdictCode.V_RED_ADVANCE_FEE ||
                r.verdictCode == CashFlowRecalculator.OfflineVerdictCode.V_RED_CRIMINAL_USURY
            val isGreen = r.verdictCode == CashFlowRecalculator.OfflineVerdictCode.V_GREEN_TRANSPARENT
            val bg = when {
                isRed -> Color(0xFFFEF2F2)
                isGreen -> Color(0xFFECFDF5)
                else -> Color(0xFFFFFBEB)
            }
            val fg = when {
                isRed -> Color(0xFF991B1B)
                isGreen -> Color(0xFF065F46)
                else -> Color(0xFF92400E)
            }
            val icon = when {
                isRed -> Icons.Filled.Report
                isGreen -> Icons.Filled.Shield
                else -> Icons.Filled.Warning
            }

            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = bg),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(icon, contentDescription = null, tint = fg)
                        Text(
                            text = r.headlineVi,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.ExtraBold,
                            color = fg,
                        )
                    }
                    Text(
                        text = if (r.isInfiniteAdvanceFee) {
                            "Lãi suất: Lừa đảo phí trước (vô hạn — không hợp lệ)"
                        } else {
                            "Lãi thực tế quy ra năm: ${r.aprVn365Percent?.let { "${it.toInt()}%/năm" } ?: "Chưa đủ số"}"
                        },
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = "Tiền lãi & phí tương đương: ${"%.1f".format(r.lostWorkdays)} ngày công lao động",
                        style = MaterialTheme.typography.bodyLarge,
                    )
                    val verdictColor = when {
                        isRed -> VerdictColor.RED
                        isGreen -> VerdictColor.GREEN
                        else -> VerdictColor.YELLOW
                    }
                    if (isGreen) {
                        Text(
                            text = GREEN_INSURANCE_REMINDER,
                            style = MaterialTheme.typography.bodyLarge,
                            color = fg,
                        )
                    }
                    actionsFor(verdictColor).forEach { action ->
                        val onClick: () -> Unit = {
                            when (action.kind) {
                                ResultActionKind.STOP_TRANSACTION -> showStopDialog = true
                                ResultActionKind.OPEN_EMERGENCY -> {
                                    if (!ContractAuditActions.openEmergency(context)) dialFailed = true
                                }
                                ResultActionKind.ARM_SHIELD -> onArmShieldRequested()
                                ResultActionKind.RECALCULATE -> {
                                    showManualCalculator = true
                                    recalcTick += 1
                                }
                            }
                        }
                        if (action.primary) {
                            Button(
                                onClick = onClick,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 56.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = fg),
                            ) {
                                Text(action.label, fontWeight = FontWeight.Bold)
                            }
                        } else {
                            OutlinedButton(
                                onClick = onClick,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp),
                            ) {
                                Text(action.label, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                    if (dialFailed) {
                        Text(
                            text = "Không mở được trình quay số. Hãy tự gọi Công an: ${ContractAuditActions.EMERGENCY_PHONE}",
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.Bold,
                            color = fg,
                        )
                    }
                    if (showStopDialog) {
                        AlertDialog(
                            onDismissRequest = { showStopDialog = false },
                            title = { Text("Dừng lại ngay", fontWeight = FontWeight.Bold) },
                            text = {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("• Không chuyển thêm bất kỳ khoản tiền nào.")
                                    Text("• Không đọc mã OTP cho bất kỳ ai.")
                                    Text("• Không cài ứng dụng theo đường link họ gửi.")
                                }
                            },
                            confirmButton = {
                                Button(
                                    onClick = { showStopDialog = false },
                                    modifier = Modifier.heightIn(min = 48.dp),
                                ) { Text("Tôi đã hiểu") }
                            },
                            dismissButton = {
                                OutlinedButton(
                                    onClick = {
                                        if (!ContractAuditActions.dialHotline(context)) dialFailed = true
                                        showStopDialog = false
                                    },
                                    modifier = Modifier.heightIn(min = 48.dp),
                                ) { Text("Gọi Công an 113") }
                            },
                        )
                    }
                }
            }
        }
    }
}
