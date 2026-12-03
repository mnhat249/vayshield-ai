package vn.vayshield.feature.contractaudit

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import vn.vayshield.core.hsm.CashFlowRecalculator
import vn.vayshield.data.vault.network.AuditStreamParser

class ShownVerdictTest {

    @Test
    fun `9 nhan phan quyet may chu quy ve dung 3 mau the`() {
        listOf("V_RED_ADVANCE_FEE", "V_RED_BRAND_SPOOF", "V_RED_BNPL_OR_STRAW_SCAM", "V_RED_CRIMINAL_USURY")
            .forEach { assertEquals(it, VerdictColor.RED, ShownVerdict.colorOf(it)) }
        listOf(
            "V_ORANGE_CIVIL_CAP_EXCEEDED",
            "V_ORANGE_PAWN_HIGH_FEE",
            "V_YELLOW_HIGH_COST_LICENSED",
            "V_AMBER_INCOMPLETE_DOC",
        ).forEach { assertEquals(it, VerdictColor.YELLOW, ShownVerdict.colorOf(it)) }
        assertEquals(VerdictColor.GREEN, ShownVerdict.colorOf("V_GREEN_TRANSPARENT"))
    }

    @Test
    fun `ket qua may chu thieu headline van co cau doc va giong noi`() {
        val v = AuditStreamParser.Verdict(
            verdictCode = "V_RED_CRIMINAL_USURY",
            severity = "RED",
            aprVn365Percent = 520.0,
            earXirrPercent = null,
            lostWorkdays = 10.0,
            headlineVi = "",
            ttsVoiceScript = "",
            isInfiniteAdvanceFee = false,
        )
        val shown = ShownVerdict.fromServer(v)
        assertTrue(shown.fromServer)
        assertTrue(shown.headlineVi.isNotBlank())
        assertEquals(shown.headlineVi, shown.ttsScript)
    }

    @Test
    fun `ket qua offline phi truoc khong doc so lai`() {
        val local = ShownVerdict.fromLocal(
            CashFlowRecalculator.calculateSimpleLoan(0L, 10_000_000L, 30, upfrontFeeVnd = 1_500_000L),
        )
        assertEquals(VerdictColor.RED, local.color)
        assertTrue(local.isInfiniteAdvanceFee)
        assertFalse(local.ttsScript.contains("phần trăm"))
        assertFalse(local.fromServer)
    }
}
