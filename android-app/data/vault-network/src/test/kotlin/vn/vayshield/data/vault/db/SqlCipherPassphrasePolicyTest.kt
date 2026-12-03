package vn.vayshield.data.vault.db

import java.io.File
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import vn.vayshield.data.vault.db.SqlCipherPassphrasePolicy.HandoffOutcome

/**
 * Lỗi #5 báo cáo đánh giá: passphrase SQLCipher bị `Arrays.fill(…, 0)` ngay sau `build()` trong khi
 * Room mở DB lười → DB bị khoá bằng 32 byte 0 (mã hoá vô tác dụng). Các test dưới đây khoá bất biến
 * "không xoá passphrase khi open helper còn có thể dùng nó".
 */
class SqlCipherPassphrasePolicyTest {

    private fun realisticPassphrase(): ByteArray =
        ByteArray(SqlCipherPassphrasePolicy.PASSPHRASE_BYTES) { i -> (i * 37 + 11).toByte() }

    @Test
    fun `passphrase handed to open helper must NOT be wiped - DB opens lazily`() {
        assertFalse(SqlCipherPassphrasePolicy.mayWipeAfter(HandoffOutcome.HANDED_TO_OPEN_HELPER))
    }

    @Test
    fun `passphrase may be wiped when Room build failed - nobody holds the factory`() {
        assertTrue(SqlCipherPassphrasePolicy.mayWipeAfter(HandoffOutcome.BUILD_FAILED))
    }

    @Test
    fun `requireUsable returns the same array without copying or mutating it`() {
        val pass = realisticPassphrase()
        val snapshot = pass.copyOf()
        val out = SqlCipherPassphrasePolicy.requireUsable(pass)
        assertSame(pass, out)
        assertArrayEquals(snapshot, pass)
    }

    @Test
    fun `requireUsable rejects all-zero key - never open SQLCipher with a public key`() {
        val zero = ByteArray(SqlCipherPassphrasePolicy.PASSPHRASE_BYTES)
        try {
            SqlCipherPassphrasePolicy.requireUsable(zero)
            fail("Khoá toàn số 0 phải bị từ chối")
        } catch (expected: IllegalStateException) {
            // fail-closed
        }
    }

    @Test
    fun `requireUsable rejects wrong length and empty key`() {
        for (size in listOf(0, 16, 31, 33, 64)) {
            try {
                SqlCipherPassphrasePolicy.requireUsable(ByteArray(size) { 7 })
                fail("Độ dài $size phải bị từ chối")
            } catch (expected: IllegalStateException) {
                // fail-closed
            }
        }
    }

    @Test
    fun `wipe zeroes every byte in place`() {
        val pass = realisticPassphrase()
        assertFalse(SqlCipherPassphrasePolicy.isZeroed(pass))
        SqlCipherPassphrasePolicy.wipe(pass)
        assertTrue(SqlCipherPassphrasePolicy.isZeroed(pass))
        assertEquals(SqlCipherPassphrasePolicy.PASSPHRASE_BYTES, pass.size)
    }

    /**
     * Kiểm tĩnh mã nguồn: `VayShieldDatabase.create` không còn `Arrays.fill`/`finally` xoá passphrase
     * vô điều kiện; lời gọi `wipe(` duy nhất nằm trong nhánh `catch` (build thất bại).
     */
    @Test
    fun `VayShieldDatabase source only wipes passphrase inside the build-failure catch`() {
        val src = readModuleSource("src/main/kotlin/vn/vayshield/data/vault/db/VayShieldDatabase.kt")
        assertFalse("Không được dùng Arrays.fill trên passphrase", src.contains("Arrays.fill"))
        assertFalse("Không được xoá passphrase trong finally", Regex("""finally\s*\{""").containsMatchIn(src))

        val wipeCalls = Regex("""SqlCipherPassphrasePolicy\.wipe\(""").findAll(src).toList()
        assertEquals("Chỉ đúng 1 chỗ xoá passphrase", 1, wipeCalls.size)
        val catchIdx = src.indexOf("catch (")
        assertTrue("Phải có nhánh catch build thất bại", catchIdx >= 0)
        assertTrue("wipe phải nằm sau catch", wipeCalls.single().range.first > catchIdx)
        assertTrue(
            "Nhánh catch phải hỏi chính sách BUILD_FAILED",
            src.contains("mayWipeAfter(HandoffOutcome.BUILD_FAILED)") ||
                src.contains("mayWipeAfter(SqlCipherPassphrasePolicy.HandoffOutcome.BUILD_FAILED)"),
        )
    }

    companion object {
        /** Gradle chạy unit test với workingDir = thư mục module; IDE có thể chạy từ gốc `android-app`. */
        internal fun readModuleSource(relative: String): String {
            val candidates = listOf(File(relative), File("data/vault-network/$relative"))
            val file = candidates.firstOrNull { it.isFile }
                ?: error("Không tìm thấy $relative (cwd=${File(".").absolutePath})")
            return file.readText(Charsets.UTF_8)
        }
    }
}
