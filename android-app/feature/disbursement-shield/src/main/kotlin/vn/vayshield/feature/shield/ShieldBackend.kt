package vn.vayshield.feature.shield

import android.content.Context
import android.util.Log
import java.time.Instant
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import vn.vayshield.data.vault.crypto.DeviceKeystoreManager
import vn.vayshield.data.vault.network.ShieldApiClient
import vn.vayshield.feature.shield.ShieldRealtimeProtocol.ServerEvent

/**
 * Nối Khiên 24h trên Android với backend thật (thay cho chữ cứng trước đây):
 * `POST /shield/arm` khi bật khiên → lưu `session_id`; `POST /shield/evaluate-response` khi người
 * dùng chọn câu trả lời trong hộp thoại 15 giây; `POST /shield/escalate` khi bấm báo người thân;
 * WebSocket `/ws/v1/guardian` (vai BORROWER) nhận Thẻ Giải cứu + ACK/fallback của người thân.
 *
 * Mọi lỗi mạng đều trả `null`/Result.failure — giao diện luôn còn cảnh báo offline (Khiên chạy được
 * không cần mạng). Không log số tiền/OTP/PII.
 */
object ShieldBackend {
    private const val TAG = "ShieldBackend"
    private const val PREFS = "vayshield_shield_backend"
    private const val KEY_BASE_URL = "api_base_url"
    private const val KEY_SESSION_ID = "backend_session_id"

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    /** Gọi 1 lần trong `Application.onCreate` với `BuildConfig.API_BASE_URL`. */
    fun configure(context: Context, apiBaseUrl: String) {
        prefs(context).edit().putString(KEY_BASE_URL, apiBaseUrl.trimEnd('/')).apply()
    }

    fun sessionId(context: Context): String? = prefs(context).getString(KEY_SESSION_ID, null)

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun api(context: Context): ShieldApiClient? {
        val base = prefs(context).getString(KEY_BASE_URL, null) ?: return null
        return ShieldApiClient(base, DeviceKeystoreManager(context.applicationContext))
    }

    /** Đồng bộ bật khiên lên server (không chặn UI). Thất bại thì khiên cục bộ vẫn chạy. */
    fun armAsync(context: Context) {
        val app = context.applicationContext
        scope.launch {
            val client = api(app) ?: return@launch
            val body = ShieldRealtimeProtocol.armBody(
                clientEventId = ShieldRealtimeProtocol.newClientEventId("android-arm"),
                disbursementAtIso = Instant.now().toString(),
            )
            client.postSigned(ShieldRealtimeProtocol.PATH_ARM, body)
                .onSuccess { res ->
                    val arm = if (res.isSuccessful) ShieldRealtimeProtocol.parseArm(res.body) else null
                    if (arm != null) {
                        prefs(app).edit().putString(KEY_SESSION_ID, arm.sessionId).apply()
                    } else {
                        Log.w(TAG, "shield_arm_http_${res.code}")
                    }
                }
                .onFailure { Log.w(TAG, "shield_arm_offline") }
        }
    }

    fun clearSession(context: Context) {
        prefs(context).edit().remove(KEY_SESSION_ID).apply()
    }

    suspend fun evaluate(
        context: Context,
        choice: ShieldRealtimeProtocol.Choice,
        audioCallState: ShieldRealtimeProtocol.AudioCallState,
        screenShareDetected: Boolean,
        hesitationMs: Long,
    ): ShieldRealtimeProtocol.EvaluateResult? {
        val client = api(context) ?: return null
        val sid = sessionId(context) ?: return null
        val body = ShieldRealtimeProtocol.evaluateBody(
            sessionId = sid,
            choice = choice,
            audioCallState = audioCallState,
            screenShareDetected = screenShareDetected,
            hesitationMs = hesitationMs,
            bankAppReopenCount = 1,
        )
        val res = client.postSigned(ShieldRealtimeProtocol.PATH_EVALUATE, body).getOrNull() ?: return null
        return if (res.isSuccessful) ShieldRealtimeProtocol.parseEvaluate(res.body) else null
    }

