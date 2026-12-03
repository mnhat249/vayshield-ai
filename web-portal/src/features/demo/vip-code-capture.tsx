"use client";

import { useEffect } from "react";
import { captureVipCodeFromUrl } from "@/lib/vip-code";

/** Gắn ở root layout: link giám khảo `…?vip=<mã>` ở BẤT KỲ trang nào đều được đọc rồi xoá khỏi URL. */
export function VipCodeCapture() {
  useEffect(() => {
    captureVipCodeFromUrl();
  }, []);
  return null;
}
