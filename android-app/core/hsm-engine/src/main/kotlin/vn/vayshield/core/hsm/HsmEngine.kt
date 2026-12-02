package vn.vayshield.core.hsm

import vn.vayshield.core.hsm.BayesianRiskKernel.HOUR_MS

/**
 * Máy trạng thái phân cấp 10 trạng thái (HSM) + Giám sát đa phiên bán dàn nối (Multi-Fiber Semilattice).
 * Đồng bộ 1:1 bảng chuyển trạng thái với `backend/app/shield_state/hsm.py`.
 */
enum class HsmState(val severity: Int) {
    S0_IDLE(0),
    S1_LOAN_EXPLORATION(1),
    S2_CONTRACT_AUDITING(2),
    S8_SAFE_ROUTINE_TX(3),
    S4_SHIELD_ARMED_24H(4),
    S3_ADVANCE_FEE_HARD_STOP(5),
    S5_CRITICAL_INTERCEPTION(6),
    S6_COOLING_OFF_LOCK(7),
    S7_ESCALATED_SCAM_CONFIRMED(8),
    S9_GOLDEN_HOUR_TRIAGE(9),
}

enum class HsmEvent {
    E1_APK_INSTALLED,
    E2_IMAGE_OR_VOICE_TERMS_SUBMITTED,
    E3_ANY_ORG_CREDIT_INFLOW,
    E4_HIGH_CONF_DISBURSEMENT_NOTIF,
    E5_B2B_WEBHOOK,
    E6_BANKING_OR_WALLET_OPENED,
    E7_COERCION_DETECTED,
    E9_SMURF_BYPASS_ATTEMPT,
    E10_TIMER_DONE_AND_VERIFIED_SAFE,
    E11_POST_LOSS_RECEIPT_OR_REPORT,
    E11_USER_ALREADY_TRANSFERRED,
    V1_UPFRONT_FEE_OR_BRAND_SPOOF_OR_BNPL_CASHOUT,
    V2_LOAN_TERMS_EXTRACTED,
    T1_MONOTONIC_TTL_EXPIRED,
    T2_SHIELD_24H_COMPLETED,
    G1_CALL_OR_SCREENSHARE_OR_HIGH_RISK,
    G2_NO_CALL_AND_SAFE_DECLARATION,
    A_RESUME_REMAINING_WATCH,
    A_MAX_ALERT_RESCUE_LOGGED,
    A_TRIAGE_ACTIONS_DONE,
}

enum class TransitionRejection {
    UNDEFINED,
    GUARD_WINDOW_EXPIRED,
    GUARD_TTL_NOT_REACHED,
}

data class TransitionOutcome(
    val fromState: HsmState,
    val event: HsmEvent,
    val toState: HsmState,
    val accepted: Boolean,
    val rejection: TransitionRejection? = null,
)

object HsmTransitionTable {
    const val EXPLORATION_TTL_MS: Long = 72L * HOUR_MS
    const val HARD_STOP_BANK_WINDOW_MS: Long = 4L * HOUR_MS
    const val SHIELD_DEFAULT_MS: Long = 24L * HOUR_MS
    const val PRE_ARM_MS: Long = 72L * HOUR_MS

