package vn.vayshield.data.vault.network

import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import vn.vayshield.data.vault.crypto.DeviceKeystoreManager

/**
 * Kênh mạng Trạm 3 (Khiên 24h ↔ backend, File 4 §4.2(C)): REST ký ECDSA cho
 * `/shield/arm`, `/shield/evaluate-response`, `/shield/escalate`, `GET /ws-ticket` và WebSocket
 * `/ws/v1/guardian` nhận Thẻ Giải cứu / ACK của người thân.
 *
 * Tách khỏi [VayShieldApiClient] để không đụng luồng SSE soi hợp đồng; dùng chung khóa thiết bị.
 * Mỗi lần nối lại WebSocket PHẢI xin vé mới (vé 1 lần, TTL 45s — EC-DB12).
 */
class ShieldApiClient(
    private val baseUrl: String,
    private val keystore: DeviceKeystoreManager,
    private val client: OkHttpClient = VayShieldApiClient.defaultClient(),
) {
    private val registrar = VayShieldApiClient(baseUrl, keystore, client)

    /** POST JSON có chữ ký thiết bị; trả (mã HTTP, thân phản hồi). Không ném lỗi HTTP 4xx/5xx. */
    suspend fun postSigned(path: String, jsonBody: String): Result<HttpResult> =
        withContext(Dispatchers.IO) {
            runCatching {
                registrar.registerDeviceIfNeeded().getOrThrow()
                val bytes = jsonBody.toByteArray(Charsets.UTF_8)
                val req = Request.Builder()
                    .url(url(path))
                    .header(SIGNATURE_HEADER, keystore.signRequestHeader("POST", path, bytes))
                    .post(bytes.toRequestBody(JSON))
                    .build()
                client.newCall(req).execute().use { it.toResult() }
            }
        }

    /** GET có chữ ký thiết bị (thân rỗng → băm SHA-256 của chuỗi rỗng). */
    suspend fun getSigned(path: String): Result<HttpResult> =
        withContext(Dispatchers.IO) {
            runCatching {
                registrar.registerDeviceIfNeeded().getOrThrow()
                val req = Request.Builder()
                    .url(url(path))
                    .header(SIGNATURE_HEADER, keystore.signRequestHeader("GET", path, ByteArray(0)))
                    .get()
                    .build()
                client.newCall(req).execute().use { it.toResult() }
            }
        }

    /** Mở WebSocket với vé đã xin. `ws_path` lấy từ phản hồi `GET /ws-ticket`. */
    fun openWebSocket(wsPath: String, ticket: String, listener: WebSocketListener): WebSocket {
        val httpUrl = (url(wsPath).toHttpUrlOrNull() ?: throw IOException("URL không hợp lệ"))
            .newBuilder()
            .addQueryParameter("ticket", ticket)
            .build()
        // OkHttp nhận http(s) cho WebSocket và tự nâng cấp lên ws(s) (EC-OPS22: https → wss).
        return client.newWebSocket(Request.Builder().url(httpUrl).build(), listener)
    }

    private fun url(path: String): String =
        "${baseUrl.trimEnd('/')}${if (path.startsWith('/')) path else "/$path"}"

    private fun Response.toResult() = HttpResult(code, body?.string().orEmpty())

    data class HttpResult(val code: Int, val body: String) {
        val isSuccessful: Boolean get() = code in 200..299
    }

    companion object {
        const val SIGNATURE_HEADER = "X-VayShield-Device-Signature"
        private val JSON = "application/json; charset=utf-8".toMediaType()
    }
}
