import { describe, expect, it, vi } from "vitest";
import {
  MAX_DIMENSION,
  imageFilesFromClipboard,
  isHeicLike,
  pageBudgetFor,
  planSlices,
  processSanitizeRequest,
  sniffImageKind,
  type CanvasLike,
  type SanitizeWorkerRequest,
} from "@/lib/image-pipeline";

function ftyp(major: string, ...compat: string[]): Uint8Array {
  const s = `\0\0\0\x18ftyp${major}\0\0\0\0${compat.join("")}`;
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

describe("sniffImageKind / isHeicLike (EC-UX06)", () => {
  it("nhận HEIC theo magic bytes kể cả khi type rỗng, không nhầm AVIF", () => {
    expect(sniffImageKind(ftyp("heic", "mif1"))).toBe("heic");
    expect(sniffImageKind(ftyp("mif1", "heic"))).toBe("heic");
    expect(sniffImageKind(ftyp("avif", "mif1"))).toBe("unknown");
    expect(sniffImageKind(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe("jpeg");
    expect(isHeicLike({ name: "IMG_0001", type: "" }, ftyp("heic"))).toBe(true);
    expect(isHeicLike({ name: "IMG_0001.HEIC", type: "" })).toBe(true);
    expect(isHeicLike({ name: "a.jpg", type: "image/jpeg" }, Uint8Array.of(0xff, 0xd8, 0xff))).toBe(false);
  });
});

describe("planSlices — ảnh chụp cuộn dài", () => {
  it("ảnh màn hình thường giữ 1 trang, thu về ≤ 1280px", () => {
    const plan = planSlices(1080, 2400, 4);
    expect(plan.isLongScroll).toBe(false);
    expect(plan.slices).toHaveLength(1);
    expect(Math.max(plan.slices[0].width, plan.slices[0].height)).toBe(MAX_DIMENSION);
  });

  it("ảnh cuộn 1080x8000 được cắt nhiều trang phủ kín, chồng mép, chữ không bị bóp", () => {
    const plan = planSlices(1080, 8000, 4);
    expect(plan.isLongScroll).toBe(true);
    expect(plan.slices.length).toBe(4);
    expect(plan.slices[0].sy).toBe(0);
    const last = plan.slices[plan.slices.length - 1];
    expect(last.sy + last.sh).toBe(8000);
    for (let i = 1; i < plan.slices.length; i += 1) {
      expect(plan.slices[i].sy).toBeLessThan(plan.slices[i - 1].sy + plan.slices[i - 1].sh);
    }
    // Thu nhỏ cả cuộn về 1280px chỉ còn rộng ~173px; cắt trang giữ rộng > 500px.
    expect(plan.slices[0].width).toBeGreaterThan(500);
  });

  it("hết ngân sách trang thì không cắt và cảnh báo khó đọc", () => {
    const plan = planSlices(1080, 8000, 1);
    expect(plan.slices).toHaveLength(1);
    expect(plan.mayBeUnreadable).toBe(true);
  });

  it("pageBudgetFor luôn chừa ≥ 1 trang cho mỗi ảnh còn lại", () => {
    expect(pageBudgetFor(0, 1, 0)).toBe(4);
    expect(pageBudgetFor(0, 3, 0)).toBe(2);
    expect(pageBudgetFor(2, 3, 3)).toBe(1);
  });
});

describe("imageFilesFromClipboard (EC-UX18)", () => {
  it("lấy ảnh, bỏ chữ, đổi tên image.png trùng", () => {
    const img = new File(["x"], "image.png", { type: "image/png" });
    const data = {
      items: [
        { kind: "string", getAsFile: () => null },
        { kind: "file", getAsFile: () => img },
        { kind: "file", getAsFile: () => img },
      ],
      files: [],
    } as unknown as DataTransfer;
    const out = imageFilesFromClipboard(data);
    expect(out).toHaveLength(2);
    expect(out[0].name).not.toBe(out[1].name);
    expect(out[0].name).toMatch(/^anh-dan-\d+\.png$/);
    expect(imageFilesFromClipboard(null)).toEqual([]);
  });
});

describe("processSanitizeRequest — lõi Web Worker", () => {
  function fakeDeps(width: number, height: number) {
    const draws: number[][] = [];
    const close = vi.fn();
    const createCanvas = (w: number, h: number): CanvasLike => ({
      getContext: () => ({
        fillStyle: "",
        fillRect: () => undefined,
        drawImage: (_img, ...rest) => draws.push(rest),
      }),
      convertToBlob: async ({ type }) =>
        ({
          type,
          size: Math.round((w * h) / 100),
          arrayBuffer: async () => new ArrayBuffer(8),
        }) as unknown as Blob,
    });
    return { draws, close, deps: { decode: async () => ({ width, height, close }), createCanvas } };
  }

  const req = (budget: number, buffer = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0).buffer): SanitizeWorkerRequest => ({
    id: 1,
    buffer,
    mimeType: "image/jpeg",
    fileName: "hop-dong.jpg",
    maxDimension: MAX_DIMENSION,
    maxBytes: 1_400_000,
    pageBudget: budget,
  });

  it("cắt ảnh cuộn dài thành nhiều trang WebP và giải phóng bitmap", async () => {
    const { deps, draws, close } = fakeDeps(1080, 8000);
    const res = await processSanitizeRequest(req(4), deps);
    expect(res.ok).toBe(true);
    expect(res.isLongScroll).toBe(true);
    expect(res.pages?.map((p) => p.fileName)).toEqual([
      "hop-dong-trang-1.webp",
      "hop-dong-trang-2.webp",
      "hop-dong-trang-3.webp",
      "hop-dong-trang-4.webp",
    ]);
    expect(draws).toHaveLength(4);
    expect(close).toHaveBeenCalledOnce();
  });

  it("từ chối HEIC chưa chuyển đổi thay vì gửi ảnh hỏng lên máy chủ (EC-UX06)", async () => {
    const { deps } = fakeDeps(100, 100);
    const res = await processSanitizeRequest(req(1, ftyp("heic", "mif1").buffer as ArrayBuffer), deps);
    expect(res.ok).toBe(false);
  });

  it("lỗi giải mã trả ok=false, không ném ra ngoài Worker", async () => {
    const res = await processSanitizeRequest(req(1), {
      decode: async () => {
        throw new Error("corrupt");
      },
      createCanvas: () => {
        throw new Error("unused");
      },
    });
    expect(res).toMatchObject({ ok: false, error: "corrupt" });
  });
});
