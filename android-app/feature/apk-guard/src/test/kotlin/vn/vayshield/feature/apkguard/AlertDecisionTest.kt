package vn.vayshield.feature.apkguard

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import vn.vayshield.feature.apkguard.ApkGuardEvaluator.ApkVerdict

/** Chống báo trùng giữa receiver động và lượt quét bù `getChangedPackages`. */
class AlertDecisionTest {

    @Test
    fun firstHighRiskInstall_alerts() {
        assertTrue(shouldPostAlert(ApkVerdict.LOOKALIKE_SPOOF, previouslyAlertedUpdateTime = null, currentUpdateTime = 100L))
        assertTrue(shouldPostAlert(ApkVerdict.UNLICENSED_HIGH_RISK, null, 100L))
    }

    @Test
    fun sameInstallSeenByReceiverThenCatchUp_alertsOnce() {
        assertFalse(shouldPostAlert(ApkVerdict.LOOKALIKE_SPOOF, previouslyAlertedUpdateTime = 100L, currentUpdateTime = 100L))
    }

    @Test
    fun packageUpdatedAndStillRisky_alertsAgain() {
        assertTrue(shouldPostAlert(ApkVerdict.UNLICENSED_HIGH_RISK, previouslyAlertedUpdateTime = 100L, currentUpdateTime = 200L))
    }

    @Test
    fun lowRiskOrOfficial_neverAlerts() {
        assertFalse(shouldPostAlert(ApkVerdict.UNKNOWN_LOW_RISK, null, 100L))
        assertFalse(shouldPostAlert(ApkVerdict.OFFICIAL_LICENSED, null, 100L))
        assertFalse(isHighRiskVerdict(ApkVerdict.UNKNOWN_LOW_RISK))
    }
}
