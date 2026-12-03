/**
 * Danh mục lỗi đã ghi trong .claude/plans/phase2-sessions/BUGS.md (T05).
 * Test tái hiện lỗi gọi `test.fail(EXPECT_KNOWN_BUGS, describeBug("B1"))`.
 *
 * - Mặc định: test lỗi được KỲ VỌNG fail (suite xanh, Playwright báo "expected to fail").
 * - `FULLSTACK_STRICT=1`: tắt đánh dấu → thấy thông báo lỗi thật (dùng khi T06 sửa / kiểm hồi quy).
 * - T06 sửa xong lỗi nào: xoá dòng `test.fail(...)` của lỗi đó và mục tương ứng dưới đây.
 */
export const EXPECT_KNOWN_BUGS = process.env.FULLSTACK_STRICT !== "1";

export const KNOWN_BUGS = {
  B1: "UI nhân apr_vn_365 (đã là %/năm) thêm ×100 → lãi hiển thị sai 100 lần",
  B2: "Thẻ kết quả không có biểu đồ xoáy nợ 30-60-90 ngày (File 5 §2.1 Bước 3)",
  B3: "Dải sửa số điền sẵn tổng trả = gốc×1,15 và 30 ngày thay vì số của khoản vay",
  B4: "Tính lại sau mẫu 1 chạm luôn 404 /audits/{id}/recalculate rồi mới rơi sang quick-calculate",
  B5: "Kết quả giọng nói bỏ normalized_terms → thẻ báo '0 đ (đủ gốc)', dải sửa số điền số mặc định",
  B6: "/demo (sandbox) bấm 'Báo khẩn cấp cho người thân' → backend 401, web chỉ xử lý 403 → toast lỗi xác thực",
  B7: "/workspace ở 390px: nút 'Mở ngay 1 chạm…' tràn chữ ra ngoài nút + tràn ngang trang",
  B8: "/triage: số Công an 113 chỉ là chữ, không có nút gọi tel:113",
  B9: "/workspace 'Mở ngay 1 chạm' chỉ dùng dữ liệu giả cục bộ, không gọi backend (không live feed)",
  B10: "Nhãn '[Dữ liệu Mô phỏng Thực tiễn]' bị lặp đôi trong bảng cụm và ngăn Copilot",
  B11: "Sau audit.error, form 3 ô gọi quick-calculate thay vì /audits/{audit_id}/recalculate (contract SSE)",
  B12: "Ops mule-clusters/simo-dossier trả 503 không được khai trong contract",
  B13: "Cả 4 ảnh mẫu sandbox bị gắn cờ PROMPT_INJECTION_SUSPECTED (chữ ẩn) sai",
  B14: "Web giải PoW 18 bit trong ngân sách 800ms không tin cậy (máy nhanh ~50-70%, máy yếu ~0%) → đăng ký không PoW, máy thứ 11/giờ/IP bị 429",
} as const;

export type BugId = keyof typeof KNOWN_BUGS;

export function describeBug(id: BugId): string {
  return `${id}: ${KNOWN_BUGS[id]} — xem .claude/plans/phase2-sessions/BUGS.md`;
}
