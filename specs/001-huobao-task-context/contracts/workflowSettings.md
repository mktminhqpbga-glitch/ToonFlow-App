# Cài đặt các bước và đầu vào AI

- `GET /huobao/api/v1/workflow-settings/<id phim>` trả về `style`, `rewrite`, `image`, `video`, `revision`, `defaults`, `preset` và `textLimit`.
- `PUT` cùng đường dẫn nhận `style`, `rewrite`, `image`, `video` và `revision`. Dùng `style: null` để gỡ tệp hoặc `style: { name, text }` để lưu tệp. Lần lưu đầu dùng `revision: null`.
- Kết quả lưu trả giá trị và `revision` mới.
- Lỗi 400 báo dữ liệu chưa hợp lệ, 404 báo phim không tồn tại, 409 báo cấu hình đã thay đổi, 413 báo dữ liệu vượt kích thước.
- Huobao gửi qua các tuyến AI hiện có. Tài liệu nguyên văn và dữ kiện đứng trước hướng dẫn bước và yêu cầu gốc hoặc prompt cuối. Các phần media dùng hợp đồng sẵn có của nhà cung cấp.
