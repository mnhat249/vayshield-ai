package vn.vayshield.feature.contractaudit

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Nén 1–4 ảnh hợp đồng về WebP cạnh dài ≤ 1280px trước khi gửi SSE (đồng bộ web File 5 §2.1).
 * Giải mã có `inSampleSize` để máy RAM thấp không tràn bộ nhớ với ảnh 48MP.
 */
object ContractImageEncoder {
    const val MAX_DIMENSION = 1280
    private const val QUALITY = 82

    suspend fun encode(context: Context, uris: List<Uri>): List<Pair<String, ByteArray>> =
        withContext(Dispatchers.IO) {
            uris.take(4).mapIndexedNotNull { idx, uri ->
                runCatching { encodeOne(context, uri) }.getOrNull()?.let { "trang_${idx + 1}.webp" to it }
            }
        }

    /** Hệ số thu nhỏ luỹ thừa 2 lớn nhất mà cạnh dài vẫn ≥ [MAX_DIMENSION]. */
    fun sampleSizeFor(width: Int, height: Int, maxDimension: Int = MAX_DIMENSION): Int {
        var sample = 1
        val longest = maxOf(width, height)
        while (longest / (sample * 2) >= maxDimension) sample *= 2
        return sample
    }

    private fun encodeOne(context: Context, uri: Uri): ByteArray? {
        val resolver = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        val opts = BitmapFactory.Options().apply {
            inSampleSize = sampleSizeFor(bounds.outWidth, bounds.outHeight)
        }
        val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
            ?: return null
        val scale = MAX_DIMENSION.toFloat() / maxOf(decoded.width, decoded.height)
        val bitmap = if (scale < 1f) {
            Bitmap.createScaledBitmap(
                decoded,
                (decoded.width * scale).toInt().coerceAtLeast(1),
                (decoded.height * scale).toInt().coerceAtLeast(1),
                true,
            ).also { if (it !== decoded) decoded.recycle() }
        } else {
            decoded
        }
        val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Bitmap.CompressFormat.WEBP_LOSSY
        } else {
            @Suppress("DEPRECATION")
            Bitmap.CompressFormat.WEBP
        }
        return ByteArrayOutputStream().use { out ->
            bitmap.compress(format, QUALITY, out)
            bitmap.recycle()
            out.toByteArray()
        }
    }
}
