# Quản lý văn phòng — PHAT DECORS ERP
Nguồn yêu cầu: Prompt_Web_Quan_Ly_Cham_Cong_Tien_Luong.pdf, 25 mục.
## Kiến trúc
Dùng chung User, phiên đăng nhập, NestJS, Prisma, PostgreSQL và Next.js. Không cấp quyền ERP theo vai trò văn phòng. Các bảng Office* tách khỏi giao dịch thương mại. Không tự ghi chi phí hoặc quỹ từ lương cho đến khi có quy trình đối soát được duyệt.
## Ma trận quyền
| Chức năng | ADMIN | Quản lý ban | Nhân viên |
|---|---|---|---|
| Phòng ban, thành viên, quyền | Toàn bộ | Xem ban phụ trách | Xem ban của mình |
| Lịch, quota, địa điểm | Toàn bộ | Ban phụ trách | Đăng ký cá nhân |
| Công, ảnh, duyệt | Toàn bộ | Ban phụ trách; không thay ảnh | Cá nhân; sửa theo cấp quyền |
| Lương, ứng, trả | Toàn bộ | Ban phụ trách theo quyền | Cá nhân |
| Hoa hồng | Toàn bộ | Không | Không |
| Nhóm, việc, kế hoạch | Toàn bộ | Ban phụ trách | Việc được giao |
| Tài liệu | Theo quyền | Theo quyền | Theo quyền |
## Quy tắc công
Vào phút 00–10 về 00, 11–29 lên 30, 30–39 về 30, 40–59 lên giờ kế. Ra 00–15 về 00, 16–29 lên 30, 30–45 về 30, 46–59 lên giờ kế. Bỏ giây trước khi xét mốc. Trừ nghỉ, không âm, làm tròn nửa giờ gần nhất (15 lên). Giữ timestamp gốc. Trễ hơn 15 phút so với dự kiến phải duyệt. Ca qua tháng cần phân bổ bảo toàn tổng phút.
## Lộ trình
1. Phòng ban, thành viên, phạm vi quyền và hàm công có test.
2. Hồ sơ, tài khoản, địa điểm, lịch/quota/chốt.
3. Công, ảnh/GPS, duyệt, cấp quyền sửa, xóa ảnh sau hai tháng.
4. Lương, hoa hồng, nợ, ứng/trả, ngân hàng/QR, xuất phiếu.
5. Import/export, nhóm, nhiệm vụ, kế hoạch, thông báo/email.
6. Mẫu DOCX/XLSX, phiên bản, trường vàng, xuất giữ định dạng.
7. Kiểm thử quyền, đồng thời, dữ liệu và triển khai.
Không coi mục trong lộ trình là đã triển khai. Email/storage/job và backup cần cấu hình thật.
