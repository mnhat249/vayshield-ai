/// <reference lib="webworker" />
/**
 * Web Worker nén ảnh hợp đồng về WebP <= 1280px & xoay EXIF thẳng đứng (EC-UX13)
 * để không làm giật luồng UI chính trên điện thoại cấu hình thấp.
 */

export interface SanitizeWorkerRequest {
  id: number;
  buffer: ArrayBuffer;
  mimeType: string;
  fileName: string;
  maxDimension: number;
  maxBytes: number;
}

export interface SanitizeWorkerResponse {
  id: number;
  ok: boolean;
  buffer?: ArrayBuffer;
  mimeType?: string;
  fileName?: string;
  error?: string;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<SanitizeWorkerRequest>) => {
  const { id, buffer, mimeType, fileName, maxDimension, maxBytes } = event.data;
  try {
    const inputBlob = new Blob([buffer], { type: mimeType || "image/jpeg" });
    const bitmap = await createImageBitmap(inputBlob, {
      imageOrientation: "from-image",
    });

    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height, 1));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = new OffscreenCanvas(width, height);
    const drawCtx = canvas.getContext("2d");
    if (!drawCtx) {
      throw new Error("Không khởi tạo được bộ xử lý ảnh.");
    }
    drawCtx.fillStyle = "#ffffff";
    drawCtx.fillRect(0, 0, width, height);
    drawCtx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    let outBlob: Blob | null = null;
    let outMime = "image/webp";

    for (const quality of [0.84, 0.72, 0.58]) {
      try {
        outBlob = await canvas.convertToBlob({ type: "image/webp", quality });
        outMime = outBlob.type === "image/webp" ? "image/webp" : "image/jpeg";
      } catch {
        outBlob = await canvas.convertToBlob({ type: "image/jpeg", quality });
        outMime = "image/jpeg";
      }
      if (outBlob.size <= maxBytes) break;
    }

    if (!outBlob) {
      throw new Error("Không thể nén ảnh hợp đồng.");
    }

    const outBuffer = await outBlob.arrayBuffer();
    const baseName = fileName.replace(/\.[^.]+$/, "") || "hop-dong";
    const ext = outMime === "image/webp" ? "webp" : "jpg";

    const response: SanitizeWorkerResponse = {
      id,
      ok: true,
      buffer: outBuffer,
      mimeType: outMime,
      fileName: `${baseName}.${ext}`,
    };
    ctx.postMessage(response, [outBuffer]);
  } catch (err) {
    const response: SanitizeWorkerResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : "Lỗi xử lý ảnh.",
    };
    ctx.postMessage(response);
  }
};
