import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "VayShield AI — Trợ Lý An Toàn Vay Trực Tuyến",
  description:
    "Kiểm tra hợp đồng vay trong 3 giây, phát hiện lừa đảo phí trước & lãi cắt cổ, Khiên bảo vệ 24 giờ và Cấp cứu 60 Phút Vàng.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "VayShield",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-dvh bg-slate-50 font-sans text-slate-950 antialiased selection:bg-emerald-200 selection:text-slate-950">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-slate-950 focus:px-4 focus:py-2 focus:text-base focus:font-semibold focus:text-white"
        >
          Chuyển thẳng tới nội dung chính
        </a>
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
