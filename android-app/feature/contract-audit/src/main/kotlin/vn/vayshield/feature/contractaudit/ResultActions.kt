package vn.vayshield.feature.contractaudit

import android.content.Context
import android.content.Intent
import android.net.Uri

/** Hợp đồng chung với module app (T05 đăng ký receiver nối tới ShieldController). */
object ContractAuditActions {
    const val ACTION_ARM_SHIELD = "vn.vayshield.action.ARM_SHIELD"
    const val EXTRA_SHIELD_SOURCE = "source"
    const val SOURCE_CONTRACT_AUDIT = "contract_audit"
    const val EMERGENCY_PHONE = "113"

    /** Gửi broadcast nội bộ (giới hạn trong package của app) để bật Khiên 24h. */
    fun armShield(context: Context) {
        context.sendBroadcast(
            Intent(ACTION_ARM_SHIELD)
                .setPackage(context.packageName)
                .putExtra(EXTRA_SHIELD_SOURCE, SOURCE_CONTRACT_AUDIT),
        )
    }

    /** Mở trình quay số (không tự gọi) tới đường dây nóng. */
    fun dialHotline(context: Context) {
        context.startActivity(
            Intent(Intent.ACTION_DIAL, Uri.parse("tel:$EMERGENCY_PHONE"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }
}

enum class VerdictColor { RED, YELLOW, GREEN }

enum class ResultActionKind { ARM_SHIELD, CALL_HOTLINE, RECALCULATE }

data class ResultAction(
    val kind: ResultActionKind,
    val label: String,
    val primary: Boolean,
)

/** No Dead Ends (File 5 §1.1): mỗi màu kết quả luôn có hành động tiếp theo. */
fun actionsFor(color: VerdictColor): List<ResultAction> = when (color) {
    VerdictColor.RED -> listOf(
        ResultAction(ResultActionKind.ARM_SHIELD, "Bật Khiên 24h", primary = true),
        ResultAction(ResultActionKind.CALL_HOTLINE, "Gọi đường dây nóng", primary = false),
    )
    VerdictColor.YELLOW -> listOf(
        ResultAction(ResultActionKind.RECALCULATE, "Sửa lại số liệu", primary = true),
        ResultAction(ResultActionKind.ARM_SHIELD, "Bật Khiên 24h khi nhận tiền", primary = false),
    )
    VerdictColor.GREEN -> listOf(
        ResultAction(ResultActionKind.ARM_SHIELD, "Bật Khiên 24h khi nhận tiền", primary = true),
    )
}