    private val transitions: Map<Pair<HsmState, HsmEvent>, HsmState> = mapOf(
        (HsmState.S0_IDLE to HsmEvent.E1_APK_INSTALLED) to HsmState.S1_LOAN_EXPLORATION,
        (HsmState.S0_IDLE to HsmEvent.E2_IMAGE_OR_VOICE_TERMS_SUBMITTED) to HsmState.S2_CONTRACT_AUDITING,
        (HsmState.S0_IDLE to HsmEvent.E4_HIGH_CONF_DISBURSEMENT_NOTIF) to HsmState.S4_SHIELD_ARMED_24H,
        (HsmState.S0_IDLE to HsmEvent.E5_B2B_WEBHOOK) to HsmState.S4_SHIELD_ARMED_24H,
        (HsmState.S0_IDLE to HsmEvent.E11_POST_LOSS_RECEIPT_OR_REPORT) to HsmState.S9_GOLDEN_HOUR_TRIAGE,
        (HsmState.S1_LOAN_EXPLORATION to HsmEvent.E2_IMAGE_OR_VOICE_TERMS_SUBMITTED) to HsmState.S2_CONTRACT_AUDITING,
        (HsmState.S1_LOAN_EXPLORATION to HsmEvent.E3_ANY_ORG_CREDIT_INFLOW) to HsmState.S4_SHIELD_ARMED_24H,
        (HsmState.S1_LOAN_EXPLORATION to HsmEvent.T1_MONOTONIC_TTL_EXPIRED) to HsmState.S0_IDLE,
        (HsmState.S2_CONTRACT_AUDITING to HsmEvent.V1_UPFRONT_FEE_OR_BRAND_SPOOF_OR_BNPL_CASHOUT) to HsmState.S3_ADVANCE_FEE_HARD_STOP,
        (HsmState.S2_CONTRACT_AUDITING to HsmEvent.V2_LOAN_TERMS_EXTRACTED) to HsmState.S4_SHIELD_ARMED_24H,
        (HsmState.S3_ADVANCE_FEE_HARD_STOP to HsmEvent.E6_BANKING_OR_WALLET_OPENED) to HsmState.S5_CRITICAL_INTERCEPTION,
        (HsmState.S3_ADVANCE_FEE_HARD_STOP to HsmEvent.E11_USER_ALREADY_TRANSFERRED) to HsmState.S9_GOLDEN_HOUR_TRIAGE,
        (HsmState.S4_SHIELD_ARMED_24H to HsmEvent.E6_BANKING_OR_WALLET_OPENED) to HsmState.S5_CRITICAL_INTERCEPTION,
        (HsmState.S4_SHIELD_ARMED_24H to HsmEvent.T2_SHIELD_24H_COMPLETED) to HsmState.S0_IDLE,
        (HsmState.S5_CRITICAL_INTERCEPTION to HsmEvent.G1_CALL_OR_SCREENSHARE_OR_HIGH_RISK) to HsmState.S6_COOLING_OFF_LOCK,
        (HsmState.S5_CRITICAL_INTERCEPTION to HsmEvent.G2_NO_CALL_AND_SAFE_DECLARATION) to HsmState.S8_SAFE_ROUTINE_TX,
        (HsmState.S6_COOLING_OFF_LOCK to HsmEvent.E7_COERCION_DETECTED) to HsmState.S7_ESCALATED_SCAM_CONFIRMED,
        (HsmState.S6_COOLING_OFF_LOCK to HsmEvent.E9_SMURF_BYPASS_ATTEMPT) to HsmState.S7_ESCALATED_SCAM_CONFIRMED,
        (HsmState.S6_COOLING_OFF_LOCK to HsmEvent.E11_USER_ALREADY_TRANSFERRED) to HsmState.S9_GOLDEN_HOUR_TRIAGE,
        (HsmState.S6_COOLING_OFF_LOCK to HsmEvent.E10_TIMER_DONE_AND_VERIFIED_SAFE) to HsmState.S8_SAFE_ROUTINE_TX,
        (HsmState.S8_SAFE_ROUTINE_TX to HsmEvent.A_RESUME_REMAINING_WATCH) to HsmState.S4_SHIELD_ARMED_24H,
        (HsmState.S7_ESCALATED_SCAM_CONFIRMED to HsmEvent.A_MAX_ALERT_RESCUE_LOGGED) to HsmState.S4_SHIELD_ARMED_24H,
        (HsmState.S9_GOLDEN_HOUR_TRIAGE to HsmEvent.A_TRIAGE_ACTIONS_DONE) to HsmState.S4_SHIELD_ARMED_24H,
    )

    private val globalTransitions: Map<HsmEvent, HsmState> = mapOf(
        HsmEvent.E11_POST_LOSS_RECEIPT_OR_REPORT to HsmState.S9_GOLDEN_HOUR_TRIAGE,
        HsmEvent.E11_USER_ALREADY_TRANSFERRED to HsmState.S9_GOLDEN_HOUR_TRIAGE,
    )

    fun joinState(a: HsmState, b: HsmState): HsmState =
        if (a.severity >= b.severity) a else b

    fun transition(
        state: HsmState,
        event: HsmEvent,
        nowMonotonicMs: Long,
        enteredAtMonotonicMs: Long,
        shieldExpiresAtMonotonicMs: Long? = null,
    ): TransitionOutcome {
        val target = transitions[state to event]
        if (target == null) {
            val globalTarget = globalTransitions[event]
                ?: return TransitionOutcome(state, event, state, accepted = false, TransitionRejection.UNDEFINED)
            return TransitionOutcome(state, event, globalTarget, accepted = true)
        }

        val elapsed = nowMonotonicMs - enteredAtMonotonicMs
        if (state == HsmState.S1_LOAN_EXPLORATION && event == HsmEvent.E3_ANY_ORG_CREDIT_INFLOW) {
            if (elapsed > EXPLORATION_TTL_MS) {
                return TransitionOutcome(state, event, state, accepted = false, TransitionRejection.GUARD_WINDOW_EXPIRED)
            }
        } else if (state == HsmState.S3_ADVANCE_FEE_HARD_STOP && event == HsmEvent.E6_BANKING_OR_WALLET_OPENED) {
            if (elapsed > HARD_STOP_BANK_WINDOW_MS) {
                return TransitionOutcome(state, event, state, accepted = false, TransitionRejection.GUARD_WINDOW_EXPIRED)
            }
        } else if (event == HsmEvent.T1_MONOTONIC_TTL_EXPIRED) {
            if (elapsed < EXPLORATION_TTL_MS) {
                return TransitionOutcome(state, event, state, accepted = false, TransitionRejection.GUARD_TTL_NOT_REACHED)
            }
        } else if (event == HsmEvent.T2_SHIELD_24H_COMPLETED) {
            val expires = shieldExpiresAtMonotonicMs ?: (enteredAtMonotonicMs + SHIELD_DEFAULT_MS)
            if (nowMonotonicMs < expires) {
                return TransitionOutcome(state, event, state, accepted = false, TransitionRejection.GUARD_TTL_NOT_REACHED)
            }
        }
        return TransitionOutcome(state, event, target, accepted = true)
    }
}

