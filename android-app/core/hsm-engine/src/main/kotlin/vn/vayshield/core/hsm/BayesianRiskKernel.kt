package vn.vayshield.core.hsm

import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max

/**
 * Bộ máy chấm điểm rủi ro Bayesian Log-Odds đa phiên (File 2 §2.2).
 * Đồng bộ 1:1 hằng số và công thức với `backend/app/shield_state/risk.py`.
 * Hàm thuần — mọi mốc thời gian đều dùng đồng hồ đơn điệu `elapsedRealtime` (ms, S2-EC29).
 */
object BayesianRiskKernel {
    const val MINUTE_MS: Long = 60_000L
    const val HOUR_MS: Long = 60L * MINUTE_MS

    const val L_PRIOR: Double = -3.5
    const val GAMMA_MULTI: Double = 0.55

    const val W_SPOOF: Double = 4.2
    const val TAU_SPOOF_MS: Long = 4L * HOUR_MS

    const val W_DISB: Double = 2.8
    const val DISB_PLATEAU_MS: Long = 120L * MINUTE_MS // 120 phút vàng giữ đỉnh
    const val TAU_DISB_MS: Long = 12L * HOUR_MS
    const val DISBURSEMENT_ACTIVE_MS: Long = 24L * HOUR_MS

    const val W_APK: Double = 1.8
    const val TAU_APK_MS: Long = 48L * HOUR_MS

    const val PSI_ACTIVE_CALL: Double = 3.8
    const val PSI_RECENT_CALL: Double = 1.9
    const val RECENT_CALL_WINDOW_MS: Long = 180_000L // S2-EC02: dư chấn 180s

    const val XI_PROJECTION: Double = 4.5
    const val OMEGA_STEP: Double = 0.9

    const val THRESHOLD_ORANGE: Double = 0.35
    const val THRESHOLD_RED: Double = 0.75

    enum class EvidenceKind {
        SPOOF_OR_ADVANCE_FEE,
        DISBURSEMENT,
        OFFSTORE_APK,
    }

    enum class AudioMode {
        NORMAL,
        IN_CALL,
        IN_COMM,
    }

    enum class RiskTier {
        PASS_SILENT,
        ORANGE_SOFT_CHECK,
        RED_HARD_INTERCEPTION,
    }

    data class Evidence(
        val kind: EvidenceKind,
        val atMonotonicMs: Long,
        val eventId: String,
    )

    data class SensorContext(
        val audioMode: AudioMode = AudioMode.NORMAL,
        val msSinceCallEnd: Long? = null,
        val mediaProjectionActive: Boolean = false,
        val remoteControlActive: Boolean = false,
        val bankOpenCount15m: Int = 0,
    )

    data class RiskEvaluation(
        val logOdds: Double,
        val scamProbability: Double,
        val tier: RiskTier,
        val goldenHourFloorApplied: Boolean,
    )

    private fun halfLifeDecay(ageMs: Long, tauMs: Long): Double =
        exp(-(ln(2.0) / tauMs.toDouble()) * ageMs.toDouble())

    fun evidenceContribution(kind: EvidenceKind, ageMs: Long): Double {
        val age = max(0L, ageMs)
        return when (kind) {
            EvidenceKind.DISBURSEMENT -> {
                if (age <= DISB_PLATEAU_MS) W_DISB
                else W_DISB * halfLifeDecay(age - DISB_PLATEAU_MS, TAU_DISB_MS)
            }
            EvidenceKind.SPOOF_OR_ADVANCE_FEE -> W_SPOOF * halfLifeDecay(age, TAU_SPOOF_MS)
            EvidenceKind.OFFSTORE_APK -> W_APK * halfLifeDecay(age, TAU_APK_MS)
        }
    }

    fun disbursementActive(evidence: List<Evidence>, nowMs: Long): Boolean =
        evidence.any { it.kind == EvidenceKind.DISBURSEMENT && (nowMs - it.atMonotonicMs) <= DISBURSEMENT_ACTIVE_MS }

    fun inGoldenWindow(evidence: List<Evidence>, nowMs: Long): Boolean =
        evidence.any { it.kind == EvidenceKind.DISBURSEMENT && (nowMs - it.atMonotonicMs) <= DISB_PLATEAU_MS }

    fun callSynergy(disbursementIsActive: Boolean, sensors: SensorContext): Double {
        if (!disbursementIsActive) return 0.0
        if (sensors.audioMode == AudioMode.IN_CALL || sensors.audioMode == AudioMode.IN_COMM) {
            return PSI_ACTIVE_CALL
        }
        val since = sensors.msSinceCallEnd
        if (since != null && since in 0L..RECENT_CALL_WINDOW_MS) {
            return PSI_RECENT_CALL
        }
        return 0.0
    }

    fun projectionTerm(sensors: SensorContext): Double =
        if (sensors.mediaProjectionActive || sensors.remoteControlActive) XI_PROJECTION else 0.0

    fun smurfTerm(openCount15m: Int): Double =
        OMEGA_STEP * max(0, openCount15m - 1).toDouble()

    fun computeFiberLogOdds(
        evidence: List<Evidence>,
        nowMs: Long,
        sensors: SensorContext = SensorContext(),
        disbursementOverride: Boolean? = null,
    ): Double {
        val evSum = evidence.sumOf { evidenceContribution(it.kind, nowMs - it.atMonotonicMs) }
        val disbActive = disbursementOverride ?: disbursementActive(evidence, nowMs)
        return L_PRIOR +
            evSum +
            callSynergy(disbActive, sensors) +
            projectionTerm(sensors) +
            smurfTerm(sensors.bankOpenCount15m)
    }

    fun computeEffectiveLogOdds(fiberLogOdds: List<Double>): Double {
        if (fiberLogOdds.isEmpty()) return L_PRIOR
        return fiberLogOdds.max() + GAMMA_MULTI * ln(fiberLogOdds.size.toDouble())
    }

    fun scamProbability(logOdds: Double): Double =
        if (logOdds >= 0.0) {
            1.0 / (1.0 + exp(-logOdds))
        } else {
            val z = exp(logOdds)
            z / (1.0 + z)
        }

    fun classifyTier(probability: Double, goldenHourFloor: Boolean): RiskTier = when {
        probability >= THRESHOLD_RED -> RiskTier.RED_HARD_INTERCEPTION
        probability >= THRESHOLD_ORANGE || goldenHourFloor -> RiskTier.ORANGE_SOFT_CHECK
        else -> RiskTier.PASS_SILENT
    }

    fun evaluate(
        evidence: List<Evidence>,
        nowMs: Long,
        sensors: SensorContext,
    ): RiskEvaluation {
        val logOdds = computeFiberLogOdds(evidence, nowMs, sensors)
        val prob = scamProbability(logOdds)
        val goldenFloor = inGoldenWindow(evidence, nowMs)
        val tier = classifyTier(prob, goldenHourFloor = goldenFloor)
        return RiskEvaluation(
            logOdds = logOdds,
            scamProbability = prob,
            tier = tier,
            goldenHourFloorApplied = goldenFloor && prob < THRESHOLD_ORANGE,
        )
    }
}
