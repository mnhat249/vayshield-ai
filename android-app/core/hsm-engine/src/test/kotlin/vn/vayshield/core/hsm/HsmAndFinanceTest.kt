package vn.vayshield.core.hsm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HsmAndFinanceTest {

    @Test
    fun `advance fee without disbursement returns infinite APR hard stop`() {
        val res = CashFlowRecalculator.calculateSimpleLoan(
            netDisbursedVnd = 0L,
            totalRepaymentVnd = 10_000_000L,
            tenureDays = 30,
            upfrontFeeVnd = 1_500_000L,
        )
        assertEquals(CashFlowRecalculator.OfflineVerdictCode.V_RED_ADVANCE_FEE, res.verdictCode)
        assertTrue(res.isInfiniteAdvanceFee)
        assertNull(res.aprVn365Percent)
    }

    @Test
    fun `black credit 8_5m net to 12m in 30 days exceeds 500 percent APR`() {
        val res = CashFlowRecalculator.calculateSimpleLoan(
            netDisbursedVnd = 8_500_000L,
            totalRepaymentVnd = 12_000_000L,
            tenureDays = 30,
            dailyWageVnd = 350_000L,
        )
        assertEquals(CashFlowRecalculator.OfflineVerdictCode.V_RED_CRIMINAL_USURY, res.verdictCode)
        assertNotNull(res.aprVn365Percent)
        assertEquals(500.98, res.aprVn365Percent!!, 0.25)
        assertEquals(10.0, res.lostWorkdays, 0.05)
    }

    @Test
    fun `golden hour plateau holds peak disbursement weight and forces orange floor`() {
        val t0 = 1_000_000L
        val ev = listOf(
            BayesianRiskKernel.Evidence(
                kind = BayesianRiskKernel.EvidenceKind.DISBURSEMENT,
                atMonotonicMs = t0,
                eventId = "disb-1",
            )
        )
        // 60 phút sau giải ngân, không gọi điện: vẫn áp sàn Mức Cam (S2-EC31)
        val eval = BayesianRiskKernel.evaluate(
            evidence = ev,
            nowMs = t0 + 60L * BayesianRiskKernel.MINUTE_MS,
            sensors = BayesianRiskKernel.SensorContext(audioMode = BayesianRiskKernel.AudioMode.NORMAL),
        )
        assertEquals(BayesianRiskKernel.RiskTier.ORANGE_SOFT_CHECK, eval.tier)
        assertTrue(eval.goldenHourFloorApplied)

        // Khi đang gọi Zalo + giải ngân -> chạm Đỏ (RED_HARD_INTERCEPTION)
        val redEval = BayesianRiskKernel.evaluate(
            evidence = ev,
            nowMs = t0 + 10L * BayesianRiskKernel.MINUTE_MS,
            sensors = BayesianRiskKernel.SensorContext(audioMode = BayesianRiskKernel.AudioMode.IN_COMM),
        )
        assertEquals(BayesianRiskKernel.RiskTier.RED_HARD_INTERCEPTION, redEval.tier)
        assertTrue(redEval.scamProbability >= 0.75)
    }

    @Test
    fun `hsm blocks premature T2 unlock and always accepts E11 golden hour triage`() {
        val sup = MultiFiberSupervisor()
        val t0 = 10_000L
        val arm = sup.applyEvent("f1", "s1", HsmEvent.E4_HIGH_CONF_DISBURSEMENT_NOTIF, t0)
        assertTrue(arm.accepted)
        assertEquals(HsmState.S4_SHIELD_ARMED_24H, sup.deviceState())

        // Tua đồng hồ / chưa đủ 24h không được tắt Khiên
        val earlyT2 = sup.applyEvent("f1", "s1", HsmEvent.T2_SHIELD_24H_COMPLETED, t0 + 3_600_000L)
        assertFalse(earlyT2.accepted)
        assertEquals(TransitionRejection.GUARD_TTL_NOT_REACHED, earlyT2.rejection)

        // Báo đã chuyển tiền ở bất kỳ trạng thái nào đều vào S9 cấp cứu
        val triage = sup.applyEvent("f1", "s1", HsmEvent.E11_USER_ALREADY_TRANSFERRED, t0 + 5_000_000L)
        assertTrue(triage.accepted)
        assertEquals(HsmState.S9_GOLDEN_HOUR_TRIAGE, sup.deviceState())
    }
}
