package vn.vayshield.feature.shield

import java.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import vn.vayshield.feature.shield.ShieldRealtimeProtocol.AudioCallState
import vn.vayshield.feature.shield.ShieldRealtimeProtocol.Choice
import vn.vayshield.feature.shield.ShieldRealtimeProtocol.ServerEvent

class ShieldRealtimeProtocolTest {
    private val sid = "01945000-2222-7222-8333-444455556666"
    private val esc = "01945000-1111-7222-8333-444455556666"
    private fun obj(s: String) = Json.parseToJsonElement(s).jsonObject

    @Test
    fun `evaluate body khớp EvaluateResponseRequest trong contracts`() {
        val o = obj(
            ShieldRealtimeProtocol.evaluateBody(sid, Choice.REVERSAL, AudioCallState.ACTIVE_VOIP, true, 4200, 1),
        )
        assertEquals(sid, o["session_id"]!!.jsonPrimitive.content)
        assertEquals("ch_reversal", o["choice_id"]!!.jsonPrimitive.content)
        assertEquals("ch_${sid.take(12)}", o["challenge_id"]!!.jsonPrimitive.content)
        assertEquals(JsonNull, o["utterance_text"])
        val sensors = o["sensors"]!!.jsonObject
        assertEquals("ACTIVE_VOIP", sensors["audio_call_state"]!!.jsonPrimitive.content)
        assertEquals("true", sensors["screen_share_detected"]!!.jsonPrimitive.content)
        assertEquals("4200", sensors["hesitation_ms"]!!.jsonPrimitive.content)
    }

    @Test
    fun `do du hesitation vuot 600000 ms bi kep lai, khong bi 422`() {
        val o = obj(ShieldRealtimeProtocol.evaluateBody(sid, Choice.VERIFY, AudioCallState.NONE, false, 9_999_999, 5000))
        val sensors = o["sensors"]!!.jsonObject
        assertEquals("600000", sensors["hesitation_ms"]!!.jsonPrimitive.content)
        assertEquals("1000", sensors["bank_app_reopen_count"]!!.jsonPrimitive.content)
    }

    @Test
    fun `escalate body Zero-Amount - chi co dung cac truong hop dong, khong so tien`() {
        val body = ShieldRealtimeProtocol.escalateBody(
            sessionId = sid,
            reason = "COERCION_DETECTED",
            hsmState = "S7_ESCALATED_SCAM_CONFIRMED",
            detectedAxes = listOf("C7", "C7", "C3"),
            clientEventId = "android-esc-1",
            occurredAtIso = "2026-12-03T02:00:00Z",
        )
        val o = obj(body)
        assertEquals(
            setOf("session_id", "reason", "hsm_state", "detected_axes", "client_event_id", "occurred_at"),
            o.keys,
        )
        assertEquals(listOf("C7", "C3"), o["detected_axes"]!!.jsonArray.map { it.jsonPrimitive.content })
        assertFalse(body.contains("amount"))
    }

    @Test
    fun `arm body dung TriggerOrigin STATION_3_NOTIF va kep so gio 1-72`() {
        val o = obj(ShieldRealtimeProtocol.armBody("android-arm-1", null, durationHours = 500))
        assertEquals("STATION_3_NOTIF", o["trigger_origin"]!!.jsonPrimitive.content)
        assertEquals("72", o["shield_duration_hours"]!!.jsonPrimitive.content)
        assertEquals(JsonNull, o["disbursement_at"])
    }

    @Test
    fun `parse EvaluateResponseResult`() {
        val res = ShieldRealtimeProtocol.parseEvaluate(
            """{"session_id":"$sid","action":"BLOCK_AND_ESCALATE","detected_axes":[{"axis":"C7","name":"x","confidence":0.9}],
               "computed_scam_prob":0.97,"next_hsm_state":"S7_ESCALATED_SCAM_CONFIRMED","message_vi":"Dừng lại!",
               "tts_script_vi":"Dừng lại","callback_hotline_hint_vi":null,"escalate_recommended":true,"follow_up_challenge":null}""",
        )!!
        assertEquals(listOf("C7"), res.detectedAxes)
        assertEquals("S7_ESCALATED_SCAM_CONFIRMED", res.nextHsmState)
        assertTrue(res.escalateRecommended)
        assertNull(res.callbackHotlineHintVi)
    }

    @Test
    fun `phan hoi loi hoac hong tra null, khong nem`() {
        assertNull(ShieldRealtimeProtocol.parseEvaluate("""{"error":{"code":"NOT_FOUND"}}"""))
        assertNull(ShieldRealtimeProtocol.parseArm("not json"))
        assertNull(ShieldRealtimeProtocol.parseServerFrame("{"))
    }

    @Test
    fun `parse EVENT_RESCUE_CARD giu sent_at cua frame`() {
        val e = ShieldRealtimeProtocol.parseServerFrame(
            """{"type":"EVENT_RESCUE_CARD","frame_id":"f","sent_at":"2026-12-03T02:00:00Z","payload":{
               "rescue_card_id":"r1","escalation_id":null,"card_type":"CALL_ME_NOW","guardian_alias":"Con trai",
               "message_vi":"Mẹ ơi dừng lại","tts_script_vi":"Mẹ ơi"}}""",
        ) as ServerEvent.RescueCard
        assertEquals("Con trai", e.guardianAlias)
        assertNull(e.escalationId)
        assertEquals("2026-12-03T02:00:00Z", e.sentAt)
    }

