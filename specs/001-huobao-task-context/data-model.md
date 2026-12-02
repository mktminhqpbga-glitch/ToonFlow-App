# Dữ liệu Huobao tự gom ngữ cảnh

| Dữ liệu | Nguồn và vòng đời |
| --- | --- |
| Cài đặt các bước | Một giá trị JSON trên mỗi phim trong bảng cài đặt Huobao. Hướng dẫn mặc định được trả riêng. Phim cũ chưa lưu nhận thiết lập mặc định. |
| Tài liệu phong cách | Tên tệp `.txt`/`.md` và nội dung UTF-8 tối đa 16.000 ký tự. Văn bản lưu nguyên dạng. Có thể thay hoặc bỏ cho lần gửi sau. |
| Hướng dẫn bước | Ba giá trị `rewrite`, `image` và `video` với tối đa 4.000 ký tự mỗi giá trị. Chuỗi rỗng chọn mặc định. |
| Phiên bản cài đặt | `revision` là dấu nhận biết giá trị đang lưu. Hai trình soạn đồng thời phải đọc lại khi xảy ra xung đột. |
| Ngữ cảnh phân cảnh | Quan hệ phim, tập, cảnh, nhân vật, bối cảnh, đạo cụ, nội dung cảnh và kết quả đã lưu. Kế thừa kết quả cảnh liền trước khi đã có video và cùng bối cảnh, thời gian, địa điểm. |
| Tác vụ media | Prompt đã ghép được lưu ở trường prompt của tác vụ hiện có. Cấu hình thay đổi sau đó áp dụng cho lần gửi mới. Phần prompt gốc lưu trên đối tượng Huobao vẫn chỉnh sửa riêng. |
