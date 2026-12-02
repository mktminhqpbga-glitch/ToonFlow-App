# Kế hoạch Huobao tự gom ngữ cảnh

**Nhánh** `001-huobao-task-context`
**Đặc tả** [spec.md](spec.md)
**Kiểm tra trước khi sửa** [research.md](research.md)

## Tóm tắt

Huobao lưu cấu hình theo phim và tạo nội dung yêu cầu từ dữ kiện hiện có. Đưa nội dung tài liệu trước phần chỉ dẫn và prompt cuối khi gửi qua AI-Gateway hiện tại. Sử dụng cùng trình dựng cho yêu cầu viết lại và cho lúc tạo media. Giao diện dùng chuỗi thao tác hiện có của tập phim.

## Bối cảnh kỹ thuật

- Huobao 4.0.12 dùng TypeScript, Hono, Nuxt và SQLite. MacFlow áp dụng bản tích hợp vào bản sao nguồn đã ghim bằng `prepareMacFlow.cjs`.
- Tận dụng lưu trữ ứng dụng theo khóa của Huobao và quan hệ phim, tập, phân cảnh và tư liệu sẵn có. Lưu prompt thực gửi trong nhiệm vụ Huobao đã có để có thể đọc lại khi khôi phục.
- Giữ các adapter có sẵn, bao gồm AI-Gateway. Tham chiếu văn bản được gửi trong prompt, cùng các đầu vào ảnh/video/âm thanh đang hỗ trợ.

## Kiểm tra nguyên tắc

Đặt thay đổi ở lớp tích hợp. Kiểm tra dự án và phạm vi tư liệu trước khi dùng. Bảo toàn prompt do người dùng lưu và dùng dữ liệu riêng khi thử. Tránh chỉnh cấu trúc database nếu lưu trữ theo khóa hiện có đã đủ. Báo giới hạn và phương thức gửi thực tế.

## Các phần triển khai

1. Tạo mô hình cấu hình và trình ghép ngữ cảnh dùng chung, nối với API cấu hình của phim.
2. Thêm Cài đặt các bước ở đầu tập phim, có nhập tệp văn bản, lưu từng bước và xem cấu hình đã lưu.
3. Truyền dữ liệu trước khi soạn prompt ảnh và video. Chọn dữ kiện từ đúng phim và phân cảnh, có kiểm soát phần kế thừa.
4. Ghép yêu cầu ảnh/video ngay trước khi tạo tác vụ và giữ nguyên tác vụ cũ. Chạy kiểm thử build và kiểm tra đầu vào nhận được tại ranh giới nhà cung cấp.

## Tài liệu kiểm tra và hợp đồng

[Dữ liệu](data-model.md) · [Giao diện tích hợp](contracts/workflowSettings.md) · [Hướng dẫn sử dụng và kiểm tra](quickstart.md)
