package vn.vayshield.data.vault.crypto

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * EC-DB04 (File 4): đổi PIN khoá màn hình / thêm-xoá vân tay KHÔNG được làm khoá AndroidKeyStore
 * bị `KeyPermanentlyInvalidatedException` → SQLCipher vẫn mở được. Điều kiện: khoá không yêu cầu
 * xác thực người dùng. `KeyGenParameterSpec` là stub trên JVM nên kiểm bằng hằng số chính sách +
 * kiểm tĩnh mã nguồn `DeviceKeystoreManager.kt`.
 */
class KeystoreKeyPolicyTest {

    private val source: String by lazy {
        val relative = "src/main/kotlin/vn/vayshield/data/vault/crypto/DeviceKeystoreManager.kt"
        val file = listOf(File(relative), File("data/vault-network/$relative")).firstOrNull { it.isFile }
            ?: error("Không tìm thấy $relative (cwd=${File(".").absolutePath})")
        file.readText(Charsets.UTF_8)
    }

    @Test
    fun `EC-DB04 keystore keys never require user authentication`() {
        assertFalse(KeystoreKeyPolicy.USER_AUTHENTICATION_REQUIRED)
    }

    @Test
    fun `EC-DB04 every KeyGenParameterSpec in DeviceKeystoreManager applies the no-auth policy`() {
        val builders = Regex("""KeyGenParameterSpec\.Builder\(""").findAll(source).toList()
        assertEquals("Mong đợi 2 khoá: ECDSA ký request + AES bọc SQLCipher", 2, builders.size)
        for (b in builders) {
            val end = source.indexOf(".build()", b.range.first)
            assertTrue("Builder phải kết thúc bằng .build()", end > b.range.first)
            val chain = source.substring(b.range.first, end)
            assertTrue(
                "Mỗi spec phải gọi setUserAuthenticationRequired(KeystoreKeyPolicy.USER_AUTHENTICATION_REQUIRED)",
                chain.contains("setUserAuthenticationRequired(KeystoreKeyPolicy.USER_AUTHENTICATION_REQUIRED)"),
            )
        }
    }

    @Test
    fun `EC-DB04 no auth-bound or biometric-invalidated key options anywhere`() {
        val forbidden = listOf(
            "setUserAuthenticationRequired(true)",
            "setInvalidatedByBiometricEnrollment(true)",
            "setUserAuthenticationValidityDurationSeconds",
            "setUserAuthenticationParameters",
            "setUnlockedDeviceRequired(true)",
        )
        for (f in forbidden) {
            assertFalse("Không được dùng $f (EC-DB04)", source.contains(f))
        }
    }

    /** Lỗi #1 (CI run 46716333676): `javax.crypto.KeyGenerator` chỉ có `init(...)`, không có `initialize`. */
    @Test
    fun `KeyGenerator is initialised with init not initialize`() {
        assertFalse(source.contains("kg.initialize("))
        assertTrue(source.contains("kg.init(spec)"))
    }
}
