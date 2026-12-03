package vn.vayshield.feature.contractaudit

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri

/** Hợp đồng chung với module app (T05 đăng ký receiver / intent-filter ở module app). */
object ContractAuditActions {
    const val ACTION_ARM_SHIELD = "vn.vayshield.action.ARM_SHIELD"
    const val ACTION_OPEN_EMERGENCY = "vn.vayshield.action.OPEN_EMERGENCY"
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

    /** Mở trình quay số (không tự gọi). Trả về false nếu máy không có trình quay số. */
    fun dialHotline(context: Context): Boolean = try {
        context.startActivity(
            Intent(Intent.ACTION_DIAL, Uri.parse("tel:$EMERGENCY_PHONE"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        true
    } catch (_: ActivityNotFoundException) {
        false
    }

    /**
     * Mở màn Cấp cứu; nếu app chưa có activity xử lý thì quay số 113.
     * Trả về false nếu cả hai đều không mở được.
     */
    fun openEmergency(context: Context): Boolean = try {
        context.startActivity(
            Intent(ACTION_OPEN_EMERGENCY)
                .setPackage(context.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        true
    } catch (_: ActivityNotFoundException) {
        dialHotline(context)
    }
}

enum class VerdictColor { RED, YELLOW, GREEN }

enum class ResultActionKind { STOP_TRANSACTION, OPEN_EMERGENCY, ARM_SHIELD, RECALCULATE }

data class ResultAction(
    val kind: ResultActionKind,
    val label: String,
    val primary: Boolean,
)

/** Nhắc riêng cho thẻ XANH (File 5 §2.1). */
const val GREEN_INSURANCE_REMINDER = "Kiểm tra không bị ép mua kèm bảo hiểm tự nguyện"

/** No Dead Ends (File 5 §1.1, §2.1): mỗi màu kết quả luôn có hành động tiếp theo. */
fun actionsFor(color: VerdictColor): List<ResultAction> = when (color) {
    VerdictColor.RED -> listOf(
        ResultAction(
            ResultActionKind.STOP_TRANSACTION,
            "Dừng giao dịch — không chuyển 1 đồng nào",
            primary = true,
        ),
        ResultAction(ResultActionKind.OPEN_EMERGENCY, "Tôi đã lỡ chuyển tiền rồi", primary = false),
    )
    VerdictColor.YELLOW -> listOf(
        ResultAction(
            ResultActionKind.ARM_SHIELD,
            "Nếu vẫn vay, bật Khiên Bảo Vệ 24h ngay",
            primary = true,
        ),
        ResultAction(ResultActionKind.RECALCULATE, "Sửa lại số liệu", primary = false),
    )
    VerdictColor.GREEN -> listOf(
        ResultAction(
            ResultActionKind.ARM_SHIELD,
            "Bật Khiên 24h bảo vệ sau khi nhận tiền",
            primary = true,
        ),
    )
}