    suspend fun escalate(
        context: Context,
        hsmState: String,
        detectedAxes: List<String>,
        occurredAt: Instant = Instant.now(),
    ): Result<ShieldRealtimeProtocol.EscalateResult> {
        val client = api(context) ?: return Result.failure(IllegalStateException("Chưa cấu hình máy chủ"))
        val sid = sessionId(context)
            ?: return Result.failure(IllegalStateException("Khiên chưa đồng bộ với máy chủ"))
        val body = ShieldRealtimeProtocol.escalateBody(
            sessionId = sid,
            reason = "COERCION_DETECTED",
            hsmState = hsmState,
            detectedAxes = detectedAxes.ifEmpty { listOf("C7") },
            clientEventId = ShieldRealtimeProtocol.newClientEventId("android-esc"),
            occurredAtIso = occurredAt.toString(),
        )
        return client.postSigned(ShieldRealtimeProtocol.PATH_ESCALATE, body).mapCatching { res ->
            check(res.isSuccessful) { "HTTP ${res.code}" }
            ShieldRealtimeProtocol.parseEscalate(res.body) ?: error("Phản hồi không hợp lệ")
        }
    }

    /** Mở kênh WebSocket người vay. Gọi [RealtimeConnection.close] khi màn hình đóng. */
    fun connect(context: Context, onEvent: (ServerEvent) -> Unit): RealtimeConnection =
        RealtimeConnection(context.applicationContext, onEvent).also { it.start() }

    class RealtimeConnection internal constructor(
        private val app: Context,
        private val onEvent: (ServerEvent) -> Unit,
    ) {
        private val closed = AtomicBoolean(false)
        private var socket: WebSocket? = null
        private var job: Job? = null
        private var attempt = 0

        internal fun start() {
            job = scope.launch { connectWithFreshTicket() }
        }

        private suspend fun connectWithFreshTicket() {
            while (!closed.get()) {
                val client = api(app) ?: return
                // EC-DB12: mỗi lần nối (kể cả nối lại) đều xin vé mới.
                val ticket = client.getSigned(ShieldRealtimeProtocol.PATH_WS_TICKET).getOrNull()
                    ?.takeIf { it.isSuccessful }
                    ?.let { ShieldRealtimeProtocol.parseWsTicket(it.body) }
                if (ticket != null) {
                    socket = client.openWebSocket(ticket.wsPath, ticket.ticket, listener)
                    return
                }
                delay(backoffMs(attempt++))
            }
        }

        private val listener = object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                val event = ShieldRealtimeProtocol.parseServerFrame(text) ?: return
                when (event) {
                    is ServerEvent.Hello -> attempt = 0
                    is ServerEvent.Ping -> webSocket.send(ShieldRealtimeProtocol.pong(event.serverTsMs))
                    // ACK ngay để server gỡ thẻ khỏi hàng chờ phát lại.
                    is ServerEvent.RescueCard -> webSocket.send(ShieldRealtimeProtocol.rescueCardAck(event.rescueCardId))
                    else -> Unit
                }
                onEvent(event)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = reconnect()

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = reconnect()
        }

        private fun reconnect() {
            if (closed.get()) return
            job = scope.launch {
                delay(backoffMs(attempt++))
                connectWithFreshTicket()
            }
        }

        fun close() {
            if (!closed.compareAndSet(false, true)) return
            job?.cancel()
            socket?.close(1000, "NORMAL_CLOSURE")
            socket = null
        }
    }

    /** 1s, 2s, 4s, 8s, tối đa 12s — giống hook web (useGuardianWebSocket). */
    internal fun backoffMs(attempt: Int): Long = minOf(12_000L, 1_000L shl minOf(attempt, 4))
}
