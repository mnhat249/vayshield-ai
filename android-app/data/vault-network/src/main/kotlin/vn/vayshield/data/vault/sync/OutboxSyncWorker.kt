package vn.vayshield.data.vault.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import vn.vayshield.data.vault.crypto.DeviceKeystoreManager
import vn.vayshield.data.vault.db.VayShieldDatabase
import vn.vayshield.data.vault.network.VayShieldApiClient

/**
 * Worker đồng bộ bù Outbox khi kết nối 4G DSDS hồi phục sau cuộc gọi (S2-EC01).
 */
class OutboxSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val baseUrl = inputData.getString(KEY_API_BASE_URL) ?: DEFAULT_BASE_URL
        val keystore = DeviceKeystoreManager(applicationContext)
        val db = VayShieldDatabase.create(applicationContext, keystore)
        val dao = db.dao()
        val api = VayShieldApiClient(baseUrl, keystore)

        return try {
            val pending = dao.getPendingOutbox()
            var anyFailed = false
            for (item in pending) {
                val res = api.postSignedJson(item.endpointPath, item.payloadJson)
                if (res.isSuccess) {
                    dao.deleteOutbox(item.eventId)
                } else {
                    dao.incrementAttempt(item.eventId)
                    anyFailed = true
                }
            }
            dao.pruneOutbox(100)
            dao.pruneAudits(200)
            if (anyFailed) Result.retry() else Result.success()
        } finally {
            db.close()
        }
    }

    companion object {
        const val KEY_API_BASE_URL = "api_base_url"
        private const val DEFAULT_BASE_URL = "https://api.vayshield.vn"
        private const val UNIQUE_WORK_NAME = "vayshield_outbox_sync"

        fun schedule(context: Context, apiBaseUrl: String) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = OneTimeWorkRequestBuilder<OutboxSyncWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                .setInputData(androidx.work.workDataOf(KEY_API_BASE_URL to apiBaseUrl))
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_WORK_NAME,
                ExistingWorkPolicy.APPEND_OR_REPLACE,
                req,
            )
        }
    }
}
