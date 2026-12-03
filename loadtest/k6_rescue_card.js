// k6: đo POST /api/v1/family/send-rescue-card < 150ms (WP1-08, File 4 §4.1) — ĐẦU-CUỐI tới socket người vay.
// Yêu cầu k6 >= v1.0 (WebCrypto `crypto.subtle` toàn cục, `k6/websockets`, `k6/timers`).
//
//   k6 run -e BASE_URL=https://<staging-domain> loadtest/k6_rescue_card.js
//   k6 run -e BASE_URL=http://localhost:8000 -e PAIRS=8 -e CARDS=40 loadtest/k6_rescue_card.js
//
// Mỗi VU = 1 cặp thật: máy người vay (khóa ECDSA P-256 + PoW đăng ký) ↔ người thân (ghép đôi mã 6 ký tự).
// Người vay giữ WebSocket /ws/v1/guardian; người thân bắn thẻ; đo:
//   - rescue_card_http_ms : thời gian HTTP 202 của send-rescue-card
//   - rescue_card_e2e_ms  : từ lúc bấm gửi tới lúc socket người vay nhận EVENT_RESCUE_CARD
//                           (http.post chặn vòng sự kiện → số này là CẬN TRÊN)
//   - rescue_card_queued  : tỉ lệ thẻ bị xếp hàng (người vay không có socket sống) — phải = 0
//
// Vì sao không dùng phiên Sandbox: backend cố ý chặn phiên Sandbox ở /family/*, /ws-ticket, /shield/escalate
// (app/sandbox/deps.py ALLOWED_PATHS, T16) để Sandbox không bao giờ gửi WS/Push/SMS thật.
// Giới hạn 60 req/phút/thiết bị → mỗi cặp gửi 1 thẻ / GAP_MS (mặc định 1100ms). Muốn nhiều mẫu: tăng PAIRS.
// pair-confirm giới hạn 10/phút/IP → PAIRS > 10 từ 1 IP sẽ bị 429 (chạy nhiều IP hoặc chia đợt).
// Không bao giờ trỏ vào production thật.
import http from 'k6/http';
import { check, fail } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { WebSocket } from 'k6/websockets';
import { setTimeout } from 'k6/timers';
import encoding from 'k6/encoding';
import k6crypto from 'k6/crypto';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:8000').replace(/\/$/, '');
const WS_BASE = BASE_URL.replace(/^http/, 'ws');
const PAIRS = parseInt(__ENV.PAIRS || '8', 10);
const CARDS = parseInt(__ENV.CARDS || '40', 10);
const GAP_MS = parseInt(__ENV.GAP_MS || '1100', 10);
const POW_BITS = parseInt(__ENV.POW_BITS || '18', 10); // = POW_DIFFICULTY_BITS của server

const rescueHttp = new Trend('rescue_card_http_ms', true);
const rescueE2e = new Trend('rescue_card_e2e_ms', true);
const rescueQueued = new Rate('rescue_card_queued');

export const options = {
  scenarios: {
    rescue: { executor: 'per-vu-iterations', vus: PAIRS, iterations: 1, maxDuration: '5m' },
  },
  thresholds: {
    rescue_card_http_ms: ['p(95)<150'],
    rescue_card_e2e_ms: ['p(95)<150'],
    rescue_card_queued: ['rate==0'],
    checks: ['rate>0.99'],
  },
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function solvePow(spkiB64) {
  // Hashcash: sha256(spki:ts:nonce) có đủ POW_BITS bit 0 đầu (app/services/audit_pipeline/registration.py)
  const ts = Math.floor(Date.now() / 1000);
  const fullHex = Math.floor(POW_BITS / 4);
  const restBits = POW_BITS % 4;
  const zeros = '0'.repeat(fullHex);
  for (let nonce = 0; ; nonce++) {
    const h = k6crypto.sha256(`${spkiB64}:${ts}:${nonce}`, 'hex');
    if (!h.startsWith(zeros)) continue;
    if (restBits === 0 || parseInt(h[fullHex], 16) < 1 << (4 - restBits)) {
      return { timestamp: ts, nonce: String(nonce) };
    }
  }
}

async function newDevice() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  return { key: pair.privateKey, spkiB64: encoding.b64encode(spki, 'std'), deviceId: null };
}

async function signHeader(dev, method, path, body) {
  const ts = Math.floor(Date.now() / 1000);
  const canonical = `${method}\n${path}\n${ts}\n${k6crypto.sha256(body, 'hex')}`;
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    dev.key,
    new Uint8Array(encoding.b64decode(encoding.b64encode(canonical, 'std'), 'std')),
  );
  // WebCrypto trả r||s 64 byte — backend chấp nhận cả raw lẫn DER.
  return `v1;device_id=${dev.deviceId};ts=${ts};sig=${encoding.b64encode(sig, 'rawurl')}`;
}

