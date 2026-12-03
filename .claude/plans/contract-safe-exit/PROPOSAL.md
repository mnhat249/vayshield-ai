# Đề xuất: "Lối thoát an toàn" trên thẻ kết quả Soi hợp đồng (Web + Android)

> Trạng thái: **CHỜ NGƯỜI DUYỆT** — chưa sửa code. Duyệt xong mới tạo task triển khai.

## 1. Căn cứ trong đặc tả
- File 5 §0 (P0 Dead Ends): *mọi thẻ kết quả chỉ có 1 nút hành động tiếp theo phù hợp màu cảnh báo + 1 lối thoát an toàn*.
- File 5 §1.1 nguyên tắc 5 *No Dead Ends & Safe Escape*: luôn có bước tiếp, nút quay lại, cách phục hồi lỗi,
  và quyền **xóa sạch dữ liệu 1 chạm** bất cứ lúc nào.
- `DELETE` "Xóa toàn bộ dữ liệu & hủy liên kết người thân" đã có trong `contracts/openapi.yaml` (EC-DB21).

## 2. Hiện trạng (đo trên code, nhánh `claude/contract-android-parity-6399b5`)
| Màu | Android `actionsFor()` | Web | Thiếu |
| --- | --- | --- | --- |
| ĐỎ | Dừng giao dịch (chính) · Tôi đã lỡ chuyển tiền | tương tự + `onReset` | Android không có "soi hợp đồng khác"/xóa ảnh |
| VÀNG | Bật Khiên 24h (chính) · Sửa lại số liệu | tương tự + `onReset` | Android không có lối ra khỏi kết quả |
| XANH | Bật Khiên 24h (chính) | tương tự + `onReset` | Android **chỉ 1 nút** → vi phạm "1 chính + 1 lối thoát" |

Ngoài ra: người vay hay bị kẻ đòi nợ / người lạ đứng cạnh nhìn màn hình; hiện chưa có cách ẩn nhanh kết quả.

## 3. Đề xuất
1. **Thêm 1 nút phụ cố định cuối mọi thẻ (cả 3 màu, Web + Android): "Soi hợp đồng khác"**
   - Xóa ảnh đã chọn, form 3 ô, `audit_id`, dừng giọng đọc, cuộn về đầu trang. Không gọi mạng.
   - Thẻ ĐỎ giữ "Tôi đã lỡ chuyển tiền" là nút phụ thứ nhất; "Soi hợp đồng khác" thành liên kết chữ nhỏ (vẫn ≥ 48dp)
     để không cạnh tranh với nút chính.
2. **Liên kết chữ "Xóa dữ liệu của tôi" dưới thẻ** → hộp xác nhận 2 bước → gọi `DELETE` EC-DB21 đã có trong hợp đồng.
3. **(Tùy chọn) "Ẩn nhanh"**: nút góc trên thẻ ĐỎ thay ngay nội dung bằng màn hình trung tính; bấm giữ 2 giây để hiện lại.

## 4. Cần người quyết
- [ ] Đồng ý mục 1 (nút "Soi hợp đồng khác") cho cả 3 màu?
- [ ] Mục 2: đặt nút xóa dữ liệu ngay dưới thẻ kết quả, hay chỉ ở tab Cài đặt/Khiên (đỡ bấm nhầm)?
- [ ] Mục 3 "Ẩn nhanh": làm hay bỏ? (chưa có trong đặc tả — là đề xuất mới)
- [ ] Câu chữ cuối cùng cho các nút (đang dùng nháp ở trên).

## 5. Phạm vi khi được duyệt
- Android: `feature/contract-audit/ResultActions.kt` (thêm `ResultActionKind.START_OVER`), `ContractAuditScreen.kt`, test `ResultActionsTest`.
- Web: thẻ kết quả trong `web-portal/src/features/audit/` + test.
- Không đổi `contracts/**`.
