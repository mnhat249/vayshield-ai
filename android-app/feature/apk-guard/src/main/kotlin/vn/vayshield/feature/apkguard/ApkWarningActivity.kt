package vn.vayshield.feature.apkguard

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density

/**
 * Host Compose trong suốt cho [ApkWarningBottomSheet], mở từ thông báo Trạm 1 (contentIntent).
 *
 * Gói cần cảnh báo nằm ở extra [EXTRA_PACKAGE_NAME]. Activity `exported=false` (khai trong manifest
 * của module), extra vẫn được kiểm tra hình thức rồi kiểm định lại bằng `PackageManager` — không tin
 * phán quyết cũ kèm theo intent.
 */
class ApkWarningActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pkg = intent?.getStringExtra(EXTRA_PACKAGE_NAME)
            ?.takeIf { isPlausiblePackageName(it) && it != packageName }
        if (pkg == null) {
            // Extra thiếu/không hợp lệ: không phải luồng từ thông báo của chính app → đóng lặng lẽ.
            finish()
            return
        }
        val inspection = ApkGuardEvaluator.inspectInstalledPackage(this, pkg)

        if (inspection == null) {
            Toast.makeText(this, "Ứng dụng này không còn trên máy.", Toast.LENGTH_LONG).show()
            finish()
            return
        }
        if (!ApkGuardAlerts.isHighRisk(inspection.verdict)) {
            Toast.makeText(this, "Không còn phát hiện rủi ro cho ứng dụng này.", Toast.LENGTH_LONG).show()
            finish()
            return
        }

        setContent {
            // EC-UX01: giới hạn fontScale 1.35 như MainActivity để thẻ không vỡ khung khi chữ 200%.
            val current = LocalDensity.current
            val capped = Density(density = current.density, fontScale = current.fontScale.coerceAtMost(1.35f))
            CompositionLocalProvider(LocalDensity provides capped) {
                MaterialTheme {
                    ApkWarningBottomSheet(
                        inspection = inspection,
                        onUninstallClick = {
                            openAppDetailsForUninstall(inspection.packageName)
                            finish()
                        },
                        onDismiss = { finish() },
                    )
                }
            }
        }
    }

    /**
     * Mở trang Thông tin ứng dụng (có nút Gỡ cài đặt) thay vì `ACTION_DELETE`, để không phải xin
     * thêm quyền `REQUEST_DELETE_PACKAGES` (bắt buộc với targetSdk 28+).
     */
    private fun openAppDetailsForUninstall(targetPackage: String) {
        val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", targetPackage, null)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { startActivity(details) }.onFailure {
            runCatching {
                startActivity(
                    Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                )
            }
        }
    }

    companion object {
        /** Tên gói cần hiển thị cảnh báo (String). Dùng chung với `:app` (T05). */
        const val EXTRA_PACKAGE_NAME: String = "vn.vayshield.feature.apkguard.extra.PACKAGE_NAME"
    }
}
