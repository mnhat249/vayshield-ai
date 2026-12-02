package vn.vayshield.feature.apkguard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * EC-UX21 (Split APKs / App Bundle): chữ ký SHA-256 được đọc ở mức gói hợp nhất (`getPackageInfo`),
 * rồi so với danh bạ chính chủ bằng hàm thuần [matchOfficial]. Bất biến File 1: "chính chủ" =
 * tên gói **và** chữ ký số SHA-256 cùng khớp — tên gói không độc quyền khi cài ngoài luồng.
 *
 * Các digest dưới đây là giá trị thử nghiệm tự sinh (SHA-256 của chuỗi cố định), KHÔNG phải
 * chữ ký thật của ngân hàng nào.
 */
class OfficialMatchTest {

    private val currentCert = sha256Hex("test-bank-current-cert".toByteArray())
    private val oldCert = sha256Hex("test-bank-old-cert-before-rotation".toByteArray())
    private val attackerCert = sha256Hex("attacker-repackaged-cert".toByteArray())

    private val bank = OfficialEntity(
        shortName = "Ngân hàng Thử",
        packageName = "vn.test.bank",
        hotline = "1900 0000",
        brandTokens = listOf("nganhangthu"),
        signingCertSha256 = setOf(oldCert),
    )
    private val bankWithoutDigest = OfficialEntity(
        shortName = "Công ty Chưa Trích",
        packageName = "vn.test.nodigest",
        hotline = "1900 1111",
        brandTokens = listOf("chuatrich"),
    )
    private val directory = OfficialDirectory(listOf(bank, bankWithoutDigest))

    @Test
    fun EC_UX21_packageAndSignerMatch_isOfficial() {
        val dir = OfficialDirectory(listOf(bank.copy(signingCertSha256 = setOf(currentCert))))
        val match = matchOfficial("vn.test.bank", setOf(currentCert), dir)
        assertTrue(match is OfficialMatch.Official)
        assertEquals("vn.test.bank", (match as OfficialMatch.Official).entity.packageName)
    }

    @Test
    fun EC_UX21_packageMatchButSignerDiffers_isSpoof() {
        val match = matchOfficial("vn.test.bank", setOf(attackerCert), directory)
        assertTrue(match is OfficialMatch.SignatureMismatch)
        assertFalse(match.isOfficial)
    }

    @Test
    fun EC_UX21_rotatedSigner_oldCertInHistoryMatches_isOfficial() {
        // signingCertificateHistory = [chữ ký cũ, chữ ký hiện tại]; danh bạ chỉ biết chữ ký cũ.
        val match = matchOfficial("vn.test.bank", setOf(currentCert, oldCert), directory)
        assertTrue(match is OfficialMatch.Official)
    }

    @Test
    fun EC_UX21_packageNotInDirectory_isNotOfficial() {
        val match = matchOfficial("com.vaynhanh.tienmat", setOf(oldCert), directory)
        assertEquals(OfficialMatch.NotListed, match)
        assertFalse(match.isOfficial)
    }

    @Test
    fun EC_UX21_digestComparisonIgnoresCaseAndColons() {
        val colonUpper = oldCert.uppercase().chunked(2).joinToString(":")
        val match = matchOfficial("vn.test.bank", setOf(colonUpper), directory)
        assertTrue(match is OfficialMatch.Official)

        val dirColon = OfficialDirectory(listOf(bank.copy(signingCertSha256 = setOf(colonUpper))))
        assertTrue(matchOfficial("vn.test.bank", setOf(oldCert), dirColon) is OfficialMatch.Official)
    }

    @Test
    fun EC_UX21_directoryWithoutDigest_isUnverifiedNeverOfficial() {
        // Không bịa SHA-256: gói có trong danh bạ nhưng chưa có chữ ký trích xuất thật → không xác nhận được.
        val match = matchOfficial("vn.test.nodigest", setOf(attackerCert), directory)
        assertTrue(match is OfficialMatch.Unverified)
        assertFalse(match.isOfficial)
    }

    @Test
    fun EC_UX21_noReadableSigner_isUnverifiedNeverOfficial() {
        val match = matchOfficial("vn.test.bank", emptySet(), directory)
        assertTrue(match is OfficialMatch.Unverified)
        assertFalse(match.isOfficial)
    }

    @Test
    fun EC_UX21_packageNameIsCaseSensitive() {
        // Tên gói Android phân biệt hoa thường ("com.VCB" ≠ "com.vcb").
        val match = matchOfficial("VN.TEST.BANK", setOf(oldCert), directory)
        assertEquals(OfficialMatch.NotListed, match)
    }

    @Test
    fun EC_UX21_malformedDigestsAreIgnored() {
        val dir = OfficialDirectory(listOf(bank.copy(signingCertSha256 = setOf("not-a-digest", ""))))
        assertTrue(matchOfficial("vn.test.bank", setOf("not-a-digest"), dir) is OfficialMatch.Unverified)
    }

    @Test
    fun normalizeSha256_acceptsFingerprintFormats() {
        val expected = "ab".repeat(32)
        assertEquals(expected, normalizeSha256("AB:".repeat(31) + "AB"))
        assertEquals(expected, normalizeSha256(" ${"Ab".repeat(32)} "))
        assertNull(normalizeSha256("ab".repeat(31)))
        assertNull(normalizeSha256("zz".repeat(32)))
    }

    @Test
    fun sha256Hex_isLowercase64Chars() {
        // SHA-256("abc") — vector chuẩn FIPS 180-2.
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            sha256Hex("abc".toByteArray()),
        )
    }

    @Test
    fun isPlausiblePackageName_rejectsGarbageExtras() {
        assertTrue(isPlausiblePackageName("com.VCB"))
        assertTrue(isPlausiblePackageName("tpb.mb.gprsandroid"))
        assertFalse(isPlausiblePackageName(null))
        assertFalse(isPlausiblePackageName(""))
        assertFalse(isPlausiblePackageName("nodot"))
        assertFalse(isPlausiblePackageName("com.evil/../x"))
        assertFalse(isPlausiblePackageName("1com.bad"))
    }

    @Test
    fun EC_UX21_shippedDirectoryNeverContainsFabricatedDigests() {
        // Danh bạ đi kèm app: mọi digest (nếu có) phải hợp lệ; gói chưa trích chữ ký → Unverified.
        ApkGuardDirectory.OFFICIAL_PACKAGES.forEach { entity ->
            entity.signingCertSha256.forEach { raw -> assertTrue(raw, normalizeSha256(raw) != null) }
        }
        val packages = ApkGuardDirectory.OFFICIAL_PACKAGES.map { it.packageName }
        assertEquals(packages.size, packages.toSet().size)
    }
}
