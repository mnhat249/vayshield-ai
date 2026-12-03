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

    private val bank = "com.bank.a"

    @Test
    fun shield_one_open_seen_over_five_scans_counts_once() {
        val c = BankReturnCounter()
        val counted = (1..5).count { c.onResumed(bank, true, 10_000L) }
        assertEquals(1, counted)
    }

    @Test
    fun shield_three_activities_same_bank_package_count_once() {
        val c = BankReturnCounter()
        val n = listOf(1L, 2L, 3L).count { c.onResumed(bank, true, it) }
        assertEquals(1, n)
    }

    @Test
    fun shield_bank_launcher_bank_counts_twice() {
        val c = BankReturnCounter()
        var n = 0
        if (c.onResumed(bank, true, 1L)) n++
        if (c.onResumed("launcher", false, 2L)) n++
        if (c.onResumed(bank, true, 3L)) n++
        assertEquals(2, n)
    }

    @Test
    fun shield_bank_a_to_bank_b_counts_twice() {
        val c = BankReturnCounter()
        assertTrue(c.onResumed("com.bank.a", true, 1L))
        assertTrue(c.onResumed("com.bank.b", true, 2L))
    }
}
