package vn.vayshield.data.vault.db

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory
import vn.vayshield.data.vault.crypto.DeviceKeystoreManager
import vn.vayshield.data.vault.db.SqlCipherPassphrasePolicy.HandoffOutcome

@Entity(tableName = "protection_sessions")
data class ProtectionSessionEntity(
    @PrimaryKey val fiberKey: String,
    val sessionId: String,
    val hsmState: String,
    val enteredAtMonotonicMs: Long,
    val shieldExpiresAtMonotonicMs: Long?,
    val updatedAtEpochMs: Long,
)

@Entity(tableName = "audit_records")
data class AuditRecordEntity(
    @PrimaryKey val auditId: String,
    val verdictCode: String,
    val aprVn365Percent: Double?,
    val lostWorkdays: Double?,
    val headlineVi: String,
    val createdAtEpochMs: Long,
)

/**
 * Hàng đợi Outbox đồng bộ bù khi điện thoại mất 4G trong lúc gọi thoại DSDS (S2-EC01).
 */
@Entity(tableName = "pending_outbox")
data class PendingOutboxEntity(
    @PrimaryKey val eventId: String,
    val endpointPath: String,
    val payloadJson: String,
    val createdAtEpochMs: Long,
    val attemptCount: Int = 0,
)

@Dao
interface VayShieldDao {
    @Query("SELECT * FROM protection_sessions")
    suspend fun getAllSessions(): List<ProtectionSessionEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSession(session: ProtectionSessionEntity)

    @Query("DELETE FROM protection_sessions")
    suspend fun clearSessions()

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAudit(record: AuditRecordEntity)

    @Query("SELECT * FROM audit_records ORDER BY createdAtEpochMs DESC LIMIT 50")
    suspend fun recentAudits(): List<AuditRecordEntity>

    /** EC-DB23: Dọn vòng đệm chống đầy bộ nhớ trên máy giá rẻ. */
    @Query(
        "DELETE FROM audit_records WHERE auditId NOT IN " +
            "(SELECT auditId FROM audit_records ORDER BY createdAtEpochMs DESC LIMIT :keepMax)",
    )
    suspend fun pruneAudits(keepMax: Int = 200)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueueOutbox(item: PendingOutboxEntity)

    @Query("SELECT * FROM pending_outbox ORDER BY createdAtEpochMs ASC LIMIT 50")
    suspend fun getPendingOutbox(): List<PendingOutboxEntity>

    @Query("DELETE FROM pending_outbox WHERE eventId = :eventId")
    suspend fun deleteOutbox(eventId: String)

    @Query("UPDATE pending_outbox SET attemptCount = attemptCount + 1 WHERE eventId = :eventId")
    suspend fun incrementAttempt(eventId: String)

    @Query(
        "DELETE FROM pending_outbox WHERE eventId NOT IN " +
            "(SELECT eventId FROM pending_outbox ORDER BY createdAtEpochMs DESC LIMIT :keepMax)",
    )
    suspend fun pruneOutbox(keepMax: Int = 100)
}

@Database(
    entities = [
        ProtectionSessionEntity::class,
        AuditRecordEntity::class,
        PendingOutboxEntity::class,
    ],
    version = 1,
    exportSchema = false,
)
abstract class VayShieldDatabase : RoomDatabase() {
    abstract fun dao(): VayShieldDao

    companion object {
        private const val DB_NAME = "vayshield_encrypted_vault.db"

        /**
         * Dựng kho Room mã hoá SQLCipher bằng passphrase 32 byte được bọc bởi khoá AndroidKeyStore.
         *
         * An toàn khoá (lỗi #5): passphrase KHÔNG bị xoá ở đây khi build thành công. Room mở DB lười
         * (lần truy vấn đầu), và `SupportOpenHelperFactory` của `sqlcipher-android` giữ nguyên tham chiếu
         * mảng để `sqlite3_key` lúc mở + khi pool mở thêm kết nối/mở lại. Xoá sớm → DB bị khoá bằng
         * 32 byte 0. Mảng thuộc quyền open helper suốt vòng đời instance trả về và chỉ còn trong heap
         * của process đến khi instance bị thu gom; chi tiết xem [SqlCipherPassphrasePolicy].
         * Chỉ khi `build()` thất bại (factory bị bỏ, DB chưa mở) mới ghi đè 0 ngay.
         */
        fun create(context: Context, keystore: DeviceKeystoreManager): VayShieldDatabase {
            System.loadLibrary("sqlcipher")
            val passphrase = keystore.getOrCreateSqlCipherPassphrase()
            return try {
                SqlCipherPassphrasePolicy.requireUsable(passphrase)
                val factory = SupportOpenHelperFactory(passphrase)
                // HandoffOutcome.HANDED_TO_OPEN_HELPER: từ đây open helper sở hữu mảng, không xoá.
                Room.databaseBuilder(context, VayShieldDatabase::class.java, DB_NAME)
                    .openHelperFactory(factory)
                    .fallbackToDestructiveMigration()
                    .build()
            } catch (t: Throwable) {
                if (SqlCipherPassphrasePolicy.mayWipeAfter(HandoffOutcome.BUILD_FAILED)) {
                    SqlCipherPassphrasePolicy.wipe(passphrase)
                }
                throw t
            }
        }
    }
}
