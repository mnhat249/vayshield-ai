# VayShield AI — Ứng dụng Android Native (Kotlin + Jetpack Compose Material 3)

Kiến trúc đa module Clean Architecture (API 26 → 35, 100% `androidx.compose.material3` — không tự vẽ Canvas):

- `:core:hsm-engine` — Pure Kotlin Multi-Fiber Bayesian HSM, `CashFlowRecalculator` (TT 18/2019 Actual/365 + XIRR), `Ed25519PolicyVerifier`.
- `:core:zero-otp-gate` — `ZeroOtpRamScrubber` (xóa sạch `CharArray` trên RAM), `DisbursementScorer` (benchmark `VS-Notif-100`), `VietQrTlvParser` (CRC-16/CCITT-FALSE).
- `:data:vault-network` — SQLCipher Room + `DeviceKeystoreManager` TEE (`setUserAuthenticationRequired(false)` — `EC-DB04`), ring-buffer GC (`EC-DB23`), OkHttp SSE 5 pha + WorkManager Outbox (`S2-EC01`).
- `:feature:apk-guard` — Trạm 1 (`PackageInstallReceiver`, Split APKs `EC-UX21`, Wizard 3 bước vượt `Restricted Settings` `S2-EC06`).
- `:feature:contract-audit` — Trạm 2 (`ContractShareAuditActivity` từ Zalo/Messenger, `PickMultipleVisualMedia(4)` `EC-UX17`, máy tính lãi offline).
- `:feature:disbursement-shield` — Trạm 3 (`ZeroOtpNotificationGateService` + `requestRebind()`, `DisbursementShieldForegroundService` `specialUse` thăm dò thích nghi `0Hz / 1.2s / 300ms`, `InterceptionActivity` khóa `BackHandler` 15s + đồng hồ đơn điệu + `FLAG_SECURE` + TTS offline).
- `:app` — `MainActivity` (chặn tràn `fontScale <= 1.35f`), `OnboardingWizardScreen` 3 bước, `VayShieldQuickTileService` (`Soi Vay Khẩn`).

## Build Flavors (`EC-OPS02`)

- `prodHardened`: Bật cứng `FLAG_SECURE = true` làm mù chia sẻ màn hình kẻ gian.
- `stageProjection`: Tắt `FLAG_SECURE = false` dành riêng cho quay Video Demo qua `scrcpy`.

## Chạy kiểm thử & Build (yêu cầu JDK 17 + Android SDK 35)

```bash
./gradlew :core:hsm-engine:test :core:zero-otp-gate:test
./gradlew assembleProdHardenedDebug assembleStageProjectionDebug
```
