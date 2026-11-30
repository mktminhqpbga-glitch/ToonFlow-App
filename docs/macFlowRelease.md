# Phát hành MacFlow
Kênh ổn định: `release/macflow`. Nhánh phát triển: `feat/macflow-media-studios`.
Mỗi bản sửa được gom vào một phiên bản SemVer mới trong `macFlowRelease.json`, ghi rõ nội dung cập nhật tiếng Việt. Không đưa commit đang làm dở lên kênh ổn định.

1. Hoàn tất mã nguồn trên nhánh phát triển, tăng phiên bản patch/minor/major và cập nhật manifest.
2. Kiểm thử, dựng ứng dụng, xác minh không gọi AI trả phí. Không phát hành khi chưa xác minh.
3. Tạo nhánh lưu phiên bản `versions/macflow/vX.Y.Z` (không di chuyển lại), rồi fast-forward `release/macflow` tới đúng commit đã duyệt.
4. Nút Cài đặt → Giới thiệu → Kiểm tra và cập nhật đọc kênh ổn định, dựng nguồn, chờ công việc hoàn tất, khởi động lại máy chủ và tải lại giao diện. Nếu máy chủ không khởi động, launcher mở lại bản trước.

Đây là cập nhật từ mã nguồn cho `bun run start:managed`, không phải bộ cài DMG. Launcher đang chạy không tự thay chính nó; lần đầu chuyển cơ chế phải cập nhật checkout và khởi động lại launcher. Các thay đổi launcher sau này cũng cần khởi động lại launcher. Huobao là dịch vụ riêng: cần chạy lại `bun scripts/prepareHuobao.ts` với cùng TOONFLOW_DATA_DIR và khởi động lại launcher khi nâng cấp Huobao. Không tự dừng tác vụ Huobao hoặc xóa dữ liệu.
