# PHAT DECORS — Sao lưu PostgreSQL độc lập

Chạy trên máy quản trị tin cậy có PostgreSQL client 18, đủ dung lượng và kết nối TLS. Không lưu mật khẩu trong GitHub, lịch sử lệnh hoặc file backup công khai.

## Backup
Dùng PowerShell, đặt biến môi trường PGHOST, PGPORT, PGDATABASE, PGUSER theo Railway; đặt PGSSLMODE=require. Không đặt PGPASSWORD trong lịch sử lệnh; pg_dump sẽ hỏi mật khẩu.
```powershell
$stamp = Get-Date -Format yyyyMMdd-HHmmss
$file = "phatdecors-$stamp.dump"
pg_dump -W -Fc --no-owner --no-acl -f $file
if ($LASTEXITCODE -ne 0) { throw "Backup failed" }
pg_restore --list $file
if ($LASTEXITCODE -ne 0) { throw "Invalid archive" }
Get-FileHash $file -Algorithm SHA256
```
Lưu archive và hash ở nơi mã hóa, giới hạn quyền truy cập. Archive chứa dữ liệu nhạy cảm. Kiểm tra dung lượng và nhật ký, không coi file tồn tại là backup thành công.

## Restore thử
Tạo database PostgreSQL 18 độc lập, trống, không dùng production. Thay toàn bộ PGHOST, PGPORT, PGDATABASE, PGUSER bằng thông tin đích thử nghiệm. Xác nhận đích bằng psql trước khi chạy.
```powershell
psql -W -c "select current_database(), current_user, inet_server_addr(), inet_server_port();"
# Chỉ tiếp tục sau khi xác nhận đây là database thử nghiệm độc lập.
pg_restore -W --exit-on-error --single-transaction --no-owner --no-acl -d $env:PGDATABASE $file
if ($LASTEXITCODE -ne 0) { throw "Restore failed" }
```
Không dùng --clean hoặc restore đè production. Đối chiếu số bảng, migration, số dòng nghiệp vụ và tổng tiền với nguồn tại thời điểm backup (tạm dừng ghi khi cần đối chiếu chính xác). Chạy migration ứng viên và kiểm thử trên bản phục hồi, không gửi email thật. Ghi nhận thời gian backup/restore, hash, kết quả và người xác nhận. Xóa bản thử theo chính sách bảo mật sau nghiệm thu.

## Điều kiện phát hành
Backup đã xác minh, restore thử thành công, CI đúng commit đạt, kế hoạch rollback được duyệt. Backup logic không thay thế PITR hoặc backup volume. Lịch backup tự động Railway phụ thuộc gói dịch vụ; tài liệu này không tạo lịch hoặc backup thực tế.
