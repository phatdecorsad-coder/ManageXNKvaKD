# Trợ lý mẫu báo giá

Trong báo giá đơn bán, quản trị viên mở **Trợ lý mẫu báo giá**, tải DOCX hoặc XLSX tối đa 50 MiB, duyệt dữ liệu theo từng vị trí rồi tải tệp. Dữ liệu lấy từ báo giá đã lưu và số tiền tính từ đơn hàng.

Đặt các mã như `{{code}}`, `{{customer}}`, `{{payable}}`, `{{item1Name}}` hoặc `{{item1Quantity}}` trong ô Excel hoặc đoạn Word. Có thể dùng dấu chấm đã bôi vàng. Mỗi dòng hàng cần một vị trí tương ứng trong mẫu. Tạo hai mẫu riêng để xuất Word và Excel. Trợ lý điền vào các vị trí đã đánh dấu và giữ lại tài nguyên, bố cục và công thức trong tệp gốc. Độ dài nội dung có thể làm thay đổi cách Word xuống dòng hoặc phân trang.

## Cấu hình dịch vụ

- `QUOTATION_AI_API_KEY` bật gợi ý AI trong Backend và cần được lưu dưới dạng bí mật. `QUOTATION_AI_MODEL` mặc định là `gpt-4.1-mini`. Khi quản trị viên yêu cầu gợi ý, dịch vụ chỉ gửi các nhãn và mã vị trí cần phân loại, không gửi toàn bộ tệp hoặc thông tin đơn. Gợi ý vẫn cần được duyệt trước khi xuất.
- `QUOTATION_PDF_CONVERTER_URL` là URL gốc của Gotenberg do đơn vị vận hành quản lý. Dùng dịch vụ riêng, giới hạn tài nguyên và chặn kết nối đi từ tiến trình LibreOffice khi xử lý tệp. Cài font của mẫu trên trình kết xuất, kiểm tra khổ giấy, vùng in và ngắt trang trên bản PDF. Tệp đã điền sẽ được gửi đến dịch vụ PDF này để chuyển đổi.
- Khi chưa cấu hình AI hoặc dịch vụ PDF, người dùng vẫn có thể nhận diện theo mã, chọn trường thủ công và tải đúng định dạng DOCX hoặc XLSX đã đưa vào. Nút in PDF của mẫu có sẵn vẫn hoạt động.
