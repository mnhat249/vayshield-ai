package vn.vayshield.feature.contractaudit

import vn.vayshield.core.hsm.CashFlowRecalculator
import vn.vayshield.data.vault.network.AuditStreamParser

/**
 * Một kết quả hiển thị trên thẻ — đến từ máy chủ (SSE / `/recalculate`) hoặc bộ tính offline.
 * Gộp 2 nguồn để thẻ ĐỎ/VÀNG/XANH, nút hành động và giọng đọc giống hệt web (File 5).
 */
data class ShownVerdict(
    val color: VerdictColor,
    val headlineVi: String,
    val isInfiniteAdvanceFee: Boolean,
    val aprVn365Percent: Double?,
    val lostWorkdays: Double?,
    val ttsScript: String,
    val fromServer: Boolean,
) {
    companion object {
        fun colorOf(verdictCode: String): VerdictColor = when {
            verdictCode.startsWith("V_RED") -> VerdictColor.RED
            verdictCode == "V_GREEN_TRANSPARENT" -> VerdictColor.GREEN
            else -> VerdictColor.YELLOW
        }

        fun fromLocal(r: CashFlowRecalculator.RecalculationResult): ShownVerdict {
            val apr = r.aprVn365Percent
            val tts = buildString {
                append(r.headlineVi)
                if (!r.isInfiniteAdvanceFee && apr != null) append(" Lãi thực tế khoảng ${apr.toInt()} phần trăm một năm.")
                if (r.lostWorkdays > 0.0) append(" Bằng khoảng ${"%.0f".format(r.lostWorkdays)} ngày công lao động.")
            }
            return ShownVerdict(
                color = colorOf(r.verdictCode.name),
                headlineVi = r.headlineVi,
                isInfiniteAdvanceFee = r.isInfiniteAdvanceFee,
                aprVn365Percent = apr,
                lostWorkdays = r.lostWorkdays,
                ttsScript = tts,
                fromServer = false,
            )
        }

        fun fromServer(v: AuditStreamParser.Verdict, fallbackHeadline: String = ""): ShownVerdict =
            ShownVerdict(
                color = colorOf(v.verdictCode),
                headlineVi = v.headlineVi.ifBlank { fallbackHeadline.ifBlank { defaultHeadline(v.verdictCode) } },
                isInfiniteAdvanceFee = v.isInfiniteAdvanceFee,
                aprVn365Percent = v.aprVn365Percent,
                lostWorkdays = v.lostWorkdays,
                ttsScript = v.ttsVoiceScript.ifBlank { v.headlineVi.ifBlank { defaultHeadline(v.verdictCode) } },
                fromServer = true,
            )

        private fun defaultHeadline(code: String): String = when (colorOf(code)) {
            VerdictColor.RED -> "NGUY HIỂM: Hợp đồng có dấu hiệu lừa đảo hoặc lãi cắt cổ."
            VerdictColor.GREEN -> "MINH BẠCH: Lãi thực tế trong ngưỡng an toàn."
            VerdictColor.YELLOW -> "CẦN CÂN NHẮC: Chi phí vay cao hoặc hợp đồng thiếu thông tin."
        }
    }
}
