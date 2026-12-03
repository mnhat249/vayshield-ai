package vn.vayshield.feature.apkguard

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.os.Build

/**
 * Trạm 1 — Bộ kiểm định ứng dụng APK mới cài đặt (Offline-first + đồng bộ danh bạ NHNN).
 * Hỗ trợ Split APKs (EC-UX21) và phát hiện cài ngoài CH Play kèm tổ hợp quyền săn mồi danh bạ/ảnh.
 *
 * "Chính chủ" chỉ khi tên gói **và** chữ ký SHA-256 cùng khớp danh bạ — quyết định duy nhất qua
 * [matchOfficial] (bất biến File 1 "Cryptographic Package Provenance").
 */
object ApkGuardEvaluator {

    enum class ApkVerdict {
        OFFICIAL_LICENSED,
        LOOKALIKE_SPOOF,
        UNLICENSED_HIGH_RISK,
        UNKNOWN_LOW_RISK,
    }

    data class ApkInspectionResult(
        val packageName: String,
        val appLabel: String,
        val installerPackage: String?,
        val signingCertSha256: String,
        val dangerousPermissions: List<String>,
        val verdict: ApkVerdict,
        val lookalikeOf: String? = null,
        val officialHotline: String? = null,
        val reasonsVi: List<String>,
        /** `PackageInfo.lastUpdateTime` — khoá chống báo trùng (0 khi không đọc từ PackageManager). */
        val lastUpdateTimeMs: Long = 0L,
    )

    /** Đồng bộ 1:1 với `backend/seeds/data.py` (ngân hàng thương mại & công ty tài chính NHNN). */
    val OFFICIAL_PACKAGES: List<OfficialEntity>
        get() = ApkGuardDirectory.OFFICIAL_PACKAGES

    private val OFFICIAL_STORES = setOf(
        "com.android.vending",
        "com.sec.android.app.samsungapps",
        "com.huawei.appmarket",
    )

    /**
     * Kho ứng dụng / công cụ chuyển máy của hãng điện thoại phổ biến tại Việt Nam. Ngân hàng thật
     * phát hành qua các kho này, nên gói chính chủ CHƯA xác minh chữ ký mà cài từ đây không bị gọi
     * là giả mạo (chỉ `UNKNOWN_LOW_RISK`, không thông báo).
     *
     * CẦN KIỂM LẠI TRÊN MÁY THẬT: các tên gói installer dưới đây lấy theo hiểu biết hiện có, chưa đối
     * chiếu `getInstallSourceInfo().installingPackageName` trên từng dòng máy Xiaomi/Oppo/Realme/
     * Vivo/Honor/Amazon/Samsung Smart Switch.
     *
     * Chỉ dùng cho nhánh `OfficialMatch.Unverified`; heuristic "cài ngoài CH Play" của gói lạ vẫn
     * dựa trên [OFFICIAL_STORES] như trước.
     */
    private val OEM_STORES = setOf(
        "com.xiaomi.mipicks", // Xiaomi GetApps
        "com.xiaomi.market",
        "com.heytap.market", // Oppo / Realme / OnePlus App Market
        "com.oppo.market",
        "com.vivo.appstore", // Vivo V-Appstore
        "com.bbk.appstore",
        "com.hihonor.appmarket", // Honor AppGallery
        "com.amazon.venezia", // Amazon Appstore
        "com.sec.android.easyMover", // Samsung Smart Switch (khôi phục app khi chuyển máy)
    )

    private val PREDATORY_PERMISSIONS = setOf(
        "android.permission.READ_CONTACTS",
        "android.permission.READ_CALL_LOG",
        "android.permission.READ_SMS",
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_EXTERNAL_STORAGE",
    )

    private val LOAN_KEYWORDS = listOf("vay", "credit", "tien", "fin", "loan", "cash", "dong")

    private val NO_SIGNER_PLACEHOLDER = "0".repeat(64)

    /**
     * EC-UX21: `getPackageInfo` trả thông tin ở mức gói hợp nhất (base + mọi split APK dùng chung
     * một chữ ký và manifest hợp nhất), nên quyền + chữ ký đọc ở đây đã đầy đủ cho App Bundle.
     */
    @Suppress("DEPRECATION")
    fun inspectInstalledPackage(context: Context, packageName: String): ApkInspectionResult? {
        val pm = context.packageManager
        val flags = PackageManager.GET_PERMISSIONS or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageManager.GET_SIGNING_CERTIFICATES
            } else {
                PackageManager.GET_SIGNATURES
            }
        val info: PackageInfo = runCatching { pm.getPackageInfo(packageName, flags) }.getOrNull()
            ?: return null

