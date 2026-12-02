package vn.vayshield.data.vault.db

/**
 * Chính sách vòng đời passphrase SQLCipher — Kotlin thuần, không `Context`, test JVM được.
 *
 * Vì sao KHÔNG xoá passphrase ngay sau `Room...build()` (lỗi #5 báo cáo đánh giá):
 * - Module dùng `net.zetetic:sqlcipher-android` (xem `sqlcipher` trong `gradle/libs.versions.toml`).
 *   `SupportOpenHelperFactory` của thư viện này KHÔNG có tham số `clearPassphrase` như
 *   `SupportFactory` của thư viện cũ `android-database-sqlcipher`; nó giữ nguyên tham chiếu mảng
 *   `byte[]` và chuyển cho `SQLiteOpenHelper`.
 * - Room mở DB **lười**: lần truy vấn đầu tiên mới gọi `openHelper.writableDatabase`, lúc đó
 *   SQLCipher mới `sqlite3_key` bằng chính mảng đó. Ngoài ra pool kết nối (WAL) và lần mở lại sau
 *   `close()` cũng đọc lại mảng này.
 * - Nếu mảng bị điền 0 trước đó, DB mới sẽ bị khoá bằng 32 byte 0 (khoá công khai — mã hoá vô tác
 *   dụng), còn DB cũ thì không mở được.
 *
 * Do đó mảng passphrase thuộc quyền open helper suốt vòng đời instance DB; chỉ được xoá khi chắc chắn
 * không còn ai dùng: `Room.build()` thất bại (factory bị bỏ, chưa từng mở DB).
 */
internal object SqlCipherPassphrasePolicy {

    /** Độ dài passphrase do `DeviceKeystoreManager.getOrCreateSqlCipherPassphrase` sinh ra. */
    const val PASSPHRASE_BYTES: Int = 32

    /** Kết quả của bước giao passphrase cho `SupportOpenHelperFactory` + `Room.build()`. */
    enum class HandoffOutcome {
        /** `Room.build()` ném lỗi → factory không còn tham chiếu nào, DB chưa từng mở. */
        BUILD_FAILED,

        /** Đã giao cho open helper; helper sẽ mở DB lười và có thể mở lại kết nối bằng mảng này. */
        HANDED_TO_OPEN_HELPER,
    }

    /** `true` nếu được phép xoá passphrase ngay sau [outcome]. */
    fun mayWipeAfter(outcome: HandoffOutcome): Boolean = when (outcome) {
        HandoffOutcome.BUILD_FAILED -> true
        HandoffOutcome.HANDED_TO_OPEN_HELPER -> false
    }

    /**
     * Fail-closed: từ chối passphrase sai độ dài hoặc toàn số 0 (dấu hiệu đã bị xoá) để không bao giờ
     * tạo kho SQLCipher bằng khoá công khai. Trả về chính mảng đầu vào, không sao chép, không sửa.
     */
    fun requireUsable(passphrase: ByteArray): ByteArray {
        check(passphrase.size == PASSPHRASE_BYTES) {
            "Passphrase SQLCipher phải dài $PASSPHRASE_BYTES byte (nhận ${passphrase.size})"
        }
        check(!isZeroed(passphrase)) { "Passphrase SQLCipher toàn số 0 — từ chối mở kho" }
        return passphrase
    }

    fun isZeroed(passphrase: ByteArray): Boolean = passphrase.all { it == ZERO }

    /** Ghi đè 0 tại chỗ. Chỉ gọi khi [mayWipeAfter] trả `true`. */
    fun wipe(passphrase: ByteArray) {
        passphrase.fill(ZERO)
    }

    private const val ZERO: Byte = 0
}
