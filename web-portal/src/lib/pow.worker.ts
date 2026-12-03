/**
 * Web Worker giải Proof-of-Work đăng ký thiết bị (B14) — chạy ngoài main thread để UI không đơ
 * trên điện thoại yếu. Toàn bộ thuật toán nằm trong hàm thuần `handlePowWorkerRequest`
 * (device-crypto.ts) dùng chung với fallback main-thread và test.
 * Không log khóa / nghiệm.
 */
import { handlePowWorkerRequest, type PowWorkerResponse } from "./device-crypto";

// Kiểu tối thiểu của DedicatedWorkerGlobalScope (tsconfig chỉ nạp lib "dom", không nạp "webworker").
interface PowWorkerScope {
  onmessage: ((ev: MessageEvent<unknown>) => void) | null;
  postMessage(message: PowWorkerResponse): void;
}

const scope = self as unknown as PowWorkerScope;

scope.onmessage = (ev: MessageEvent<unknown>) => {
  scope.postMessage(handlePowWorkerRequest(ev.data));
};
