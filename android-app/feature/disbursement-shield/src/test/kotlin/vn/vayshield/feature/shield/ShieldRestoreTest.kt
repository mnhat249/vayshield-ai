package vn.vayshield.feature.shield

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Khôi phục Khiên sau reboot (BootAndUpdateRecoveryReceiver).
 * Mã EC: không có mã EC trong đặc tả.
 */
class ShieldRestoreTest {
    @Test
    fun shield_restore_true_when_not_expired() = assertTrue(shouldRestore(1_000L, 2_000L))

    @Test
    fun shield_restore_false_when_expired() {
        assertFalse(shouldRestore(2_000L, 2_000L))
        assertFalse(shouldRestore(3_000L, 2_000L))
    }

    @Test
    fun shield_restore_false_when_null() = assertFalse(shouldRestore(1_000L, null))
}
