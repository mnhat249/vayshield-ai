package vn.vayshield.data.vault.network

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import okio.Buffer
import vn.vayshield.data.vault.crypto.DeviceKeystoreManager

/**
 * Khách hàng mạng OkHttp + SSE 5 pha ký chữ ký thiết bị ECDSA P-256 trên cổng 443.
 */
class VayShieldApiClient(
    private val baseUrl: String,
    private val keystore: DeviceKeystoreManager,
    private val client: OkHttpClient = defaultClient(),
) {
    private val json = Json { ignoreUnknownKeys = true }

    interface ContractStreamListener {
        fun onEvent(eventName: String, payloadJson: String)
        fun onClosed()
        fun onFailure(messageVi: String)
    }

    suspend fun registerDeviceIfNeeded(dailyWageVnd: Long = 350_000L): Result<String> =
        withContext(Dispatchers.IO) {
            keystore.getDeviceId()?.let { return@withContext Result.success(it) }
            runCatching {
                val spki = keystore.getOrCreateEcdsaPublicKeySpkiB64()
                val body = buildJsonObject {
                    put("public_key_spki_b64", spki)
                    put("platform_type", "ANDROID_NATIVE")
                    put("app_version", "1.0.0-android")
                    put("daily_wage_vnd", dailyWageVnd)
                    put(
                        "consents",
                        buildJsonObject {
                            put("contract_scan", true)
                            put("shield_monitoring", true)
                            put("family_link", false)
                        },
                    )
                }.toString()
                val req = Request.Builder()
                    .url("${baseUrl.trimEnd('/')}/api/v1/devices/register")
                    .post(body.toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                client.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) throw IOException("HTTP ${res.code}")
                    val raw = res.body?.string().orEmpty()
                    val obj = json.decodeFromString(JsonObject.serializer(), raw)
                    val id = obj["device_id"]?.toString()?.trim('"')
                        ?: throw IOException("Thiếu device_id")
                    keystore.saveDeviceId(id)
                    id
                }
            }
        }

    suspend fun postSignedJson(path: String, jsonBody: String): Result<String> =
        withContext(Dispatchers.IO) {
            runCatching {
                registerDeviceIfNeeded().getOrThrow()
                val bytes = jsonBody.toByteArray(Charsets.UTF_8)
                val sigHeader = keystore.signRequestHeader("POST", path, bytes)
                val req = Request.Builder()
                    .url("${baseUrl.trimEnd('/')}$path")
                    .header("X-VayShield-Device-Signature", sigHeader)
                    .post(bytes.toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                client.newCall(req).execute().use { res ->
                    val raw = res.body?.string().orEmpty()
                    if (!res.isSuccessful) throw IOException("HTTP ${res.code}: $raw")
                    raw
                }
            }
        }

    /**
     * Trạm 2: người dùng sửa số → `POST /api/v1/audits/{audit_id}/recalculate` (< 15ms, 0 LLM).
     * Trả `null` khi lỗi để màn hình hạ cấp về bộ tính offline `CashFlowRecalculator`.
     */
    suspend fun recalculateAudit(auditId: String, requestJson: String): AuditStreamParser.Verdict? {
        if (!UUID_RE.matches(auditId)) return null
        return postSignedJson("/api/v1/audits/$auditId/recalculate", requestJson)
            .getOrNull()
            ?.let(AuditStreamParser::parseRecalculateResponse)
    }

    /**
     * Gửi 1–4 ảnh WebP/JPEG qua `POST /api/v1/audits/contract-stream` và nhận 5 pha SSE.
     */
    fun streamContractAudit(
        images: List<Pair<String, ByteArray>>,
        captureSource: String = "SHARE_INTENT",
        listener: ContractStreamListener,
    ): EventSource {
        val path = "/api/v1/audits/contract-stream"
        val multipart = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .apply {
                images.take(4).forEachIndexed { idx, (name, bytes) ->
                    addFormDataPart(
                        "images",
                        name.ifBlank { "page_$idx.webp" },
                        bytes.toRequestBody("image/webp".toMediaType()),
                    )
                }
                val meta = buildJsonObject {
                    put("capture_source", captureSource)
                    put("fiber_key", "default")
                    put("client_compressed", true)
                }.toString()
                addFormDataPart("metadata_json", meta)
            }
            .build()

        // Tuần tự hóa body trước để ký SHA-256 khớp tuyệt đối FastAPI BodyCachingRoute
        val buffer = Buffer()
        multipart.writeTo(buffer)
        val rawBodyBytes = buffer.readByteArray()
        val sigHeader = keystore.signRequestHeader("POST", path, rawBodyBytes)
        val contentType = multipart.contentType()

        val req = Request.Builder()
            .url("${baseUrl.trimEnd('/')}$path")
            .header("X-VayShield-Device-Signature", sigHeader)
            .header("Accept", "text/event-stream")
            .post(rawBodyBytes.toRequestBody(contentType))
            .build()

        return EventSources.createFactory(client).newEventSource(
            req,
            object : EventSourceListener() {
                override fun onEvent(
                    eventSource: EventSource,
                    id: String?,
                    type: String?,
                    data: String,
                ) {
                    if (type == "ping") return
                    listener.onEvent(type ?: "message", data)
                }

                override fun onClosed(eventSource: EventSource) {
                    listener.onClosed()
                }

                override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                    listener.onFailure(
                        t?.message ?: "Mất kết nối máy chủ — hãy dùng tính nhanh 3 ô số cục bộ.",
                    )
                }
            },
        )
    }

    companion object {
        private val UUID_RE = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        fun defaultClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .build()
    }
}
