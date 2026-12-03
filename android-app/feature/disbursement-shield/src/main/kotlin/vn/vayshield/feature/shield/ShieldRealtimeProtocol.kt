package vn.vayshield.feature.shield

import java.time.Instant
import java.util.UUID
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * Hợp đồng Khiên 24h ↔ backend cho Android (thuần Kotlin, không I/O, test được trên JVM).
 * Tên trường khớp từng ký tự với `contracts/openapi.yaml` (ShieldArmRequest, EvaluateResponseRequest,
 * EscalateRequest) và `contracts/ws-protocol.json` (frame {type, frame_id, sent_at, payload}).
 */
object ShieldRealtimeProtocol {
    const val PATH_ARM = "/api/v1/shield/arm"
    const val PATH_EVALUATE = "/api/v1/shield/evaluate-response"
    const val PATH_ESCALATE = "/api/v1/shield/escalate"
    const val PATH_WS_TICKET = "/api/v1/ws-ticket"

    /** contracts/ws-protocol.json → x-escalation-cascade.ack_timeout_s */
    const val ACK_TIMEOUT_S = 10

    private val json = Json { ignoreUnknownKeys = true }

    /** 3 lựa chọn bất đối xứng của hộp thoại 15 giây — cùng `choice_id` với web. */
    enum class Choice(val choiceId: String, val labelVi: String, val offlineWarningVi: String) {
        REVERSAL(
            "ch_reversal",
            "Hoàn trả / Hủy khoản vay vừa nhận theo hướng dẫn của nhân viên",
            "CẢNH BÁO ĐỎ: Ngân hàng KHÔNG BAO GIỜ gọi yêu cầu bạn chuyển tiền sang tài khoản khác để hủy khoản vay. Cúp máy ngay lập tức!",
        ),
        VERIFY(
            "ch_verify",
            "Xác minh tài khoản / Mở khóa lỗi hồ sơ để nhận lại tiền",
            "CẢNH BÁO ĐỎ: Đây là kịch bản lừa đảo đóng băng giả mạo cực kỳ phổ biến. Tuyệt đối KHÔNG chuyển tiền!",
        ),
        PERSONAL(
            "ch_personal",
            "Mua sắm / Trả tiền sinh hoạt cá nhân (không liên quan khoản vay)",
            "Hãy tự kiểm chứng lại người nhận tiền trước khi chuyển và tuyệt đối không làm theo hướng dẫn của người lạ qua điện thoại.",
        ),
    }

    enum class AudioCallState {
        ACTIVE_CELLULAR, ACTIVE_VOIP, ENDED_WITHIN_180S, NONE;

        companion object {
            /** Từ `AudioManager` mode (NORMAL/IN_CALL/IN_COMM) + thời gian từ lúc cúp máy. */
            fun from(audioMode: String?, msSinceCallEnd: Long?): AudioCallState = when (audioMode) {
                "IN_CALL" -> ACTIVE_CELLULAR
                "IN_COMM" -> ACTIVE_VOIP
                else -> if (msSinceCallEnd != null && msSinceCallEnd in 0L..180_000L) ENDED_WITHIN_180S else NONE
            }

            fun parse(name: String?): AudioCallState = entries.firstOrNull { it.name == name } ?: NONE
        }
    }

    // --- REST bodies ------------------------------------------------------------------------

    fun armBody(clientEventId: String, disbursementAtIso: String?, durationHours: Int = 24): String =
        buildJsonObject {
            put("fiber_key", "default")
            put("trigger_origin", "STATION_3_NOTIF")
            put("amount_bucket_tier", JsonNull)
            put("disbursement_at", disbursementAtIso)
            put("shield_duration_hours", durationHours.coerceIn(1, 72))
            put("client_event_id", clientEventId)
        }.toString()

    fun evaluateBody(
        sessionId: String,
        choice: Choice,
        audioCallState: AudioCallState,
        screenShareDetected: Boolean,
        hesitationMs: Long,
        bankAppReopenCount: Int,
        utteranceText: String? = null,
    ): String = buildJsonObject {
        put("session_id", sessionId)
        put("challenge_id", "ch_${sessionId.take(12)}")
        put("choice_id", choice.choiceId)
        put("utterance_text", utteranceText?.trim()?.takeIf { it.isNotEmpty() }?.take(1000))
        put(
            "sensors",
            buildJsonObject {
                put("audio_call_state", audioCallState.name)
                put("screen_share_detected", screenShareDetected)
                put("hesitation_ms", hesitationMs.coerceIn(0L, 600_000L))
                put("bank_app_reopen_count", bankAppReopenCount.coerceIn(0, 1000))
            },
        )
    }.toString()

