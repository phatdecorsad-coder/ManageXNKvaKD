# Chấm công · Kiểm soát ca và minh chứng

Bản cập nhật tích hợp vào **Quản lý văn phòng → Chấm công** hiện có. Người dùng chọn đúng phòng ban và danh tính lấy từ hồ sơ đã duyệt. Máy chủ ghi thời điểm chính thức. Thời điểm camera và GPS do thiết bị cung cấp là dữ liệu đối chiếu. GPS trình duyệt không chứng minh tuyệt đối người dùng đang ở tọa độ đó.

## Phân quyền

| Hành động | Admin | Quản lý phòng ban | Nhân viên |
| --- | --- | --- | --- |
| Chấm trực tiếp | Hồ sơ của mình nếu được duyệt | Hồ sơ của mình | Hồ sơ của mình |
| Xem công, ảnh, xuất phiếu | Toàn hệ thống | Phòng ban được giao | Bản ghi của mình |
| Bổ sung, import, sửa và duyệt công thường | Có | Trong đúng phòng ban | Sửa khi được cấp một lần |
| Yêu cầu thay minh chứng | Ảnh của nhân viên khác | Ảnh của nhân viên trong ban | Không |
| Gửi ảnh thay thế | Khi là chủ bản ghi có yêu cầu hợp lệ | Khi là chủ bản ghi có yêu cầu hợp lệ | Khi có yêu cầu hợp lệ |
| Cấp quyền sửa một lần | Có | Không | Không |

Quyền duyệt công ngoài giờ, khóa kỳ và quy trình tính lương hiện có tiếp tục được áp dụng.

## Quy tắc ca trực tiếp

- GPS lấy bằng trình duyệt, hết hiệu lực sau 2 phút. Bán kính chỉ kiểm tra với địa điểm đã cấu hình. Bản ghi giữ riêng giờ gửi ảnh, thời điểm chụp trực tiếp nếu có và thời điểm lấy GPS.
- Tổng thời lượng ca tối đa 24 giờ. Qua ngày bằng lựa chọn **Giờ ra vào ngày hôm sau**. Ca theo lịch có thể dùng giờ kết thúc của lịch.
- Khi chấm ra **hơn 15 phút** sau dự kiến, phải có lý do và ca chuyển **Chờ duyệt**. Đúng 15 phút chưa phải ra muộn. Ca chờ duyệt và ca mở không cộng vào công đủ điều kiện.
- Chấm công khác dùng cùng camera và GPS. Quản trị viên thiết lập giá theo giờ hoặc cố định theo buổi trước khi chấm. Mỗi lần bấm xác nhận có mã chống gửi lặp. Nếu phản hồi mạng bị mất, thử lại trong cùng form. Mỗi tài khoản chỉ có một ca mở, kể cả thuộc nhiều ban.
- Ảnh giải mã được nén trên trình duyệt trước khi gửi. Ảnh HEIC/HEIF không giải mã được có thể dùng bản gốc tối đa 2 MiB. Các ảnh lưu trong PostgreSQL, truy cập qua API có phân quyền. Job dọn ảnh dùng `OFFICE_MAINTENANCE_ENABLED=true`; sau 2 tháng xóa nội dung ảnh, giữ metadata và công.
- Giờ vào 00–10 xuống :00, 11–39 về :30, 40–59 lên giờ kế. Giờ ra 00–15 xuống :00, 16–45 về :30, 46–59 lên giờ kế. Sau trừ nghỉ làm tròn về bội 30 phút, đúng 15 phút làm tròn lên. Quy tắc công ngoài giờ đã tồn tại được giữ nguyên.
- Phiếu tháng hiển thị giờ thật, giờ tính công và phút đủ điều kiện của kỳ. Ca thường qua tháng chưa có phân bổ được xác nhận giữ ô phút công trống. Chọn nhân viên bằng checkbox hoặc chọn toàn bộ kết quả lọc. Import hỗ trợ XLSX, ô ngày/giờ đúng kiểu, giữ mã dưới dạng văn bản và tùy chọn bỏ qua bản ghi trùng chính xác.

## Cài đặt và triển khai

1. Kiểm tra sao lưu PostgreSQL và thử khôi phục trên môi trường riêng trước khi chạy migration.
2. Backend chạy `npm install`, `npm run build`, `npm run db:migrate`, `npm start`. Migration bổ sung hai thời điểm ảnh/GPS có thể rỗng và chỉ mục trạng thái công. Dữ liệu lịch sử vẫn đọc được.
3. Frontend dùng `NEXT_PUBLIC_API_URL` trỏ đến API HTTPS. Backend đặt `CORS_ORIGIN` trùng tên miền frontend. Đặt `OFFICE_MAINTENANCE_ENABLED=true` khi cần job dọn ảnh, kiểm tra trạng thái chạy trong Quản trị tự động hóa.
4. Kiểm tra trên thiết bị thật có HTTPS, cấp/từ chối quyền camera và GPS, chụp lại, tải ảnh và xác minh công đã lưu. Không dùng giờ thiết bị làm giờ chấm công chính thức.

## Phần cần kiểm chứng hoặc bổ sung

- Kiểm thử camera trước/sau, quyền và định dạng HEIC trên điện thoại thật qua HTTPS.
- Ảnh tùy chọn của ca bổ sung, tổng hợp chấm công theo năm và báo lỗi độc lập cho cả lô Excel cần được hoàn thiện thêm. Ca ngoài giờ trực tiếp theo buổi dùng mức đã chốt khi chấm vào. Ca ngoài giờ giao tháng cần tách trước khi duyệt.
