package vn.vayshield.data.vault.network

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/**
 * Đọc 5 pha SSE của `POST /api/v1/audits/contract-stream` và phản hồi `/recalculate`
 * (tên trường khớp `contracts/sse-events.schema.json` + `contracts/openapi.yaml` từng ký tự).
 * Thuần Kotlin, không phụ thuộc Android → test được bằng JUnit trên JVM.
 */
object AuditStreamParser {
    private val json = Json { ignoreUnknownKeys = true }

    /** Bản rút gọn `VerdictSummary` đủ cho thẻ kết quả + giọng đọc. */
    data class Verdict(
        val verdictCode: String,
        val severity: String,
        val aprVn365Percent: Double?,
        val earXirrPercent: Double?,
        val lostWorkdays: Double?,
        val headlineVi: String,
        val ttsVoiceScript: String,
        val isInfiniteAdvanceFee: Boolean,
    )

    sealed interface Update {
        data class Sanitized(val auditId: String, val imageCount: Int, val blurOk: Boolean) : Update
        data class Phase(val eventName: String) : Update
        data class FieldsExtracted(
            val netDisbursedVnd: Long?,
            val nominalPrincipalVnd: Long?,
            val upfrontFeeVnd: Long?,
        ) : Update
        data class VerdictReady(val verdict: Verdict) : Update
        data class Explained(val headlineVi: String, val ttsVoiceScript: String) : Update
        data class Failed(val messageVi: String) : Update
        data object Ignored : Update
    }

    const val INFINITE_APR_SIGNAL = "INFINITE_APR_ADVANCE_FEE_SCAM"

    fun parseEvent(eventName: String, payloadJson: String): Update {
        val obj = runCatching { json.parseToJsonElement(payloadJson).jsonObject }.getOrNull()
            ?: return if (eventName == "audit.error") {
                Update.Failed(DEFAULT_ERROR_VI)
            } else {
                Update.Ignored
            }
        return when (eventName) {
            "audit.sanitized" -> {
                val id = obj.str("audit_id") ?: return Update.Failed(DEFAULT_ERROR_VI)
                Update.Sanitized(
                    auditId = id,
                    imageCount = obj.num("image_count")?.toInt() ?: 0,
                    blurOk = (obj["blur_ok"] as? JsonPrimitive)?.booleanOrNull ?: true,
                )
            }
            "audit.vietqr_decoded" -> Update.Phase(eventName)
            "audit.fields_extracted" -> Update.FieldsExtracted(
                netDisbursedVnd = obj.num("net_disbursed_vnd")?.toLong(),
                nominalPrincipalVnd = obj.num("nominal_principal_vnd")?.toLong(),
                upfrontFeeVnd = obj.num("upfront_fee_amount_vnd")?.toLong(),
            )
            "audit.verdict_computed" ->
                parseVerdict(obj)?.let { Update.VerdictReady(it) } ?: Update.Failed(DEFAULT_ERROR_VI)
            "audit.legal_explained" -> Update.Explained(
                headlineVi = obj.str("headline_vi").orEmpty(),
                ttsVoiceScript = obj.str("tts_voice_script").orEmpty(),
            )
            "audit.error" -> Update.Failed(obj.str("message_vi") ?: DEFAULT_ERROR_VI)
            else -> Update.Ignored
        }
    }

    /** Đọc `RecalculateResponse.verdict`. */
    fun parseRecalculateResponse(raw: String): Verdict? = runCatching {
        val obj = json.parseToJsonElement(raw).jsonObject
        (obj["verdict"] as? JsonObject)?.let(::parseVerdict)
    }.getOrNull()

    fun parseVerdict(v: JsonObject): Verdict? {
        val code = v.str("verdict_code") ?: return null
        return Verdict(
            verdictCode = code,
            severity = v.str("severity").orEmpty(),
            aprVn365Percent = v.num("apr_vn_365"),
            earXirrPercent = v.num("ear_xirr"),
            lostWorkdays = v.num("lost_workdays"),
            headlineVi = v.str("headline_vi").orEmpty(),
            ttsVoiceScript = v.str("tts_voice_script").orEmpty(),
            isInfiniteAdvanceFee = v.str("kernel_signal") == INFINITE_APR_SIGNAL,
        )
    }

    /** Thân `RecalculateRequest` (additionalProperties=false → chỉ gửi trường có trong hợp đồng). */
    fun buildRecalculateBody(
        netDisbursedVnd: Long,
        totalRepaymentVnd: Long?,
        tenureDays: Int?,
        upfrontFeeVnd: Long,
        editedFields: List<String>,
    ): String = buildJsonObject {
        put("net_disbursed_vnd", netDisbursedVnd.coerceAtLeast(0L))
        put("total_repayment_vnd", totalRepaymentVnd?.takeIf { it > 0L }?.let { JsonPrimitive(it) } ?: JsonNull)
        put("tenure_days", tenureDays?.takeIf { it in 1..3650 }?.let { JsonPrimitive(it) } ?: JsonNull)
        put("upfront_fee_amount_vnd", upfrontFeeVnd.coerceAtLeast(0L))
        put(
            "edited_fields",
            JsonArray(editedFields.take(20).map { JsonPrimitive(it) }),
        )
    }.toString()

    private fun JsonObject.str(key: String): String? =
        (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun JsonObject.num(key: String): Double? {
        val el: JsonElement = this[key] ?: return null
        return (el as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
    }

    const val DEFAULT_ERROR_VI =
        "Trợ lý chưa đọc được ảnh — hãy tự nhập 3 con số bên dưới để tính ngay trên máy."
}