    @Test
    fun `ACK cua nguoi than - ai, sau bao lau, huy SMS`() {
        val ack = ShieldRealtimeProtocol.parseServerFrame(
            """{"type":"EVENT_ESCALATION_ACKNOWLEDGED","frame_id":"f","sent_at":"2026-12-03T02:00:00Z",
               "payload":{"escalation_id":"$esc","guardian_alias":"Con trai","ack_latency_ms":87,"message_vi":"ok"}}""",
        )!!
        val st = EscalationStatus(esc, guardiansTargeted = 1).apply(ack)
        assertEquals("Con trai", st.ackBy)
        assertEquals(87L, st.ackLatencyMs)
        assertTrue(st.summaryVi().contains("Con trai đã nhận cảnh báo sau 87 ms"))
        assertTrue(st.summaryVi().contains("Tin nhắn dự phòng đã hủy"))
    }

    @Test
    fun `chi nguoi than DAU TIEN duoc ghi nhan, ACK cua bao dong khac bi bo qua`() {
        fun ack(id: String, who: String) = ServerEvent.EscalationAcknowledged(id, who, 10, "ok")
        val st = EscalationStatus(esc, 2).apply(ack("khac", "Chị")).apply(ack(esc, "Con")).apply(ack(esc, "Bố"))
        assertEquals("Con", st.ackBy)
    }

    @Test
    fun `qua 10 giay khong ACK - fallback SMS`() {
        val st = EscalationStatus(esc, 1).apply(ServerEvent.EscalationFallback(esc, "SMS", "ACK_TIMEOUT", "x"))
        assertTrue(st.summaryVi().contains("tin nhắn SMS"))
        assertTrue(EscalationStatus(esc, 0).summaryVi().startsWith("Chưa có người thân"))
    }

    @Test
    fun `client frame dung khung contract`() {
        val o = obj(ShieldRealtimeProtocol.rescueCardAck("r1"))
        assertEquals("CLIENT_RESCUE_CARD_ACK", o["type"]!!.jsonPrimitive.content)
        assertEquals("r1", o["payload"]!!.jsonObject["rescue_card_id"]!!.jsonPrimitive.content)
        assertTrue(o.containsKey("frame_id") && o.containsKey("sent_at"))
        assertEquals("123", obj(ShieldRealtimeProtocol.pong(123))["payload"]!!.jsonObject["server_ts_ms"]!!.jsonPrimitive.content)
    }

    @Test
    fun `AudioCallState tu AudioManager mode`() {
        assertEquals(AudioCallState.ACTIVE_CELLULAR, AudioCallState.from("IN_CALL", null))
        assertEquals(AudioCallState.ACTIVE_VOIP, AudioCallState.from("IN_COMM", null))
        assertEquals(AudioCallState.ENDED_WITHIN_180S, AudioCallState.from("NORMAL", 180_000))
        assertEquals(AudioCallState.NONE, AudioCallState.from("NORMAL", 180_001))
        assertEquals(AudioCallState.NONE, AudioCallState.parse("rác"))
    }

    @Test
    fun `backoff noi lai 1s 2s 4s 8s toi da 12s`() {
        assertEquals(listOf(1000L, 2000L, 4000L, 8000L, 12000L, 12000L), (0..5).map { ShieldBackend.backoffMs(it) })
    }

    // --- S2-EC45 ---------------------------------------------------------------------------

    @Test
    fun `S2-EC45 dung 45 phut chua cu, 45 phut + 1ms la cu`() {
        val t0 = Instant.parse("2026-12-03T02:00:00Z")
        val now45 = t0.toEpochMilli() + StaleAlertPolicy.STALE_AFTER_MS
        assertFalse(StaleAlertPolicy.isStale(t0.toString(), now45))
        assertTrue(StaleAlertPolicy.isStale(t0.toString(), now45 + 1))
        assertFalse(StaleAlertPolicy.isStale(null, now45))
        assertFalse(StaleAlertPolicy.isStale("không-phải-ngày", now45))
    }

    @Test
    fun `S2-EC45 10 the phat lai luc 2h sang - chi the moi duoc doc to, the cu gom 1 dong im lang`() {
        val now = Instant.parse("2026-12-03T19:00:00Z").toEpochMilli()
        val sentAts = (0 until 9).map { Instant.parse("2026-12-03T07:00:00Z").plusSeconds(it * 60L).toString() } +
            Instant.parse("2026-12-03T18:59:30Z").toString()
        val (fresh, stale) = StaleAlertPolicy.partition(sentAts, now) { it }
        assertEquals(1, fresh.size)
        assertEquals(9, stale.size)
        assertTrue(StaleAlertPolicy.silentSummaryVi(stale.size).startsWith("Có 9 tin nhắn cũ"))
    }
}
