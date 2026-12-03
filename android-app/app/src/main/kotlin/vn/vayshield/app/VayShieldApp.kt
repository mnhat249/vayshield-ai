package vn.vayshield.app

import android.app.Application
import dagger.hilt.android.HiltAndroidApp
import vn.vayshield.feature.shield.ShieldBackend

@HiltAndroidApp
class VayShieldApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Khiên 24h ↔ backend thật (POST /shield/*, WebSocket /ws/v1/guardian).
        ShieldBackend.configure(this, BuildConfig.API_BASE_URL)
    }
}
