"use client";

import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { BORROWER_EMBED_SRC } from "@/features/borrower/home-redirect";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Xem song song cho giám khảo (EC-UX19):
 * - Desktop (>= md): ResizablePanelGroup chia 3 góc nhìn: Người đi vay (/?embed=borrower&sandbox=1, không bị chuyển sang /demo) | Người thân (/guardian) | Fraud Ops (/workspace).
 * - Màn hình hẹp (< md): gập thành Tabs.
 */
export default function SandboxSplitViewPage() {
  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Thoát xem song song
          </Link>
          <h1 className="truncate text-sm font-medium">Xem song song 3 góc nhìn</h1>
        </div>
        <Badge variant="caution" className="hidden sm:inline-flex">
          Kéo thanh dọc để đổi kích thước
        </Badge>
      </header>

      {/* Desktop >= md: kéo chia tỷ lệ (EC-UX19) */}
      <main id="main-content" className="hidden min-h-0 flex-1 md:flex">
        <ResizablePanelGroup orientation="horizontal" className="h-full w-full">
          <ResizablePanel defaultSize={36} minSize={24}>
            <div className="flex h-full flex-col">
              <div className="flex h-10 shrink-0 items-center justify-between border-b px-3 text-sm font-medium">
                <span>Người đi vay</span>
                <Link href={BORROWER_EMBED_SRC} target="_blank" className="text-xs font-normal text-primary hover:underline">
                  Mở tab riêng ↗
                </Link>
              </div>
              <iframe
                title="Giao diện Người đi vay VayShield"
                src={BORROWER_EMBED_SRC}
                className="h-full w-full border-0 bg-background"
              />
            </div>
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel defaultSize={28} minSize={20}>
            <div className="flex h-full flex-col">
              <div className="flex h-10 shrink-0 items-center justify-between border-b px-3 text-sm font-medium">
                <span>Người thân</span>
                <Link href="/guardian" target="_blank" className="text-xs font-normal text-primary hover:underline">
                  Mở tab riêng ↗
                </Link>
              </div>
              <iframe
                title="Giao diện PWA Người thân bảo hộ"
                src="/guardian"
                className="h-full w-full border-0 bg-background"
              />
            </div>
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel defaultSize={36} minSize={24}>
            <div className="flex h-full flex-col">
              <div className="flex h-10 shrink-0 items-center justify-between border-b px-3 text-sm font-medium">
                <span>Fraud Ops</span>
                <Link href="/workspace" target="_blank" className="text-xs font-normal text-primary hover:underline">
                  Mở tab riêng ↗
                </Link>
              </div>
              <iframe
                title="Bàn làm việc B2B Fintech Fraud Ops"
                src="/workspace"
                className="h-full w-full border-0 bg-background"
              />
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </main>

      {/* Màn hình hẹp < md: gập thành Tabs (EC-UX19) */}
      <div className="flex min-h-0 flex-1 flex-col md:hidden">
        <Tabs defaultValue="borrower" className="flex min-h-0 flex-1 flex-col gap-0">
          <TabsList className="grid w-full grid-cols-3 rounded-none">
            <TabsTrigger value="borrower">Người vay</TabsTrigger>
            <TabsTrigger value="guardian">Người thân</TabsTrigger>
            <TabsTrigger value="workspace">Fraud Ops</TabsTrigger>
          </TabsList>
          <TabsContent value="borrower" className="m-0 min-h-0 flex-1">
            <iframe
              title="Người đi vay"
              src={BORROWER_EMBED_SRC}
              className="h-full w-full border-0 bg-background"
            />
          </TabsContent>
          <TabsContent value="guardian" className="m-0 min-h-0 flex-1">
            <iframe
              title="Người thân"
              src="/guardian"
              className="h-full w-full border-0 bg-background"
            />
          </TabsContent>
          <TabsContent value="workspace" className="m-0 min-h-0 flex-1">
            <iframe
              title="Fraud Ops"
              src="/workspace"
              className="h-full w-full border-0 bg-background"
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
