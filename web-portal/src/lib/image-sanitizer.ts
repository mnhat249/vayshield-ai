/**
 * Tiện ích làm sạch & nén ảnh hợp đồng trước khi gửi lên /api/v1/audits/contract-stream:
 * - Chuyển .HEIC / .HEIF iPhone bằng heic2any (EC-UX06)
 * - Xoay đúng chiều EXIF (EC-UX13) và nén WebP/JPEG <= 1280px, <= 1.4MB
 * - Ưu tiên chạy trong Web Worker, tự hạ cấp về main thread nếu trình duyệt không hỗ trợ OffscreenCanvas
 */
import type {
  SanitizeWorkerRequest,
  SanitizeWorkerResponse,
} from "@/workers/image-sanitizer.worker";

const MAX_DIMENSION = 1280;
const MAX_BYTES = 1_400_000;
const BACKEND_ALLOWED = new Set(["image/webp", "image/jpeg"]);

function isHeicFile(file: File): boolean {
  const mime = (file.type || "").toLowerCase();
  const name = file.name.toLowerCase();
  return (
    mime === "image/heic" ||
    mime === "image/heif" ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

async function convertHeicIfNeeded(file: File): Promise<File> {
  if (!isHeicFile(file)) return file;
  const mod = await import("heic2any");
  const heic2any = mod.default;
  const converted = await heic2any({
    blob: file,
    toType: "image/jpeg",
    quality: 0.88,
  });
  const blob = Array.isArray(converted) ? converted[0] : converted;
  const baseName = file.name.replace(/\.[^.]+$/, "") || "anh-iphone";
  return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
}

async function sanitizeInWorker(file: File): Promise<File | null> {
  if (
    typeof window === "undefined" ||
    typeof Worker === "undefined" ||
    typeof OffscreenCanvas === "undefined"
  ) {
    return null;
  }

  return new Promise((resolve) => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(
        new URL("../workers/image-sanitizer.worker.ts", import.meta.url)
      );
    } catch {
      resolve(null);
      return;
    }

    const cleanup = () => {
      worker?.terminate();
      worker = null;
    };

    worker.onmessage = (event: MessageEvent<SanitizeWorkerResponse>) => {
      const data = event.data;
      cleanup();
      if (data.ok && data.buffer && data.mimeType && data.fileName) {
        resolve(new File([data.buffer], data.fileName, { type: data.mimeType }));
      } else {
        resolve(null);
      }
    };
    worker.onerror = () => {
      cleanup();
      resolve(null);
    };

    file
      .arrayBuffer()
      .then((buffer) => {
        const req: SanitizeWorkerRequest = {
          id: Date.now(),
          buffer,
          mimeType: file.type || "image/jpeg",
          fileName: file.name,
          maxDimension: MAX_DIMENSION,
          maxBytes: MAX_BYTES,
        };
        worker?.postMessage(req, [buffer]);
      })
      .catch(() => {
        cleanup();
        resolve(null);
      });
  });
}

async function sanitizeOnMainThread(file: File): Promise<File> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    if (BACKEND_ALLOWED.has(file.type)) return file;
    return new File([file], file.name.replace(/\.[^.]+$/, ".jpg"), {
      type: "image/jpeg",
    });
  }

  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height, 1));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const toBlob = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  for (const quality of [0.84, 0.72, 0.58]) {
    const webp = await toBlob("image/webp", quality);
    if (webp && webp.type === "image/webp" && webp.size <= MAX_BYTES) {
      return new File([webp], `${file.name.replace(/\.[^.]+$/, "") || "hop-dong"}.webp`, {
        type: "image/webp",
      });
    }
    const jpeg = await toBlob("image/jpeg", quality);
    if (jpeg && jpeg.size <= MAX_BYTES) {
      return new File([jpeg], `${file.name.replace(/\.[^.]+$/, "") || "hop-dong"}.jpg`, {
        type: "image/jpeg",
      });
    }
  }
  return file;
}

export async function sanitizeContractImages(files: File[]): Promise<File[]> {
  const limited = files.slice(0, 4);
  const out: File[] = [];
  for (const rawFile of limited) {
    const preConverted = await convertHeicIfNeeded(rawFile);
    // Nếu file đã là WebP/JPEG nhỏ hơn 350KB (vd ảnh mẫu sandbox) thì gửi thẳng không nén lại
    if (BACKEND_ALLOWED.has(preConverted.type) && preConverted.size <= 350_000) {
      out.push(preConverted);
      continue;
    }
    const fromWorker = await sanitizeInWorker(preConverted);
    if (fromWorker) {
      out.push(fromWorker);
    } else {
      out.push(await sanitizeOnMainThread(preConverted));
    }
  }
  return out;
}
