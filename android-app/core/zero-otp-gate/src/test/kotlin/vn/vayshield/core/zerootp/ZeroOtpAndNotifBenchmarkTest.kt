package vn.vayshield.core.zerootp

import java.io.File
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ZeroOtpAndNotifBenchmarkTest {

    @Test
    fun `zero otp scrubber wipes char buffer and blocks all OTP messages`() {
        val buf = "VPBank SmartOTP: Ma 519681 xac nhan GD 850,000VND tai TK 000089721.".toCharArray()
        val outcome = DisbursementScorer.evaluateNotification(buf)
        assertEquals(DisbursementScorer.GateDecision.DROPPED_OTP, outcome.decision)
        assertNull(outcome.notifDedupeHash)
        // Kiểm chứng RAM buffer đã bị xóa sạch về '\u0000'
        assertTrue(buf.all { it == '\u0000' })
    }

    @Test
    fun `VS-Notif-100 benchmark achieves 0 percent OTP leak and Disbursement Trigger F1 at least 0_94`() {
        val candidates = listOf(
            File("../../../benchmark-dataset/labels/notif.json"),
            File("../../benchmark-dataset/labels/notif.json"),
            File("../benchmark-dataset/labels/notif.json"),
        )
        val notifFile = candidates.firstOrNull { it.exists() }
            ?: error("Không tìm thấy benchmark-dataset/labels/notif.json")

        val arr = JSONArray(notifFile.readText(Charsets.UTF_8))
        var tp = 0
        var fp = 0
        var fn = 0
        var otpLeaks = 0
        var piiLeaks = 0

        for (i in 0 until arr.length()) {
            val item = arr.getJSONObject(i)
            val text = item.getString("text")
            val isDisb = item.getBoolean("is_disbursement")
            val containsOtp = item.getBoolean("contains_otp")
            val otpValue = if (item.isNull("otp_value")) null else item.getString("otp_value")
            val piiSpans = item.getJSONArray("pii_spans")

            val outcome = DisbursementScorer.evaluateNotification(text)
            val predictedDisb = outcome.decision == DisbursementScorer.GateDecision.DISBURSEMENT_DETECTED

            if (containsOtp) {
                if (outcome.decision != DisbursementScorer.GateDecision.DROPPED_OTP || outcome.notifDedupeHash != null) {
                    otpLeaks += 1
                }
                val masked = ZeroOtpRamScrubber.maskSensitiveSpans(text)
                if (otpValue != null && masked.contains(otpValue)) {
                    otpLeaks += 1
                }
            }

            val masked = ZeroOtpRamScrubber.maskSensitiveSpans(text)
            for (j in 0 until piiSpans.length()) {
                val span = piiSpans.getString(j)
                if (masked.contains(span)) {
                    piiLeaks += 1
                }
            }

            when {
                isDisb && predictedDisb -> tp += 1
                !isDisb && predictedDisb -> fp += 1
                isDisb && !predictedDisb -> fn += 1
            }
        }

        val precision = if (tp + fp == 0) 0.0 else tp.toDouble() / (tp + fp).toDouble()
        val recall = if (tp + fn == 0) 0.0 else tp.toDouble() / (tp + fn).toDouble()
        val f1 = if (precision + recall == 0.0) 0.0 else 2.0 * precision * recall / (precision + recall)

        assertEquals("Không được phép rò rỉ bất kỳ OTP nào!", 0, otpLeaks)
        assertEquals("Không được phép rò rỉ PII sau khi che!", 0, piiLeaks)
        assertTrue("Disbursement Trigger F1 phải >= 0.94 (thực đo: $f1)", f1 >= 0.94)
    }

    @Test
    fun `vietqr tlv parser decodes NAPAS 247 bin, account, amount and validates CRC16`() {
        val ben = "0006970436" + "01100123456789"
        val merchant38 = "0010A000000727" + "01%02d%s".format(ben.length, ben) + "0208QRIBFTTA"
        val bodyWithoutCrc = "000201010212" + "38%02d%s".format(merchant38.length, merchant38) + "5303704540720000005802VN6304"
        val fullPayload = bodyWithoutCrc + VietQrTlvParser.computeCrc16Ccitt(bodyWithoutCrc)

        val parsed = VietQrTlvParser.parse(fullPayload)
        assertNotNull(parsed)
        assertEquals("970436", parsed!!.bankBin)
        assertEquals("0123456789", parsed.accountNumber)
        assertEquals("****6789", parsed.maskedAccount)
        assertEquals(2_000_000L, parsed.presetAmountVnd)
        assertTrue(parsed.crcValid)
    }
}
