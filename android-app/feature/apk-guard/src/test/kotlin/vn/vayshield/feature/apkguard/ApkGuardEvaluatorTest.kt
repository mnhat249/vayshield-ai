package vn.vayshield.feature.apkguard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import vn.vayshield.feature.apkguard.ApkGuardEvaluator.ApkVerdict

/**
 * EC-UX21: `evaluateMetadata` chỉ trả `OFFICIAL_LICENSED` khi [matchOfficial] xác nhận cả tên gói
 * lẫn chữ ký. Hàm này không chạm API Android nên chạy được trên JVM.
 * Digest dùng trong test là giá trị tự sinh, không phải chữ ký thật của ngân hàng.
 */
class ApkGuardEvaluatorTest {

    private val realCert = sha256Hex("test-official-cert".toByteArray())
    private val fakeCert = sha256Hex("test-repackaged-cert".toByteArray())

    private val directory = OfficialDirectory(
        listOf(
            OfficialEntity("Ngân hàng Thử", "vn.test.bank", "1900 0000", listOf("nganhangthu"), setOf(realCert)),
            OfficialEntity("Ví Chưa Trích", "vn.test.wallet", "1900 1111", listOf("vichuatrich")),
        ),
    )

    private fun evaluate(
        pkg: String,
        label: String,
        signers: List<String>,
        installer: String? = "com.android.vending",
        perms: List<String> = emptyList(),
    ) = ApkGuardEvaluator.evaluateMetadata(
        packageName = pkg,
        appLabel = label,
        installerPackage = installer,
        signerSha256 = signers,
        dangerousPermissions = perms,
        directory = directory,
    )

    @Test
    fun EC_UX21_officialPackageAndSigner_isOfficialLicensed() {
        val res = evaluate("vn.test.bank", "Ngân hàng Thử", listOf(realCert))
        assertEquals(ApkVerdict.OFFICIAL_LICENSED, res.verdict)
        assertEquals("1900 0000", res.officialHotline)
        assertEquals(realCert, res.signingCertSha256)
    }

    @Test
    fun EC_UX21_officialPackageWrongSigner_isLookalikeSpoofEvenFromStore() {
        val res = evaluate("vn.test.bank", "Ngân hàng Thử", listOf(fakeCert))
        assertEquals(ApkVerdict.LOOKALIKE_SPOOF, res.verdict)
        assertEquals("Ngân hàng Thử", res.lookalikeOf)
        assertEquals("1900 0000", res.officialHotline)
    }

    @Test
    fun EC_UX21_rotatedSignerHistory_isOfficialLicensed() {
        val newCert = sha256Hex("test-official-cert-v2".toByteArray())
        val res = evaluate("vn.test.bank", "Ngân hàng Thử", listOf(newCert, realCert))
        assertEquals(ApkVerdict.OFFICIAL_LICENSED, res.verdict)
        assertEquals(newCert, res.signingCertSha256)
    }

    @Test
    fun EC_UX21_unverifiedOfficialPackageFromPlay_isLowRisk() {
        val res = evaluate("vn.test.wallet", "Ví Chưa Trích", listOf(fakeCert), installer = "com.android.vending")
        assertNotEquals(ApkVerdict.OFFICIAL_LICENSED, res.verdict)
        assertEquals(ApkVerdict.UNKNOWN_LOW_RISK, res.verdict)
        assertTrue(res.reasonsVi.first().contains("Chưa có chữ ký chính thức"))
    }

    @Test
    fun EC_UX21_unverifiedOfficialPackageSideloaded_isSpoof() {
        // Ca review: APK đóng gói lại mang đúng tên gói + nhãn ngân hàng, cài từ Zalo, chỉ xin READ_SMS.
        val res = evaluate(
            pkg = "vn.test.wallet",
            label = "Ví Chưa Trích",
            signers = listOf(fakeCert),
            installer = "com.zing.zalo",
            perms = listOf("android.permission.READ_SMS"),
        )
        assertEquals(ApkVerdict.LOOKALIKE_SPOOF, res.verdict)
        assertEquals("Ví Chưa Trích", res.lookalikeOf)
        assertEquals("1900 1111", res.officialHotline)
        assertTrue(isHighRiskVerdict(res.verdict))
    }

    @Test
    fun EC_UX21_unverifiedOfficialPackageNoInstaller_isSpoof() {
        val res = evaluate("vn.test.wallet", "Ví Chưa Trích", listOf(fakeCert), installer = null)
        assertEquals(ApkVerdict.LOOKALIKE_SPOOF, res.verdict)
    }

    @Test
    fun EC_UX21_unverifiedOfficialPackageSystemApp_isNotSpoof() {
        // App ngân hàng/ví do hãng cài sẵn (FLAG_SYSTEM) không có installer nhưng không phải bản giả.
        val res = ApkGuardEvaluator.evaluateMetadata(
            packageName = "vn.test.wallet",
            appLabel = "Ví Chưa Trích",
            installerPackage = null,
            signerSha256 = listOf(fakeCert),
            dangerousPermissions = emptyList(),
            isSystemApp = true,
            directory = directory,
        )
        assertNotEquals(ApkVerdict.LOOKALIKE_SPOOF, res.verdict)
        assertNotEquals(ApkVerdict.OFFICIAL_LICENSED, res.verdict)
        assertEquals(ApkVerdict.UNKNOWN_LOW_RISK, res.verdict)
    }

    @Test
    fun EC_UX21_signatureMismatch_isSpoofEvenForSystemApp() {
        val res = ApkGuardEvaluator.evaluateMetadata(
            packageName = "vn.test.bank",
            appLabel = "Ngân hàng Thử",
            installerPackage = null,
            signerSha256 = listOf(fakeCert),
            dangerousPermissions = emptyList(),
            isSystemApp = true,
            directory = directory,
        )
        assertEquals(ApkVerdict.LOOKALIKE_SPOOF, res.verdict)
    }

    @Test
    fun EC_UX21_unknownPackageWithBrandLabel_isLookalikeSpoof() {
        val res = evaluate("com.fake.app", "NganHangThu Plus", listOf(fakeCert), installer = null)
        assertEquals(ApkVerdict.LOOKALIKE_SPOOF, res.verdict)
        assertEquals("Ngân hàng Thử", res.lookalikeOf)
    }

    @Test
    fun EC_UX21_noSignerRead_usesPlaceholderAndIsNotOfficial() {
        val res = evaluate("vn.test.bank", "Ngân hàng Thử", emptyList())
        assertNotEquals(ApkVerdict.OFFICIAL_LICENSED, res.verdict)
        assertEquals("0".repeat(64), res.signingCertSha256)
    }
}
