# Quy tắc dự án DesertVilla

Tài liệu này quy định các nguyên tắc **bắt buộc** cho toàn bộ mã nguồn, giao diện và báo cáo của dự án DesertVilla. Mọi tính năng mới hoặc chỉnh sửa đều phải tuân thủ nghiêm ngặt các quy tắc dưới đây.

## 1. Ngôn ngữ giao diện (100% Tiếng Việt chuyên ngành khách sạn)

- Toàn bộ văn bản hiển thị cho người dùng (nhãn, tiêu đề, nút bấm, placeholder, tooltip, thông báo lỗi/thành công, hộp thoại xác nhận, trạng thái, bộ lọc, báo cáo, file xuất) phải sử dụng **100% Tiếng Việt** chuẩn chuyên ngành khách sạn / lưu trú.
- Không để sót các từ tiếng Anh mặc định trên giao diện (ví dụ: không dùng *Check-in*, *Check-out*, *Dashboard*, *Booking*, *Submit*, *Cancel*, *Save*, *Loading...*, *No data*).
- Thuật ngữ chuẩn ưu tiên sử dụng:
  - *Check-in / Check-out*: Nhận phòng / Trả phòng
  - *Booking / Reservation*: Đặt phòng
  - *Dashboard*: Tổng quan
  - *Front Desk*: Lễ tân
  - *Housekeeping*: Buồng phòng
  - *Room Rack / Room Map*: Sơ đồ phòng
  - *Occupied / Vacant / Dirty / Clean / Maintenance*: Đang ở / Phòng trống / Chưa dọn / Sẵn sàng / Bảo trì
  - *Deposit*: Tiền cọc
  - *Surcharge / Extra charge*: Phụ thu
  - *Occupancy rate*: Công suất phòng
  - *Guest / Folio*: Khách lưu trú / Hồ sơ thanh toán (Hóa đơn phòng)
- Tên biến, hàm, bảng cơ sở dữ liệu, API route và comment kỹ thuật có thể dùng tiếng Anh theo chuẩn lập trình để đảm bảo dễ bảo trì.

## 2. Định dạng ngày tháng & múi giờ

- Toàn bộ ngày tháng hiển thị trên UI, bảng biểu, biểu mẫu, thông báo và báo cáo (kể cả bản in / PDF / Excel) bắt buộc theo định dạng: **`dd/mm/yyyy`** (ví dụ: `25/12/2026`).
- Khi cần hiển thị kèm giờ: **`dd/mm/yyyy HH:mm`** (hệ 24 giờ, ví dụ: `14:00 25/12/2026` hoặc `25/12/2026 14:00` thống nhất qua hàm tiện ích).
- Múi giờ chuẩn bắt buộc: **`Asia/Ho_Chi_Minh`** (`UTC+7`).
- Lưu trữ trong cơ sở dữ liệu ở dạng UTC (`DateTime` / `timestamptz`). Chỉ chuyển đổi sang `Asia/Ho_Chi_Minh` khi tính ranh giới ngày nghiệp vụ (ví dụ: báo cáo doanh thu theo ngày, khách đến/đi trong ngày) và khi hiển thị ra giao diện.
- Tập trung logic định dạng vào hàm helper dùng chung (ví dụ `formatDate`, `formatDateTime` trong `src/lib/format.ts`), không format thủ công rải rác trong component.

## 3. Định dạng tiền tệ

- Đơn vị tiền tệ duy nhất: **VNĐ**.
- Định dạng hiển thị chuẩn: **`650.000 ₫`** (dấu chấm `.` ngăn cách hàng nghìn, không hiển thị phần thập phân, có một khoảng trắng trước ký hiệu `₫`, theo locale `vi-VN`).
- Lưu trữ giá trị tiền tệ dưới dạng số nguyên (không lẻ) trong Prisma/PostgreSQL (`Int` hoặc `BigInt` tùy quy mô) hoặc `Decimal` với scale 0.
- Tập trung logic định dạng vào hàm helper dùng chung (ví dụ `formatCurrency` trong `src/lib/format.ts`).

## 4. Tech stack bắt buộc

- **Framework**: Next.js (App Router). Không sử dụng Pages Router.
- **Ngôn ngữ**: TypeScript (bật `strict`, hạn chế tối đa dùng `any`).
- **Styling**: Tailwind CSS.
- **UI Components**: Shadcn/ui (ưu tiên tái sử dụng và tùy biến từ bộ component chuẩn của dự án).
- **ORM & Database**: Prisma ORM kết nối PostgreSQL trên **Supabase**.
  - Tuân thủ cấu hình kết nối Supabase khi dùng connection pooler (phân biệt `DATABASE_URL` cho runtime và `DIRECT_URL` cho Prisma migration).
  - Kiểm tra dữ liệu đầu vào (validation) ở server/API/Server Actions trước khi ghi xuống database; trả thông báo lỗi tiếng Việt thân thiện cho người dùng.

## 5. Thiết kế Responsive & trải nghiệm người dùng

- **Ưu tiên thao tác nhanh cho lễ tân trên máy tính (Desktop)**:
  - Bố cục rõ ràng, mật độ thông tin hợp lý cho các màn hình vận hành chính (sơ đồ phòng, lịch đặt phòng, nhận/trả phòng, thu tiền, xuất hóa đơn).
  - Giảm số bước click cho các tác vụ lặp lại thường xuyên; hỗ trợ nhập liệu và tìm kiếm nhanh.
- **Ưu tiên xem báo cáo trên điện thoại (Mobile)**:
  - Các màn hình tổng quan, doanh thu, công suất phòng và danh sách khách đến/đi trong ngày phải dễ đọc bằng một tay trên màn hình nhỏ.
  - Tự động thích ứng bố cục: hiển thị dạng thẻ (card) hoặc bảng cuộn ngang gọn gàng trên mobile; tránh tràn ngang toàn trang (`overflow-x`).
  - Đảm bảo vùng chạm (touch target) đủ lớn cho nút bấm và bộ lọc trên thiết bị di động.
