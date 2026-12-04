# Kiến trúc PHAT DECORS

Frontend Next.js trên Vercel; API NestJS trên Render; PostgreSQL trên Railway. API là nguồn duy nhất cho nghiệp vụ tài chính. RBAC kiểm tra tại backend; mọi thay đổi kho và thanh toán dùng transaction. Tiền dùng Decimal. Không lưu dữ liệu khách hàng hoặc bí mật trong Git.

## Phân hệ
Dashboard, hàng hóa, nhà cung cấp, khách hàng, nhập khẩu, xuất khẩu, logistics, thuế NK, giá vốn, vận chuyển, chứng từ, nhập xuất kho, tồn kho, phải trả, phải thu, lợi nhuận, cài đặt, hướng dẫn, chi phí vận hành, bán nội địa.

## Quy tắc
Chỉ nhập kho khi nhận thực tế; chốt giá vốn khi xuất; phân bổ logistics theo trị giá hàng; VAT khấu trừ không vào giá vốn; thanh toán từng phần; lợi nhuận trước thuế trừ chi phí vận hành và logistics xuất chưa tính; thuế TNDN nhập riêng. Không ghi nhận đơn hủy. Kiểm thử trước production.
