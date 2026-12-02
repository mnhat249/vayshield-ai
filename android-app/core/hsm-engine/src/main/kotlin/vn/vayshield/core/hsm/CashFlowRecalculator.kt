package vn.vayshield.core.hsm

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln

/**
 * Bộ giải lãi suất tất định trên thiết bị Android (Offline Recalculator < 2ms, 0 LLM).
 * Đồng bộ chuẩn TT 18/2019 Actual/365 và XIRR với `backend/app/finance/solvers.py`.
 * Tiền tệ dùng `Long` (VND nguyên) — cấm tuyệt đối Float/Double cho tiền tệ.
 */
object CashFlowRecalculator {
    const val DEFAULT_DAILY_WAGE_VND: Long = 350_000L
    const val CIVIL_CAP_APR_PERCENT: Double = 20.0
    const val CRIMINAL_USURY_APR_PERCENT: Double = 100.0

    enum class OfflineVerdictCode {
        V_RED_ADVANCE_FEE,
        V_RED_CRIMINAL_USURY,
        V_ORANGE_CIVIL_CAP_EXCEEDED,
        V_GREEN_TRANSPARENT,
        V_AMBER_INCOMPLETE_DOC,
    }

    data class CashFlowPoint(
        val day: Int,
        val amountVnd: Long,
    )

    data class RecalculationResult(
        val verdictCode: OfflineVerdictCode,
        val isInfiniteAdvanceFee: Boolean,
        val aprVn365Percent: Double?,
        val earXirrPercent: Double?,
        val totalCostVnd: Long,
        val lostWorkdays: Double,
        val headlineVi: String,
    )

    fun calculateSimpleLoan(
        netDisbursedVnd: Long,
        totalRepaymentVnd: Long,
        tenureDays: Int,
        upfrontFeeVnd: Long = 0L,
        dailyWageVnd: Long = DEFAULT_DAILY_WAGE_VND,
    ): RecalculationResult {
        val wage = dailyWageVnd.coerceAtLeast(50_000L)

        // Bất biến phí ứng trước (File 2 §4.1): đòi phí trước khi giải ngân -> APR vô hạn
        if (upfrontFeeVnd > 0L && netDisbursedVnd <= 0L) {
            return RecalculationResult(
                verdictCode = OfflineVerdictCode.V_RED_ADVANCE_FEE,
                isInfiniteAdvanceFee = true,
                aprVn365Percent = null,
                earXirrPercent = null,
                totalCostVnd = upfrontFeeVnd,
                lostWorkdays = upfrontFeeVnd.toDouble() / wage.toDouble(),
                headlineVi = "CẢNH BÁO LỪA ĐẢO: Đòi đóng tiền trước khi giải ngân! Tuyệt đối KHÔNG chuyển 1 đồng nào.",
            )
        }

        if (netDisbursedVnd <= 0L || totalRepaymentVnd <= 0L || tenureDays <= 0) {
            return RecalculationResult(
                verdictCode = OfflineVerdictCode.V_AMBER_INCOMPLETE_DOC,
                isInfiniteAdvanceFee = false,
                aprVn365Percent = null,
                earXirrPercent = null,
                totalCostVnd = 0L,
                lostWorkdays = 0.0,
                headlineVi = "Thiếu thông tin số tiền hoặc số ngày vay — hãy điền đủ 3 ô để tính chính xác.",
            )
        }

        val totalCost = (totalRepaymentVnd + upfrontFeeVnd - netDisbursedVnd).coerceAtLeast(0L)
        val flows = listOf(
            CashFlowPoint(0, netDisbursedVnd),
            CashFlowPoint(tenureDays, -(totalRepaymentVnd + upfrontFeeVnd)),
        )
        val aprFraction = solveLegalApr365(flows)
        val earFraction = solveEarXirr(flows)
        val aprPct = aprFraction?.times(100.0)
        val earPct = earFraction?.times(100.0)
        val lostDays = totalCost.toDouble() / wage.toDouble()

        val verdict = when {
            upfrontFeeVnd > 0L -> OfflineVerdictCode.V_RED_ADVANCE_FEE
            aprPct == null -> OfflineVerdictCode.V_AMBER_INCOMPLETE_DOC
            aprPct >= CRIMINAL_USURY_APR_PERCENT -> OfflineVerdictCode.V_RED_CRIMINAL_USURY
            aprPct > CIVIL_CAP_APR_PERCENT -> OfflineVerdictCode.V_ORANGE_CIVIL_CAP_EXCEEDED
            else -> OfflineVerdictCode.V_GREEN_TRANSPARENT
        }

        val headline = when (verdict) {
            OfflineVerdictCode.V_RED_ADVANCE_FEE ->
                "CẢNH BÁO LỪA ĐẢO: Yêu cầu đóng phí trước khi nhận vay!"
            OfflineVerdictCode.V_RED_CRIMINAL_USURY ->
                "LÃI SUẤT CẮT CỔ: Khoảng ${aprPct?.toInt() ?: 0}%/năm — vượt xa mức luật cho phép!"
            OfflineVerdictCode.V_ORANGE_CIVIL_CAP_EXCEEDED ->
                "CẢNH BÁO: Lãi thực tế ${aprPct?.toInt() ?: 0}%/năm vượt trần 20%/năm Bộ luật Dân sự."
            OfflineVerdictCode.V_GREEN_TRANSPARENT ->
                "MINH BẠCH: Lãi thực tế khoảng ${"%.1f".format(aprPct ?: 0.0)}%/năm, trong ngưỡng an toàn."
            OfflineVerdictCode.V_AMBER_INCOMPLETE_DOC ->
                "Chưa đủ thông tin để tính lãi suất thực tế."
        }

        return RecalculationResult(
            verdictCode = verdict,
            isInfiniteAdvanceFee = false,
            aprVn365Percent = aprPct,
            earXirrPercent = earPct,
            totalCostVnd = totalCost,
            lostWorkdays = lostDays,
            headlineVi = headline,
        )
    }

