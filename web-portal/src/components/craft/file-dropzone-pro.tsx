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
import { Button, buttonVariants } from "@/components/ui/button";
import { imageFilesFromClipboard } from "@/lib/image-pipeline";
import { cn } from "@/lib/utils";

interface FileDropzoneProProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  disabled?: boolean;
  maxFiles?: number;
}

/**
 * Khu vực tải / chụp 1-4 ảnh hợp đồng.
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

  // EC-UX18: dán ảnh (Ctrl+V / Cmd+V) ở bất kỳ đâu trên trang; dán chữ vào ô nhập vẫn bình thường.
  useEffect(() => {
    if (disabled) return;
    const onPaste = (event: ClipboardEvent) => {
      const pasted = imageFilesFromClipboard(event.clipboardData);
      if (pasted.length === 0) return;
      event.preventDefault();
      appendFiles(pasted);
      toast.success(`Đã dán ${pasted.length} ảnh từ bộ nhớ tạm.`);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [appendFiles, disabled]);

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
          "cursor-pointer rounded-lg border-2 border-dashed p-6 transition-colors",
          isDragActive
            ? "border-primary bg-accent"
            : "border-border bg-muted/40 hover:border-primary",
          (disabled || files.length >= maxFiles) && "pointer-events-none opacity-60"
        )}
      >
        <input {...getInputProps()} aria-label="Chọn ảnh hợp đồng hoặc tin nhắn vay" />

        <div className="flex flex-col items-center text-center">
          <CloudArrowUp size={24} weight="regular" className="text-muted-foreground" />

          <p className="mt-3 text-base font-medium text-foreground">
            {isDragActive
              ? "Thả ảnh vào đây để kiểm tra ngay"
              : files.length === 0
                ? "Chọn ảnh chụp màn hình hợp đồng hoặc mã QR"
                : `Đã chọn ${files.length}/${maxFiles} ảnh · Nhấn để thêm trang khác`}
          </p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Hỗ trợ ảnh Zalo, màn hình app vay, hợp đồng giấy (JPG, PNG, WebP). Vị trí chụp được xóa
            trước khi phân tích.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className={buttonVariants({ variant: "default" })}>
              <FileImage size={16} weight="regular" />
              Chọn ảnh từ máy
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={disabled || files.length >= maxFiles}
              onClick={(e) => {
                e.stopPropagation();
                cameraInputRef.current?.click();
              }}
            >
              <Camera size={16} weight="regular" />
              Chụp trực tiếp
            </Button>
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

      {previews.length > 0 && (
        <div ref={listRef} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {previews.map((item, index) => (
            <div
              key={`${item.file.name}-${item.file.size}-${index}`}
              className="overflow-hidden rounded-md border border-border bg-card"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.url}
                  alt={`Trang hợp đồng ${index + 1}`}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex items-center justify-between gap-1 px-2 py-1">
                <span className="truncate text-xs font-medium text-foreground">
                  Trang {index + 1}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => removeAt(index)}
                  aria-label={`Xóa trang ${index + 1}`}
                >
                  <Trash size={16} weight="regular" />
                </Button>
              </div>
            </div>
          ))}

          {files.length < maxFiles && (
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
            >
              <Plus size={16} weight="bold" />
              Thêm trang
            </button>
          )}
        </div>
      )}
    </div>
  );
}
