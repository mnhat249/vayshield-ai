package vn.vayshield.data.vault.crypto

/**
 * Chính sách khoá AndroidKeyStore — Kotlin thuần để test JVM được (`KeyGenParameterSpec` là stub trên JVM).
 *
 * EC-DB04 (File 4): khoá KHÔNG yêu cầu xác thực người dùng, nên đổi PIN / thêm-xoá vân tay không làm
 * khoá bị `KeyPermanentlyInvalidatedException` và SQLCipher vẫn mở được; Foreground Service Khiên vẫn
 * ký request khi màn hình khoá.
 */
internal object KeystoreKeyPolicy {
    const val USER_AUTHENTICATION_REQUIRED: Boolean = false
}
