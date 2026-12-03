package vn.vayshield.feature.apkguard

/*
 * Phần thuần quyết định "có đăng thông báo Trạm 1 không" — dùng chung cho broadcast động và lượt
 * quét bù `getChangedPackages`, để một lần cài/cập nhật chỉ sinh đúng một cảnh báo.
 */

/** Chỉ hai phán quyết này mới đăng thông báo cảnh báo. */
fun isHighRiskVerdict(verdict: ApkGuardEvaluator.ApkVerdict): Boolean =
    verdict == ApkGuardEvaluator.ApkVerdict.LOOKALIKE_SPOOF ||
        verdict == ApkGuardEvaluator.ApkVerdict.UNLICENSED_HIGH_RISK

/**
 * @param previouslyAlertedUpdateTime `lastUpdateTime` của lần đã cảnh báo gói này (null = chưa từng).
 * @param currentUpdateTime `PackageInfo.lastUpdateTime` hiện tại.
 * Cảnh báo khi rủi ro cao **và** đây là bản cài/cập nhật chưa từng được cảnh báo; cùng
 * `lastUpdateTime` (receiver + quét bù bắt cùng một lần cài) → bỏ qua.
 */
internal fun shouldPostAlert(
    verdict: ApkGuardEvaluator.ApkVerdict,
    previouslyAlertedUpdateTime: Long?,
    currentUpdateTime: Long,
): Boolean = isHighRiskVerdict(verdict) && previouslyAlertedUpdateTime != currentUpdateTime
