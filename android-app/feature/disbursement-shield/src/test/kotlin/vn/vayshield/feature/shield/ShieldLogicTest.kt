package vn.vayshield.feature.shield

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mã EC: không có mã EC trong đặc tả. */
class ShieldLogicTest {
    private val day = vn.vayshield.core.hsm.HsmTransitionTable.SHIELD_DEFAULT_MS

    @Test
    fun shield_manual_first_time_adds_evidence() =
        assertTrue(shouldAddDisbursementEvidence(ShieldSource.MANUAL, false))

    @Test
    fun shield_manual_when_evidence_active_does_not_add() =
        assertFalse(shouldAddDisbursementEvidence(ShieldSource.MANUAL, true))

    @Test
    fun shield_restore_with_empty_supervisor_adds_evidence() {
        assertTrue(shouldAddDisbursementEvidence(ShieldSource.RESTORE, false))
        assertTrue(shouldAddDisbursementEvidence(null, false))
    }

    @Test
    fun shield_disbursement_notification_always_adds() {
        assertTrue(shouldAddDisbursementEvidence(ShieldSource.DISBURSEMENT_NOTIFICATION, true))
        assertTrue(shouldAddDisbursementEvidence(ShieldSource.DISBURSEMENT_NOTIFICATION, false))
    }

    @Test
    fun shield_manual_and_contract_audit_write_new_expiry() {
        assertEquals(1_000L + day, resolveExpiry(ShieldSource.MANUAL, null, 1_000L))
        assertEquals(1_000L + day, resolveExpiry(ShieldSource.CONTRACT_AUDIT, 5L, 1_000L))
        assertEquals(1_000L + day, resolveExpiry(ShieldSource.DISBURSEMENT_NOTIFICATION, null, 1_000L))
    }

    @Test
    fun shield_restore_keeps_saved_expiry_when_still_valid() =
        assertEquals(5_000L, resolveExpiry(ShieldSource.RESTORE, 5_000L, 1_000L))

    @Test
    fun shield_restore_or_null_intent_expired_or_missing_stops_service() {
        assertNull(resolveExpiry(ShieldSource.RESTORE, 1_000L, 1_000L))
        assertNull(resolveExpiry(ShieldSource.RESTORE, null, 1_000L))
        assertNull(resolveExpiry(null, 500L, 1_000L))
    }

    @Test
    fun shield_null_intent_restart_does_not_renew() =
        assertEquals(5_000L, resolveExpiry(null, 5_000L, 1_000L))

    @Test
    fun shield_one_open_seen_over_five_scans_counts_once() {
        val d = ResumeEventDeduper()
        val counted = (1..5).count { d.shouldCount(10_000L) }
        assertEquals(1, counted)
    }

    @Test
    fun shield_two_distinct_opens_count_twice() {
        val d = ResumeEventDeduper()
        var n = 0
        repeat(3) { if (d.shouldCount(10_000L)) n++ }
        repeat(3) { if (d.shouldCount(50_000L)) n++ }
        assertEquals(2, n)
    }
}
