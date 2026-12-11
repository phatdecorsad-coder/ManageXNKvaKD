# Đăng ký lịch làm việc theo tuần

Vào **Quản lý văn phòng → Lịch làm việc**. Mỗi phân hệ văn phòng có địa chỉ riêng, ví dụ `/?office=schedule`. Nút quay lại trong trang và lịch sử trình duyệt đều đưa người dùng về đúng màn hình.

## Phân quyền

| Thao tác | Admin | Quản lý | Nhân viên |
| --- | --- | --- | --- |
| Xem ca | Mọi phòng ban | Phòng ban phụ trách | Ca của mình và số lượng tổng hợp |
| Thêm, sửa ca | Mọi phòng ban | Phòng ban phụ trách khi lịch mở | Ca của mình khi lịch mở và chưa bắt đầu |
| Hủy ca đã chốt | Có | Phòng ban phụ trách | Không |
| Thiết lập địa điểm và hạn mức | Có | Phòng ban phụ trách khi lịch mở đối với hạn mức | Không |
| Chốt tuần, xem lịch sử chốt, xuất Excel | Có | Phòng ban phụ trách | Không |
| Mở lại tuần | Có | Không | Không |

Ca đã liên kết chấm công hoặc kỳ lương đã khóa vẫn được bảo vệ khi sửa hoặc hủy. Lịch dự kiến dùng giờ Việt Nam, không tự ghi giờ công hay phát sinh lương. Người đăng ký nhiều ca tại cùng địa điểm trong một ngày chỉ chiếm một chỗ. Ca qua đêm giữ chỗ theo ngày bắt đầu. Quota chưa có hoặc bằng 0 đóng đăng ký. Muốn đặt thấp hơn số người đã đăng ký, trước tiên cần xử lý các ca hiện có.

## Thao tác

1. Chọn phòng ban, địa điểm và ngày trong tuần hoặc tháng cần xem. Bấm **Đăng ký** để mở form. Có thể tích nhiều ngày cùng giờ làm và nghỉ.
2. Quản lý chọn nhân viên đã duyệt. Kiểm tra giờ dự kiến, chọn qua ngày khi cần và xác nhận. Nếu có ngày thất bại, form giữ lại những ngày đó để sửa.
3. Mở **Quản trị hạn mức và địa điểm** để đặt quota cho ngày hiện tại hoặc các ngày đã tích, chốt tuần, mở lại hoặc xem lịch sử chốt.
4. Chọn **Tổng hợp tuần** để xem ca theo nhân viên. **Xuất Excel lịch đăng ký** hỗ trợ tuần hoặc khoảng 1–31 ngày tại địa điểm đã chọn. File gồm Tổng hợp, Chi tiết và Số lượng. Xem [Excel mẫu](mau-lich-lam-viec.xlsx) được tạo qua luồng đăng ký và xuất trên dữ liệu kiểm thử.

## API và phát hành

- `GET /api/office/departments/:id/shifts` lấy ca trong phạm vi được phép. `GET /api/office/locations/:id/quota-range` lấy quota, số chỗ và trạng thái chốt theo ngày.
- `POST /api/office/shifts` tạo hoặc sửa ca. Gửi lại đăng ký có cùng nội dung trả về ca hiện có. `POST /api/office/shifts/:id/cancel` hủy theo quyền. Kiểm tra chồng ca và giữ chỗ thực hiện trong transaction PostgreSQL.
- `POST /api/office/quotas` nhận ngày đơn hoặc danh sách ngày; cập nhật theo lô trong một transaction. `POST /api/office/schedule/closure` nhận `week: true` để cập nhật cả bảy ngày trong một transaction, giữ tương thích với lịch chốt theo ngày có trước đây. `GET /api/office/departments/:id/schedule/history` trả về lịch sử chốt và mở lại trong phạm vi quản lý.
- Migration `20261211120000_weekly_schedule_closure` bổ sung thời điểm và người thực hiện cho lần chốt/mở lại gần nhất. Hai trường có thể rỗng đối với dữ liệu cũ. Nhật ký ghi lại các lần thao tác mới.

Chạy `npm install` và `npm run build` trong backend và frontend. Sau khi xác minh sao lưu theo [quy trình triển khai](deployment-runbook.md), chạy `npm run db:migrate` trên backend Render rồi khởi động API. Triển khai frontend tương ứng trên Vercel với `NEXT_PUBLIC_API_URL` trỏ đến API HTTPS. Xác minh quyền và luồng xuất file trên môi trường đích.
