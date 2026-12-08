# Thuế đơn hàng và các khoản cộng

Admin và ACCOUNTANT mở **Thao tác → Thuế và khoản cộng** trên đơn nhập khẩu, xuất khẩu hoặc bán hàng nội địa. Lưu đơn nháp trước khi nhập phần tài chính. Có thể sửa phần tài chính của đơn nháp, đang vận chuyển và đã hoàn tất. Đơn đã hủy và đơn thuộc kỳ ghi nhận đã khóa bị từ chối. Tổng thanh toán sau khi sửa phải bằng hoặc lớn hơn số tiền đã thanh toán.

- Thuế suất từ 0 đến 100%, tối đa 4 chữ số thập phân. Mỗi đơn có tối đa 100 khoản cộng. Số tiền khoản cộng tính bằng VNĐ, tối đa 2 chữ số thập phân.
- Backend cộng tiền hàng sau chiết khấu và quy đổi, làm tròn tổng tiền hàng đến 0,01 VNĐ, rồi cộng các khoản cộng để ra tổng trước thuế. Tiền thuế bằng tổng trước thuế nhân thuế suất chia 100, làm tròn đến 0,01 VNĐ. Tổng thanh toán bằng tổng trước thuế cộng tiền thuế.
- Công nợ và hạn mức thanh toán lấy tổng thanh toán. Báo cáo lợi nhuận ghi nhận các khoản cộng thu từ khách hàng vào doanh thu, trình bày thuế đầu ra riêng. Khoản cộng ở cấp đơn được ghi vào giá trị thanh toán với đối tác. Tồn kho và giá vốn tiếp tục lấy dữ liệu theo dòng hàng.
- Với đơn nhập khẩu, phần tài chính cấp đơn dành cho khoản phải trả nhà cung cấp. Ghi thuế nhập khẩu và VAT nhập khẩu ở mục **Thuế NK** theo dòng hàng. Những khoản thuế hải quan này thuộc luồng giá vốn hiện có và không được tự cộng vào tổng thanh toán nhà cung cấp.

## Triển khai Render và Vercel

1. Chỉ phát hành sau khi kiểm thử đạt. Thử migration và đối chiếu dữ liệu trên bản sao PostgreSQL trước. Với production, xác nhận bản sao lưu có thể khôi phục và làm theo [quy trình nghiệm thu production](production-readiness.md).
2. Trên Render, chọn đúng commit phát hành cho dịch vụ Backend với Root Directory là `backend`. Giữ Build Command `npm install --include=dev && npm run build` và Start Command `npm start`. Chạy `npm run db:migrate` với `DATABASE_URL` của môi trường đích ở bước Pre-Deploy Command hoặc từ môi trường triển khai được kiểm soát trước khi khởi động bản Backend mới. Xác nhận migration `20261208100000_order_financial_adjustments` đã áp dụng, kiểm tra `/api/health` và đọc thử danh sách đơn cũ.
3. Sau khi Backend hoạt động, triển khai cùng commit trên Vercel với Root Directory là `frontend`, Framework Preset là Next.js và `NEXT_PUBLIC_API_URL` là URL gốc của Backend Render, ví dụ `https://<backend>.onrender.com`. Trên Render, `CORS_ORIGIN` cần khớp origin Vercel của môi trường tương ứng.
4. Trên staging, kiểm tra đăng nhập bằng Admin và ACCOUNTANT, lưu một đơn có nhiều khoản cộng, đối chiếu báo giá, bản in PDF, Excel, công nợ và báo cáo. Kiểm tra cả đơn nhập đã có thuế hải quan và đơn cũ chưa có cấu hình. Thử thanh toán đúng số dư và từ chối khoản vượt số dư.
5. Nếu lỗi sau khi bắt đầu ghi thuế hoặc khoản cộng, tạm dừng các nghiệp vụ đơn hàng và thanh toán trước khi quay về phiên bản cũ, vì phiên bản đó tính công nợ từ tiền hàng. Giữ các cột migration để bảo toàn dữ liệu đã nhập và đối chiếu công nợ khi khôi phục phiên bản tương thích.
