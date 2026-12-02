package vn.vayshield.feature.shield

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Cửa sổ trượt 15 phút của Khiên 24h.
 * Mã EC: không có mã EC trong đặc tả (File 5 §5.3 mô tả "cửa sổ 15 phút" nhưng không gán mã).
 */
class SlidingWindowCounterTest {
    private val min = 60_000L
    private var now = 0L
    private fun counter() = SlidingWindowCounter(15 * min) { now }

    @Test
    fun shield_three_opens_within_15m_count_three() {
        val c = counter()
        now = 0; c.record()
        now = 5 * min; c.record()
        now = 10 * min; c.record()
        assertEquals(3, c.count())
    }

    @Test
    fun shield_fourth_open_after_16m_drops_the_first() {
        val c = counter()
        now = 0; c.record()
        now = 5 * min; c.record()
        now = 10 * min; c.record()
        now = 16 * min; c.record()
        assertEquals(3, c.count())
    }

    @Test
    fun shield_count_decays_to_zero_when_idle() {
        val c = counter()
        now = 0; c.record()
        now = 20 * min
        assertEquals(0, c.count())
    }

    @Test
    fun shield_clock_going_backwards_never_negative_or_crash() {
        val c = counter()
        now = 10 * min; c.record()
        now = 11 * min; c.record()
        now = 2 * min // đồng hồ lùi
        assertEquals(2, c.count())
        c.record()
        assertEquals(3, c.count())
        now = 30 * min
        assertEquals(0, c.count())
    }
}
