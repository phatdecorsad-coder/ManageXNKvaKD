# PHAT DECORS ERP — v1.0.0-rc.1 (đề xuất)

Trạng thái: ứng viên chưa phê duyệt, chưa tạo tag, chưa triển khai.

Baseline mã nguồn: 8b84c28f273050ab5b2650dfb993a9f43dd9a789.
CI baseline: https://github.com/phatdecorsad-coder/ManageXNKvaKD/actions/runs/47745662373 (chưa xác nhận kết quả tại thời điểm lập).
CI trước đó 47745461598: cả năm nhóm thành công.

## Phạm vi
ERP xuất nhập khẩu, bán hàng, kho, công nợ, sổ quỹ, báo cáo; văn phòng, lịch làm việc, chấm công, lương, nhiệm vụ, mẫu tài liệu, thông báo, đối chiếu lương/quỹ.

## Điều kiện chưa đạt
- Backup Production và thử restore độc lập chưa xác nhận.
- Chưa xác minh tương thích migration với dữ liệu Production.
- Chưa nghiệm thu UAT, VietQR ngân hàng, email thực tế.
- Chưa xác nhận mốc hạch toán lương và xử lý chi phí nhập thủ công.
- Thanh toán hàng loạt giữ mã khi refresh dữ liệu, không bền vững khi tải lại trang.
- Chưa hoàn thiện toàn bộ yêu cầu văn phòng: phân bổ công qua tháng, xử lý duyệt cả ngày, lưu trữ ảnh mở rộng, PDF tài liệu, ứng lương trước chốt và các chức năng khác cần đối chiếu đặc tả gốc.
- Không coi CI là chứng nhận bảo mật hay nghiệm thu nghiệp vụ.

## Phê duyệt
Thực hiện docs/production-readiness.md. Chỉ tạo tag phát hành sau CI đúng commit, backup/restore và xác nhận phạm vi. Ghi lại SHA backend/frontend, migration, thời điểm, người duyệt và kết quả UAT. Không tự động triển khai từ tài liệu này.