    /**
     * Zero-Amount Safe Envelope: chỉ trạng thái + trục, KHÔNG số tiền/tên công ty vay/STK.
     * [occurredAtIso] là thời điểm GỐC của sự kiện — nếu gửi bù từ Outbox sau khi mất mạng lâu,
     * backend thấy > 45 phút sẽ chỉ gom thành bản tin im lặng (S2-EC45), không rung chuông người thân.
     */
    fun escalateBody(
        sessionId: String,
        reason: String,
        hsmState: String,
        detectedAxes: List<String>,
        clientEventId: String,
        occurredAtIso: String,
    ): String = buildJsonObject {
        put("session_id", sessionId)
        put("reason", reason)
        put("hsm_state", hsmState)
        put("detected_axes", buildJsonArray { detectedAxes.distinct().take(10).forEach { add(JsonPrimitive(it)) } })
        put("client_event_id", clientEventId)
        put("occurred_at", occurredAtIso)
    }.toString()

    fun newClientEventId(prefix: String): String = "$prefix-${UUID.randomUUID()}"

    // --- REST responses ---------------------------------------------------------------------

    data class ArmResult(val sessionId: String, val hsmState: String, val shieldExpiresAt: String)

    data class EvaluateResult(
        val action: String,
        val detectedAxes: List<String>,
        val nextHsmState: String,
        val messageVi: String,
        val ttsScriptVi: String,
        val callbackHotlineHintVi: String?,
        val escalateRecommended: Boolean,
    )

    data class EscalateResult(
        val escalationId: String,
        val status: String,
        val guardiansTargeted: Int,
        val ackDeadlineAt: String,
    )

    data class WsTicket(val ticket: String, val wsPath: String)

    fun parseArm(body: String): ArmResult? = runCatching {
        val o = json.parseToJsonElement(body).jsonObject
        ArmResult(o.str("session_id")!!, o.str("hsm_state")!!, o.str("shield_expires_at")!!)
    }.getOrNull()

    fun parseEvaluate(body: String): EvaluateResult? = runCatching {
        val o = json.parseToJsonElement(body).jsonObject
        EvaluateResult(
            action = o.str("action")!!,
            detectedAxes = (o["detected_axes"] as? JsonArray).orEmpty()
                .mapNotNull { (it as? JsonObject)?.str("axis") },
            nextHsmState = o.str("next_hsm_state")!!,
            messageVi = o.str("message_vi")!!,
            ttsScriptVi = o.str("tts_script_vi").orEmpty(),
            callbackHotlineHintVi = o.str("callback_hotline_hint_vi"),
            escalateRecommended = o["escalate_recommended"]?.jsonPrimitive?.booleanOrNull == true,
        )
    }.getOrNull()

    fun parseEscalate(body: String): EscalateResult? = runCatching {
        val o = json.parseToJsonElement(body).jsonObject
        EscalateResult(
            escalationId = o.str("escalation_id")!!,
            status = o.str("status")!!,
            guardiansTargeted = o["guardians_targeted"]?.jsonPrimitive?.intOrNull ?: 0,
            ackDeadlineAt = o.str("ack_deadline_at").orEmpty(),
        )
    }.getOrNull()

    fun parseWsTicket(body: String): WsTicket? = runCatching {
        val o = json.parseToJsonElement(body).jsonObject
        WsTicket(o.str("ticket")!!, o.str("ws_path")!!)
    }.getOrNull()

    // --- WebSocket frames -------------------------------------------------------------------

    sealed interface ServerEvent {
        data class Hello(val ackTimeoutS: Int) : ServerEvent
        data class Ping(val serverTsMs: Long) : ServerEvent
        data class RescueCard(
            val rescueCardId: String,
            val escalationId: String?,
            val cardType: String,
            val guardianAlias: String,
            val messageVi: String,
            val ttsScriptVi: String,
            /** `sent_at` của frame (giữ nguyên khi server phát lại thẻ đã xếp hàng). */
            val sentAt: String?,
        ) : ServerEvent
        data class EscalationAcknowledged(
            val escalationId: String,
            val guardianAlias: String,
            val ackLatencyMs: Long,
            val messageVi: String,
        ) : ServerEvent
        data class EscalationFallback(
            val escalationId: String,
            val channel: String,
            val reason: String,
            val messageVi: String,
        ) : ServerEvent
        data class Error(val code: String, val messageVi: String) : ServerEvent
        data class Other(val type: String) : ServerEvent
    }

