package vn.vayshield.core.hsm

import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

/**
 * Xác minh chữ ký số Ed25519 cho gói quy tắc (`PolicyBundle`) và đồng hồ máy chủ (`SignedEpochOffset`).
 * Chống sửa gói danh bạ ngân hàng/FinCo trên máy đã root (File 4 §5.1).
 */
interface PolicySignatureVerifier {
    fun verify(publicKeySpkiBase64: String, message: ByteArray, signatureBase64: String): Boolean
}

class JcaEd25519PolicyVerifier : PolicySignatureVerifier {
    override fun verify(
        publicKeySpkiBase64: String,
        message: ByteArray,
        signatureBase64: String,
    ): Boolean {
        return try {
            val pubBytes = Base64.getDecoder().decode(publicKeySpkiBase64)
            val sigBytes = Base64.getDecoder().decode(signatureBase64)
            val keyFactory = KeyFactory.getInstance("Ed25519")
            val publicKey = keyFactory.generatePublic(X509EncodedKeySpec(pubBytes))
            val verifier = Signature.getInstance("Ed25519")
            verifier.initVerify(publicKey)
            verifier.update(message)
            verifier.verify(sigBytes)
        } catch (_: Exception) {
            false
        }
    }
}
