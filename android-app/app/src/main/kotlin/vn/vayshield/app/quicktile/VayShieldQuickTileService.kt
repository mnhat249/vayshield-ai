package vn.vayshield.app.quicktile

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import vn.vayshield.app.MainActivity

/**
 * Ô Cài Đặt Nhanh 1 chạm trên Thanh Trạng Thái ("Soi Vay Khẩn", File 5 §5.2 & R15).
 */
class VayShieldQuickTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        qsTile?.apply {
            state = Tile.STATE_ACTIVE
            label = "Soi Vay Khẩn"
            updateTile()
        }
    }

    override fun onClick() {
        super.onClick()
        val intent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val pi = PendingIntent.getActivity(
                this,
                401,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            startActivityAndCollapse(pi)
        } else {
            collapseAndStartLegacy(intent)
        }
    }

    /**
     * API < 34 chỉ có bản nhận [Intent]; bản [PendingIntent] mới có từ API 34 (UPSIDE_DOWN_CAKE).
     * Tách riêng để chặn đúng lint `StartActivityAndCollapseDeprecated` cho nhánh cũ.
     */
    @SuppressLint("StartActivityAndCollapseDeprecated")
    @Suppress("DEPRECATION")
    private fun collapseAndStartLegacy(intent: Intent) {
        startActivityAndCollapse(intent)
    }
}
