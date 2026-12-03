import type { Metadata } from "next";

// PWA người thân: cài từ /guardian phải mở lại /guardian (không phải trang chủ người vay).
// Metadata của layout con ghi đè `manifest` của layout gốc (EC-UX05).
export const metadata: Metadata = {
  manifest: "/guardian.webmanifest",
};

export default function GuardianLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
