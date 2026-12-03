package vn.vayshield.feature.contractaudit

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight

/**
 * Trạm 2 ShareTarget — nhận trực tiếp 1–4 ảnh hợp đồng chia sẻ từ Zalo / Messenger / Thư viện ảnh.
 */
class ContractShareAuditActivity : ComponentActivity() {

    @OptIn(ExperimentalMaterial3Api::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val uris = extractSharedImageUris(intent)
        setContent {
            MaterialTheme {
                Scaffold(
                    topBar = {
                        TopAppBar(
                            title = {
                                Text("Soi Hợp Đồng VayShield", fontWeight = FontWeight.Bold)
                            },
                        )
                    },
                ) { padding ->
                    ContractAuditScreen(
                        sharedImages = uris,
                        onArmShieldRequested = {
                            ContractAuditActions.armShield(this@ContractShareAuditActivity)
                            Toast.makeText(
                                this@ContractShareAuditActivity,
                                "Đang bật Khiên 24h…",
                                Toast.LENGTH_SHORT,
                            ).show()
                        },
                        modifier = Modifier.padding(padding),
                    )
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun extractSharedImageUris(intent: Intent?): List<Uri> {
        if (intent == null) return emptyList()
        return when (intent.action) {
            Intent.ACTION_SEND -> {
                val single = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM)
                }
                listOfNotNull(single)
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val list = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
                }
                list?.take(4).orEmpty()
            }
            else -> emptyList()
        }
    }
}