    fun npvLegal365(flows: List<CashFlowPoint>, rAnnual: Double): Double {
        var total = flows[0].amountVnd.toDouble()
        var factor = 1.0
        var prevDay = flows[0].day
        for (i in 1 until flows.size) {
            val p = flows[i]
            val step = 1.0 + rAnnual * ((p.day - prevDay).toDouble() / 365.0)
            if (step <= 1e-12) return Double.NEGATIVE_INFINITY
            factor *= step
            total += p.amountVnd.toDouble() / factor
            prevDay = p.day
        }
        return total
    }

    fun npvXirr(flows: List<CashFlowPoint>, rAnnual: Double): Double {
        if (rAnnual <= -1.0) return Double.NEGATIVE_INFINITY
        val logBase = ln(1.0 + rAnnual)
        var total = 0.0
        for (p in flows) {
            total += p.amountVnd.toDouble() * exp(-logBase * (p.day.toDouble() / 365.0))
        }
        return total
    }

    fun solveLegalApr365(flows: List<CashFlowPoint>): Double? =
        bisectRoot(lo = -0.99, hi = 500.0) { r -> npvLegal365(flows, r) }

    fun solveEarXirr(flows: List<CashFlowPoint>): Double? =
        bisectRoot(lo = -0.99, hi = 500.0) { r -> npvXirr(flows, r) }

    private fun bisectRoot(lo: Double, hi: Double, fn: (Double) -> Double): Double? {
        var a = lo
        var b = hi
        var fa = fn(a)
        var fb = fn(b)
        if (!fa.isFinite() || !fb.isFinite() || fa * fb > 0.0) return null
        repeat(100) {
            val mid = 0.5 * (a + b)
            val fm = fn(mid)
            if (abs(fm) < 1e-9 || abs(b - a) < 1e-10) return mid
            if (fa * fm <= 0.0) {
                b = mid
                fb = fm
            } else {
                a = mid
                fa = fm
            }
        }
        return 0.5 * (a + b)
    }
}
