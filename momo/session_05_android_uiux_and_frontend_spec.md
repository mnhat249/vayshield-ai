# SESSION 5 (v4.0 — First-Time Usability & End-to-End User Journeys) — Đánh Giá UI/UX, Luồng Người Mới Từ Đầu Đến Cuối, Sản Phẩm Thật `v0.dev` & Android Material 3

**Dự án:** **VayShield AI**  
**Vai trò đồng chủ trì Session 5 (v4.0):** Principal Product UX Designer • Accessibility Specialist (WCAG 2.2 AAA) • Senior Frontend Engineer • Senior Android Systems Engineer • Fintech Ops Product Lead.  
**Bộ Skill UI/UX áp dụng để thẩm định & hiệu chỉnh:**
1. **`design-brief-generator`** *(repo `.claude/skills/design-brief-generator/`: `design_principles.md` & `accessibility_guidelines.md`)* — Áp dụng nguyên tắc *One Primary Action Per Screen*, *Progressive Disclosure*, *No Dead Ends*, WCAG 2.1/2.2 & Touch Target `>= 48px`.
2. **`vercel-labs/agent-skills` (`web-design-guidelines`)** — Kiểm chuẩn trạng thái focus (`:focus-visible`), cỡ chữ ô nhập `>= 16px` chống iOS auto-zoom, xử lý đủ 4 trạng thái bất đồng bộ (`Empty / Loading / Error / Success`) và URL-as-state.
3. **`anthropics/skills` (`frontend-design`)** — Thiết kế phân cấp thị giác rõ ràng và viết **Microcopy tiếng Việt đời thường có chủ đích** (loại bỏ ngôn ngữ máy móc/kỹ thuật).
4. **Fintech First-Time Onboarding & Cognitive Load Audit (Nielsen's 10 Heuristics + Hick's Law + Fitts's Law)** — Đảm bảo người chưa từng dùng app tài chính (cô Nguyễn Thị Lan, 44 tuổi, công nhân may) mở app lên **biết bấm vào đâu ngay trong 3 giây** mà không cần ai chỉ.

---

## 0. Báo Cáo Thẩm Định UI/UX Bản `v3.0` (UX Audit Findings — Lý Do Phải Nâng Cấp Lên `v4.0`)

Khi soi bản `v3.0` dưới góc nhìn **người dùng mới lần đầu mở ứng dụng**, bộ skill UI/UX phát hiện **6 điểm nghẽn nghiêm trọng (`P0/P1`)** cần sửa dứt điểm trước khi lập trình `web-portal/` và `android-app/`:

| Mức độ | Vấn Đề Phát Hiện Ở Bản `v3.0` | Nguyên Tắc UX Bị Vi Phạm | Giải Pháp Chỉnh Sửa Triệt Để Trong Bản `v4.0` |
| :-: | :--- | :--- | :--- |
| **P0** | **Quá tải nhận thức tại trang chủ `/`**: Nhồi đồng thời Khung tải ảnh + Tiến trình 5 pha SSE + Dải sửa 3 con số + Thẻ kết quả + Biểu đồ Xoáy nợ + Khiên 24h + Ghép đôi Gia đình lên cùng 1 màn hình. | *Hick's Law*, *Progressive Disclosure* (`design_principles.md`: *"Show one primary action per screen"*) | Chia trang `/` thành **Tiến trình 4 bước tiết lộ tăng dần** (`Bước 1 → 2 → 3 → 4`): lúc mới vào CHỈ hiện **1 nút chính khổng lồ** ở trung tâm + 2 lối vào phụ rõ ràng; dải sửa số & biểu đồ chỉ mở ra đúng bước Kết quả! |
| **P0** | **Thiếu hoàn toàn luồng Mở App Lần Đầu (First-Time Onboarding)**: Chưa có màn hình chào mừng 15 giây, chưa biến 3 công tắc đồng thuận Luật 91/2025 (`ConsentToggles`) & mức lương ngày (`daily_wage_vnd`) thành câu hỏi đời thường; trên Android chưa có Wizard cấp quyền từng bước. | *Value-First Sequencing* (Mobile Fintech Onboarding), *Visibility of System Status* | Thêm **Luồng Chào Mừng 2 Chạm (15 giây — có nút "Bỏ qua, dùng ngay")** trên Web và **Onboarding Wizard 3 bước** trên Android (nói lợi ích trước → xin quyền sau, có ảnh minh họa vượt `Restricted Settings`). |
| **P0** | **Thiếu luồng End-to-End dẫn mạch sang bước tiếp theo (Dead Ends)**: Sau khi ra kết quả Đỏ / Vàng / Xanh, người mới không biết làm gì tiếp theo; chưa nối liền mạch từ Soi hợp đồng → Bật Khiên 24h → Nhờ con cái bảo vệ → Cấp cứu 60 Phút Vàng. | *No Dead Ends* & *User Control* (`design_principles.md`) | Thiết kế trọn bộ **4 Hành trình End-to-End từ giây thứ 0 đến đích** (§2): mọi thẻ kết quả chỉ có **1 nút hành động tiếp theo phù hợp nhất với màu cảnh báo** + 1 lối thoát an toàn! |
| **P1** | **Lọt thuật ngữ kỹ thuật lạnh lẽo lên màn hình B2C**: Các từ như `"SSE"`, `"APR_VN_365"`, `"XIRR"`, `"VietQR TLV"`, `"HSM"`, `"Zero-Amount"`, `"Sandbox Mode"` gây hoang mang cho người lao động phổ thông. | *Match Between System & Real World* (Nielsen #2), *Intentional Copywriting* (`frontend-design`) | Ban hành **Từ điển Microcopy Tiếng Việt Đời Thường** (§3.2): 100% nhãn nút, thông báo tiến trình, lỗi và lời đọc trên B2C dùng ngôn ngữ bình dân; thuật ngữ chuyên môn chỉ hiện ở trang B2B `/workspace` & `/developers`. |
| **P1** | **Thiếu đặc tả 4 trạng thái (`Empty / Loading / Error / Success`) & Điều hướng Mobile**: Chưa rõ giao diện khi ảnh quá mờ, rớt 4G, bấm nhầm hủy ghép đôi (`EC-S01`) hoặc xóa dữ liệu (`EC-DB21`); người vay trên điện thoại dễ bấm nhầm sang trang B2B `/workspace`. | *Error Recovery* (`web-design-guidelines`), *Navigation Clarity* | Chuẩn hóa **Thanh Điều Hướng Đáy 3 Tab cho B2C** (`Kiểm tra vay` • `Khiên & Gia đình` • `Cấp cứu 60p`), tách link B2B gọn vào menu phụ; bổ sung **Bảng Ma trận 4 Trạng thái** cho mọi màn hình (§3.3). |
| **P1** | **Chi tiết công thái học ngón cái & WCAG 2.2**: Chưa khóa cứng kích thước nút chính vùng ngón cái (`>= 56px`), cỡ chữ ô nhập `>= 16px` (chống iOS auto-zoom), quy tắc không dùng placeholder làm `<label>`, và giải thích lý do khi nút bị vô hiệu hóa (`aria-describedby`). | *WCAG 2.2 AA/AAA* (`accessibility_guidelines.md`), *Fitts's Law* | Khóa cứng chuẩn **Mobile Ergonomics & A11y Checklist** áp dụng trực tiếp vào cả 5 Prompt `v0.dev` (§4). |

---

## 1. Năm Nguyên Tắc Thiết Kế Khóa Cứng & Quy Tắc "0% Tự Vẽ Tay"

### 1.1. Năm Nguyên Tắc UX Bắt Buộc Cho Mọi Màn Hình (`design_principles.md`)
1. **Một hành động chính trên mỗi màn hình (`One Primary Action Per Screen`)**: Người đang lo lắng vay tiền hoặc đang bị kẻ gian gọi điện chỉ đủ tập trung cho **1 nút to nhất (`height >= 56px`)** nằm ngay vùng ngón cái.
2. **Tiết lộ tăng dần (`Progressive Disclosure`)**: Chỉ hiện đúng thông tin của bước hiện tại. Các phần nâng cao (chi tiết công thức `APR/XIRR`, điều khoản luật nguyên văn, sửa số tay, cấu hình kỹ thuật) nằm gọn trong Shadcn `Accordion` hoặc `Vaul Drawer` — bấm mới mở.
3. **100% Tiếng Việt Đời Thường ở B2C (`Zero Tech Jargon`)**: Không bao giờ bắt cô Lan đọc chữ `"SSE"`, `"APR"`, `"XIRR"`, `"HSM"`, `"JWT"` hay `"TLV"`. Quy đổi mọi con số lãi suất sang **tiền thực mất (VND)** và **số ngày công lao động**.
4. **Đa giác quan không phụ thuộc màu (`Voice + Shape + High Contrast AAA`)**: Mọi cảnh báo đều có đủ **3 kênh song song**: Hình khối icon phân biệt (`OctagonAlert` / `TriangleAlert` / `ShieldCheck`) + Chữ to tương phản `>= 7:1` + Tự đọc bằng giọng nói Tiếng Việt.
5. **Không ngõ cụt & Luôn kiểm soát được (`No Dead Ends & Safe Escape`)**: Mọi màn hình đều có bước tiếp theo rõ ràng, nút quay lại, cách phục hồi khi lỗi mạng/ảnh mờ, và quyền tắt bảo vệ hoặc xóa sạch dữ liệu 1 chạm bất cứ lúc nào.

### 1.2. Kiến Trúc "Sản Phẩm Thật 100% + `Sandbox Mode` Kiểu Stripe" & Quy Tắc "0% Tự Vẽ Tay"

> [!IMPORTANT]
> Toàn bộ hệ thống là **Sản phẩm Thật 100% dùng được ngay ngoài đời thực** (không có màn hình Demo vỏ điện thoại giả). Công tắc **`Chế độ Dùng thử (Sandbox)`** hoạt động giống **Stripe Test Mode**: bình thường nằm gọn trên thanh trên cùng; khi Giám khảo bật lên (hoặc mở link `?sandbox=1&vip=...`), ngăn kéo hướng dẫn **3 bước bấm theo thứ tự** hiện ra để kích hoạt sự kiện thật xuyên qua chính giao diện và Backend thật.

| Nhu Cầu Hiển Thị Trên Sản Phẩm | Thư Viện / Component Có Sẵn Bắt Buộc Dùng (0% Tự Vẽ Tay!) | Lệnh Cài Đặt / Nguồn Chuẩn |
| :--- | :--- | :--- |
| **Khung bố cục, Thẻ cảnh báo, Nút, Tabs, Hộp thoại khóa** | **Shadcn UI + Radix UI Primitives** (`Card`, `Alert`, `AlertDialog`, `Badge`, `Button`, `Tabs`, `Sheet`, `Accordion`, `Progress`, `Skeleton`, `Switch`, `Separator`, `ResizablePanelGroup`) | Sinh trực tiếp từ **`v0.dev`** + `npx shadcn@latest init` |
| **Ngăn kéo Mobile mượt như App gốc (PWA)** | **`Vaul` (Shadcn `Drawer`)** — Vuốt đóng mở, tự đẩy khung nhập lên trên bàn phím ảo | `npx shadcn@latest add drawer` |
| **Kéo thả & Chọn 1–4 ảnh hợp đồng** | **`react-dropzone`** + xem trước bằng Shadcn `AspectRatio` & `ScrollArea` | `npm install react-dropzone` |
| **Ô sửa số tiền tự tách dấu chấm `10.000.000`** | **`react-number-format` (`NumericFormat`)** bọc ngoài Shadcn `Input` (`text-base >= 16px`) | `npm install react-number-format` |
| **Biểu đồ Xoáy nợ 3 chu kỳ & KPI B2B** | **Shadcn Charts (`Recharts`: `BarChart`, `AreaChart`, `ChartContainer`, `ChartTooltip`)** | `npx shadcn@latest add chart` |
| **Đồ thị Tài khoản Mồi `Pre-SIMO Mule Graph` (B2B)** | **`@xyflow/react` (React Flow)** + **`@dagrejs/dagre`** (tự sắp xếp, có `MiniMap`, `Controls`) | `npm install @xyflow/react @dagrejs/dagre` |
| **Bảng Chiến dịch & Bộ lọc chuyên viên Ops** | **Shadcn `DataTable` (`@tanstack/react-table`)** + **`cmdk` (Shadcn `Command`)** | `npx shadcn@latest add table command` |
| **Trang Tài liệu & Bắn thử B2B Webhook API sống** | **`@scalar/api-reference-react`** đọc trực tiếp `/openapi.json` của FastAPI | `npm install @scalar/api-reference-react` |
| **Chuông báo, Toast & Bộ Icon hình học** | **`Sonner` (Shadcn `Sonner`)** + **`lucide-react`** Icons | `npx shadcn@latest add sonner` |
| **Toàn bộ Giao diện App Android Native** | **100% Google Official `androidx.compose.material3`** | `androidx.compose.material3:material3` |

---

## 2. Bốn Luồng Trải Nghiệm Người Dùng Từ Đầu Đến Cuối (End-to-End User Journeys)

### 2.1. Hành Trình 1 — Người Đi Vay Lần Đầu Mở App (Cô Nguyễn Thị Lan, Web `/` & Android)

#### Sơ đồ tổng thể từ giây thứ 0 đến khi được bảo vệ hoàn toàn

```mermaid
flowchart TD
    START(["Người mới lần đầu mở VayShield (/)"]) --> CHECK_NEW{"Lần đầu truy cập?"}
    CHECK_NEW -->|"Có (chưa lưu cấu hình)"| OB1["Bước 0A (5 giây) — Màn Chào Mừng '3 Không'\n• Không đọc hay lưu mã OTP\n• Không giữ tiền của bạn\n• Không báo số tiền vay cho ai\nNút chính: [Bắt đầu miễn phí] · Phụ: [Bỏ qua, soi ngay]"]
    OB1 --> OB2["Bước 0B (10 giây) — Cá nhân hóa & Đồng thuận Luật 91/2025\n• Chọn thu nhập 1 ngày công: [250k] [350k ✓] [500k]\n• 3 công tắc tách biệt (Mặc định: Soi ảnh BẬT, Khiên BẬT, Gia đình TẮT)\n→ Tự đăng ký ẩn danh POST /api/v1/devices/register"]
    CHECK_NEW -->|"Đã thiết lập"| HOME
    OB2 --> HOME

    HOME["Màn Hình Chính Tối Giản (Intent-First Home)\nHeader gọn: Trạng thái Khiên + Nút trợ giúp/Sandbox\n(1) NÚT KHỔNG LỒ CHÍNH: [📸 Kiểm tra ảnh hợp đồng / tin nhắn vay]\n(2) Nút phụ nổi bật: [🎙️ App chặn chụp ảnh? Bấm nói 3 con số]\n(3) Hai thẻ tình huống gọn phía dưới:\n    • [🛡️ Bật Khiên 24h & Nhờ người thân]\n    • [🆘 Đã lỡ chuyển tiền? Cấp cứu 60 Phút Vàng]"]

    HOME -->|"Chạm (1): Tải / Chụp / Dán 1–4 ảnh"| S2_LOAD["Bước 2 — Trợ Lý Đang Đọc (1–3.5 giây)\nThanh tiến trình 5 dấu tick tiếng Việt đời thường:\n1. Làm nét & ẩn thông tin nhạy cảm\n2. Kiểm tra mã QR chuyển tiền\n3. Đọc số tiền & phí ẩn\n4. So sánh lãi thật với luật Việt Nam\n5. Chuẩn bị lời giải thích + giọng đọc"]
    HOME -->|"Chạm (2): Nói hoặc gõ 3 con số"| VOICE_DR["Ngăn kéo Vaul: Đọc Miệng 3 Con Số\n• Bấm giữ Mic nói tự nhiên ('mượn 10 củ thực nhận 8 củ rưỡi...')\n• HOẶC gõ 3 ô số có đọc chữ tiếng Việt bên dưới\n→ POST /api/v1/audits/voice-terms"]

    S2_LOAD --> S2_RES
    VOICE_DR --> S2_RES

    S2_RES["Bước 3 — Thẻ Kết Quả Đèn Giao Thông\n• Đọc tự động bằng giọng Tiếng Việt (+ nút [🔊 Nghe lại])\n• Hiển thị to rõ: Mức độ + Lãi thật + 'Mất X ngày công lao động'\n• Nút gọn: [✏️ AI đọc nhầm số? Sửa lại & tính ngay (<15ms)]\n• Accordion đóng sẵn: [Xem biểu đồ xoáy nợ 30-60-90 ngày & Điều luật]"]

    S2_RES --> BRANCH{"Màu phán quyết?"}
    BRANCH -->|"🔴 ĐỎ (Phí trước / Mạo danh / Lãi >=100% / BNPL)"| ACT_RED["Hành Động Tiếp Theo (ĐỎ)\n• Nút chính: [🛑 DỪNG GIAO DỊCH — Không chuyển 1 đồng nào!]\n• Nếu mạo danh: Nút gọi 1 chạm [📞 Gọi tổng đài thật của FinCo]\n• Nút phụ: [🆘 Tôi đã lỡ chuyển tiền rồi → Mở Cấp cứu /triage]"]
    BRANCH -->|"🟡 VÀNG / AMBER (Chi phí cao / Thiếu trang)"| ACT_YEL["Hành Động Tiếp Theo (VÀNG / THIẾU TRANG)\n• Nếu thiếu trang: Mở sẵn dải sửa 3 ô hoặc nút [📸 Chụp thêm trang kỳ hạn]\n• Nút chính: [🛡️ Nếu vẫn vay, bật Khiên Bảo Vệ 24h ngay]"]
    BRANCH -->|"🟢 XANH (Minh bạch)"| ACT_GRN["Hành Động Tiếp Theo (XANH)\n• Nhắc kiểm tra không mua kèm bảo hiểm tự nguyện (Đ.15 TCTD)\n• Nút chính: [🛡️ Bật Khiên 24h bảo vệ sau khi nhận tiền]"]

    ACT_YEL --> SHIELD_ON
    ACT_GRN --> SHIELD_ON
    HOME -->|"Chạm thẻ Khiên"| SHIELD_ON

    SHIELD_ON["Tab 'Khiên & Gia Đình' (Trạm 3)\n• Nút gạt bật Khiên 24h (POST /api/v1/shield/arm)\n• Thẻ 'Nhờ người thân bảo vệ' (Mặc định TẮT):\n  → Bấm tạo mã 6 ký tự + Mã QR đưa con quét (POST /family/pair-init)\n  → Hiện biểu ngữ cố định ai đang liên kết + nút [Hủy liên kết ngay] (EC-S01)"]

    SHIELD_ON -->|"Khi vừa nhận giải ngân + Đang gọi điện + Mở app ngân hàng"| LOCK15["Màn Hình Khóa Bình Tĩnh 15 Giây (Radix AlertDialog)\n• Tự phát giọng đọc cảnh báo + thanh đếm ngược 15 giây (không tắt được bằng Esc)\n• 3 nút hỏi nhẹ nhàng (không buộc tội) để nạn nhân tự chọn\n• Nếu bị mớm lời / chọn kịch bản lừa đảo → Báo khẩn sang máy con (POST /shield/escalate)\n• Khi con gửi Thẻ Giải Cứu → Bật biểu ngữ XANH to nhất trên cùng + tự đọc to!"]

    ACT_RED -->|"Lỡ chuyển tiền"| TRIAGE["Tab 'Cấp Cứu 60 Phút Vàng' (/triage)\n• 3 bước cực ngắn: Chọn ngân hàng bạn dùng → Chọn giờ chuyển → Bấm xuất hồ sơ\n• Nút Đỏ gọi thẳng Tổng đài khóa thẻ 24/7 của 18 ngân hàng (1 chạm tel:)\n• Nút gọi 113 + Nút [📄 Tải đơn trình báo Công an (PDF)]"]
    HOME -->|"Chạm thẻ Cấp cứu"| TRIAGE
```

#### Quy tắc từng màn hình để người mới 44 tuổi dùng mượt ngay lần đầu:
1. **Không bắt đăng ký tài khoản / mật khẩu / nhập CCCD**: Mở app là dùng được ngay trong 15 giây; khóa thiết bị ECDSA P-256 tự tạo âm thầm trong trình duyệt (`IndexedDB`) hoặc Android Keystore.
2. **Bỏ qua bước Chào mừng bất cứ lúc nào**: Nếu người dùng đang vội (đang đứng trước quầy/đang bị giục chuyển tiền), nút `[Bỏ qua, kiểm tra ngay]` đưa thẳng vào màn hình tải ảnh trong **1 chạm** (dùng mặc định `350.000đ/ngày công`).
3. **Sửa số chỉ bung ra khi cần (`Progressive Disclosure`)**:
   - Nếu AI đọc tự tin cao (`confidence >= 0.85` và đủ trang) → Dải 3 ô `NumericFormat` thu gọn sau 1 nút `[✏️ Thấy số chưa đúng? Bấm sửa]`.
   - Nếu AI báo thiếu trang (`V_AMBER_INCOMPLETE_DOC`) hoặc lỗi mạng → Dải 3 ô **tự động mở sẵn** với hướng dẫn *"Điền 3 con số bên dưới để tính ngay trong 1 giây"*!
4. **Khu vực Cài đặt & Quyền riêng tư (Luật 91/2025)**: Đặt ở biểu tượng bánh răng góc trên phải (mở `Vaul Drawer`):
   - Đổi mức thu nhập ngày công (`daily_wage_vnd`).
   - Xem & tắt/bật 3 công tắc đồng thuận.
   - Xem người thân đang liên kết + nút đỏ `[Hủy liên kết ngay]` (`EC-S01`).
   - Nút `[Xóa toàn bộ dữ liệu của tôi]` (`DELETE /api/v1/devices/me`, `EC-DB21`) có hộp thoại xác nhận 2 bước rõ ràng.

---

### 2.2. Hành Trình 2 — Người Thân Bảo Hộ Mới (Con Trai Trần Minh Khoa, `/guardian` PWA)

```mermaid
flowchart LR
    G0["1. Mở link /guardian\n(hoặc quét QR từ máy Mẹ)"] --> G1["2. Nhập Mã 6 Ký Tự\n(tự điền nếu mở từ QR)\n+ Đọc hộp cam kết Xanh:\n'Bạn KHÔNG thấy số tiền mẹ vay,\nchỉ nhận SOS khi nguy hiểm'"]
    G1 --> G2["3. Bật Kênh Báo Động\n• Bấm [Bật thông báo khẩn]\n• Nếu là iPhone chưa cài PWA:\n  Mở Drawer hướng dẫn 2 bước\n  'Chia sẻ → Thêm vào MH chính' (EC-UX05)\n• Nhập Email/SĐT dự phòng (tùy chọn)\n→ POST /api/v1/family/pair-confirm"]
    G2 --> G3["4. Trạng Thái An Tâm (Mặc Định)\nThẻ xanh dịu:\n'Thiết bị của Mẹ đang được bảo vệ'\n• Đèn chấm xanh 'Đang kết nối trực tiếp'\n• Không hiện số tiền hay lịch sử vay"]
    G3 -->|"Nhận EVENT_EMERGENCY_ALERT\n(Tự gửi CLIENT_ALERT_ACK < 300ms)"| G4["5. MÀN HÌNH SOS ĐỎ KHẨN CẤP\n• Chuông + Rung + Đọc to\n• Ghi rõ dấu hiệu (vd: 'Đang gọi điện\n  ngay sau khi nhận tiền, có dấu hiệu bị ép')\n• 2 NÚT KHỔNG LỒ 64px:\n  [🛡️ GỬI THẺ CHẶN LÊN MÁY MẸ NGAY]\n  [📞 GỌI ĐIỆN CHO MẸ NGAY]"]
    G4 -->|"POST /api/v1/family/send-rescue-card"| G5["6. Xác Nhận Đã Cứu\nHiện dấu tick xanh:\n'Thẻ dừng giao dịch đã hiện\ntrên màn hình máy Mẹ!'"]
```

---

### 2.3. Hành Trình 3 — Chuyên Viên Fraud Ops Mới (Anh Lê Hoàng Nam, `/workspace` & `/developers`)

```mermaid
flowchart LR
    B0["1. Vào /workspace\nĐăng nhập tài khoản Ops\n(hoặc 1-chạm 'Vào nhanh Giám khảo VIP')"] --> B1["2. Màn Hình Tổng Quan\n(Không bao giờ trống — EC-OPS16)\n• 4 Thẻ KPI (tabular-nums)\n• Đồ thị React Flow có sẵn 3 cụm mẫu\n  gắn nhãn [Dữ liệu Mô phỏng Thực tiễn]\n• Đèn 'Live Feed: Đang lắng nghe'"]
    B1 -->|"Có tín hiệu mới từ /\n(SSE ops.threat_signal)"| B2["3. Nút Mới Nảy Lên Live\n• Toast Sonner góc phải báo cụm mới\n• Bảng DataTable tự chèn dòng đầu\n• Không cần tải lại trang (F5)"]
    B2 -->|"Bấm vào 1 cụm / STK mồi"| B3["4. Mở Ngăn AI Copilot (Shadcn Sheet)\n• Xem hồ sơ SIMO tự tổng hợp\n  (GET /api/v1/ops/simo-dossier)\n• Bấm [Sao chép hồ sơ SIMO]\n  hoặc [Duyệt mẫu cảnh báo khách hàng]"]
    B3 -->|"Chuyển tab '/developers'"| B4["5. Bắn Thử B2B Webhook Sống\n• Giao diện Scalar OpenAPI\n• Thử POST /api/v1/b2b/disbursement-shield\n  bật Khiên 24h từ xa cho khách hàng"]
```

---

### 2.4. Hành Trình 4 — Luồng Trải Nghiệm 90 Giây Dành Riêng Cho Ban Giám Khảo (`Sandbox Mode`)

Để Giám khảo lần đầu mở link **không phải đoán cách test** mà vẫn thấy rõ đây là **sản phẩm thật 100%**:
1. **Khi mới mở `/` (không có `?sandbox=1`):** Giao diện 100% là sản phẩm thật sạch sẽ. Trên góc phải thanh đầu trang có 1 công tắc nhỏ gọn: `Dùng thử (Sandbox)`.
2. **Khi gạt `Dùng thử (Sandbox)` (hoặc mở link có sẵn `?sandbox=1&vip=...` trên Tờ A4):**
   - Hiện dải thông báo mỏng màu hổ phách: *"Chế độ Dùng thử Giám khảo — Dữ liệu cô lập an toàn"*.
   - Mở `Shadcn Sheet` bên phải với **3 Bước Kiểm Chứng Đánh Số Rõ Ràng** (mỗi bước có dấu tick xanh sau khi bấm):
     - **Bước 1 — Kiểm tra Trạm 2 (Soi hợp đồng giả mạo):** Bấm `[1-Click nạp ảnh giả mạo Home Credit thu phí trước]` → tự đổ ảnh vào đúng ô Dropzone của `/` và chạy SSE 5 pha thật! *(Hoặc chọn 1 trong 4 bộ mẫu: Phí trước / Tín dụng đen 501% / Bẫy Ví trả sau / Hợp đồng minh bạch)*.
     - **Bước 2 — Kiểm tra Trạm 3 (Sau giải ngân + Cuộc gọi mớm lời):** Bấm `[Giả lập Ngân hàng vừa giải ngân +20tr]` → `[Giả lập kẻ gian đang gọi Zalo & Mở App Ngân hàng]` → gọi thật `POST /api/v1/sandbox/simulate-event` → bật ngay Màn hình Khóa 15 giây trên `/`!
     - **Bước 3 — Kiểm tra Giải cứu Gia đình & Đồ thị B2B:** Bấm công tắc `[Mở chế độ xem song song]` (`ResizablePanelGroup`) để thấy `/`, `/guardian` và `/workspace` phản ứng thời gian thực cạnh nhau!

---

### 2.5. Luồng Cài Đặt Lần Đầu Cho Người Mới Trên Android Native (`Onboarding Wizard 3 Bước`)

Trên Android, rủi ro lớn nhất là người dùng bỏ cuộc ngay khi thấy màn hình xin quyền hệ thống phức tạp (`NotificationListener` / `Restricted Settings` Android 13–15). Vì vậy Android App **BẮT BUỘC** đi theo đúng 3 bước *Value-First*:
1. **Bước 1 — Giải thích bằng hình & Cam kết "3 Không"**: *"VayShield giúp cô/chú soi hợp đồng vay trước khi ký và chặn lừa đảo chuyển tiền sau khi nhận khoản vay — Tuyệt đối không đọc hay lưu mã OTP ngân hàng."* → Nút `[Bắt đầu thiết lập (1 phút)]`.
2. **Bước 2 — Dùng được ngay Trạm 2 (Không cần quyền nhạy cảm!)**: Hướng dẫn 1 chạm *"Chia sẻ ảnh từ Zalo → chọn VayShield"* và ô `Soi Vay Khẩn` trên thanh trạng thái. Người dùng có thể **dùng ngay Trạm 2** kể cả chưa cấp quyền Trạm 3!
3. **Bước 3 — Bật Khiên 24h Tự Động (Tùy chọn, có Hướng dẫn 3 Chạm có mũi tên chỉ dẫn)**:
   - Giải thích rõ: *"Chỉ bật khi cô/chú muốn máy tự nhắc nếu có kẻ gian gọi điện dụ chuyển tiền sau khi vay."*
   - Nếu máy bị Android 13–15 khóa *Restricted Settings* (`S2-EC06`): hiện 3 thẻ ảnh minh họa từng chạm (`Cài đặt ứng dụng → Dấu 3 chấm góc phải → Cho phép cài đặt bị hạn chế`) kèm nút `[Mở thẳng trang Cài đặt]`.

---

## 3. Bản Đồ Điều Hướng, Từ Điển Microcopy Đời Thường & Ma Trận 4 Trạng Thái

### 3.1. Kiến Trúc Điều Hướng Rạch Ròi B2C vs. B2B (Không Gây Rối Người Mới)

- **Trên Mobile B2C (`/` và `/triage`):** Dùng **Thanh Điều Hướng Đáy cố định (`BottomNav`, cao 64px, đúng 3 tab có icon + nhãn rõ ràng)**:
  1. `Kiểm tra vay` (`/`) — Soi ảnh hợp đồng / Đọc miệng 3 số.
  2. `Khiên & Gia đình` (`/?tab=shield`) — Bật Khiên 24h & Tạo mã 6 ký tự mời con cái.
  3. `Cấp cứu 60p` (`/triage`) — Nút đỏ khẩn cấp gọi Tổng đài khóa thẻ & tải đơn Công an.
  *(Không đưa `/workspace` hay `/developers` vào thanh điều hướng đáy của người đi vay! Link sang B2B nằm gọn ở thanh đầu trang trên Desktop hoặc trong mục Menu phụ `"Dành cho Tổ chức Tài chính & Giám khảo"`).*
- **Trên `/guardian` (PWA Người Thân):** Giao diện **1 mục đích duy nhất** (không có bottom nav rườm rà) để con cái mở lên chỉ tập trung vào trạng thái an toàn của bố/mẹ và 2 nút SOS khi khẩn cấp.
- **Trên `/workspace` & `/developers` (B2B SaaS):** Dùng **Sidebar trái chuẩn Enterprise Dark Mode** (Shadcn `Sidebar`) chuyển đổi giữa `Giám sát Trực tuyến`, `Danh sách Chiến dịch`, `Hồ sơ SIMO Copilot` và `Tài liệu API (/developers)`.

### 3.2. Từ Điển Chuyển Ngữ Microcopy B2C (Cấm Thuật Ngữ Kỹ Thuật Lên UI Người Vay)

| Thuật Ngữ Kỹ Thuật (Backend / Dev) | Câu Chữ BẮT BUỘC Dùng Trên Giao Diện B2C (`microcopy.ts`) |
| :--- | :--- |
| `POST /audits/contract-stream` (SSE 5 pha) | **"Trợ lý đang đọc hợp đồng của bạn..."** (`1. Làm rõ ảnh` → `2. Quét mã chuyển tiền` → `3. Đọc số tiền & phí` → `4. Tính lãi thực tế` → `5. Soạn lời khuyên`) |
| `APR_VN_365 = 501%` | **"Lãi thực tế lên tới 501%/năm — Cao gấp 25 lần mức trần luật dân sự (20%/năm)"** |
| `V_RED_ADVANCE_FEE` (`INFINITE_APR`) | **"CẢNH BÁO LỪA ĐẢO: Đòi đóng tiền trước khi nhận vay! Tuyệt đối KHÔNG chuyển 1 đồng nào."** |
| `V_AMBER_INCOMPLETE_DOC` | **"Thiếu thông tin kỳ hạn — Hãy chụp thêm trang ghi số tháng trả hoặc điền 3 ô dưới đây để tính chính xác."** |
| `Voice-to-Cashflow` | **"App chặn chụp ảnh? Bấm nói 3 con số cho trợ lý nghe"** |
| `S4_SHIELD_ARMED_24H` | **"Khiên Bảo Vệ 24 Giờ: ĐANG BẬT"** *(phụ đề: "Đang trông chừng giúp bạn sau khi nhận tiền")* |
| `Zero-Amount Privacy Envelope` | **"Người thân KHÔNG thấy số tiền bạn vay — chỉ nhận báo động khi bạn gặp nguy hiểm."** |
| `C7 Coached Evasion` / `MediaProjection` | **"Có thể ai đó đang nhắc bài hoặc xem màn hình của bạn. Hãy TẮT chia sẻ màn hình và chờ 15 giây cho bình tĩnh."** |
| `Golden Hour Triage (S9)` | **"Cấp cứu 60 Phút Vàng — Gọi khóa thẻ ngân hàng & Xuất đơn trình báo Công an ngay"** |
| `401 / 429 / 503` | **"Kết nối đang bận — Ảnh bạn chọn vẫn còn nguyên, bấm [Thử lại] hoặc tự điền 3 ô số bên dưới."** |

### 3.3. Ma Trận 4 Trạng Thái Chuẩn (`Empty / Loading / Error Recovery / Success` — `web-design-guidelines`)

| Màn Hình / Tính Năng | Trạng Thái Rỗng (`Empty`) | Đang Xử Lý (`Loading`) | Phục Hồi Khi Lỗi (`Error Recovery`) | Thành Công (`Success`) |
| :--- | :--- | :--- | :--- | :--- |
| **Soi Hợp Đồng (`/`)** | Khung dropzone lớn có ví dụ trực quan *"Chụp màn hình hợp đồng hoặc đoạn chat Zalo (tối đa 4 ảnh)"* + nút phụ đọc miệng. | 5 bước tick tiến triển thật theo SSE + ước lượng `< 4 giây`, nút tải bị khóa kèm chữ `"Đang đọc ảnh..."` (`EC-UX11`). | Ảnh mờ (`blur_ok=false`): nhắc chụp lại đủ sáng; Rớt mạng: giữ nguyên ảnh đã chọn + nút `[Thử lại]` + nút mở form 3 ô tính cục bộ (`EC-UX23`). | Thẻ Đèn giao thông + tự đọc Tiếng Việt + nút hành động tiếp theo phù hợp màu. |
| **Sửa Số (`NumericFormat`)** | 3 ô có `<label>` rõ nằm trên ô + dòng đọc số bằng chữ bên dưới (`"Mười triệu đồng"`, `EC-UX26`). | Nút `[Tính lại]` hiển thị spinner nhỏ (`< 15ms`). | Báo lỗi inline ngay dưới ô sai bằng chữ đỏ + icon (`"Số tiền thực nhận phải nhỏ hơn tổng trả"`). | Cập nhật ngay thẻ Đèn giao thông, kèm badge `"Đã tính lại theo số bạn xác nhận"`. |
| **Ghép Đôi Người Thân (`/guardian`)** | Ô nhập 6 ký tự cỡ lớn (`text-2xl tracking-widest uppercase`) + nút quét QR + hộp cam kết riêng tư. | Nút `[Xác nhận bảo vệ]` hiện `"Đang kết nối..."`. | Mã sai: báo rõ `"Còn X/3 lần thử"`; Khóa `423`: hướng dẫn nhờ người vay bấm tạo mã mới. | Chuyển ngay sang màn hình Xanh *"Đang bảo vệ thiết bị của Mẹ"* + trạng thái WebSocket sống. |
| **Cấp Cứu Giờ Vàng (`/triage`)** | 3 câu hỏi cực ngắn có nút chọn nhanh (Ngân hàng, Thời gian vừa chuyển, Kênh lừa đảo). | Skeleton nhẹ `< 120ms`. | BIN ngân hàng chưa có trong danh bạ: hiển thị rõ *"Hãy gọi số tổng đài in mặt sau thẻ ngân hàng của bạn"* (không bịa số). | Hiện đồng hồ đếm ngược 60 Phút Vàng + Nút Đỏ gọi thẳng `tel:` + Nút tải PDF Công an. |
| **Đồ Thị B2B (`/workspace`)** | **Không bao giờ rỗng (`EC-OPS16`)**: Luôn hiển thị sẵn 3 cụm mẫu có nhãn `[Dữ liệu Mô phỏng Thực tiễn]`. | Shadcn `Skeleton` giữ đúng bố cục 4 KPI + khung đồ thị (0 giật layout). | Mất SSE live-feed: hiện badge vàng `"Đang kết nối lại..."` + nút `[Làm mới]`, vẫn xem được dữ liệu đã tải. | Đèn xanh `Live` + tự chèn nút mới lên React Flow khi có vụ lừa đảo mới. |

### 3.4. Cấu Trúc Thư Mục `Next.js 15` (`web-portal/` — Cập Nhật v4.0)

```text
web-portal/
├── components.json                     # Chuẩn Shadcn UI + Tailwind CSS + v0.dev Registry
├── public/
│   ├── sw.js                           # Service Worker xử lý W3C VAPID Web Push
│   ├── manifest.json                   # Cấu hình PWA chuẩn cho Người vay & Người thân
│   └── sandbox-samples/                # 4 ảnh mẫu đã ẩn danh + VietQR thật cho Sandbox Mode
├── src/
│   ├── app/
│   │   ├── layout.tsx                  # Root Layout + Sonner Toaster + SandboxProvider + A11y SkipLink
│   │   ├── page.tsx                    # B2C SẢN PHẨM THẬT: Onboarding 15s + Intent-First Home + Soi vay + Khiên 24h
│   │   ├── triage/page.tsx             # B2C SẢN PHẨM THẬT: Cấp cứu 60 Phút Vàng (18 Hotline NAPAS + PDF Công an)
│   │   ├── guardian/page.tsx           # PWA NGƯỜI THÂN: Ghép đôi 6 ký tự/QR, An tâm & SOS Giải cứu 2 chiều
│   │   ├── workspace/page.tsx          # B2B SAAS: Fintech Fraud Ops (React Flow + DataTable + AI Copilot)
│   │   └── developers/page.tsx         # B2B DOCS: Scalar Interactive OpenAPI Reference
│   ├── components/
│   │   ├── ui/                         # 100% cài từ `npx shadcn@latest add ...` (KHÔNG TỰ VẼ)
│   │   ├── v0-blocks/                  # Khối giao diện chuẩn v0.dev đã nối dữ liệu thật:
│   │   │   ├── onboarding-sheet.tsx          # MỚI v4.0: Chào mừng 15s '3 Không' + Thu nhập ngày + 3 công tắc Luật 91/2025
│   │   │   ├── bottom-nav.tsx                # MỚI v4.0: Thanh điều hướng đáy Mobile 3 tab (Kiểm tra / Khiên / Cấp cứu)
│   │   │   ├── contract-audit-panel.tsx      # Progressive Disclosure: Dropzone -> 5 bước đời thường -> Đèn GT -> Recharts
│   │   │   ├── voice-terms-drawer.tsx        # Vaul Drawer đọc miệng / gõ 3 con số có đọc chữ tiền Việt
│   │   │   ├── family-pairing-drawer.tsx     # MỚI v4.0: Tạo mã 6 ký tự + QR + Biểu ngữ ai đang liên kết + Hủy 1 chạm
│   │   │   ├── shield-interception-modal.tsx # Radix AlertDialog khóa 15s + 3 nút hỏi + Thẻ Giải cứu Xanh 2 chiều
│   │   │   ├── family-guardian-card.tsx      # PWA Người thân (Ghép đôi -> An tâm -> SOS 2 nút 64px)
│   │   │   ├── mule-network-flow.tsx         # `@xyflow/react` + `@dagrejs/dagre` auto-layout (60fps)
│   │   │   └── simo-copilot-sheet.tsx        # Shadcn Sheet hồ sơ SIMO & duyệt bản tin cảnh báo
│   │   └── sandbox/
│   │       └── judge-sandbox-sheet.tsx       # Stripe-style Sandbox Mode có 3 bước đánh số 1->2->3 + Split-View
│   ├── lib/
│   │   ├── api-types.ts                # Sinh tự động từ `contracts/openapi.yaml` (0% viết tay!)
│   │   ├── api-client.ts               # WebCrypto ECDSA P-256 + PoW + X-Sandbox-Session + Guardian Bearer
│   │   ├── microcopy.ts                # MỚI v4.0: Từ điển tiếng Việt đời thường, 0% thuật ngữ kỹ thuật cho B2C
│   │   └── vnd-words.ts                # MỚI v4.0: Đọc số tiền thành chữ tiếng Việt tức thì dưới NumericFormat (EC-UX26)
│   ├── workers/
│   │   ├── image-sanitizer.worker.ts   # Nén ảnh WebP <=1280px, xoay EXIF, chuyển .HEIC iPhone
│   │   └── guardian-ws.worker.ts       # WebSocket giữ nhịp trong Worker chống Chrome đóng băng tab (EC-UX14)
│   ├── hooks/
│   │   ├── useSseContractAudit.ts      # Đọc 5 pha SSE + ping 2.5s + giữ ảnh khi lỗi mạng
│   │   ├── useGuardianWebSocket.ts     # WebSocket 2 chiều + ACK + BroadcastChannel + xin vé mới khi reconnect
│   │   └── useVietnameseVoice.ts       # Web Speech API + Fallback POST /api/v1/tts/synthesize-vi (Edge Neural)
│   └── stores/
│       └── useVayShieldStore.ts        # Zustand tách sạch phiên Live vs Sandbox + trạng thái Onboarding
```

---

## 4. Bộ 5 Prompt `v0.dev` Nâng Cấp Chuẩn UX Người Mới (`v4.0` — Copy-Paste Trực Tiếp)

Toàn bộ 5 Prompt đã được hiệu chỉnh theo **Nguyên tắc 1 CTA chính + Progressive Disclosure + WCAG AAA + Microcopy đời thường**:

1. **`v0.dev` Prompt 1 — Trang Chính Trợ Lý Người Vay (`/` — `Sunlight High-Contrast Light`, Progressive Disclosure)**:
   > *"Build a calm, ultra-clear, mobile-first Vietnamese personal loan safety web app designed for 44-year-old factory workers (WCAG AAA light theme: `slate-950` on white/`slate-50`, base 18px text, >=56px thumb-zone primary CTA buttons, >=16px inputs, explicit labels above inputs, zero technical jargon). Use Next.js App Router, Tailwind CSS, Shadcn UI (`Card`, `Badge`, `Button`, `Alert`, `Progress`, `Accordion`, `Drawer`, `Switch`, `Input`), and `lucide-react`. Structure with strict progressive disclosure: (1) Minimal header with app shield badge, Settings icon button, and a subtle 'Dùng thử' toggle; (2) First-time compact 2-step Welcome Drawer ('3 Không: Không lưu OTP, Không giữ tiền, Không báo số tiền cho ai' + daily wage quick pills 250k/350k/500k + skip button); (3) Clean Intent-First Home showing ONE massive primary dropzone CTA ('Chụp hoặc chọn ảnh hợp đồng / tin nhắn vay'), ONE secondary button ('App chặn chụp ảnh? Bấm nói 3 con số'), and two compact bottom scenario cards ('Bật Khiên 24h & Nhờ người thân' and 'Đã lỡ chuyển tiền? Cấp cứu 60 Phút Vàng'); (4) Progressive step states replacing the dropzone smoothly: Plain-Vietnamese 5-tick scanning progress → Traffic-Light Verdict Card with geometric icon (`OctagonAlert`/`TriangleAlert`/`ShieldCheck`), audio replay button, lost workdays highlight, ONE color-matched Next-Best-Action CTA, and collapsible `Accordion` for editable 3-number verification strip + Shadcn Recharts 30/60/90-day rollover `BarChart` + legal citations; (5) Fixed 64px 3-tab mobile bottom bar (`Kiểm tra vay`, `Khiên & Gia đình`, `Cấp cứu 60p`)."*
2. **`v0.dev` Prompt 2 — Hộp Thoại Khóa Bình Tĩnh 15 Giây & Giải Cứu 2 Chiều (`shield-interception-modal.tsx`)**:
   > *"Create a high-urgency, easy-to-read scam calm-down modal using Shadcn `AlertDialog`, `Progress`, `Badge`, `Button`, and `Alert` (no Escape dismiss while timer > 0, no custom CSS animations, respects `prefers-reduced-motion`). Top conditional high-visibility green `Alert` banner for incoming Family Rescue Card ('Tin nhắn khẩn từ Con trai: Mẹ ơi dừng chuyển tiền ngay!'). Header shows a clear red destructive badge with geometric icon ('Phát hiện đang có cuộc gọi ngay sau khi nhận tiền') and a large 'Nghe lại giọng cảnh báo' button. Middle section shows a linear 15-second calm-down `Progress` bar with large remaining-seconds counter, followed by 3 full-width >=56px touch-friendly plain-Vietnamese selection buttons (non-confrontational purpose elicitation) and a clear button to notify family immediately."*
3. **`v0.dev` Prompt 3 — Ứng Dụng PWA Người Thân Bảo Hộ (`/guardian`)**:
   > *"Build a super-simple, single-purpose mobile-first Family Guardian PWA screen using Shadcn UI (`Card`, `Badge`, `Button`, `Alert`, `Input`, `Drawer`) and `lucide-react` (no cluttered bottom navigation). Include 3 clear progressive states: (1) Pairing state with large 6-character code input (`text-2xl tracking-widest uppercase`, explicit `<label>`), prominent green privacy promise card ('Bạn KHÔNG thấy số tiền mẹ vay — chỉ nhận báo động khi nguy hiểm'), optional Email/SMS fallback input, and iOS Add-to-Home-Screen 2-step `Drawer` guide; (2) Calm Active state showing 'Thiết bị của Mẹ đang được bảo vệ' with live green connection indicator; (3) Emergency Red SOS state with two massive 64px-height thumb-zone buttons: 'Gửi Thẻ Dừng Giao Dịch Lên Máy Mẹ Ngay' and 'Gọi Điện Cho Mẹ Ngay', transitioning to a clear green confirmation receipt when delivered."*
4. **`v0.dev` Prompt 4 — Bàn Làm Việc B2B Fintech Fraud & Trust Ops (`/workspace` — `Tactical Dark`)**:
   > *"Build an enterprise dark-mode Fintech Fraud Operations Workspace using Next.js, Shadcn UI (`Sidebar`, `Card`, `Tabs`, `Table`, `Badge`, `Button`, `Sheet`, `Skeleton`), Shadcn `ChartContainer` (`AreaChart`), and a dedicated container slot for `@xyflow/react` network graph. Top row: 4 KPI cards with `tabular-nums` monospace metrics (Active 24h Shields, Blocked APP Fraud VND, Estimated NPL Saved, Pre-SIMO Mule Accounts) and a live SSE connection badge. Main split layout: Left side interactive Mule Account Network container (pre-seeded with 3 labeled simulated clusters, never blank) + Campaign Clusters `DataTable`; Right side collapsible Shadcn `Sheet` for 'AI Fraud Copilot' displaying auto-generated SIMO regulatory dossier and one-click customer advisory approval."*
5. **`v0.dev` Prompt 5 — Ngăn Kéo `Sandbox Mode` 3 Bước Có Hướng Dẫn Cho Giám Khảo (`judge-sandbox-sheet.tsx`)**:
   > *"Create a sleek, non-intrusive Stripe-style 'Sandbox Mode' top amber strip and slide-over `Sheet` using Shadcn UI (`Switch`, `Badge`, `Sheet`, `Button`, `Separator`, `Select`, `ResizablePanelGroup`). Organize the Sheet into 3 numbered guided steps with completion checkmarks so a first-time judge can experience the entire real system in 90 seconds: Step 1 (1-click load 1 of 4 anonymized scam/legit contract samples directly into the live scanner), Step 2 (trigger real backend external events: '+20tr Disbursement', 'Incoming Scam Call', 'Open Bank App'), Step 3 (toggle optional side-by-side `ResizablePanelGroup` to watch Borrower, Guardian, and Fraud Ops react live simultaneously)."*

---

## 5. Kiến Trúc Ứng Dụng Android Native (`Kotlin + Jetpack Compose Material 3`, API 26 → 35)

*(Trên Android Native, toàn bộ giao diện sử dụng 100% thư viện chính thức `androidx.compose.material3` của Google — không tự vẽ Canvas thủ công — và áp dụng đúng Onboarding Wizard 3 bước ở §2.5).*

### 5.1. Cấu Trúc Đa Module Clean Architecture

```mermaid
flowchart TD
    APP[":app (MainActivity, OnboardingWizard, InterceptionActivity, DI Hilt, Material 3 Theme)"]
    F1[":feature:apk-guard (Trạm 1 Scanner & 3-Step Restricted-Settings Wizard - ModalBottomSheet)"]
    F2[":feature:contract-audit (Trạm 2 ShareTarget, Voice-to-Cashflow & Traffic-Light Cards)"]
    F3[":feature:disbursement-shield (Trạm 3 24h FGS, AlertDialog 15s, LinearProgressIndicator)"]
    C_HSM[":core:hsm-engine (Pure Kotlin Multi-Fiber Bayesian HSM, Cash-Flow Recalculator, Ed25519)"]
    C_SEC[":core:zero-otp-gate (RAM Scrubber, Disbursement Scorer, VietQR TLV Parser)"]
    D_STORE[":data:vault-network (SQLCipher Room, Keystore TEE, OkHttp SSE, WorkManager Outbox)"]

    APP --> F1
    APP --> F2
    APP --> F3
    F1 --> C_HSM
    F2 --> C_HSM
    F2 --> C_SEC
    F3 --> C_HSM
    F3 --> C_SEC
    F1 --> D_STORE
    F2 --> D_STORE
    F3 --> D_STORE
    D_STORE --> C_HSM
```

### 5.2. Đặc Tả Chính Xác `AndroidManifest.xml` Chuẩn Bảo Mật Android 14 / 15 (API 34–35)

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" /> <!-- Chỉ xin khi bấm nút Đọc miệng -->
    <uses-permission android:name="android.permission.QUERY_ALL_PACKAGES" />
    <uses-permission android:name="android.permission.PACKAGE_USAGE_STATS" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />
    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />

    <application
        android:name=".VayShieldApp"
        android:allowBackup="false"
        android:fullBackupContent="false"
        android:dataExtractionRules="@xml/zero_cloud_backup_rules">

        <!-- Trạm 1: Lắng nghe cài đặt ứng dụng mới -->
        <receiver android:name=".apkguard.PackageInstallReceiver" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.PACKAGE_ADDED" />
                <data android:scheme="package" />
            </intent-filter>
        </receiver>

        <!-- Trạm 2: Nhận trực tiếp 1-4 ảnh chia sẻ từ Zalo / Messenger / Thư viện ảnh -->
        <activity android:name=".contract.ContractShareAuditActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <action android:name="android.intent.action.SEND_MULTIPLE" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
            </intent-filter>
        </activity>

        <!-- Trạm 3A: Bộ lọc thông báo biến động giải ngân Zero-OTP -->
        <service
            android:name=".shield.ZeroOtpNotificationGateService"
            android:exported="true"
            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE">
            <intent-filter>
                <action android:name="android.service.notification.NotificationListenerService" />
            </intent-filter>
        </service>

        <!-- Trạm 3B: Dịch vụ Khiên 24h (Chỉ chạy khi S4_SHIELD_ARMED_24H kích hoạt) -->
        <service
            android:name=".shield.DisbursementShieldForegroundService"
            android:exported="false"
            android:foregroundServiceType="specialUse">
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="time_bounded_24h_post_loan_disbursement_anti_scam_shield" />
        </service>

        <!-- Trạm 3C: Màn hình Chắn Độc Lập Khóa Bình Tĩnh 15 Giây (Bật cứng FLAG_SECURE trong onCreate) -->
        <activity
            android:name=".shield.InterceptionActivity"
            android:exported="false"
            android:launchMode="singleTop"
            android:excludeFromRecents="true"
            android:showOnLockScreen="true"
            android:turnScreenOn="true" />

        <!-- Phục hồi Khiên 24h sau khi sập nguồn khởi động lại hoặc cập nhật phiên bản mới -->
        <receiver android:name=".shield.BootAndUpdateRecoveryReceiver" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>

        <!-- Ô Cài Đặt Nhanh 1 Chạm trên Thanh Trạng Thái ("Soi Vay Khẩn") -->
        <service
            android:name=".quicktile.VayShieldQuickTileService"
            android:exported="true"
            android:icon="@drawable/ic_shield_tile"
            android:label="Soi Vay Khẩn"
            android:permission="android.permission.BIND_QUICK_SETTINGS_TILE">
            <intent-filter>
                <action android:name="android.service.quicksettings.action.QS_TILE" />
            </intent-filter>
        </service>
    </application>
</manifest>
```

### 5.3. Cơ Chế Thăm Dò Thích Nghi Tiết Kiệm Pin `< 1.2% / 24h` & Ba Chốt Chặn Cửa Sổ

| Trạng Thái Màn Hình (`PowerManager`) | Trạng Thái Đàm Thoại (`AudioManager.OnModeChangedListener`) | Chu Kỳ Quét `UsageStatsManager` | Mức Tiêu Thụ CPU / Pin |
| :--- | :--- | :---: | :--- |
| **Màn hình TẮT (`ACTION_SCREEN_OFF`)** | Bất kỳ | **`0 Hz` (Dừng hoàn toàn Ticker)** | **`0.00% CPU`** |
| **Màn hình BẬT (`ACTION_SCREEN_ON`)** | Không có cuộc gọi (`MODE_NORMAL`) | **`1.200 ms / lần`** | Rất thấp (`< 0.4% / 24h`) |
| **Màn hình BẬT** | Đang đàm thoại hoặc vừa cúp máy <= 180s (`IN_CALL` / `IN_COMM`) | **`300 ms / lần` (Phản xạ Đỏ)** | Tức thời (`Độ trễ chặn < 350ms`) |

1. **Làm Mù Chia Sẻ Màn Hình Kẻ Gian (`FLAG_SECURE`)**: Bật `window.setFlags(FLAG_SECURE, FLAG_SECURE)` trên `InterceptionActivity` để phía kẻ gian đang xem Zalo Screen Share / AnyDesk chỉ thấy màn hình đen tuyền.
2. **Khóa Vuốt Cạnh Thoát Quán Tính (`BackHandler`)**: Chặn vuốt cạnh trái Android 14/15 trong suốt 15 giây đếm ngược của Material 3 `LinearProgressIndicator`.
3. **Đếm Ngược Theo Đồng Hồ Đơn Điệu (`SystemClock.elapsedRealtime()`)**: Miễn nhiễm hoàn toàn với lỗi tắt hiệu ứng chuyển động khi bật Tiết kiệm Pin.

---

## 6. Danh Mục 26 Edge Cases Chuyên Sâu Của Android OS, iOS PWA, Component UI & Trình Duyệt (`EC-UX01` → `EC-UX26`)

| Mã | Phân Nhóm Thiết Bị / UX | Tình Huống Biên Thực Tế (Mobile OS, Component & Browser Edge Case) | Cơ Chế Hóa Giải Bằng Thư Viện Chuẩn Có Sẵn |
| :--- | :--- | :--- | :--- |
| **`EC-UX01`** | **Android Font Scale** | **Người lao động lớn tuổi chỉnh cỡ chữ hệ thống Android lên `200%` (`fontScale = 2.0f`)** làm vỡ khung thẻ cảnh báo. | Giới hạn trần `Density(fontScale = current.coerceAtMost(1.35f))` cho bảng số liệu, dùng Material 3 `Scaffold(bottomBar = ...)` ghim nút hành động cố định ở đáy! |
| **`EC-UX02`** | **Android 14/15 Back** | **Thao tác vuốt cạnh màn hình (`Predictive Back Gesture`) theo phản xạ giật mình** làm đóng mất màn hình Khóa bình tĩnh 15 giây! | Dùng `BackHandler(enabled = cooldownSec > 0)` có sẵn của `androidx.activity.compose`; trên Web dùng Radix `AlertDialog` chặn `onEscapeKeyDown`! |
| **`EC-UX03`** | **Battery Saver Animation** | **Chế độ Siêu Tiết Kiệm Pin tắt toàn bộ hiệu ứng chuyển động (`ANIMATOR_DURATION_SCALE = 0f`)** làm nhảy vọt thanh tiến trình! | Truyền trực tiếp biến `progress = { remainingMs / 15000f }` tính từ `SystemClock.elapsedRealtime()` vào Material 3 `LinearProgressIndicator` và Shadcn `Progress`! |
| **`EC-UX04`** | **Zalo / FB WebView** | **Người dùng bấm mở link sản phẩm trực tiếp từ khung chat Zalo / Messenger (`In-App WebView`)** bị chặn `Web Push` hoặc Mic! | Phát hiện `User-Agent` (`Zalo`, `FBAN`): bật Shadcn `Alert` có nút mở bung sang Chrome/Safari 1 chạm, đồng thời tự động chạy Fallback WebSocket + Server TTS ngay trong WebView! |
| **`EC-UX05`** | **iOS Safari Web Push** | **Trên iPhone (iOS 16.4–18+), Apple chặn `Notification.requestPermission()` nếu chưa thêm PWA vào Màn hình chính**! | Kiểm tra `isIos && !window.navigator.standalone`: bật `Vaul Drawer` hướng dẫn 2 bước *"Chia sẻ → Thêm vào MH chính"* kèm ô đăng ký SMS/Email dự phòng! |
| **`EC-UX06`** | **iPhone `.HEIC` Upload** | **Giám khảo kéo thả ảnh chụp từ iPhone (`.HEIC` / `.HEIF`) vào trình duyệt Chrome trên Windows** không hiển thị được! | Dùng gói có sẵn `heic2any` (Dynamic Import trong Worker) tự động chuyển về `WebP` trước khi đưa vào `react-dropzone` preview! |
| **`EC-UX07`** | **Mù Màu Đỏ - Xanh** | **Người dùng mù màu Đỏ - Lục (`Deuteranopia`, ~8% nam giới)** khó phân biệt màu thẻ cảnh báo. | Dùng bộ icon phân biệt hình học có sẵn của **`lucide-react`** (`OctagonAlert` cho Đỏ, `TriangleAlert` cho Cam, `ShieldCheck` cho Xanh) kèm nhãn chữ tường minh trên Shadcn `Badge`! |
| **`EC-UX08`** | **Màn Hình Khóa & Cuộc Gọi** | **Điện thoại tắt tối màn hình khi áp lên tai nghe điện thoại**, hạ máy xuống mở ngay App Ngân hàng. | `InterceptionActivity` bật cờ chuẩn Android `setShowWhenLocked(true)` + `setTurnScreenOn(true)`. |
| **`EC-UX09`** | **Notification Listener Chết** | **Oppo/Vivo ngắt kết nối ngầm `NotificationListenerService` sau khi dọn RAM cực đoan**. | Gọi hàm chuẩn HĐH `NotificationListenerService.requestRebind(ComponentName)` ngay trong `onListenerDisconnected()`. |
| **`EC-UX10`** | **Bàn Phím Che Khuất** | **Bàn phím số bật lên che khuất nút `[Tính lại ngay]` khi sửa số tiền trên điện thoại nhỏ**. | Trên Android dùng `Modifier.imePadding()`; trên Web dùng **`Vaul Drawer`** có cơ chế tự đẩy khung nhập lên trên bàn phím ảo iOS/Android sẵn có! |
| **`EC-UX11`** | **Tay Ướt / Chạm Đôi** | **Công nhân bấm đúp liên tục 3 lần vào nút Quét Hợp Đồng hoặc Báo Người Thân** gây gửi trùng request. | Gắn trạng thái `disabled={isPending}` có sẵn của Shadcn `Button` kèm icon xoay `Loader2` (`animate-spin`) của `lucide-react` ngay mili-giây bấm đầu tiên + `aria-describedby` giải thích. |
| **`EC-UX12`** | **Xoay Ngang Màn Hình** | **Xoay ngang điện thoại (`Portrait -> Landscape`) lúc đang chạy SSE làm Activity khởi tạo lại từ đầu**. | Giữ luồng SSE và trạng thái trong `HiltViewModel` (`viewModelScope`) sống xuyên qua Configuration Change; khóa `portrait` cho `InterceptionActivity`. |
| **`EC-UX13`** | **EXIF Xoay Ngược Ảnh** | **Ảnh chụp camera điện thoại chứa cờ `EXIF Orientation = 6`** bị nằm ngang sau khi nén. | Gọi API chuẩn trình duyệt `createImageBitmap(file, { imageOrientation: 'from-image' })` xoay chuẩn chiều đứng tự động trước khi xuất `WebP`. |
| **`EC-UX14`** | **Tab Trình Duyệt Ngủ Đông** | **Tab `/guardian` hoặc `/workspace` bị ẩn dưới tab khác quá 5 phút bị Chrome đóng băng bộ đếm JS**. | Chạy kết nối WebSocket giữ nhịp trong `Web Worker` (`guardian-ws.worker.ts`) và lắng nghe `visibilitychange` đồng bộ lại ngay khi người dùng mở lại tab. |
| **`EC-UX15`** | **Chính Sách Chặn Auto-Play** | **Trình duyệt chặn `audio.play()` tự động nếu trang chưa có tương tác chuột**. | Mở khóa sẵn `HTMLAudioElement` ngay ở thao tác chọn file / gạt nút đầu tiên của người dùng và hiện nút `[🔊 Nghe lại]` nổi bật trên thẻ kết quả / `Sonner`. |
| **`EC-UX16`** | **Trình Đọc Màn Hình TalkBack** | **Người khiếm thị bật `TalkBack` / Screen Reader bị hai giọng đọc đè lên nhau**. | Dùng **Radix UI / Shadcn UI & Material 3 chuẩn** (`role="alertdialog"`, `aria-live="assertive"`); tự tắt TTS riêng nếu phát hiện `TouchExploration` đang bật! |
| **`EC-UX17`** | **Android 14 Partial Photo** | **Người dùng chọn *"Chỉ cho phép truy cập một số ảnh đã chọn"* trên Android 14/15**. | Dùng component có sẵn **`ActivityResultContracts.PickMultipleVisualMedia(4)`** của Google Jetpack không cần xin quyền kho ảnh nhạy cảm! |
| **`EC-UX18`** | **Dán Ảnh Từ Clipboard** | **Người dùng trên Web bấm `Ctrl+V / Cmd+V` dán thẳng ảnh chụp màn hình hợp đồng vào trang chủ `/`**. | Gắn listener `onPaste` toàn trang đẩy thẳng `File` từ Clipboard vào hook của `react-dropzone` không cần lưu file trung gian! |
| **`EC-UX19`** | **Chia Đôi Màn Hình Linh Hoạt** | **Giám khảo muốn xem song song giao diện Người vay và Bàn làm việc Fintech Ops trên màn hình Laptop 13 inch**. | Sử dụng component có sẵn **Shadcn `ResizablePanelGroup` (`react-resizable-panels`)** cho phép kéo chia tỷ lệ mượt mà hoặc gập gọn thành `Tabs` trên màn hình hẹp! |
| **`EC-UX20`** | **Quyền `FullScreenIntent` API 34** | **Android 14+ tắt mặc định `USE_FULL_SCREEN_INTENT` cho ứng dụng cài mới**. | Kiểm tra `canUseFullScreenIntent()`, hướng dẫn bật trong Onboarding Wizard Bước 3, và luôn chạy song song `Heads-Up Notification + TTS` không phụ thuộc quyền này. |
| **`EC-UX21`** | **Gói Cài Đặt Split APKs** | **Ứng dụng vay tải từ Store dưới dạng `App Bundle / Split APKs` nhiều tệp**. | Dùng `PackageManager.getPackageInfo` ở mức gói hợp nhất để đọc đầy đủ quyền và chữ ký SHA-256. |
| **`EC-UX22`** | **Xung Đột Mic Khi Đang Gọi** | **Khi đang trong cuộc gọi (`MODE_IN_CALL`), hệ điều hành giữ độc quyền phần cứng Mic làm STT không thu được tiếng**. | Tự động vô hiệu hóa nút Mic (kèm giải thích rõ) khi phát hiện `AudioMode != MODE_NORMAL` và làm nổi bật 3 nút chọn lớn `>= 56px` để chạm trả lời ngay! |
| **`EC-UX23`** | **Mạng Yếu Khi Upload Ảnh** | **Đứt mạng 4G giữa chừng khi đang gửi 3 ảnh hợp đồng**. | Giữ nguyên mảng file đã chọn trong state của `react-dropzone` kèm nút `[Thử lại]` trên `Sonner` toast; quá 5 giây đề xuất tự điền 3 ô số hoặc OCR cục bộ `MLKit`! |
| **`EC-UX24`** | **Đồ Thị B2B Nhiều Nút** | **Đồ thị tài khoản mồi B2B có hàng trăm nút nếu tự vẽ sẽ lag trình duyệt**. | Dùng **`@xyflow/react` (React Flow)** bật `onlyRenderVisibleElements={true}` + gom nhóm theo `dagre` layout đảm bảo mượt `60fps`! |
| **`EC-UX25`** | **Chống Lộ Ảnh Đa Nhiệm** | **Ảnh hợp đồng vay hiện công khai khi mở trình chuyển đổi ứng dụng (`App Switcher`)**. | Cờ `FLAG_SECURE` và `excludeFromRecents="true"` tự động che trắng màn hình thu nhỏ trong danh sách đa nhiệm Android. |
| **`EC-UX26`** | **Gõ Nhầm Số `0` Tiền Tệ** | **Người dùng sửa số tiền vay `10.000.000` dễ gõ thừa/thiếu số `0`**. | Component có sẵn **`NumericFormat` (`react-number-format`)** tự động điền dấu chấm phân tách hàng nghìn ngay khi gõ kèm dòng chữ phụ đọc số bằng tiếng Việt (*"Mười triệu đồng"*) bên dưới! |
