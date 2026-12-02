"use client";

import { useEffect, useState } from "react";
import { fetchJourneyBootstrap } from "@/lib/api-client";
import type { JourneyBootstrapResponse, QuickSampleCard } from "@/lib/sse-types";

const FALLBACK_SAMPLES: QuickSampleCard[] = [
  {
    sample_id: "loan_shark_35pct",
    badge_vi: "Bẫy cắt phế 35%",
    tone: "red",
    title_vi: "App vay nhanh cắt phế trước 3,5 triệu",
    subtitle_vi:
      "Vay danh nghĩa 10 triệu, thực nhận 6,5 triệu, phải trả 10,8 triệu sau 14 ngày.",
    highlight_metric_vi: "Lãi thật > 1.700%/năm",
    claimed_lender: "VayNhanh 24/7 Pro",
  },
  {
    sample_id: "fake_fe_credit_qr",
    badge_vi: "Lừa đảo phí mở băng",
    tone: "red",
    title_vi: "Mạo danh FE Credit đòi chuyển 1,5 triệu mở khóa",
    subtitle_vi:
      "Gửi biên lai báo 'sai số tài khoản bị đóng băng' và yêu cầu quét QR cá nhân.",
    highlight_metric_vi: "APR = ∞ · Chặn tuyệt đối",
    claimed_lender: "FE Credit Hỗ Trợ Giải Ngân",
  },
  {
    sample_id: "clean_bank_loan",
    badge_vi: "Hợp đồng minh bạch",
    tone: "green",
    title_vi: "Vay tiêu dùng Vietcombank rõ ràng",
    subtitle_vi:
      "Vay 20 triệu nhận đủ 20 triệu, trả góp 12 tháng, lãi công bố khớp thực tế.",
    highlight_metric_vi: "Lãi ~14%/năm · Đã cấp phép",
    claimed_lender: "Vietcombank",
  },
];

export function useJourneyBootstrap() {
  const [data, setData] = useState<JourneyBootstrapResponse>({
    storage_mode: "local_memory",
    vision_mode: "deterministic_local",
    server_ready: false,
    quick_samples: FALLBACK_SAMPLES,
  });

  useEffect(() => {
    let active = true;
    fetchJourneyBootstrap()
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        // Giữ mẫu fallback nếu máy chủ đang khởi động
      });
    return () => {
      active = false;
    };
  }, []);

  return data;
}