        val label = info.applicationInfo?.loadLabel(pm)?.toString().orEmpty().ifBlank { packageName }
        val installer = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                pm.getInstallSourceInfo(packageName).installingPackageName
            } else {
                pm.getInstallerPackageName(packageName)
            }
        }.getOrNull()

        val signers = runCatching { extractSignerSha256(info) }.getOrDefault(emptyList())
        val requested = info.requestedPermissions?.toList().orEmpty()
        val dangerous = requested.filter { it in PREDATORY_PERMISSIONS }
        val isSystemApp = ((info.applicationInfo?.flags ?: 0) and ApplicationInfo.FLAG_SYSTEM) != 0

        return evaluateMetadata(
            packageName = packageName,
            appLabel = label,
            installerPackage = installer,
            signerSha256 = signers,
            dangerousPermissions = dangerous,
            isSystemApp = isSystemApp,
        ).copy(lastUpdateTimeMs = info.lastUpdateTime)
    }

    /**
     * @param signerSha256 chữ ký SHA-256 của gói (phần tử đầu = signer hiện tại), gồm cả lịch sử
     *   rotation. Thứ tự chỉ dùng cho trường hiển thị `signingCertSha256`; so khớp dùng cả tập.
     * @param isSystemApp gói mang `ApplicationInfo.FLAG_SYSTEM` (hãng cài sẵn, không có installer) —
     *   không bị coi là giả mạo chỉ vì "cài ngoài store".
     */
    fun evaluateMetadata(
        packageName: String,
        appLabel: String,
        installerPackage: String?,
        signerSha256: List<String>,
        dangerousPermissions: List<String>,
        isSystemApp: Boolean = false,
        directory: OfficialDirectory = ApkGuardDirectory.DIRECTORY,
    ): ApkInspectionResult {
        val primarySigner = signerSha256.firstNotNullOfOrNull { normalizeSha256(it) }
            ?: NO_SIGNER_PLACEHOLDER

        fun result(
            verdict: ApkVerdict,
            reasons: List<String>,
            lookalikeOf: String? = null,
            hotline: String? = null,
        ): ApkInspectionResult = ApkInspectionResult(
            packageName = packageName,
            appLabel = appLabel,
            installerPackage = installerPackage,
            signingCertSha256 = primarySigner,
            dangerousPermissions = dangerousPermissions,
            verdict = verdict,
            lookalikeOf = lookalikeOf,
            officialHotline = hotline,
            reasonsVi = reasons,
        )

        val reasons = mutableListOf<String>()
        val isSideloaded = installerPackage == null || installerPackage !in OFFICIAL_STORES
        val match = matchOfficial(packageName, signerSha256.toSet(), directory)
        when (match) {
            is OfficialMatch.Official -> return result(
                verdict = ApkVerdict.OFFICIAL_LICENSED,
                reasons = listOf(
                    "Tên gói và chữ ký số khớp bản chính thức của ${match.entity.shortName}.",
                ),
                hotline = match.entity.hotline,
            )
            is OfficialMatch.SignatureMismatch -> return result(
                verdict = ApkVerdict.LOOKALIKE_SPOOF,
                reasons = listOf(
                    "Ứng dụng mang tên gói của ${match.entity.shortName} nhưng chữ ký số KHÔNG khớp " +
                        "bản chính thức — có thể là bản giả mạo đã đóng gói lại.",
                    "Không đăng nhập, không nhập mật khẩu hay mã OTP vào ứng dụng này.",
                ),
                lookalikeOf = match.entity.shortName,
                hotline = match.entity.hotline,
            )
            is OfficialMatch.Unverified -> {
                // Chưa có chữ ký thật để đối chiếu. Bản phát hành chính chủ đi qua kho ứng dụng (CH Play,
                // kho của hãng, Smart Switch) hoặc là app hệ thống do hãng cài sẵn → chỉ "chưa xác minh",
                // không thông báo. Cài từ nơi khác (Zalo/Messenger, trình duyệt, trình quản lý tệp,
                // package installer, installer null) = dấu hiệu đóng gói lại → giả mạo.
                val fromKnownStore = installerPackage != null &&
                    (installerPackage in OFFICIAL_STORES || installerPackage in OEM_STORES)
                // Không chạy tiếp heuristic nhãn/quyền: nhãn trùng thương hiệu của chính gói là bình
                // thường, và app tài chính thật hay xin Danh bạ — tránh báo động oan khi danh bạ chưa có
                // chữ ký (cùng kết quả UNKNOWN_LOW_RISK như backend cho ca đã biết gói, chưa có chữ ký).
                return if (fromKnownStore || isSystemApp) {
                    result(
                        verdict = ApkVerdict.UNKNOWN_LOW_RISK,
                        reasons = listOf(
                            "Chưa có chữ ký chính thức để đối chiếu; chưa thể xác nhận đây là ứng dụng thật của " +
                                "${match.entity.shortName}.",
                        ),
                    )
                } else {
                    result(
                        verdict = ApkVerdict.LOOKALIKE_SPOOF,
                        reasons = listOf(
                            "Ứng dụng mang tên gói của ${match.entity.shortName} nhưng được cài ngoài cửa hàng " +
                                "ứng dụng chính thức và chưa xác minh được chữ ký số — có thể là bản giả mạo " +
                                "đã đóng gói lại.",
                            "Không đăng nhập, không nhập mật khẩu hay mã OTP vào ứng dụng này. Tải lại ứng " +
                                "dụng ${match.entity.shortName} từ CH Play nếu bạn cần dùng.",
                        ),
                        lookalikeOf = match.entity.shortName,
                        hotline = match.entity.hotline,
                    )
                }
            }
            OfficialMatch.NotListed -> Unit
        }

        // Từ đây chỉ còn gói KHÔNG có trong danh bạ (NotListed).
        val normalizedLabel = appLabel.lowercase()
        val spoofTarget = directory.entities.firstOrNull { entity ->
            entity.brandTokens.any { token -> normalizedLabel.contains(token) }
        }
        val looksLikeLoan = LOAN_KEYWORDS.any { normalizedLabel.contains(it) || packageName.lowercase().contains(it) }
        val hasContactTrap = "android.permission.READ_CONTACTS" in dangerousPermissions &&
            ("android.permission.READ_MEDIA_IMAGES" in dangerousPermissions ||
                "android.permission.READ_EXTERNAL_STORAGE" in dangerousPermissions ||
                "android.permission.READ_CALL_LOG" in dangerousPermissions)

        if (isSideloaded) {
            reasons.add("Ứng dụng cài đặt ngoài CH Play (qua tệp APK từ Zalo/Trình duyệt).")
        }
        if (hasContactTrap) {
            reasons.add("Đòi cùng lúc quyền đọc Danh bạ và Thư viện ảnh/Nhật ký cuộc gọi — dấu hiệu điển hình của app tín dụng đen đòi nợ người thân.")
        }

        if (spoofTarget != null) {
            reasons.add(0, "Tên ứng dụng nhái thương hiệu ${spoofTarget.shortName} nhưng không phải gói chính chủ.")
            return result(
                verdict = ApkVerdict.LOOKALIKE_SPOOF,
                reasons = reasons,
                lookalikeOf = spoofTarget.shortName,
                hotline = spoofTarget.hotline,
            )
        }

        if ((isSideloaded && (hasContactTrap || looksLikeLoan)) || (looksLikeLoan && hasContactTrap)) {
            return result(verdict = ApkVerdict.UNLICENSED_HIGH_RISK, reasons = reasons)
        }

        return result(
            verdict = ApkVerdict.UNKNOWN_LOW_RISK,
            reasons = reasons.ifEmpty { listOf("Chưa ghi nhận tổ hợp quyền nguy hiểm.") },
        )
    }

    /**
     * Đọc mọi chữ ký SHA-256 của gói (phần tử đầu = signer hiện tại).
     * - API 28+ (`GET_SIGNING_CERTIFICATES`): nhiều signer → mọi `apkContentsSigners`;
     *   một signer → signer hiện tại + `signingCertificateHistory` (lịch sử rotation, APK Signature v3).
     * - Dưới API 28 (`GET_SIGNATURES`): mọi phần tử `signatures`.
     */
    @Suppress("DEPRECATION")
    private fun extractSignerSha256(info: PackageInfo): List<String> {
        val certs: List<Signature> = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signingInfo = info.signingInfo ?: return emptyList()
            val current: List<Signature> = signingInfo.apkContentsSigners?.toList().orEmpty()
            if (signingInfo.hasMultipleSigners()) {
                current
            } else {
                current + signingInfo.signingCertificateHistory?.toList().orEmpty()
            }
        } else {
            info.signatures?.toList().orEmpty()
        }
        return certs.map { sha256Hex(it.toByteArray()) }.distinct()
    }
}
