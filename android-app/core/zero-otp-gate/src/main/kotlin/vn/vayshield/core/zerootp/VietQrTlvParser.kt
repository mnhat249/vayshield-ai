package vn.vayshield.core.zerootp

/**
 * Bộ giải mã VietQR / NAPAS 247 chuẩn EMVCo Tag-Length-Value (TLV) + kiểm chứng CRC-16/CCITT-FALSE.
 * Chạy 100% cục bộ trên máy Android không cần gửi ảnh thô.
 */
object VietQrTlvParser {

    private const val NAPAS_GUID = "A000000727"

    data class VietQrResult(
        val bankBin: String,
        val accountNumber: String,
        val maskedAccount: String,
        val presetAmountVnd: Long?,
        val crcValid: Boolean,
    )

    fun parse(payload: String): VietQrResult? {
        val clean = payload.trim()
        if (clean.length < 24) return null
        val rootTags = parseTlvMap(clean) ?: return null
        val merchant38 = rootTags["38"] ?: return null
        val sub38 = parseTlvMap(merchant38) ?: return null
        if (!NAPAS_GUID.equals(sub38["00"], ignoreCase = true)) return null

        val beneficiary = sub38["01"] ?: return null
        val benTags = parseTlvMap(beneficiary) ?: return null
        val bankBin = benTags["00"]?.takeIf { it.matches(Regex("^\\d{6}$")) } ?: return null
        val accountNo = benTags["01"]?.takeIf { it.length in 4..32 } ?: return null

        val amountVnd = rootTags["54"]
            ?.replace(Regex("[^0-9.]"), "")
            ?.toDoubleOrNull()
            ?.toLong()

        val crcDeclared = rootTags["63"]
        val crcValid = if (crcDeclared != null && clean.endsWith(crcDeclared) && clean.length > 4) {
            val bodyForCrc = clean.substring(0, clean.length - 4)
            computeCrc16Ccitt(bodyForCrc).equals(crcDeclared, ignoreCase = true)
        } else {
            false
        }

        val last4 = if (accountNo.length > 4) accountNo.takeLast(4) else accountNo
        return VietQrResult(
            bankBin = bankBin,
            accountNumber = accountNo,
            maskedAccount = "****$last4",
            presetAmountVnd = amountVnd,
            crcValid = crcValid,
        )
    }

    internal fun parseTlvMap(raw: String): Map<String, String>? {
        val result = linkedMapOf<String, String>()
        var idx = 0
        while (idx + 4 <= raw.length) {
            val tag = raw.substring(idx, idx + 2)
            val lenStr = raw.substring(idx + 2, idx + 4)
            val len = lenStr.toIntOrNull() ?: return null
            val start = idx + 4
            val end = start + len
            if (end > raw.length) return null
            result[tag] = raw.substring(start, end)
            idx = end
        }
        return if (idx == raw.length) result else null
    }

    fun computeCrc16Ccitt(input: String): String {
        var crc = 0xFFFF
        for (byte in input.toByteArray(Charsets.UTF_8)) {
            crc = crc xor ((byte.toInt() and 0xFF) shl 8)
            repeat(8) {
                crc = if ((crc and 0x8000) != 0) {
                    ((crc shl 1) xor 0x1021) and 0xFFFF
                } else {
                    (crc shl 1) and 0xFFFF
                }
            }
        }
        return "%04X".format(crc)
    }
}
