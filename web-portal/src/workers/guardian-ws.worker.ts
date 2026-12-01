/// <reference lib="webworker" />
/**
 * Web Worker giữ kết nối WebSocket /ws/v1/guardian sống bền vững ngay cả khi
 * Chrome/Safari đưa tab vào trạng thái tiết kiệm năng lượng (EC-UX14).
 *
 * - Tự động trả lời CLIENT_PONG mỗi khi nhận SERVER_PING.
 * - Khi socket đóng ngoài ý muốn, báo NEED_TICKET về main thread để xin vé 1 lần mới (EC-DB12).
 */
import type { GuardianServerFrame } from "@/lib/sse-types";

export type WsWorkerCommand =
  | { kind: "CONNECT"; url: string }
  | { kind: "SEND_FRAME"; type: string; payload: Record<string, unknown> }
  | { kind: "DISCONNECT" };

export type WsWorkerEvent =
  | { kind: "STATUS"; status: "connecting" | "connected" | "disconnected"; closeCode?: number }
  | { kind: "FRAME"; frame: GuardianServerFrame }
  | { kind: "NEED_RECONNECT"; closeCode: number };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let socket: WebSocket | null = null;
let intentionalClose = false;

function makeClientFrame(type: string, payload: Record<string, unknown>): string {
  const frameId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return JSON.stringify({
    type,
    frame_id: frameId,
    sent_at: new Date().toISOString(),
    payload,
  });
}

function sendRaw(type: string, payload: Record<string, unknown>) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(makeClientFrame(type, payload));
  }
}

function disconnect() {
  intentionalClose = true;
  if (socket) {
    try {
      socket.close(1000, "client_disconnect");
    } catch {
      // ignore
    }
    socket = null;
  }
  const msg: WsWorkerEvent = { kind: "STATUS", status: "disconnected", closeCode: 1000 };
  ctx.postMessage(msg);
}

function connect(url: string) {
  if (socket) {
    intentionalClose = true;
    try {
      socket.close(1000);
    } catch {
      // ignore
    }
    socket = null;
  }
  intentionalClose = false;
  ctx.postMessage({ kind: "STATUS", status: "connecting" } satisfies WsWorkerEvent);

  const ws = new WebSocket(url);
  socket = ws;

  ws.onopen = () => {
    ctx.postMessage({ kind: "STATUS", status: "connected" } satisfies WsWorkerEvent);
  };

  ws.onmessage = (event) => {
    if (typeof event.data !== "string") return;
    let parsed: GuardianServerFrame;
    try {
      parsed = JSON.parse(event.data) as GuardianServerFrame;
    } catch {
      return;
    }
    if (parsed.type === "SERVER_PING") {
      sendRaw("CLIENT_PONG", { server_ts_ms: parsed.payload.server_ts_ms });
      return;
    }
    ctx.postMessage({ kind: "FRAME", frame: parsed } satisfies WsWorkerEvent);
  };

  ws.onclose = (event) => {
    if (socket === ws) {
      socket = null;
    }
    ctx.postMessage({
      kind: "STATUS",
      status: "disconnected",
      closeCode: event.code,
    } satisfies WsWorkerEvent);
    if (!intentionalClose && event.code !== 1000 && event.code !== 4403) {
      ctx.postMessage({
        kind: "NEED_RECONNECT",
        closeCode: event.code,
      } satisfies WsWorkerEvent);
    }
  };

  ws.onerror = () => {
    // onclose sẽ xử lý reconnect với vé mới
  };
}

ctx.onmessage = (event: MessageEvent<WsWorkerCommand>) => {
  const cmd = event.data;
  switch (cmd.kind) {
    case "CONNECT":
      connect(cmd.url);
      break;
    case "SEND_FRAME":
      sendRaw(cmd.type, cmd.payload);
      break;
    case "DISCONNECT":
      disconnect();
      break;
  }
};
