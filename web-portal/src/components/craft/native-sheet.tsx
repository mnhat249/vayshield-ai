"use client";

import * as React from "react";
import { Drawer as VaulDrawer } from "vaul";
import { cn } from "@/lib/utils";

interface NativeSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Bottom Sheet cảm ứng 1:1 theo ngón tay (emilkowalski/vaul) với bề mặt giấy ấm B2C.
 */
export function NativeSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: NativeSheetProps) {
  return (
    <VaulDrawer.Root open={open} onOpenChange={onOpenChange}>
      <VaulDrawer.Portal>
        <VaulDrawer.Overlay className="fixed inset-0 z-50 bg-[#14171A]/45 backdrop-blur-[2px]" />
        <VaulDrawer.Content
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] max-w-2xl flex-col rounded-t-3xl border border-b-0 border-border bg-card text-foreground shadow-2xl outline-none",
            className
          )}
        >
          <div className="mx-auto mt-3 mb-2 h-1.5 w-12 shrink-0 rounded-full bg-[#D8D1C3]" />
          <div className="border-b border-border/80 px-5 pt-1 pb-4">
            <VaulDrawer.Title className="text-lg font-bold tracking-tight text-foreground">
              {title}
            </VaulDrawer.Title>
            {description ? (
              <VaulDrawer.Description className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {description}
              </VaulDrawer.Description>
            ) : null}
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        </VaulDrawer.Content>
      </VaulDrawer.Portal>
    </VaulDrawer.Root>
  );
}
