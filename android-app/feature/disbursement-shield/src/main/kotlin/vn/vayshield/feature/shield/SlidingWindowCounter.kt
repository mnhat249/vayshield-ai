package vn.vayshield.feature.shield

/**
 * Bộ đếm cửa sổ trượt (thuần, không I/O). Chỉ đếm sự kiện trong `windowMs` gần nhất.
 * Nếu đồng hồ lùi (now < sự kiện cuối) thì kéo các mốc về `now`, không crash và không đếm âm.
 */
class SlidingWindowCounter(
    private val windowMs: Long,
    private val clock: () -> Long,
) {
    private val events = ArrayDeque<Long>()

    @Synchronized
    fun record() {
        val now = clock()
        normalize(now)
        events.addLast(now)
    }

    @Synchronized
    fun count(): Int {
        normalize(clock())
        return events.size
    }

    private fun normalize(now: Long) {
        if (events.isNotEmpty() && now < events.last()) {
            for (i in events.indices) {
                if (events[i] > now) events[i] = now
            }
        }
        while (events.isNotEmpty() && now - events.first() >= windowMs) {
            events.removeFirst()
        }
    }
}
