/**
 * Danh mục lỗi đã ghi trong .claude/plans/phase2-sessions/BUGS.md (T05).
 * Test tái hiện lỗi gọi `test.fail(EXPECT_KNOWN_BUGS, describeBug("B1"))`.
 *
 * - Mặc định: test lỗi được KỲ VỌNG fail (suite xanh, Playwright báo "expected to fail").
 * - `FULLSTACK_STRICT=1`: tắt đánh dấu → thấy thông báo lỗi thật (dùng khi T06 sửa / kiểm hồi quy).
 * - T06 sửa xong lỗi nào: xoá dòng `test.fail(...)` của lỗi đó và mục tương ứng dưới đây.
 */
export const EXPECT_KNOWN_BUGS = process.env.FULLSTACK_STRICT !== "1";

// Session 1 (T06a–e, T07) đã sửa B1–B8, B10–B14 và chốt B9 là thiết kế (không mã → mô phỏng có thông báo).
// Lỗi mới tái hiện được → thêm mục ở đây + `test.fail(EXPECT_KNOWN_BUGS, describeBug("Bn"))` trong spec.
export const KNOWN_BUGS: Record<string, string> = {};

export type BugId = string;

export function describeBug(id: BugId): string {
  return `${id}: ${KNOWN_BUGS[id]} — xem .claude/plans/phase2-sessions/BUGS.md`;
}
