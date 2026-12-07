# PHAT DECORS — Quy trình nghiệm thu và triển khai

## Điều kiện bắt buộc
- Chốt commit cần triển khai; cả 5 nhóm CI thành công trên đúng commit.
- Không dùng dữ liệu thật trong CI. Không đưa mật khẩu, DATABASE_URL, JWT_SECRET vào GitHub hoặc nhật ký.
- Kiểm tra phiên bản frontend/backend tương thích. Tạm dừng ghi dữ liệu trong thời gian migration.
- Xác nhận sao lưu và thử khôi phục trên database riêng trước khi migration Production.

## Sao lưu PostgreSQL
Railway backup tích hợp cần gói hỗ trợ. Nếu chưa có, người quản trị có thể dùng pg_dump phiên bản tương thích PostgreSQL 18 từ máy tin cậy. Cấu hình PGHOST, PGPORT, PGUSER, PGDATABASE, PGSSLMODE=require; nhập mật khẩu qua prompt, không ghi vào lệnh.
```sh
pg_dump -W -Fc -f phatdecors-predeploy.dump
pg_restore -l phatdecors-predeploy.dump
```
Mã hóa bản sao lưu, lưu ngoài máy chủ, giới hạn quyền truy cập. Danh sách archive không thay thế thử khôi phục.
Khôi phục vào database kiểm thử mới, tuyệt đối không dùng thông tin kết nối Production:
```sh
pg_restore -W --exit-on-error --no-owner --no-privileges -d phatdecors_restore_test phatdecors-predeploy.dump
```
Kiểm tra số lượng bản ghi, migration, đăng nhập, tồn kho, công nợ, bảng lương và sổ quỹ. Ghi nhận thời điểm backup, người thực hiện, kết quả restore và thời gian phục hồi. Không coi backup thành công khi chưa xác minh.

## Triển khai
1. Kiểm tra Render DATABASE_URL, JWT_SECRET, CORS_ORIGIN, build/start commands; không in giá trị bí mật.
2. Deploy đúng commit Backend sau khi backup/restore đạt. Kiểm tra migration logs và /api/health.
3. Deploy frontend tương ứng trên Vercel, NEXT_PUBLIC_API_URL đúng backend. Kiểm tra login và phân quyền.
4. Chạy UAT dưới đây bằng dữ liệu thử được phê duyệt; ghi lại kết quả, người nghiệm thu và lỗi.
5. Chỉ mở lại ghi dữ liệu khi đạt. Nếu lỗi, dừng ghi; đánh giá tương thích schema trước khi rollback code. Không tự động restore đè dữ liệu thật; cần phê duyệt và đánh giá giao dịch phát sinh sau backup.

## UAT
| Mã | Kịch bản | Tiêu chí |
|---|---|---|
| U01 | Admin, nhân viên, quản lý phòng ban | Không truy cập vượt quyền |
| U02 | Nhập hàng, xuất hàng, tồn kho | Số lượng và giá vốn nhất quán |
| U03 | Công nợ, thu chi | Không ghi nhận trùng, số dư đúng |
| U04 | Đăng ký ca đồng thời | Không vượt quota, không chồng ca |
| U05 | Chấm công, GPS, ảnh, duyệt | Quyền truy cập và thời gian đúng |
| U06 | Chốt lương, hoa hồng | Không tính trùng, kỳ khóa từ chối |
| U07 | Thanh toán, thử lại, đảo | Công nợ và quỹ nhất quán |
| U08 | VietQR | Ngân hàng đọc đúng tài khoản, tiền, nội dung; không cần chuyển tiền thật |
| U09 | Đối chiếu lương/quỹ | Phân loại đúng, chỉ đọc |
| U10 | Lợi nhuận | Đối chiếu chi phí thủ công trước khi bật mốc lương |
| U11 | Mẫu DOCX/XLSX | Giữ cấu trúc trong phạm vi hỗ trợ |
| U12 | Backup/restore | Khôi phục trên DB riêng thành công |
| U13 | Desktop/mobile | Không mất dữ liệu, thao tác được |
| U14 | Email và bảo trì | Chỉ bật sau cấu hình và thử gửi hợp lệ |

Tất cả UAT mặc định CHƯA NGHIỆM THU. CI không thay thế UAT. Không kích hoạt hạch toán lương, gửi email hoặc migration Production chỉ vì tài liệu này được tạo.
