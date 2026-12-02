package vn.vayshield.feature.apkguard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Quét bù `getChangedPackages` khi `ApkInstallMonitor.start()` được gọi lại (app quay lại foreground). */
class CatchUpCursorTest {

    private val boot7 = BootStamp(bootCount = 7, bootWallMs = 1_000_000L)

    @Test
    fun firstRun_onlyTakesBaseline() {
        assertNull(catchUpStartSequence(stored = null, current = boot7))
    }

    @Test
    fun sameBoot_resumesFromStoredSequence() {
        assertEquals(42, catchUpStartSequence(CatchUpCursor(42, boot7), boot7))
    }

    @Test
    fun reboot_restartsFromZeroBecauseSystemSequenceReset() {
        val boot8 = BootStamp(bootCount = 8, bootWallMs = 9_000_000L)
        assertEquals(0, catchUpStartSequence(CatchUpCursor(42, boot7), boot8))
    }

    @Test
    fun bootCountUnavailable_fallsBackToBootWallClock() {
        val a = BootStamp(-1, 1_000_000L)
        assertTrue(isSameBoot(a, BootStamp(-1, 1_000_000L + 30_000L)))
        assertFalse(isSameBoot(a, BootStamp(-1, 1_000_000L + BOOT_WALL_TOLERANCE_MS + 1)))
        assertEquals(0, catchUpStartSequence(CatchUpCursor(42, a), BootStamp(-1, 99_000_000L)))
    }

    @Test
    fun negativeStoredSequence_isClampedToZero() {
        assertEquals(0, catchUpStartSequence(CatchUpCursor(-5, boot7), boot7))
    }

    @Test
    fun nextStoredSequence_keepsOldMarkWhenNothingChanged() {
        assertEquals(42, nextStoredSequence(startedFrom = 42, returnedSequence = null))
        assertEquals(50, nextStoredSequence(startedFrom = 42, returnedSequence = 50))
        assertEquals(0, nextStoredSequence(startedFrom = null, returnedSequence = null))
        assertEquals(12, nextStoredSequence(startedFrom = null, returnedSequence = 12))
    }
}
