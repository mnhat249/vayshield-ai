package vn.vayshield.core.hsm

import java.math.BigDecimal
import java.math.MathContext
import java.math.RoundingMode

/**
 * Dự phóng "xoáy nợ" 30–60–90 ngày khi không trả nổi gốc và phải gia hạn liên tục (File 2 §4.3, S2-EC15).
 * Bản Kotlin đồng bộ từng con số với `backend/app/finance/livelihood.py::rollover_spiral`
 * để màn hình Android vẽ được biểu đồ ngay cả khi mất mạng. Tiền tệ dùng `Long` / `BigDecimal`.
 */
object RolloverSpiral {
    val DEFAULT_HORIZONS_DAYS: List<Int> = listOf(30, 60, 90)

    enum class Mode {
        /** Đóng phí gia hạn bằng tiền túi, gốc giữ nguyên. */
        PAY_FEE,

        /** Không đóng nổi phí → phí nhập gốc, kỳ sau tính trên nợ mới. */
        CAPITALIZE,
    }

    data class Projection(
        val horizonDays: Int,
        val extensions: Int,
        val cumulativeFeesVnd: Long,
        val outstandingPrincipalVnd: Long,
        val totalBurdenVnd: Long,
    )

    data class Result(
        /** Lãi quy năm của 1 kỳ gia hạn (phân số, 9.3857 = 938,57%/năm). */
        val periodApr: Double,
        val mode: Mode,
        val projections: List<Projection>,
    )

    /** @return `null` khi điều khoản không hợp lệ (backend trả lỗi INVALID_INPUT). */
    fun project(
        principalVnd: Long,
        extensionFeeVnd: Long,
        extensionPeriodDays: Int,
        horizonsDays: List<Int> = DEFAULT_HORIZONS_DAYS,
        mode: Mode = Mode.PAY_FEE,
    ): Result? {
        if (principalVnd <= 0L || extensionFeeVnd < 0L || extensionPeriodDays <= 0) return null
        if (horizonsDays.any { it <= 0 }) return null

        val feeRate = BigDecimal.valueOf(extensionFeeVnd)
            .divide(BigDecimal.valueOf(principalVnd), MathContext.DECIMAL128)
        val periodApr = feeRate
            .multiply(BigDecimal.valueOf(365))
            .divide(BigDecimal.valueOf(extensionPeriodDays.toLong()), MathContext.DECIMAL128)
            .toDouble()

        val projections = horizonsDays.map { h ->
            val n = (h + extensionPeriodDays - 1) / extensionPeriodDays // ceil(h / P)
            when (mode) {
                Mode.PAY_FEE -> {
                    val fees = n.toLong() * extensionFeeVnd
                    Projection(h, n, fees, principalVnd, principalVnd + fees)
                }
                Mode.CAPITALIZE -> {
                    val debt = BigDecimal.valueOf(principalVnd)
                        .multiply(BigDecimal.ONE.add(feeRate).pow(n, MathContext.DECIMAL128))
                        .setScale(0, RoundingMode.HALF_UP)
                        .toLong()
                    Projection(h, n, debt - principalVnd, debt, debt)
                }
            }
        }
        return Result(periodApr, mode, projections)
    }
}
