package vn.vayshield.data.vault.crypto

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Quản lý khóa phần cứng TEE AndroidKeyStore (ECDSA P-256 + AES-256-GCM bọc khóa SQLCipher).
 *
 * EC-DB04: Đặt `setUserAuthenticationRequired(false)` để Foreground Service Khiên 24h vẫn ký
 * request và đọc SQLCipher an toàn ngay khi màn hình khóa / đang nghe điện thoại.
 */
class DeviceKeystoreManager(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val keyStore: KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

    fun getDeviceId(): String? = prefs.getString(KEY_DEVICE_ID, null)

    fun saveDeviceId(deviceId: String) {
        prefs.edit().putString(KEY_DEVICE_ID, deviceId).apply()
    }

    fun getOrCreateEcdsaPublicKeySpkiB64(): String {
        ensureEcdsaKeyPair()
        val cert = keyStore.getCertificate(ALIAS_DEVICE_ECDSA)
            ?: error("Thiếu khóa công khai ECDSA P-256 trong AndroidKeyStore")
        return Base64.encodeToString(cert.publicKey.encoded, Base64.NO_WRAP)
    }

    /**
     * Ký header `X-VayShield-Device-Signature` khớp 100% `backend/app/security/device_auth.py`.
     * AndroidKeyStore trả chữ ký DER chuẩn được backend chấp nhận trực tiếp.
     */
    fun signRequestHeader(
        method: String,
        pathAndQuery: String,
        bodyBytes: ByteArray,
        timestampSeconds: Long = System.currentTimeMillis() / 1000L,
    ): String {
        val deviceId = getDeviceId() ?: error("Thiết bị chưa đăng ký device_id")
        ensureEcdsaKeyPair()
        val entry = keyStore.getEntry(ALIAS_DEVICE_ECDSA, null) as KeyStore.PrivateKeyEntry
        val bodyHashHex = MessageDigest.getInstance("SHA-256")
            .digest(bodyBytes)
            .joinToString("") { "%02x".format(it) }
        val canonical = "${method.uppercase()}\n$pathAndQuery\n$timestampSeconds\n$bodyHashHex"
            .toByteArray(Charsets.UTF_8)

        val signer = Signature.getInstance("SHA256withECDSA").apply {
            initSign(entry.privateKey)
            update(canonical)
        }
        val derSig = signer.sign()
        val sigB64Url = Base64.encodeToString(
            derSig,
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
        )
        return "v1;device_id=$deviceId;ts=$timestampSeconds;sig=$sigB64Url"
    }

    /**
     * Trả khóa 32 byte mở SQLCipher, được mã hóa AES-256-GCM bằng khóa TEE không yêu cầu mở khóa tay.
     */
    fun getOrCreateSqlCipherPassphrase(): ByteArray {
        val wrapped = prefs.getString(KEY_WRAPPED_DB_PASS, null)
        val ivB64 = prefs.getString(KEY_WRAPPED_DB_IV, null)
        val kek = getOrCreateAesWrappingKey()

        if (wrapped != null && ivB64 != null) {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            val iv = Base64.decode(ivB64, Base64.NO_WRAP)
            cipher.init(Cipher.DECRYPT_MODE, kek, GCMParameterSpec(128, iv))
            return cipher.doFinal(Base64.decode(wrapped, Base64.NO_WRAP))
        }

        val fresh = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, kek)
        val encrypted = cipher.doFinal(fresh)
        prefs.edit()
            .putString(KEY_WRAPPED_DB_PASS, Base64.encodeToString(encrypted, Base64.NO_WRAP))
            .putString(KEY_WRAPPED_DB_IV, Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
            .apply()
        return fresh
    }

    fun wipeAllKeysAndIdentity() {
        prefs.edit().clear().apply()
        runCatching { keyStore.deleteEntry(ALIAS_DEVICE_ECDSA) }
        runCatching { keyStore.deleteEntry(ALIAS_DB_WRAP_AES) }
    }

    private fun ensureEcdsaKeyPair() {
        if (keyStore.containsAlias(ALIAS_DEVICE_ECDSA)) return
        val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            ALIAS_DEVICE_ECDSA,
            KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY,
        )
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(KeystoreKeyPolicy.USER_AUTHENTICATION_REQUIRED) // EC-DB04
            .build()
        kpg.initialize(spec) // java.security.KeyPairGenerator: initialize(AlgorithmParameterSpec) là API đúng
        kpg.generateKeyPair()
    }

    private fun getOrCreateAesWrappingKey(): SecretKey {
        if (keyStore.containsAlias(ALIAS_DB_WRAP_AES)) {
            return (keyStore.getEntry(ALIAS_DB_WRAP_AES, null) as KeyStore.SecretKeyEntry).secretKey
        }
        val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            ALIAS_DB_WRAP_AES,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(KeystoreKeyPolicy.USER_AUTHENTICATION_REQUIRED) // EC-DB04
            .build()
        kg.init(spec) // javax.crypto.KeyGenerator chỉ có init(...); KeyPairGenerator mới dùng initialize(...)
        return kg.generateKey()
    }

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val PREFS_NAME = "vayshield_device_vault_prefs"
        private const val ALIAS_DEVICE_ECDSA = "vs_device_ecdsa_p256_v1"
        private const val ALIAS_DB_WRAP_AES = "vs_sqlcipher_wrap_aes_v1"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_WRAPPED_DB_PASS = "wrapped_db_pass"
        private const val KEY_WRAPPED_DB_IV = "wrapped_db_iv"
    }
}
