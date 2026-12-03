// VayShield AI — Service Worker xử lý W3C VAPID Web Push (Zero-Amount Privacy Envelope)
// Khớp hợp đồng PushPayload trong contracts/ws-protocol.json

// Giữ đúng luật với safeOpenPath trong src/lib/push.ts (sw.js không import được module).
function safeOpenPath(path, origin) {
  if (typeof path !== "string" || path.length === 0) return "/guardian";
  if (/[\u0000-\u001f\u007f]/.test(path) || path !== path.trim()) return "/guardian";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    return "/guardian";
  }
  try {
    const resolved = new URL(path, origin);
    if (resolved.origin !== origin || resolved.pathname.startsWith("//")) return "/guardian";
  } catch {
    return "/guardian";
  }
  return path;
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    kind: "EMERGENCY_ALERT",
    title_vi: "Cảnh báo khẩn cấp từ VayShield",
    body_vi: "Người thân của bạn có thể đang gặp rủi ro lừa đảo. Bấm để mở ngay.",
    open_path: "/guardian",
    escalation_id: null,
    rescue_card_id: null,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      const text = event.data.text();
      if (text) payload.body_vi = text;
    }
  }

  const tag =
    payload.escalation_id ||
    payload.rescue_card_id ||
    `vayshield-${payload.kind || "alert"}`;

  event.waitUntil(
    self.registration.showNotification(payload.title_vi, {
      body: payload.body_vi,
      tag,
      renotify: true,
      requireInteraction: true,
      vibrate: [250, 120, 250, 120, 400],
      data: {
        open_path: safeOpenPath(payload.open_path, self.location.origin),
        kind: payload.kind,
        escalation_id: payload.escalation_id,
        rescue_card_id: payload.rescue_card_id,
      },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetPath = safeOpenPath(
    event.notification.data && event.notification.data.open_path,
    self.location.origin
  );
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client) {
              client.navigate(targetUrl);
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
