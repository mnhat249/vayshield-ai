import type { Metadata, Viewport } from "next";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource-variable/jetbrains-mono";
import { Toaster } from "@/components/ui/sonner";
import { VipCodeCapture } from "@/features/demo/vip-code-capture";
import "./globals.css";

export const metadata: Metadata = {
  title: "VayShield AI — Trợ lý an toàn vay trực tuyến",
  description:
    "Kiểm tra hợp đồng vay trước khi ký trong 10 giây, phát hiện lừa đảo phí trước & lãi cắt cổ, Khiên bảo vệ 24 giờ và cấp cứu 60 phút.",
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
  themeColor: "#0B4F4A",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased selection:bg-primary/15 selection:text-primary">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          Chuyển thẳng tới nội dung chính
        </a>
        <VipCodeCapture />
        {children}
        <Toaster
          position="top-center"
          richColors
          closeButton
          toastOptions={{
            className: "font-sans border border-border shadow-md",
          }}
        />
      </body>
    </html>
  );
}
