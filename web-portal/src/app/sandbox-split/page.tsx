"use client";

import Link from "next/link";
import { ArrowLeft, Columns3, ShieldCheck, Users, Network } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Chế độ Xem Song Song cho Giám khảo trên Laptop 13 inch+ (EC-UX19 — R13):
 * - Desktop (>= md): Dùng Shadcn ResizablePanelGroup kéo chia tỷ lệ mượt giữa 3 góc nhìn thật:
 *   Người đi vay (/?sandbox=1) | Người thân (/guardian) | Fraud Ops (/workspace).
 * - Màn hình hẹp (< md): Tự động gập thành Shadcn Tabs gọn gàng không vỡ giao diện.
 */
export default function SandboxSplitViewPage() {
  return (
    <div className="flex h-dvh flex-col bg-slate-950 text-slate-100">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-900"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Thoát xem song song
          </Link>
          <div className="flex items-center gap-2">
            <Columns3 className="size-4 text-amber-400" aria-hidden="true" />
            <h1 className="text-sm font-bold text-white">
              Chế độ Xem Song Song Giám khảo (3 Góc Nhìn Sống)
            </h1>
          </div>
        </div>
        <Badge className="bg-amber-950 text-amber-300 border border-amber-700 text-xs">
          Kéo thanh dọc để đổi kích thước khung
        </Badge>
      </header>

      {/* Desktop >= md: ResizablePanelGroup kéo chia linh hoạt (EC-UX19) */}
      <main id="main-content" className="hidden md:flex flex-1 min-h-0">
        <ResizablePanelGroup orientation="horizontal" className="h-full w-full">
          <ResizablePanel defaultSize={36} minSize={24}>
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-bold text-emerald-300">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  1. Người đi vay (/?sandbox=1)
                </span>
                <Link href="/?sandbox=1" target="_blank" className="text-slate-400 hover:text-white">
                  Mở tab riêng ↗
                </Link>
              </div>
              <iframe
                title="Giao diện Người đi vay VayShield"
                src="/?sandbox=1"
                className="h-full w-full border-0 bg-white"
              />
            </div>
          </ResizablePanel>

          <ResizableHandle withHandle className="bg-slate-800 hover:bg-emerald-600" />

          <ResizablePanel defaultSize={28} minSize={20}>
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-bold text-sky-300">
                <span className="flex items-center gap-1.5">
                  <Users className="size-3.5" aria-hidden="true" />
                  2. Người thân (/guardian)
                </span>
                <Link href="/guardian" target="_blank" className="text-slate-400 hover:text-white">
                  Mở tab riêng ↗
                </Link>
              </div>
              <iframe
                title="Giao diện PWA Người thân bảo hộ"
                src="/guardian"
                className="h-full w-full border-0 bg-white"
              />
            </div>
          </ResizablePanel>

          <ResizableHandle withHandle className="bg-slate-800 hover:bg-emerald-600" />

          <ResizablePanel defaultSize={36} minSize={24}>
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-bold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Network className="size-3.5" aria-hidden="true" />
                  3. Fintech Fraud Ops (/workspace)
                </span>
                <Link href="/workspace" target="_blank" className="text-slate-400 hover:text-white">
                  Mở tab riêng ↗
                </Link>
              </div>
              <iframe
                title="Bàn làm việc B2B Fintech Fraud Ops"
                src="/workspace"
                className="h-full w-full border-0 bg-slate-950"
              />
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </main>

      {/* Màn hình hẹp < md: tự gập thành Tabs mượt mà (EC-UX19) */}
      <div className="flex flex-1 min-h-0 flex-col md:hidden">
        <Tabs defaultValue="borrower" className="flex flex-1 min-h-0 flex-col">
          <TabsList className="grid w-full grid-cols-3 rounded-none bg-slate-900 p-1">
            <TabsTrigger value="borrower" className="text-xs font-bold">
              Người vay
            </TabsTrigger>
            <TabsTrigger value="guardian" className="text-xs font-bold">
              Người thân
            </TabsTrigger>
            <TabsTrigger value="workspace" className="text-xs font-bold">
              Fraud Ops
            </TabsTrigger>
          </TabsList>
          <TabsContent value="borrower" className="flex-1 min-h-0 m-0">
            <iframe
              title="Người đi vay"
              src="/?sandbox=1"
              className="h-full w-full border-0 bg-white"
            />
          </TabsContent>
          <TabsContent value="guardian" className="flex-1 min-h-0 m-0">
            <iframe
              title="Người thân"
              src="/guardian"
              className="h-full w-full border-0 bg-white"
            />
          </TabsContent>
          <TabsContent value="workspace" className="flex-1 min-h-0 m-0">
            <iframe
              title="Fraud Ops"
              src="/workspace"
              className="h-full w-full border-0 bg-slate-950"
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
