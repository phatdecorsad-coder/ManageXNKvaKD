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
Tạo kho bằng Admin. Phiếu kho cần mã tham chiếu duy nhất. Nhập đầu kỳ là phiếu độc lập của Admin, có giá vốn xác nhận. Kiểm tra SKU, kho, số lượng trước khi lưu. Đối chiếu sổ kho với kiểm kê. Không sửa số liệu bằng cách tạo phiếu giả; yêu cầu quy trình điều chỉnh được phê duyệt. Mã nguồn đã hỗ trợ chuyển kho và điều chỉnh kiểm kê có kiểm soát; không tự đảo phiếu bằng giao dịch giả.

## 6. Tài chính
Công nợ hiển thị đơn hoàn tất, số phải thanh toán, đã thanh toán, còn lại, hạn thanh toán. Ghi từng khoản với mã duy nhất. Mã nguồn đã hỗ trợ công nợ đầu kỳ và sổ quỹ; VAT đầu ra, chênh lệch tỷ giá và ứng trước chưa được xử lý đầy đủ.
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

## 10. Quản lý văn phòng (mã nguồn ứng viên phát hành)

### Admin
Tạo phòng ban, địa điểm, thành viên và mã nhân viên; duyệt thành viên, gán quản lý và đơn giá. Cấp quyền từng module. Duyệt đăng ký tài khoản; khi đặt lại mật khẩu tạm thời, yêu cầu người dùng đổi mật khẩu trước khi sử dụng. Thu hồi phiên khi cần.

### Quản lý phòng ban
Thiết lập hạn mức đăng ký theo địa điểm/ngày, kiểm tra lịch, đóng lịch và duyệt công trong phạm vi phòng ban. Kiểm tra lý do đi muộn, công bổ sung và lịch sử sửa. Không xem hoa hồng nội bộ. Không chia sẻ ảnh chấm công hoặc dữ liệu ngân hàng ra ngoài.

### Nhân viên
Đăng ký lịch tương lai còn hạn mức; không đăng ký ca trùng. Khi vào/ra ca, cấp quyền GPS và ảnh, kiểm tra kết quả lưu. Giờ thực tế do máy chủ ghi nhận. Nếu có sai sót, xin cấp quyền chỉnh sửa hoặc đề nghị quản lý bổ sung công. Cập nhật kế hoạch ngày, nhiệm vụ, thông tin ngân hàng cá nhân; đối chiếu bảng lương của mình.

## 11. Chấm công và tiền lương
- Giờ vào: phút 00–10 về 00, 11–39 về 30, 40–59 lên giờ tiếp theo. Giờ ra: 00–15 về 00, 16–45 về 30, 46–59 lên giờ tiếp theo. Trừ nghỉ, không âm, làm tròn tổng công về 30 phút gần nhất.
- Công giao tháng: Admin xem đề xuất phân bổ theo tỷ lệ thời lượng đã làm tròn, xác nhận tổng phút và lý do. Ca chưa xác nhận hoặc xác nhận không còn hợp lệ chặn chốt kỳ. Ca bằng 0 phút có thể cần xác nhận. Không chỉnh sửa công ảnh hưởng kỳ đã chốt.
- Admin thiết lập đơn giá, hoa hồng, cộng/trừ; kiểm tra công chờ duyệt và số tiền trước khi chốt tháng đã kết thúc. Ví dụ 8 giờ, đơn giá 32.000, hoa hồng 2.000/giờ: tổng 256.000, nhân viên 240.000, hoa hồng 16.000, chưa tính điều chỉnh.
- Ghi nhận thanh toán sau khi thực sự chuyển tiền. VietQR chỉ hỗ trợ nhập thông tin, không xác minh chủ tài khoản hoặc chuyển tiền. Kiểm tra ngân hàng, số tài khoản, người nhận, số tiền. Dùng mã tham chiếu duy nhất; khi lỗi kiểm tra lịch sử trước khi thử lại. Đảo ghi nhận không đồng nghĩa hoàn tiền ngân hàng.
- Liên kết sổ quỹ nếu chưa hạch toán riêng. Đối chiếu thanh toán và sổ quỹ. Chỉ bật chính sách đưa lương vào chi phí quản trị sau khi kế toán rà soát tránh ghi trùng; công thức hiện tại không thay thế kế toán pháp định.

## 12. Công việc và tài liệu
Quản lý tạo nhóm, giao việc, kiểm tra tiến độ; nhân viên cập nhật nhiệm vụ, bình luận và kế hoạch ngày. Tải mẫu DOCX/XLSX có dấu chấm tô vàng, kiểm tra trường nhận diện, đặt tên và nhập dữ liệu. Tải bản tạo mới, mở bằng Office để kiểm tra định dạng và nội dung trước khi phát hành. Không coi mọi mẫu đều tương thích; không có chuyển PDF trực tiếp cho mẫu.

## 13. Sao lưu, triển khai và xử lý sự cố
Thực hiện theo production-readiness.md và release-candidate.md. Xác nhận backup và thử phục hồi vào database độc lập trước migration. Không dùng dữ liệu thật trong CI. Kiểm tra phiên bản Backend/Frontend, health, đăng nhập và phân quyền sau deploy. Nếu lỗi, dừng ghi dữ liệu khi cần, ghi nhận thời gian/mã tham chiếu và báo Admin; không tự xóa dữ liệu hoặc chạy lại migration tùy tiện. Không ghi bí mật vào log hoặc GitHub. Tác vụ dọn ảnh và email cần cấu hình, môi trường chạy ổn định và nghiệm thu riêng.

## 14. Giới hạn và trạng thái phát hành
Đây là hướng dẫn cho mã nguồn ứng viên, không khẳng định các chức năng mới đã có trên production. Chưa xác nhận nhập 583 SKU vào production, backup/restore, nghiệm thu đầu cuối, gửi email thật, VietQR trên ứng dụng ngân hàng và bản vá mới nhất. Các chức năng còn thiếu gồm 2FA, quy trình điều chỉnh lương sau chốt, ứng trước trước chốt, thay thế ảnh có phê duyệt, PDF mẫu trực tiếp và các yêu cầu kế toán pháp định. Kiểm tra CI của đúng commit trước khi triển khai. Không coi build thành công là nghiệm thu nghiệp vụ.
