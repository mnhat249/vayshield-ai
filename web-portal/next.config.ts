import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bật standalone khi đóng gói Docker (web-portal/Dockerfile); giữ mặc định cho `next start` cục bộ.
  output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined,
};

export default nextConfig;
