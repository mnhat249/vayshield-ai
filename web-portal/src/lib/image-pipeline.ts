/**
 * Lõi xử lý ảnh hợp đồng dùng chung cho Web Worker và main thread (File 5 §2.1, WP2-02).
 *
 * Tách khỏi `workers/image-sanitizer.worker.ts` để test được bằng Vitest:
 * - EC-UX06: nhận diện HEIC/HEIF theo "magic bytes" (Chrome Windows hay báo `type=""`,
 *   ảnh dán/AirDrop có thể mất đuôi `.heic`).
 * - EC-UX13: luôn giải mã với `imageOrientation: "from-image"` để xoay đúng EXIF.
 * - EC-UX18: lấy ảnh từ Clipboard (Ctrl+V / Cmd+V), đặt lại tên không trùng.
 * - Ảnh cuộn dài (chụp màn hình cuộn cả hợp đồng): KHÔNG thu nhỏ cả cuộn về 1280px
 *   (chữ chỉ còn vài pixel, AI không đọc được) mà cắt thành nhiều trang dọc, chồng mép 4%
 *   để không cắt đôi một dòng chữ; tổng số trang vẫn ≤ 4 (giới hạn của luồng SSE).
 */

export const MAX_DIMENSION = 1280;
export const MAX_BYTES = 1_400_000;
export const MAX_PAGES = 4;

/** Ảnh có tỉ lệ cao/rộng vượt ngưỡng này mới bị coi là "ảnh cuộn dài" (màn điện thoại ≈ 2.2). */
export const TALL_RATIO_THRESHOLD = 2.6;
/** Tỉ lệ cao/rộng mong muốn cho từng trang sau khi cắt. */
export const TARGET_SLICE_RATIO = 1.8;
/** Sau khi cắt mà mỗi trang vẫn dài hơn ngưỡng này → chữ có thể quá nhỏ, cần nhắc người dùng. */
export const UNREADABLE_SLICE_RATIO = 3.2;
/** Phần chồng mép giữa 2 trang liền kề (theo chiều cao trang). */
export const SLICE_OVERLAP = 0.04;

export type ImageKind = "jpeg" | "png" | "webp" | "gif" | "heic" | "unknown";

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let out = "";
  for (let i = start; i < start + length && i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);

/** Nhận diện định dạng ảnh theo tối đa 32 byte đầu file (không tin `File.type`). */
export function sniffImageKind(head: Uint8Array): ImageKind {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (head.length >= 8 && head[0] === 0x89 && ascii(head, 1, 3) === "PNG") return "png";
  if (head.length >= 12 && ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WEBP") {
    return "webp";
  }
  if (head.length >= 6 && ascii(head, 0, 3) === "GIF") return "gif";
  // ISO-BMFF: [size:4]["ftyp"][major brand:4][minor:4][compatible brands...]
  if (head.length >= 12 && ascii(head, 4, 4) === "ftyp") {
    const major = ascii(head, 8, 4);
    // AVIF dùng cùng khung ISO-BMFF nhưng trình duyệt tự giải mã được → không coi là HEIC.
    if (major === "avif" || major === "avis") return "unknown";
    const brands = [major];
    for (let offset = 16; offset + 4 <= head.length; offset += 4) {
      brands.push(ascii(head, offset, 4));
    }
    if (brands.some((b) => HEIF_BRANDS.has(b))) return "heic";
  }
  return "unknown";
}

/** HEIC nếu mime/đuôi nói vậy HOẶC magic bytes là HEIF (kể cả khi `type` rỗng). */
export function isHeicLike(file: { name: string; type: string }, head?: Uint8Array): boolean {
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  if (mime === "image/heic" || mime === "image/heif") return true;
  if (name.endsWith(".heic") || name.endsWith(".heif")) return true;
  return head ? sniffImageKind(head) === "heic" : false;
}

export interface SliceRect {
  /** Vùng cắt trên ảnh gốc (đã xoay EXIF). */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Kích thước ảnh xuất (≤ maxDimension ở cạnh dài). */
  width: number;
  height: number;
}

