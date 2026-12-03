package vn.vayshield.feature.apkguard

import java.security.MessageDigest

/*
 * Phần thuần Kotlin của Trạm 1 (không phụ thuộc android.*) để test JVM được.
 *
 * Bất biến File 1 (Cryptographic Package Provenance): "chính chủ" = tên gói **và** chữ ký số
 * SHA-256 cùng khớp danh bạ. Tên gói không độc quyền khi APK được cài ngoài CH Play, nên khớp
 * tên mà lệch chữ ký = bản đóng gói lại giả mạo.
 *
 * So với backend `backend/app/services/audit_pipeline/apk.py`:
 * - GIỐNG: khớp tên + chữ ký → OFFICIAL_LICENSED; khớp tên + lệch chữ ký → LOOKALIKE_SPOOF.
 * - LỆCH CÓ CHỦ ĐÍCH (Unverified = gói đã biết nhưng danh bạ chưa có chữ ký): backend
 *   (`apk.py:189-194`, cùng nhánh `owner is not None` ngay sau) luôn trả UNKNOWN_LOW_RISK / AMBER
 *   bất kể nguồn cài. Android chỉ trả
 *   UNKNOWN_LOW_RISK khi cài từ kho ứng dụng (CH Play/kho hãng/Smart Switch) hoặc là app hệ thống;
 *   cài từ nguồn khác (Zalo, trình duyệt, trình quản lý tệp, installer null) → LOOKALIKE_SPOOF, vì
 *   thiết bị biết nguồn cài và thông báo phải bật ngay. Backend chưa đồng bộ — người duyệt quyết.
 */

/** Một ứng dụng chính chủ trong danh bạ NHNN. [signingCertSha256] rỗng = chưa trích chữ ký thật. */
data class OfficialEntity(
    val shortName: String,
    val packageName: String,
    val hotline: String,
    val brandTokens: List<String>,
    val signingCertSha256: Set<String> = emptySet(),
)

/** Danh bạ chính chủ tra theo `packageName` (phân biệt hoa thường như Android). */
class OfficialDirectory(val entities: List<OfficialEntity>) {
    private val byPackage: Map<String, OfficialEntity> =
        entities.reversed().associateBy { it.packageName }

    fun find(packageName: String): OfficialEntity? = byPackage[packageName]
}

/** Kết quả so khớp chính chủ. Chỉ [Official] được phép dẫn tới phán quyết `OFFICIAL_LICENSED`. */
sealed interface OfficialMatch {
    val isOfficial: Boolean get() = this is Official

    /** Gói không có trong danh bạ. */
    data object NotListed : OfficialMatch

    /** Tên gói **và** ít nhất một chữ ký (gồm lịch sử rotation) khớp danh bạ. */
    data class Official(val entity: OfficialEntity) : OfficialMatch

    /** Tên gói khớp nhưng không chữ ký nào khớp → giả mạo đóng gói lại. */
    data class SignatureMismatch(val entity: OfficialEntity) : OfficialMatch

    /**
     * Tên gói khớp nhưng không đối chiếu được: danh bạ chưa có chữ ký thật (không bịa SHA-256)
     * hoặc không đọc được chữ ký của gói. Không bao giờ coi là chính chủ.
     */
    data class Unverified(val entity: OfficialEntity) : OfficialMatch
}

private val HEX_64 = Regex("^[0-9a-f]{64}$")

/** Chuẩn hoá vân tay SHA-256: bỏ `:`/khoảng trắng, chữ thường; trả `null` nếu không phải 64 hex. */
fun normalizeSha256(raw: String): String? {
    val cleaned = raw.filterNot { it == ':' || it.isWhitespace() }.lowercase()
    return cleaned.takeIf { HEX_64.matches(it) }
}

/** SHA-256 hex chữ thường của bytes chứng chỉ (DER) — đúng "SHA-256 fingerprint" của apksigner. */
fun sha256Hex(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

/**
 * EC-UX21: [signerSha256] là tập chữ ký đọc ở mức gói hợp nhất (mọi split APK chung một chữ ký),
 * gồm cả lịch sử rotation (`signingCertificateHistory`) hoặc mọi signer khi có nhiều signer.
 */
fun matchOfficial(
    packageName: String,
    signerSha256: Set<String>,
    directory: OfficialDirectory,
): OfficialMatch {
    val entity = directory.find(packageName) ?: return OfficialMatch.NotListed
    val expected = entity.signingCertSha256.mapNotNullTo(HashSet()) { normalizeSha256(it) }
    val actual = signerSha256.mapNotNullTo(HashSet()) { normalizeSha256(it) }
    if (expected.isEmpty() || actual.isEmpty()) return OfficialMatch.Unverified(entity)
    return if (actual.any { it in expected }) {
        OfficialMatch.Official(entity)
    } else {
        OfficialMatch.SignatureMismatch(entity)
    }
}

private val PACKAGE_NAME = Regex("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$")

/** Chặn extra rác/độc trước khi tra `PackageManager` (Intent extra không đáng tin). */
fun isPlausiblePackageName(value: String?): Boolean =
    value != null && value.length <= 255 && PACKAGE_NAME.matches(value)

/**
 * Danh bạ chính chủ đi kèm app, đồng bộ 1:1 tên gói với `backend/seeds/data.py`.
 *
 * `signingCertSha256` để trống có chủ đích: seed backend chỉ điền chữ ký sau khi trích xuất thực tế
 * từ APK phát hành và KHÔNG bao giờ bịa chuỗi SHA-256. Khi chưa có chữ ký, [matchOfficial] trả
 * [OfficialMatch.Unverified] — không bao giờ "chính chủ".
 */
object ApkGuardDirectory {
    val OFFICIAL_PACKAGES: List<OfficialEntity> = listOf(
        OfficialEntity("Vietcombank", "com.VCB", "1900 54 54 13", listOf("vietcombank", "vcb")),
        OfficialEntity("VietinBank", "com.vietinbank.ipay", "1900 55 88 68", listOf("vietinbank", "ipay")),
        OfficialEntity("BIDV", "com.vnpay.bidv", "1900 92 47", listOf("bidv")),
        OfficialEntity("Agribank", "com.vnpay.Agribank3g", "1900 55 88 18", listOf("agribank")),
        OfficialEntity("Techcombank", "vn.com.techcombank.bb.app", "1800 588 822", listOf("techcombank", "tcb")),
        OfficialEntity("MB Bank", "com.mbmobile", "1900 54 54 26", listOf("mbbank", "mb bank")),
        OfficialEntity("ACB", "com.acb.mb.online", "1900 54 54 86", listOf("acb")),
        OfficialEntity("VPBank", "com.vpbank.online", "1900 54 54 15", listOf("vpbank")),
        OfficialEntity("Sacombank", "com.sacombank.scom", "1900 55 55 88", listOf("sacombank")),
        OfficialEntity("TPBank", "tpb.mb.gprsandroid", "1900 58 58 85", listOf("tpbank")),
        OfficialEntity("FE Credit", "vn.com.fecredit.online", "1900 6535", listOf("fe credit", "fecredit")),
        OfficialEntity("Home Credit", "com.homecredit.vn.mscore", "1900 633 633", listOf("home credit", "homecredit")),
        OfficialEntity("MoMo", "com.mservice.momotransfer", "1900 545 441", listOf("momo")),
    )

    val DIRECTORY: OfficialDirectory = OfficialDirectory(OFFICIAL_PACKAGES)
}
