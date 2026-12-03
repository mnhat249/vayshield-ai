package vn.vayshield.data.vault.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AuditStreamParserTest {

    @Test
    fun `pha sanitized tra ve audit_id de goi recalculate`() {
        val u = AuditStreamParser.parseEvent(
            "audit.sanitized",
            """{"audit_id":"6f1c2d3e-0000-4000-8000-000000000001","image_count":2,"blur_ok":false,"elapsed_ms":120}""",
        )
        assertEquals(
            AuditStreamParser.Update.Sanitized("6f1c2d3e-0000-4000-8000-000000000001", 2, false),
            u,
        )
    }

    @Test
    fun `pha verdict_computed doc phi truoc vo han`() {
        val u = AuditStreamParser.parseEvent(
            "audit.verdict_computed",
            """{"verdict_code":"V_RED_ADVANCE_FEE","severity":"RED","kernel_signal":"INFINITE_APR_ADVANCE_FEE_SCAM","apr_vn_365":null,"lost_workdays":4.3}""",
        ) as AuditStreamParser.Update.VerdictReady
        assertTrue(u.verdict.isInfiniteAdvanceFee)
        assertNull(u.verdict.aprVn365Percent)
        assertEquals(4.3, u.verdict.lostWorkdays!!, 1e-9)
    }

    @Test
    fun `pha fields_extracted dien san o so tien`() {
        val u = AuditStreamParser.parseEvent(
            "audit.fields_extracted",
            """{"upfront_fee_demanded":false,"confidence":0.9,"net_disbursed_vnd":8500000,"upfront_fee_amount_vnd":null}""",
        )
        assertEquals(AuditStreamParser.Update.FieldsExtracted(8_500_000L, null, null), u)
    }

    @Test
    fun `audit_error va JSON hong deu ha cap ve form 3 o`() {
        val err = AuditStreamParser.parseEvent(
            "audit.error",
            """{"code":"AI_TIMEOUT","message_vi":"Ảnh mờ quá","trace_id":"t","retryable":true}""",
        )
        assertEquals(AuditStreamParser.Update.Failed("Ảnh mờ quá"), err)
        assertTrue(AuditStreamParser.parseEvent("audit.error", "not-json") is AuditStreamParser.Update.Failed)
        assertEquals(AuditStreamParser.Update.Ignored, AuditStreamParser.parseEvent("ping", "{}"))
    }

    @Test
    fun `phan hoi recalculate va than request khop hop dong`() {
        val v = AuditStreamParser.parseRecalculateResponse(
            """{"audit_id":"x","computed_in_ms":1.2,"llm_calls":0,"verdict":{"verdict_code":"V_ORANGE_CIVIL_CAP_EXCEEDED","severity":"ORANGE","apr_vn_365":45.5,"headline_vi":"h","tts_voice_script":"t"}}""",
        )
        assertNotNull(v)
        assertEquals(45.5, v!!.aprVn365Percent!!, 1e-9)
        assertFalse(v.isInfiniteAdvanceFee)

        val body = AuditStreamParser.buildRecalculateBody(8_500_000L, 12_000_000L, 30, 0L, listOf("net_disbursed_vnd"))
        assertEquals(
            """{"net_disbursed_vnd":8500000,"total_repayment_vnd":12000000,"tenure_days":30,"upfront_fee_amount_vnd":0,"edited_fields":["net_disbursed_vnd"]}""",
            body,
        )
        val empty = AuditStreamParser.buildRecalculateBody(0L, null, 0, 0L, emptyList())
        assertTrue(empty.contains("\"total_repayment_vnd\":null"))
        assertTrue(empty.contains("\"tenure_days\":null"))
    }
}