export interface SlicePlan {
  slices: SliceRect[];
  /** true khi là ảnh cuộn dài và đã được cắt thành ≥ 2 trang. */
  isLongScroll: boolean;
  /** true khi kể cả sau khi cắt, mỗi trang vẫn quá dài (chữ có thể khó đọc). */
  mayBeUnreadable: boolean;
}

function fitWithin(w: number, h: number, maxDimension: number): { width: number; height: number } {
  const scale = Math.min(1, maxDimension / Math.max(w, h, 1));
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

/**
 * Lập kế hoạch cắt trang cho 1 ảnh.
 * @param pageBudget số trang tối đa ảnh này được phép chiếm (≥ 1).
 */
export function planSlices(
  width: number,
  height: number,
  pageBudget: number = MAX_PAGES,
  maxDimension: number = MAX_DIMENSION
): SlicePlan {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const budget = Math.max(1, Math.min(MAX_PAGES, Math.floor(pageBudget)));
  const ratio = h / w;

  if (ratio <= TALL_RATIO_THRESHOLD || budget === 1) {
    return {
      slices: [{ sx: 0, sy: 0, sw: w, sh: h, ...fitWithin(w, h, maxDimension) }],
      isLongScroll: false,
      mayBeUnreadable: ratio > UNREADABLE_SLICE_RATIO,
    };
  }

  const wanted = Math.ceil(ratio / TARGET_SLICE_RATIO);
  const count = Math.max(2, Math.min(budget, wanted));
  // count·sh − (count−1)·overlap·sh ≥ h  → các trang phủ kín ảnh gốc.
  const sliceH = Math.min(h, Math.ceil(h / (count - (count - 1) * SLICE_OVERLAP)));
  const step = sliceH - Math.round(sliceH * SLICE_OVERLAP);

  const slices: SliceRect[] = [];
  for (let i = 0; i < count; i += 1) {
    const sy = i === count - 1 ? h - sliceH : Math.min(i * step, h - sliceH);
    slices.push({ sx: 0, sy, sw: w, sh: sliceH, ...fitWithin(w, sliceH, maxDimension) });
  }
  return {
    slices,
    isLongScroll: true,
    mayBeUnreadable: sliceH / w > UNREADABLE_SLICE_RATIO,
  };
}

/**
 * Chia ngân sách 4 trang cho danh sách ảnh: mỗi ảnh còn lại luôn được giữ ≥ 1 trang,
 * ảnh cuộn dài dùng phần dư theo thứ tự.
 */
export function pageBudgetFor(index: number, totalFiles: number, usedPages: number): number {
  const remainingAfter = Math.max(0, totalFiles - index - 1);
  return Math.max(1, MAX_PAGES - usedPages - remainingAfter);
}

let pasteCounter = 0;

/**
 * EC-UX18: lấy các ảnh trong Clipboard. Trình duyệt đặt tên mọi ảnh dán là `image.png`
 * → đổi thành `anh-dan-<n>.<ext>` để không trùng khoá preview / tên multipart.
 */
export function imageFilesFromClipboard(data: DataTransfer | null | undefined): File[] {
  if (!data) return [];
  const out: File[] = [];
  const pushFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/") && !isHeicLike(file)) return;
    const isGenericName = !file.name || /^image\.(png|jpe?g|gif|webp)$/i.test(file.name);
    if (!isGenericName) {
      out.push(file);
      return;
    }
    pasteCounter += 1;
    const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
    out.push(new File([file], `anh-dan-${pasteCounter}.${ext}`, { type: file.type || "image/png" }));
  };

  const items = data.items ? Array.from(data.items) : [];
  if (items.length > 0) {
    for (const item of items) {
      if (item.kind === "file") pushFile(item.getAsFile());
    }
  } else if (data.files) {
    for (const file of Array.from(data.files)) pushFile(file);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Xử lý trong Worker (tiêm phụ thuộc để test được ngoài trình duyệt)
// ---------------------------------------------------------------------------

export interface SanitizeWorkerRequest {
  id: number;
  buffer: ArrayBuffer;
  mimeType: string;
  fileName: string;
  maxDimension: number;
  maxBytes: number;
  /** Số trang tối đa ảnh này được cắt ra (ảnh cuộn dài). Mặc định 1. */
  pageBudget?: number;
}

export interface SanitizedPage {
  buffer: ArrayBuffer;
  mimeType: string;
  fileName: string;
}

export interface SanitizeWorkerResponse {
  id: number;
  ok: boolean;
  pages?: SanitizedPage[];
  isLongScroll?: boolean;
  mayBeUnreadable?: boolean;
  error?: string;
}

export interface BitmapLike {
  width: number;
  height: number;
  close?: () => void;
}

export interface Ctx2DLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect: (x: number, y: number, w: number, h: number) => void;
  drawImage: (
    image: BitmapLike,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ) => void;
}

export interface CanvasLike {
  getContext: (type: "2d") => Ctx2DLike | null;
  convertToBlob: (options: { type: string; quality: number }) => Promise<Blob>;
}

export interface PipelineDeps {
  /** Phải giải mã với `imageOrientation: "from-image"` (EC-UX13). */
  decode: (blob: Blob) => Promise<BitmapLike>;
  createCanvas: (width: number, height: number) => CanvasLike;
}

export const QUALITY_STEPS = [0.84, 0.72, 0.58] as const;

async function encodePage(canvas: CanvasLike, maxBytes: number): Promise<{ blob: Blob; mime: string }> {
  let blob: Blob | null = null;
  let mime = "image/webp";
  for (const quality of QUALITY_STEPS) {
    try {
      blob = await canvas.convertToBlob({ type: "image/webp", quality });
      mime = blob.type === "image/webp" ? "image/webp" : "image/jpeg";
    } catch {
      blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
      mime = "image/jpeg";
    }
    if (blob.size <= maxBytes) break;
  }
  if (!blob) throw new Error("Không thể nén ảnh hợp đồng.");
  return { blob, mime };
}

/** Logic thật của Worker — giải mã (xoay EXIF), cắt trang ảnh cuộn dài, nén WebP/JPEG. */
export async function processSanitizeRequest(
  req: SanitizeWorkerRequest,
  deps: PipelineDeps
): Promise<SanitizeWorkerResponse> {
  const { id, buffer, mimeType, fileName, maxDimension, maxBytes } = req;
  try {
    const head = new Uint8Array(buffer, 0, Math.min(32, buffer.byteLength));
    if (sniffImageKind(head) === "heic") {
      // HEIC phải được heic2any đổi sang JPEG trước (Worker không giải mã được HEVC).
      throw new Error("Ảnh HEIC chưa được chuyển đổi.");
    }
    const bitmap = await deps.decode(new Blob([buffer], { type: mimeType || "image/jpeg" }));
    const plan = planSlices(bitmap.width, bitmap.height, req.pageBudget ?? 1, maxDimension);
    const baseName = fileName.replace(/\.[^.]+$/, "") || "hop-dong";
    const pages: SanitizedPage[] = [];

    try {
      for (const [index, slice] of plan.slices.entries()) {
        const canvas = deps.createCanvas(slice.width, slice.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Không khởi tạo được bộ xử lý ảnh.");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, slice.width, slice.height);
        ctx.drawImage(bitmap, slice.sx, slice.sy, slice.sw, slice.sh, 0, 0, slice.width, slice.height);
        const { blob, mime } = await encodePage(canvas, maxBytes);
        const ext = mime === "image/webp" ? "webp" : "jpg";
        const suffix = plan.slices.length > 1 ? `-trang-${index + 1}` : "";
        pages.push({
          buffer: await blob.arrayBuffer(),
          mimeType: mime,
          fileName: `${baseName}${suffix}.${ext}`,
        });
      }
    } finally {
      bitmap.close?.();
    }

    return {
      id,
      ok: true,
      pages,
      isLongScroll: plan.isLongScroll,
      mayBeUnreadable: plan.mayBeUnreadable,
    };
  } catch (err) {
    return { id, ok: false, error: err instanceof Error ? err.message : "Lỗi xử lý ảnh." };
  }
}
