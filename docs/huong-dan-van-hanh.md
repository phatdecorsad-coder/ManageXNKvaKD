# PHAT DECORS ERP — Hướng dẫn vận hành

## 1. Chuẩn bị
Admin đăng nhập, cập nhật thông tin công ty, tạo tài khoản riêng theo vai trò. Không dùng chung mật khẩu. Tạo danh mục SKU, đối tác, kho; nhập tồn đầu kỳ theo biên bản kiểm kê và giá vốn được kế toán xác nhận. Import CSV có tiêu đề ở hàng đầu, kiểm tra số dòng tạo mới và bỏ qua. Không nhập tồn đầu kỳ hai lần.

## 2. Trách nhiệm
| Vai trò | Công việc |
|---|---|
| ADMIN | Danh mục, tài khoản, phân quyền, kiểm tra nhật ký, phối hợp nghiệm thu |
| DIRECTOR | Xem báo cáo, công nợ, tồn kho, cảnh báo và lợi nhuận |
| ACCOUNTANT | Thuế, logistics, giá vốn, thanh toán, chi phí vận hành, thuế TNDN |
| WAREHOUSE | Phiếu nhập xuất thực tế, kiểm kê và đối chiếu tồn |
| SALES | Khách hàng và đơn bán nội địa |
| TRADE | Đối tác, đơn nhập xuất khẩu, vận chuyển, chứng từ |

## 3. Nhập khẩu
1. Tạo nhà cung cấp và SKU.
2. Tạo đơn nhập khẩu nháp, chọn tiền tệ, tỷ giá, Incoterms, số lượng, đơn giá và giảm giá VNĐ.
3. Ghi nhận vận chuyển và chứng từ; kiểm tra ETA.
4. Kế toán nhập chi phí logistics và thuế từng dòng trước khi ghi phiếu kho. Thuế suất nhập theo phần trăm trên giao diện; đối chiếu trị giá tính thuế với tờ khai.
5. Kiểm tra giá vốn: tiền hàng quy đổi trừ giảm giá + logistics phân bổ + thuế không được khấu trừ. VAT được khấu trừ không cộng giá vốn.
6. Kho ghi nhập theo dòng đơn và số lượng thực nhận; có thể chia nhiều đợt.
7. Hoàn tất đơn sau khi toàn bộ dòng đã nhập đủ; chọn ngày ghi nhận phù hợp.
8. Kế toán ghi thanh toán và đối chiếu phải trả.

## 4. Xuất khẩu và bán nội địa
Tạo khách hàng, tạo đơn theo loại giao dịch, ghi chi phí logistics xuất khẩu nếu có, xuất kho theo từng dòng, hoàn tất khi giao đủ, ghi nhận thanh toán. Đơn nội địa dùng VND. Không xuất vượt tồn. Giá vốn xuất theo bình quân tại thời điểm ghi phiếu. Không ghi chi phí logistics hai lần vào chi phí vận hành.

## 5. Kho
Tạo kho bằng Admin. Phiếu kho cần mã tham chiếu duy nhất. Nhập đầu kỳ là phiếu độc lập của Admin, có giá vốn xác nhận. Kiểm tra SKU, kho, số lượng trước khi lưu. Đối chiếu sổ kho với kiểm kê. Không sửa số liệu bằng cách tạo phiếu giả; yêu cầu quy trình điều chỉnh được phê duyệt. Chuyển kho và đảo phiếu chưa hoàn thiện.

## 6. Tài chính
Công nợ hiển thị đơn hoàn tất, số phải thanh toán, đã thanh toán, còn lại, hạn thanh toán. Ghi từng khoản với mã duy nhất. Báo cáo hiện chưa bao gồm đầy đủ VAT đầu ra, chênh lệch tỷ giá, ứng trước và công nợ đầu kỳ.
Chi phí vận hành: mặt bằng, điện nước, nhân sự, marketing, internet, phần mềm, văn phòng, bảo hành, khấu hao, tài chính và khác. Nhập chi phí chưa VAT và VAT không khấu trừ; số đã trả không phải là báo cáo dòng tiền theo ngày.
Lợi nhuận trước thuế = doanh thu thuần - giá vốn - logistics xuất khẩu - chi phí vận hành. Lợi nhuận sau thuế = trước thuế - thuế TNDN đã ghi. Thiếu thuế thì không kết luận lợi nhuận sau thuế. Đây là báo cáo quản trị, không thay thế báo cáo thuế hoặc sổ kế toán pháp định.
Xuất báo cáo lợi nhuận CSV/XLSX hoặc in lưu PDF; kiểm tra kỳ báo cáo trước khi gửi.

## 7. Bảo mật
Mật khẩu tối thiểu 12 ký tự. Không chia sẻ token, DATABASE_URL hoặc JWT_SECRET. Phiên hết hạn sau 60 phút; phiên cũ bị vô hiệu khi đổi mật khẩu hoặc quyền sau khi triển khai bản bảo mật. Giới hạn đăng nhập lưu trong bộ nhớ, không phải cơ chế phân tán. Khi nhân viên nghỉ việc, khóa tài khoản ngay. Kiểm tra nhật ký định kỳ.

## 8. Nghiệm thu
Thực hiện trên môi trường thử nghiệm riêng, không tạo giao dịch giả ở production. Kiểm tra đăng nhập từng vai trò, import trùng SKU, nhập hàng nhiều đợt, phân bổ logistics, thuế, xuất vượt tồn, thanh toán từng phần, lợi nhuận, báo cáo xuất file, thu hồi token, giao diện mobile. Đối chiếu từng kết quả với chứng từ và phép tính độc lập. Chỉ vận hành chính thức sau khi có bản sao lưu và thử phục hồi thành công.

## 9. Hạ tầng
Frontend Vercel: https://phatdecors-manage-xnk.vercel.app
Backend Render: https://phatdecors-manage-api.onrender.com/api/health
PostgreSQL Railway: quản trị trong tài khoản Railway của công ty.
Triển khai backend bằng npm run db:migrate trước npm start. Kiểm tra CI, log migration, health và đăng nhập sau deploy. Không đưa bí mật hoặc dữ liệu khách hàng vào repository công khai.
Backup Railway cần xác nhận gói dịch vụ và chi phí. Không phục hồi đè production để thử nghiệm.

## 10. Giới hạn hiện tại
Chưa xác nhận nhập 583 SKU vào production; chưa nghiệm thu đầu cuối, sao lưu phục hồi, 2FA, khôi phục mật khẩu, tải chứng từ thực tế, xuất báo cáo mọi phân hệ, khóa kỳ kế toán. Không coi build thành công là nghiệm thu nghiệp vụ.
