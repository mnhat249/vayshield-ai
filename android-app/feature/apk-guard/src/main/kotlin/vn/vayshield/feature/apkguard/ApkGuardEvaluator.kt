package vn.vayshield.feature.apkguard

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import java.security.MessageDigest

/**
 * Trạm 1 — Bộ kiểm định ứng dụng APK mới cài đặt (Offline-first + đồng bộ danh bạ NHNN).
 * Hỗ trợ Split APKs (EC-UX21) và phát hiện cài ngoài CH Play kèm tổ hợp quyền săn mồi danh bạ/ảnh.
 */
object ApkGuardEvaluator {

    enum class ApkVerdict {
        OFFICIAL_LICENSED,
        LOOKALIKE_SPOOF,
        UNLICENSED_HIGH_RISK,
        UNKNOWN_LOW_RISK,
    }

    data class OfficialEntity(
        val shortName: String,
        val packageName: String,
        val hotline: String,
        val brandTokens: List<String>,
    )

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
    )

    /** Đồng bộ 1:1 với `backend/seeds/data.py` (ngân hàng thương mại & công ty tài chính NHNN). */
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

    private val OFFICIAL_STORES = setOf(
        "com.android.vending",
        "com.sec.android.app.samsungapps",
        "com.huawei.appmarket",
    )

    private val PREDATORY_PERMISSIONS = setOf(
        "android.permission.READ_CONTACTS",
        "android.permission.READ_CALL_LOG",
        "android.permission.READ_SMS",
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_EXTERNAL_STORAGE",
    )

    private val LOAN_KEYWORDS = listOf("vay", "credit", "tien", "fin", "loan", "cash", "dong")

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

        val certSha = extractSigningCertSha256(info)
        val requested = info.requestedPermissions?.toList().orEmpty()
        val dangerous = requested.filter { it in PREDATORY_PERMISSIONS }

        return evaluateMetadata(
            packageName = packageName,
            appLabel = label,
            installerPackage = installer,
            signingCertSha256 = certSha,
            dangerousPermissions = dangerous,
        )
    }

    fun evaluateMetadata(
        packageName: String,
        appLabel: String,
        installerPackage: String?,
        signingCertSha256: String,
        dangerousPermissions: List<String>,
    ): ApkInspectionResult {
        val exactOfficial = OFFICIAL_PACKAGES.firstOrNull { it.packageName == packageName }
        if (exactOfficial != null) {
            return ApkInspectionResult(
                packageName = packageName,
                appLabel = appLabel,
                installerPackage = installerPackage,
                signingCertSha256 = signingCertSha256,
                dangerousPermissions = dangerousPermissions,
                verdict = ApkVerdict.OFFICIAL_LICENSED,
                officialHotline = exactOfficial.hotline,
                reasonsVi = listOf("Ứng dụng khớp gói chính thức của ${exactOfficial.shortName}."),
            )
        }

        val normalizedLabel = appLabel.lowercase()
        val spoofTarget = OFFICIAL_PACKAGES.firstOrNull { entity ->
            entity.brandTokens.any { token -> normalizedLabel.contains(token) }
        }
        val isSideloaded = installerPackage == null || installerPackage !in OFFICIAL_STORES
        val looksLikeLoan = LOAN_KEYWORDS.any { normalizedLabel.contains(it) || packageName.lowercase().contains(it) }
        val hasContactTrap = "android.permission.READ_CONTACTS" in dangerousPermissions &&
            ("android.permission.READ_MEDIA_IMAGES" in dangerousPermissions ||
                "android.permission.READ_EXTERNAL_STORAGE" in dangerousPermissions ||
                "android.permission.READ_CALL_LOG" in dangerousPermissions)

        val reasons = mutableListOf<String>()
        if (isSideloaded) {
            reasons.add("Ứng dụng cài đặt ngoài CH Play (qua tệp APK từ Zalo/Trình duyệt).")
        }
        if (hasContactTrap) {
            reasons.add("Đòi cùng lúc quyền đọc Danh bạ và Thư viện ảnh/Nhật ký cuộc gọi — dấu hiệu điển hình của app tín dụng đen đòi nợ người thân.")
        }

        if (spoofTarget != null) {
            reasons.add(0, "Tên ứng dụng nhái thương hiệu ${spoofTarget.shortName} nhưng không phải gói chính chủ.")
            return ApkInspectionResult(
                packageName = packageName,
                appLabel = appLabel,
                installerPackage = installerPackage,
                signingCertSha256 = signingCertSha256,
                dangerousPermissions = dangerousPermissions,
                verdict = ApkVerdict.LOOKALIKE_SPOOF,
                lookalikeOf = spoofTarget.shortName,
                officialHotline = spoofTarget.hotline,
                reasonsVi = reasons,
            )
        }

        if ((isSideloaded && (hasContactTrap || looksLikeLoan)) || (looksLikeLoan && hasContactTrap)) {
            return ApkInspectionResult(
                packageName = packageName,
                appLabel = appLabel,
                installerPackage = installerPackage,
                signingCertSha256 = signingCertSha256,
                dangerousPermissions = dangerousPermissions,
                verdict = ApkVerdict.UNLICENSED_HIGH_RISK,
                reasonsVi = reasons,
            )
        }

        return ApkInspectionResult(
            packageName = packageName,
            appLabel = appLabel,
            installerPackage = installerPackage,
            signingCertSha256 = signingCertSha256,
            dangerousPermissions = dangerousPermissions,
            verdict = ApkVerdict.UNKNOWN_LOW_RISK,
            reasonsVi = reasons.ifEmpty { listOf("Chưa ghi nhận tổ hợp quyền nguy hiểm.") },
        )
    }

    @Suppress("DEPRECATION")
    private fun extractSigningCertSha256(info: PackageInfo): String {
        val rawCert = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signingInfo = info.signingInfo
            val sigs = if (signingInfo?.hasMultipleSigners() == true) {
                signingInfo.apkContentsSigners
            } else {
                signingInfo?.signingCertificateHistory
            }
            sigs?.firstOrNull()?.toByteArray()
        } else {
            info.signatures?.firstOrNull()?.toByteArray()
        } ?: return "0".repeat(64)

        return MessageDigest.getInstance("SHA-256")
            .digest(rawCert)
            .joinToString("") { "%02x".format(it) }
    }
}
