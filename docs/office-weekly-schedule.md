# Đăng ký lịch làm việc theo tuần

Vào **Quản lý văn phòng → Lịch làm việc**. Mỗi phân hệ văn phòng có địa chỉ riêng, ví dụ `/?office=schedule`. Nút quay lại trong trang và lịch sử trình duyệt đều đưa người dùng về đúng màn hình.

## Phân quyền

| Thao tác | Admin | Quản lý | Nhân viên |
| --- | --- | --- | --- |
| Xem ca | Mọi phòng ban | Phòng ban phụ trách | Ca của mình và số lượng tổng hợp |
| Thêm, sửa ca | Mọi phòng ban | Phòng ban phụ trách khi lịch mở | Ca của mình khi lịch mở và chưa bắt đầu |
| Hủy ca đã chốt | Có | Phòng ban phụ trách | Không |
| Thiết lập hạn mức | Có | Phòng ban phụ trách khi lịch mở | Không |
| Chốt tuần, xem lịch sử chốt, xuất Excel | Có | Phòng ban phụ trách | Không |
| Mở lại tuần | Có | Không | Không |

Ca đã liên kết chấm công hoặc kỳ lương đã khóa vẫn được bảo vệ khi sửa hoặc hủy. Lịch dự kiến dùng giờ Việt Nam, không tự ghi giờ công hay phát sinh lương. Người đăng ký nhiều ca tại cùng địa điểm trong một ngày chỉ chiếm một chỗ. Ca qua đêm giữ chỗ theo ngày bắt đầu. Quota chưa có hoặc bằng 0 đóng đăng ký. Muốn đặt thấp hơn số người đã đăng ký, trước tiên cần xử lý các ca hiện có.

## Thao tác

**Thiết lập hạn mức toàn công ty:** Admin chọn tuần hoặc tháng và số chỗ mỗi ngày. Khi lưu hạn mức lớn hơn 0, phòng ban đang hoạt động chưa từng có địa điểm sẽ được cấp một lịch chung của phòng. Lịch này không gắn tọa độ GPS. Địa điểm cũ, trạng thái khóa và quyền nhân viên không thay đổi. Nếu phòng ban chỉ có địa điểm đã ngừng hoạt động, hệ thống sẽ thông báo phòng ban đó chưa được áp dụng. Với kỳ đã lưu trước bản cập nhật, Admin cần áp dụng lại hạn mức cho đúng kỳ để mở lịch cho phòng ban chưa có địa điểm.


1. Chọn phòng ban và ngày trong tuần hoặc tháng cần xem. Nếu chỉ có một địa điểm đang hoạt động, hệ thống tự chọn. Nếu có nhiều địa điểm, chọn địa điểm ở đầu trang. Trang lịch không còn biểu mẫu thêm hoặc sửa địa điểm. Bấm **Đăng ký** để mở form. Có thể tích nhiều ngày cùng giờ làm và nghỉ.
2. Quản lý chọn nhân viên đã duyệt. Kiểm tra giờ dự kiến, chọn qua ngày khi cần và xác nhận. Khi đăng ký ca mới, chọn giờ bắt đầu sau thời điểm hiện tại theo giờ Việt Nam. Nếu có ngày thất bại, form giữ lại những ngày đó để sửa.
3. Mở **Quản trị lịch** để đặt quota cho ngày hiện tại hoặc các ngày đã tích, chốt tuần, mở lại hoặc xem lịch sử chốt.
4. Chọn **Tổng hợp tuần** để xem ca theo nhân viên. **Xuất Excel lịch đăng ký** hỗ trợ tuần hoặc khoảng 1–31 ngày tại địa điểm đã chọn. File gồm Tổng hợp, Chi tiết và Số lượng. Xem [Excel mẫu](mau-lich-lam-viec.xlsx) được tạo qua luồng đăng ký và xuất trên dữ liệu kiểm thử.

## API và phát hành

- `GET /api/office/departments/:id/shifts` lấy ca trong phạm vi được phép. `GET /api/office/locations/:id/quota-range` lấy quota, số chỗ và trạng thái chốt theo ngày.
- `POST /api/office/shifts` tạo hoặc sửa ca. Gửi lại đăng ký có cùng nội dung trả về ca hiện có. `POST /api/office/shifts/:id/cancel` hủy theo quyền. Kiểm tra chồng ca và giữ chỗ thực hiện trong transaction PostgreSQL.
- `POST /api/office/quotas` nhận ngày đơn hoặc danh sách ngày; cập nhật theo lô trong một transaction. `POST /api/office/schedule/closure` nhận `week: true` để cập nhật cả bảy ngày trong một transaction, giữ tương thích với lịch chốt theo ngày có trước đây. `GET /api/office/departments/:id/schedule/history` trả về lịch sử chốt và mở lại trong phạm vi quản lý.
- Nhật ký hiện có lưu người thực hiện và thời điểm chốt hoặc mở lại lịch. Bản phát hành này không cần chạy migration.

Chạy `npm install` và `npm run build` trong backend và frontend. Triển khai backend trên Render theo [quy trình triển khai](deployment-runbook.md). Không cần chạy migration cho bản phát hành này. Triển khai frontend tương ứng trên Vercel với `NEXT_PUBLIC_API_URL` trỏ đến API HTTPS. Xác minh quyền và luồng xuất file trên môi trường đích.
