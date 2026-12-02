"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useDropzone } from "react-dropzone";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import {
  Camera,
  CloudArrowUp,
  FileImage,
  Plus,
  Trash,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface FileDropzoneProProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  disabled?: boolean;
  maxFiles?: number;
}

/**
 * Khu vực tải / chụp 1-4 ảnh hợp đồng lấy cảm hứng Kibo UI + Dice UI.
 * Chấp nhận trực tiếp JPG, PNG, WebP, HEIC — hiện ảnh thu nhỏ từng trang và nút xóa riêng.
 */
export function FileDropzonePro({
  files,
  onFilesChange,
  disabled = false,
  maxFiles = 4,
}: FileDropzoneProProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [listRef] = useAutoAnimate<HTMLDivElement>();

  const appendFiles = useCallback(
    (incoming: File[]) => {
      if (incoming.length === 0) return;
      const merged = [...files, ...incoming].slice(0, maxFiles);
      if (files.length + incoming.length > maxFiles) {
        toast.info(`Mỗi lần kiểm tra tối đa ${maxFiles} trang ảnh rõ nét nhất.`);
      }
      onFilesChange(merged);
    },
    [files, maxFiles, onFilesChange]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    disabled: disabled || files.length >= maxFiles,
    maxFiles: maxFiles - files.length,
    accept: {
      "image/jpeg": [".jpg", ".jpeg"],
      "image/png": [".png"],
      "image/webp": [".webp"],
      "image/heic": [".heic"],
      "image/heif": [".heif"],
    },
    onDropAccepted: appendFiles,
    onDropRejected: () => {
      toast.error("Vui lòng chọn file ảnh (JPG, PNG, WebP hoặc ảnh chụp màn hình).");
    },
  });

  const previews = useMemo(
    () =>
      files.map((file) => ({
        file,
        url: URL.createObjectURL(file),
      })),
    [files]
  );

  useEffect(() => {
    return () => {
      previews.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, [previews]);

  const removeAt = (index: number) => {
    onFilesChange(files.filter((_, idx) => idx !== index));
  };

  return (
    <div className="space-y-3">
      <div
        {...getRootProps()}
        className={cn(
          "group relative cursor-pointer rounded-2xl border-2 border-dashed p-6 transition-all",
          isDragActive
            ? "border-[#0B4F4A] bg-[#E7F3F1]/70 scale-[1.005]"
            : "border-[#D5CEC0] bg-[#FAF8F4] hover:border-[#0B4F4A]/60 hover:bg-[#F3EFE6]",
          (disabled || files.length >= maxFiles) && "pointer-events-none opacity-60"
        )}
      >
        <input {...getInputProps()} aria-label="Chọn ảnh hợp đồng hoặc tin nhắn vay" />

        <div className="flex flex-col items-center text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl border border-[#0B4F4A]/15 bg-white text-[#0B4F4A] shadow-xs transition-transform group-hover:-translate-y-0.5">
            <CloudArrowUp size={30} weight="duotone" />
          </div>

          <p className="mt-3.5 text-base font-bold text-foreground">
            {isDragActive
              ? "Thả ảnh vào đây để kiểm tra ngay"
              : files.length === 0
                ? "Chọn ảnh chụp màn hình hợp đồng hoặc mã QR"
                : `Đã chọn ${files.length}/${maxFiles} ảnh · Nhấn để thêm trang khác`}
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
            Hỗ trợ ảnh chụp Zalo, màn hình app vay, hợp đồng giấy (JPG, PNG, WebP). Ảnh được xóa
            metadata định vị trước khi phân tích.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <span className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0B4F4A] px-4 text-sm font-semibold text-white shadow-xs">
              <FileImage size={18} weight="duotone" />
              Chọn ảnh từ máy
            </span>
            <button
              type="button"
              disabled={disabled || files.length >= maxFiles}
              onClick={(e) => {
                e.stopPropagation();
                cameraInputRef.current?.click();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-white px-4 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-secondary"
            >
              <Camera size={18} weight="duotone" className="text-[#0B4F4A]" />
              Chụp trực tiếp
            </button>
          </div>
        </div>
      </div>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          appendFiles(picked);
          e.target.value = "";
        }}
      />

      {/* Lưới ảnh đã chọn */}
      {previews.length > 0 && (
        <div ref={listRef} className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {previews.map((item, index) => (
            <div
              key={`${item.file.name}-${item.file.size}-${index}`}
              className="group relative overflow-hidden rounded-xl border border-border bg-card"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#EFEBE1]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.url}
                  alt={`Trang hợp đồng ${index + 1}`}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                <span className="truncate text-[11px] font-semibold text-foreground">
                  Trang {index + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeAt(index)}
                  aria-label={`Xóa trang ${index + 1}`}
                  className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[#FDF2F0] hover:text-[#C83E2B]"
                >
                  <Trash size={14} weight="bold" />
                </button>
              </div>
            </div>
          ))}

          {files.length < maxFiles && (
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#D5CEC0] bg-[#FAF8F4] text-xs font-semibold text-muted-foreground transition-colors hover:border-[#0B4F4A] hover:text-[#0B4F4A]"
            >
              <Plus size={20} weight="bold" />
              Thêm trang
            </button>
          )}
        </div>
      )}
    </div>
  );
}