    fun parseServerFrame(text: String): ServerEvent? = runCatching {
        val frame = json.parseToJsonElement(text).jsonObject
        val type = frame.str("type") ?: return null
        val p = frame["payload"] as? JsonObject ?: JsonObject(emptyMap())
        when (type) {
            "SERVER_HELLO" -> ServerEvent.Hello(p["ack_timeout_s"]?.jsonPrimitive?.intOrNull ?: ACK_TIMEOUT_S)
            "SERVER_PING" -> ServerEvent.Ping(p["server_ts_ms"]?.jsonPrimitive?.longOrNull ?: 0L)
            "EVENT_RESCUE_CARD" -> ServerEvent.RescueCard(
                rescueCardId = p.str("rescue_card_id")!!,
                escalationId = p.str("escalation_id"),
                cardType = p.str("card_type")!!,
                guardianAlias = p.str("guardian_alias")!!,
                messageVi = p.str("message_vi")!!,
                ttsScriptVi = p.str("tts_script_vi").orEmpty(),
                sentAt = frame.str("sent_at"),
            )
            "EVENT_ESCALATION_ACKNOWLEDGED" -> ServerEvent.EscalationAcknowledged(
                escalationId = p.str("escalation_id")!!,
                guardianAlias = p.str("guardian_alias")!!,
                ackLatencyMs = p["ack_latency_ms"]?.jsonPrimitive?.longOrNull ?: 0L,
                messageVi = p.str("message_vi")!!,
            )
            "EVENT_ESCALATION_FALLBACK" -> ServerEvent.EscalationFallback(
                escalationId = p.str("escalation_id")!!,
                channel = p.str("channel")!!,
                reason = p.str("reason")!!,
                messageVi = p.str("message_vi")!!,
            )
            "SERVER_ERROR" -> ServerEvent.Error(p.str("code").orEmpty(), p.str("message_vi").orEmpty())
            else -> ServerEvent.Other(type)
        }
    }.getOrNull()

    fun clientFrame(type: String, payload: JsonObject, nowIso: String = Instant.now().toString()): String =
        buildJsonObject {
            put("type", type)
            put("frame_id", UUID.randomUUID().toString())
            put("sent_at", nowIso)
            put("payload", payload)
        }.toString()

    fun rescueCardAck(rescueCardId: String): String =
        clientFrame("CLIENT_RESCUE_CARD_ACK", buildJsonObject { put("rescue_card_id", rescueCardId) })

    fun pong(serverTsMs: Long): String =
        clientFrame("CLIENT_PONG", buildJsonObject { put("server_ts_ms", serverTsMs) })

    private fun JsonObject.str(key: String): String? =
        (this[key] as? JsonPrimitive)?.takeUnless { it is JsonNull }?.contentOrNull
}

/**
 * S2-EC45 (File 2 #45 "Stale Offline Alert Storm"): sự kiện khẩn quá 45 phút không còn đổ chuông/đọc to
 * giữa đêm mà gom vào 1 bản tin tóm tắt im lặng. Dùng cho thẻ giải cứu phát lại khi máy người vay
 * kết nối lại sau thời gian dài mất mạng.
 */
object StaleAlertPolicy {
    const val STALE_AFTER_MS: Long = 45L * 60L * 1000L

    fun isStale(sentAtIso: String?, nowEpochMs: Long): Boolean {
        val t = sentAtIso?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() } ?: return false
        return nowEpochMs - t > STALE_AFTER_MS
    }

    /** Chia thẻ thành (thẻ mới — đọc to, thẻ cũ — gom im lặng). Giữ thứ tự đến. */
    fun <T> partition(items: List<T>, nowEpochMs: Long, sentAt: (T) -> String?): Pair<List<T>, List<T>> =
        items.partition { !isStale(sentAt(it), nowEpochMs) }

    fun silentSummaryVi(staleCount: Int): String =
        "Có $staleCount tin nhắn cũ từ người thân đã được ghi nhận khi máy bạn mất mạng. " +
            "Hãy gọi lại cho người thân khi thuận tiện."
}

/**
 * Trạng thái báo động gửi người thân để hiện "ai đã xác nhận, lúc nào" trên màn hình khóa.
 */
data class EscalationStatus(
    val escalationId: String,
    val guardiansTargeted: Int,
    val ackBy: String? = null,
    val ackLatencyMs: Long? = null,
    val fallbackChannel: String? = null,
) {
    fun apply(event: ShieldRealtimeProtocol.ServerEvent): EscalationStatus = when (event) {
        is ShieldRealtimeProtocol.ServerEvent.EscalationAcknowledged ->
            if (event.escalationId != escalationId || ackBy != null) this
            else copy(ackBy = event.guardianAlias, ackLatencyMs = event.ackLatencyMs)
        is ShieldRealtimeProtocol.ServerEvent.EscalationFallback ->
            if (event.escalationId != escalationId) this else copy(fallbackChannel = event.channel)
        else -> this
    }

    fun summaryVi(): String = when {
        guardiansTargeted == 0 ->
            "Chưa có người thân nào liên kết. Hãy tắt cuộc gọi lạ và gọi ngay cho người nhà kiểm chứng!"
        ackBy != null ->
            "$ackBy đã nhận cảnh báo sau ${ackLatencyMs ?: 0} ms và đang liên hệ với bạn." +
                if (fallbackChannel == null) " Tin nhắn dự phòng đã hủy." else ""
        fallbackChannel != null ->
            "Chưa thấy người thân xác nhận trong ${ShieldRealtimeProtocol.ACK_TIMEOUT_S} giây — đã gửi " +
                (if (fallbackChannel == "EMAIL") "email" else "tin nhắn SMS") + " khẩn dự phòng."
        else -> "Đã gửi báo động tới $guardiansTargeted người thân, đang chờ xác nhận..."
    }
}