async function signedRequest(dev, method, path, payload) {
  const body = payload === undefined ? '' : JSON.stringify(payload);
  const headers = { 'X-VayShield-Device-Signature': await signHeader(dev, method, path, body) };
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  return http.request(method, `${BASE_URL}${path}`, payload === undefined ? null : body, {
    headers,
    tags: { name: path },
  });
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clientFrame(type, payload) {
  return JSON.stringify({
    type,
    frame_id: `${__VU}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    sent_at: new Date().toISOString(),
    payload,
  });
}

export default async function () {
  // 1) Người vay: đăng ký thiết bị (PoW) + tạo mã ghép đôi
  const dev = await newDevice();
  const reg = http.post(
    `${BASE_URL}/api/v1/devices/register`,
    JSON.stringify({
      public_key_spki_b64: dev.spkiB64,
      platform_type: 'WEB_PWA',
      app_version: 'k6-rescue',
      daily_wage_vnd: 350000,
      consents: { contract_scan: true, shield_monitoring: true, family_link: true },
      proof_of_work: solvePow(dev.spkiB64),
    }),
    { headers: JSON_HEADERS, tags: { name: 'devices_register' } },
  );
  if (!check(reg, { 'register 201': (r) => r.status === 201 })) fail(`register ${reg.status}`);
  dev.deviceId = reg.json('device_id');

  const init = await signedRequest(dev, 'POST', '/api/v1/family/pair-init', {
    guardian_alias: `Con ${__VU}`,
    borrower_display_label: 'Mẹ',
  });
  if (!check(init, { 'pair-init 201': (r) => r.status === 201 })) fail(`pair-init ${init.status}`);

  // 2) Người thân: xác nhận mã → guardian token
  const confirm = http.post(
    `${BASE_URL}/api/v1/family/pair-confirm`,
    JSON.stringify({
      pairing_code: init.json('pairing_code'),
      consent_accepted: true,
      webpush_subscription: null,
      fallback_contact: null,
    }),
    { headers: JSON_HEADERS, tags: { name: 'pair_confirm' } },
  );
  if (!check(confirm, { 'pair-confirm 200': (r) => r.status === 200 })) {
    fail(`pair-confirm ${confirm.status} (10/phút/IP?)`);
  }
  const guardianAuth = { Authorization: `Bearer ${confirm.json('guardian_session_token')}` };

  // 3) Người vay mở WebSocket (vé 1 lần, EC-DB12)
  const ticket = await signedRequest(dev, 'GET', '/api/v1/ws-ticket');
  if (!check(ticket, { 'ws-ticket 200': (r) => r.status === 200 })) fail(`ws-ticket ${ticket.status}`);
  const ws = new WebSocket(`${WS_BASE}${ticket.json('ws_path')}?ticket=${ticket.json('ticket')}`);

  const sentAt = new Map(); // rescue_card_id -> mốc bấm gửi (ms)
  const seen = new Map(); // rescue_card_id -> mốc socket nhận (ms), khi frame tới trước khi http trả
  let helloResolve;
  const hello = new Promise((resolve) => (helloResolve = resolve));

  ws.onmessage = (e) => {
    const frame = JSON.parse(e.data);
    const p = frame.payload || {};
    if (frame.type === 'SERVER_HELLO') helloResolve();
    else if (frame.type === 'SERVER_PING') ws.send(clientFrame('CLIENT_PONG', { server_ts_ms: p.server_ts_ms }));
    else if (frame.type === 'EVENT_RESCUE_CARD') {
      const now = Date.now();
      ws.send(clientFrame('CLIENT_RESCUE_CARD_ACK', { rescue_card_id: p.rescue_card_id }));
      const t0 = sentAt.get(p.rescue_card_id);
      if (t0 !== undefined) {
        rescueE2e.add(now - t0);
        sentAt.delete(p.rescue_card_id);
      } else {
        seen.set(p.rescue_card_id, now);
      }
    }
  };
  await hello;

  // 4) Người thân bắn thẻ
  for (let i = 0; i < CARDS; i++) {
    const t0 = Date.now();
    const res = http.post(
      `${BASE_URL}/api/v1/family/send-rescue-card`,
      JSON.stringify({ card_type: 'CALL_ME_NOW', escalation_id: null }),
      { headers: Object.assign({}, JSON_HEADERS, guardianAuth), tags: { name: 'send_rescue_card' } },
    );
    const ok = check(res, { 'send-rescue-card 202': (r) => r.status === 202 });
    if (ok) {
      if (i > 0) rescueHttp.add(res.timings.duration); // thẻ đầu = khởi động
      rescueQueued.add(res.json('queued') === true);
      const id = res.json('rescue_card_id');
      const early = seen.get(id);
      if (early !== undefined) {
        if (i > 0) rescueE2e.add(early - t0);
        seen.delete(id);
      } else if (i > 0) {
        sentAt.set(id, t0);
      }
    }
    await sleepMs(GAP_MS);
  }
  check(sentAt, { 'mọi thẻ đều tới socket người vay': (m) => m.size === 0 });
  ws.close();
}
