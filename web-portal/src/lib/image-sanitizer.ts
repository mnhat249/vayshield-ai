/**
 * Làm sạch & nén ảnh hợp đồng trước khi gửi lên /api/v1/audits/contract-stream:
 * - Đổi `.HEIC` / `.HEIF` iPhone bằng heic2any (EC-UX06) — nhận diện cả theo magic bytes
 *   khi trình duyệt báo `type=""` hoặc file mất đuôi.
 * - Xoay đúng chiều EXIF (EC-UX13), nén WebP/JPEG <= 1280px, <= 1.4MB.
 * - Ảnh chụp màn hình cuộn dài được cắt thành nhiều trang (tổng ≤ 4) thay vì thu nhỏ đến mức
 *   không đọc được chữ.
 * - Ưu tiên chạy trong Web Worker; tự hạ cấp về main thread nếu thiếu OffscreenCanvas.
 */
import {
  MAX_BYTES,
  MAX_DIMENSION,
  MAX_PAGES,
  isHeicLike,
  pageBudgetFor,
  processSanitizeRequest,
  type CanvasLike,
  type Ctx2DLike,
  type SanitizeWorkerRequest,
  type SanitizeWorkerResponse,
} from "@/lib/image-pipeline";

const BACKEND_ALLOWED = new Set(["image/webp", "image/jpeg"]);
/** Ảnh WebP/JPEG nhỏ hơn ngưỡng này (vd ảnh mẫu sandbox) gửi thẳng, không nén lại. */
const PASSTHROUGH_BYTES = 350_000;

export type SanitizeNotice = "long_scroll_split" | "long_scroll_unreadable" | "heic_failed";

async function readHead(file: Blob): Promise<Uint8Array> {
  try {
    return new Uint8Array(await file.slice(0, 32).arrayBuffer());
  } catch {
    return new Uint8Array();
  }
}

async function convertHeicIfNeeded(file: File, head: Uint8Array): Promise<File> {
  if (!isHeicLike(file, head)) return file;
  const mod = await import("heic2any");
  const heic2any = mod.default;
  const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.88 });
  const blob = Array.isArray(converted) ? converted[0] : converted;
  const baseName = file.name.replace(/\.[^.]+$/, "") || "anh-iphone";
  return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
}

function toFiles(res: SanitizeWorkerResponse): File[] | null {
  if (!res.ok || !res.pages || res.pages.length === 0) return null;
  return res.pages.map((p) => new File([p.buffer], p.fileName, { type: p.mimeType }));
}

async function buildRequest(file: File, pageBudget: number): Promise<SanitizeWorkerRequest> {
  return {
    id: Date.now() + Math.random(),
    buffer: await file.arrayBuffer(),
    mimeType: file.type || "image/jpeg",
    fileName: file.name,
    maxDimension: MAX_DIMENSION,
    maxBytes: MAX_BYTES,
    pageBudget,
  };
}

async function sanitizeInWorker(
  file: File,
  pageBudget: number
): Promise<SanitizeWorkerResponse | null> {
  if (
    typeof window === "undefined" ||
    typeof Worker === "undefined" ||
    typeof OffscreenCanvas === "undefined"
  ) {
    return null;
  }

  let worker: Worker;
  try {
    worker = new Worker(new URL("../workers/image-sanitizer.worker.ts", import.meta.url));
  } catch {
    return null;
  }

  return new Promise((resolve) => {
    const finish = (value: SanitizeWorkerResponse | null) => {
      worker.terminate();
      resolve(value);
    };
    worker.onmessage = (event: MessageEvent<SanitizeWorkerResponse>) => finish(event.data);
    worker.onerror = () => finish(null);
    buildRequest(file, pageBudget)
      .then((req) => worker.postMessage(req, [req.buffer]))
      .catch(() => finish(null));
  });
}

function domCanvas(width: number, height: number): CanvasLike {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return {
    getContext: () => canvas.getContext("2d") as unknown as Ctx2DLike | null,
    convertToBlob: ({ type, quality }) =>
      new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), type, quality)
      ),
  };
}

async function sanitizeOnMainThread(file: File, pageBudget: number): Promise<SanitizeWorkerResponse | null> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") return null;
  return processSanitizeRequest(await buildRequest(file, pageBudget), {
    decode: (blob) => createImageBitmap(blob, { imageOrientation: "from-image" }),
    createCanvas: domCanvas,
  });
}

function rawFallback(file: File): File {
  if (BACKEND_ALLOWED.has(file.type)) return file;
  return new File([file], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" });
}

/**
 * @param onNotice báo cho UI biết ảnh cuộn dài đã được cắt / có thể khó đọc / HEIC lỗi.
 * @returns tối đa 4 file WebP/JPEG theo đúng thứ tự trang.
 */
export async function sanitizeContractImages(
  files: File[],
  onNotice?: (notice: SanitizeNotice, fileName: string) => void
): Promise<File[]> {
  const limited = files.slice(0, MAX_PAGES);
  const out: File[] = [];
  for (const [index, rawFile] of limited.entries()) {
    const budget = pageBudgetFor(index, limited.length, out.length);
    const head = await readHead(rawFile);
    let file: File;
    try {
      file = await convertHeicIfNeeded(rawFile, head);
    } catch {
      onNotice?.("heic_failed", rawFile.name);
      continue;
    }

    if (BACKEND_ALLOWED.has(file.type) && file.size <= PASSTHROUGH_BYTES && budget === 1) {
      out.push(file);
      continue;
    }

    const res = (await sanitizeInWorker(file, budget)) ?? (await sanitizeOnMainThread(file, budget));
    const pages = res ? toFiles(res) : null;
    if (res?.isLongScroll) onNotice?.("long_scroll_split", rawFile.name);
    if (res?.mayBeUnreadable) onNotice?.("long_scroll_unreadable", rawFile.name);
    out.push(...(pages ?? [rawFallback(file)]));
  }
  return out.slice(0, MAX_PAGES);
}