data class LoanJourneyFiber(
    val fiberKey: String,
    val sessionId: String,
    val state: HsmState,
    val enteredAtMonotonicMs: Long,
    val shieldExpiresAtMonotonicMs: Long? = null,
    val evidence: List<BayesianRiskKernel.Evidence> = emptyList(),
)

/**
 * Giám sát đồng thời nhiều hành trình vay (`fiber_key`) trên cùng một thiết bị Android.
 */
class MultiFiberSupervisor(initialFibers: Map<String, LoanJourneyFiber> = emptyMap()) {
    private val fibers: MutableMap<String, LoanJourneyFiber> = initialFibers.toMutableMap()

    fun deviceState(): HsmState =
        fibers.values.fold(HsmState.S0_IDLE) { acc, f -> HsmTransitionTable.joinState(acc, f.state) }

    fun get(fiberKey: String): LoanJourneyFiber? = fibers[fiberKey]

    fun allFibers(): List<LoanJourneyFiber> = fibers.values.toList()

    fun applyEvent(
        fiberKey: String,
        sessionId: String,
        event: HsmEvent,
        nowMonotonicMs: Long,
        newEvidence: BayesianRiskKernel.Evidence? = null,
        shieldDurationMs: Long = HsmTransitionTable.SHIELD_DEFAULT_MS,
    ): TransitionOutcome {
        val current = fibers[fiberKey] ?: LoanJourneyFiber(
            fiberKey = fiberKey,
            sessionId = sessionId,
            state = HsmState.S0_IDLE,
            enteredAtMonotonicMs = nowMonotonicMs,
        )
        val outcome = HsmTransitionTable.transition(
            state = current.state,
            event = event,
            nowMonotonicMs = nowMonotonicMs,
            enteredAtMonotonicMs = current.enteredAtMonotonicMs,
            shieldExpiresAtMonotonicMs = current.shieldExpiresAtMonotonicMs,
        )
        if (outcome.accepted) {
            val updatedEvidence = if (newEvidence != null) current.evidence + newEvidence else current.evidence
            val nextExpiry = when {
                outcome.toState == HsmState.S4_SHIELD_ARMED_24H && current.shieldExpiresAtMonotonicMs == null ->
                    nowMonotonicMs + shieldDurationMs
                outcome.toState == HsmState.S0_IDLE -> null
                else -> current.shieldExpiresAtMonotonicMs
            }
            fibers[fiberKey] = current.copy(
                state = outcome.toState,
                enteredAtMonotonicMs = if (outcome.toState != current.state) nowMonotonicMs else current.enteredAtMonotonicMs,
                shieldExpiresAtMonotonicMs = nextExpiry,
                evidence = updatedEvidence,
            )
        }
        return outcome
    }

    fun evaluateDeviceRisk(
        nowMonotonicMs: Long,
        sensors: BayesianRiskKernel.SensorContext,
    ): BayesianRiskKernel.RiskEvaluation {
        val activeFibers = fibers.values.filter { it.state != HsmState.S0_IDLE }
        if (activeFibers.isEmpty()) {
            return BayesianRiskKernel.RiskEvaluation(
                logOdds = BayesianRiskKernel.L_PRIOR,
                scamProbability = BayesianRiskKernel.scamProbability(BayesianRiskKernel.L_PRIOR),
                tier = BayesianRiskKernel.RiskTier.PASS_SILENT,
                goldenHourFloorApplied = false,
            )
        }
        val allEvidence = activeFibers.flatMap { it.evidence }
        val anyDisbActive = BayesianRiskKernel.disbursementActive(allEvidence, nowMonotonicMs)
        val anyGolden = BayesianRiskKernel.inGoldenWindow(allEvidence, nowMonotonicMs)
        val fiberScores = activeFibers.map {
            BayesianRiskKernel.computeFiberLogOdds(
                evidence = it.evidence,
                nowMs = nowMonotonicMs,
                sensors = sensors,
                disbursementOverride = anyDisbActive,
            )
        }
        val effectiveLogOdds = BayesianRiskKernel.computeEffectiveLogOdds(fiberScores)
        val prob = BayesianRiskKernel.scamProbability(effectiveLogOdds)
        val tier = BayesianRiskKernel.classifyTier(prob, goldenHourFloor = anyGolden)
        return BayesianRiskKernel.RiskEvaluation(
            logOdds = effectiveLogOdds,
            scamProbability = prob,
            tier = tier,
            goldenHourFloorApplied = anyGolden && prob < BayesianRiskKernel.THRESHOLD_ORANGE,
        )
    }
}
