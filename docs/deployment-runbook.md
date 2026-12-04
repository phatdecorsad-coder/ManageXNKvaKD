# Triển khai PHAT DECORS ERP

## Render
Thiết lập DATABASE_URL từ PostgreSQL Railway qua TCP proxy, với sslmode=require. Không đưa mật khẩu vào Git.
Tạo JWT_SECRET ngẫu nhiên tối thiểu 32 byte bằng trình tạo bí mật đáng tin cậy.
CORS_ORIGIN=https://phatdecors-manage-xnk.vercel.app

## Migration
Tải artifact proposed-initial-migration từ GitHub Actions run 47266322343, kiểm tra SQL và lưu vào backend/prisma/migrations/20261204000000_initial/migration.sql; thêm migration_lock.toml với provider = "postgresql". Commit migration đã kiểm tra trước khi chạy npm run db:migrate.
Sao lưu và xác nhận đúng database đích trước khi chạy. Không dùng migrate reset hoặc db push trên production.

## Admin
Sau migration, chạy npm run build rồi npm run admin:create trong môi trường có DATABASE_URL, ADMIN_EMAIL và ADMIN_PASSWORD. Không ghi mật khẩu vào lịch sử lệnh hoặc Git. Xóa biến ADMIN_PASSWORD sau khi tạo thành công.

## Xác minh
GET /api/health phải trả HTTP 200; kiểm tra đăng nhập, quyền truy cập, kho, công nợ, giá vốn và báo cáo bằng dữ liệu thử nghiệm trước khi nhập dữ liệu thật.
