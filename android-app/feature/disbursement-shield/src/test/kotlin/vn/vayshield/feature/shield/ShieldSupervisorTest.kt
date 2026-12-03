package vn.vayshield.feature.shield

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import vn.vayshield.core.hsm.BayesianRiskKernel
import vn.vayshield.core.hsm.HsmEvent
import vn.vayshield.core.hsm.HsmTransitionTable
import vn.vayshield.core.hsm.MultiFiberSupervisor

/** Mã EC: không có mã EC trong đặc tả. Dùng MultiFiberSupervisor thật (JVM thuần). */
class ShieldSupervisorTest {
    private val hour = 3_600_000L

    private fun evidence(at: Long, id: String) = BayesianRiskKernel.Evidence(
        kind = BayesianRiskKernel.EvidenceKind.DISBURSEMENT,
        atMonotonicMs = at,
        eventId = id,
    )

    @Test
    fun shield_second_evidence_on_same_fiber_is_rejected_new_key_accepted() {
        val sup = MultiFiberSupervisor()
        val first = sup.applyEvent("default", "s", HsmEvent.E4_HIGH_CONF_DISBURSEMENT_NOTIF, 0L, evidence(0L, "a"))
        assertTrue(first.accepted)
        val again = sup.applyEvent("default", "s", HsmEvent.E4_HIGH_CONF_DISBURSEMENT_NOTIF, hour, evidence(hour, "b"))
        assertFalse(again.accepted)

        val key = disbursementFiberKey(ShieldSource.MANUAL, null, 23 * hour)
        val renewed = sup.applyEvent(key, "s", HsmEvent.E4_HIGH_CONF_DISBURSEMENT_NOTIF, 23 * hour, evidence(23 * hour, "c"))
        assertTrue(renewed.accepted)

        val all = sup.allFibers().flatMap { it.evidence }
        assertEquals(2, all.size)
        assertTrue(BayesianRiskKernel.disbursementActive(all, 25 * hour))
        assertFalse(BayesianRiskKernel.disbursementActive(listOf(evidence(0L, "a")), 25 * hour))
        val eval = sup.evaluateDeviceRisk(25 * hour, BayesianRiskKernel.SensorContext())
        assertTrue(eval.scamProbability >= 0.0)
    }

    @Test
    fun shield_same_dedupe_hash_does_not_add_evidence_twice() {
        val sup = MultiFiberSupervisor()
        val key = disbursementFiberKey(ShieldSource.DISBURSEMENT_NOTIFICATION, "h1", 5L)
        assertEquals("disb-h1", key)
        assertTrue(sup.applyEvent(key, "s", HsmEvent.E4_HIGH_CONF_DISBURSEMENT_NOTIF, 5L, evidence(5L, "x")).accepted)
        val key2 = disbursementFiberKey(ShieldSource.DISBURSEMENT_NOTIFICATION, "h1", 99L)
        assertFalse(sup.applyEvent(key2, "s", HsmEvent.E4_HIGH_CONF_DISBURSEMENT_NOTIF, 99L, evidence(99L, "y")).accepted)
        assertEquals(1, sup.allFibers().flatMap { it.evidence }.size)
    }

    @Test
    fun shield_fiber_key_without_hash_uses_now_and_manual_uses_prefix() {
        assertEquals("disb-77", disbursementFiberKey(ShieldSource.DISBURSEMENT_NOTIFICATION, null, 77L))
        assertEquals("manual-77", disbursementFiberKey(ShieldSource.RESTORE, "h", 77L))
    }

    @Test
    fun shield_restore_evidence_is_backdated_to_original_arm_time() {
        val d = HsmTransitionTable.SHIELD_DEFAULT_MS
        // Bật gốc tại epoch 1000; hạn = 1000 + d; khôi phục lúc epoch 1000 + 2h, elapsedRealtime = 500.
        val at = evidenceAtMonotonic(ShieldSource.RESTORE, 500L, 1_000L + 2 * hour, 1_000L + d)
        assertEquals(500L - 2 * hour, at)
        assertEquals(500L - 2 * hour, evidenceAtMonotonic(null, 500L, 1_000L + 2 * hour, 1_000L + d))
    }

    @Test
    fun shield_fresh_arm_evidence_is_now() =
        assertEquals(500L, evidenceAtMonotonic(ShieldSource.MANUAL, 500L, 9_999L, 1L))

    @Test
    fun shield_valid_source_check() {
        assertTrue(isValidShieldSource(ShieldSource.CONTRACT_AUDIT))
        assertFalse(isValidShieldSource("hacker"))
    }
}
