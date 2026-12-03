package vn.vayshield.core.hsm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Khớp từng con số với backend/tests/finance/test_livelihood.py. */
class RolloverSpiralTest {

    @Test
    fun `S2-EC15 gia han 1_8tr tren 10tr moi 7 ngay phinh theo 30-60-90 ngay`() {
        val spiral = RolloverSpiral.project(10_000_000L, 1_800_000L, 7)
        assertNotNull(spiral)
        spiral!!
        assertEquals(938.6, Math.round(spiral.periodApr * 1000.0) / 10.0, 1e-9)
        assertEquals(
            listOf(Triple(30, 5, 9_000_000L), Triple(60, 9, 16_200_000L), Triple(90, 13, 23_400_000L)),
            spiral.projections.map { Triple(it.horizonDays, it.extensions, it.cumulativeFeesVnd) },
        )
        assertTrue(spiral.projections.all { it.outstandingPrincipalVnd == 10_000_000L })
        assertEquals(33_400_000L, spiral.projections.last().totalBurdenVnd)
    }

    @Test
    fun `che do nhap phi vao goc tinh lai kep`() {
        val spiral = RolloverSpiral.project(
            10_000_000L,
            1_000_000L,
            30,
            mode = RolloverSpiral.Mode.CAPITALIZE,
        )!!
        assertEquals(
            listOf(11_000_000L, 12_100_000L, 13_310_000L),
            spiral.projections.map { it.outstandingPrincipalVnd },
        )
        assertEquals(3_310_000L, spiral.projections.last().cumulativeFeesVnd)
    }

    @Test
    fun `tu choi dieu khoan khong hop le`() {
        assertNull(RolloverSpiral.project(0L, 1_000L, 7))
        assertNull(RolloverSpiral.project(1_000_000L, 1_000L, 0))
        assertNull(RolloverSpiral.project(1_000_000L, 1_000L, 7, horizonsDays = listOf(0)))
    }
}
