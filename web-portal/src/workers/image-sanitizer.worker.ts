/// <reference lib="webworker" />
/**
 * Web Worker nén ảnh hợp đồng về WebP <= 1280px, xoay EXIF thẳng đứng (EC-UX13)
 * và cắt ảnh cuộn dài thành nhiều trang — chạy ngoài luồng UI chính để điện thoại
 * cấu hình thấp không bị giật. Toàn bộ logic nằm ở `lib/image-pipeline.ts` (có test).
 */
import {
  processSanitizeRequest,
  type CanvasLike,
  type SanitizeWorkerRequest,
  type SanitizeWorkerResponse,
} from "@/lib/image-pipeline";

export type { SanitizeWorkerRequest, SanitizeWorkerResponse };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<SanitizeWorkerRequest>) => {
  const response = await processSanitizeRequest(event.data, {
    decode: (blob) => createImageBitmap(blob, { imageOrientation: "from-image" }),
    createCanvas: (width, height) => new OffscreenCanvas(width, height) as unknown as CanvasLike,
  });
  const transfer = (response.pages ?? []).map((p) => p.buffer);
  ctx.postMessage(response, transfer);
};
