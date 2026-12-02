# Bộ plugin Toonflow tiếng Việt

Nền mã nguồn: Toonflow v2.0.12 (`2112d7cd65374d11ce67f64790705618c261f597`).

## Các tệp cài đặt

Sau khi biên dịch, thư mục `plugins/dist/` chứa:

- `imageStudio.umd.js`: Xưởng tạo ảnh.
- `videoStudio.umd.js`: Xưởng tạo video.
- `huobaoDrama.umd.js`: Huobao Drama v5.0.4, kèm dịch vụ quản lý tài nguyên và kết nối AI.

Cài từng tệp qua **Chợ plugin → Cài từ tệp → Node**. Ba mục tương ứng xuất hiện trong menu trang chủ. Mỗi plugin được bật, tắt, gỡ và cập nhật bằng trình quản lý plugin hiện có. Bản vá menu và API trong phiên bản Toonflow này là điều kiện để mở plugin thành trang riêng.

Ứng dụng chỉ hiển thị tiếng Việt, bao gồm giao diện khởi động, cài đặt, biểu mẫu cấu hình động, thông báo và lỗi API. Các từ điển ngôn ngữ gốc được giữ lại để thuận tiện đồng bộ mã nguồn. Tên mô hình, khóa giao thức, mã nguồn và nội dung do người dùng nhập giữ nguyên ý nghĩa kỹ thuật.

## Kho và mô hình AI dùng chung

Chọn dự án ngay trên đầu mỗi trang plugin. Cấu hình nhà cung cấp tại **AI văn bản** và **AI ảnh và video**; hai xưởng sử dụng trực tiếp SDK AI, hàng đợi bền vững và tệp workspace của Toonflow.

Kết quả có thể tải bản gốc, lưu vào thư viện chung hoặc đưa lên Canvas. Hai xưởng cũng hoạt động như node Canvas: nhận ảnh, video, tệp và văn bản ngữ cảnh qua cổng vào; cổng ra được cập nhật khi tạo xong.

Lịch sử và bản nháp được lưu tại `studioHistory/imageStudio.json` hoặc `studioHistory/videoStudio.json` trong dự án. Mỗi yêu cầu được lưu ID trước khi gửi. Mất kết nối sẽ giữ ID để khôi phục; tạo lại một tác vụ đã thất bại là thao tác riêng. Việc lưu dùng kiểm tra phiên bản tệp để tránh ghi đè lịch sử từ cửa sổ khác.

Tệp `.txt` và nội dung phong cách được chèn đầy đủ trước prompt cho các giao thức chưa nhận tệp văn bản riêng. Giới hạn mỗi tài liệu là 100 KB; tài liệu vượt giới hạn được báo lỗi thay vì cắt bớt. Mỗi tác vụ có danh sách tham chiếu được đánh số. Prompt, mô hình, tỷ lệ, kích thước, thời lượng và tham chiếu được chụp lại theo từng tác vụ.

## Huobao tích hợp

Mở **Huobao Drama → Cài tài nguyên Huobao**. Lần đầu plugin tải đúng mã nguồn v5.0.4, kiểm tra SHA-256, bổ sung tiếng Việt và kết nối Toonflow, rồi cài thư viện và biên dịch. Cần Internet để tải mã nguồn và thư viện. Plugin dùng Node.js 22 LTS và npm; trên macOS/Linux sẽ tải runtime riêng nếu cần. Node.js tải tự động được kiểm tra SHA-256 theo bản phát hành chính thức.

Nguồn được chốt tại commit `9c08538cc380f0c397cc8a793573cacdf35dcb44`; SHA-256 gói mã nguồn: `d41ae0bf6ae773484607a19fcc5b444182fe2394c627131af92b22d3c870c3b1`.

Sau khi cài xong, chọn **Khởi động**. Huobao chạy nội bộ và mở trong trang plugin. Cấu hình từng bước, tài liệu phong cách và mô hình được lưu bằng nút **Lưu và đồng bộ cấu hình**. Khi chọn tải ảnh/tệp trong Huobao, bộ chọn cho phép lấy từ máy hoặc kho Toonflow; luồng lưu nhân vật, bối cảnh và đạo cụ vẫn sử dụng API gốc của Huobao.

Huobao gọi AI qua cầu nối nội bộ có mã truy cập riêng. Khóa của nhà cung cấp vẫn do Toonflow quản lý. Tác vụ ảnh/video dùng cùng cơ chế ID bền vững của Toonflow. Trước khi tạo, lớp tích hợp gom mô tả dự án, phong cách, các nhân vật gắn với cảnh, tạo hình đã chọn, bối cảnh, đạo cụ và ảnh phân cảnh hiện có. Tham chiếu thiếu tệp hoặc không hợp lệ được báo lỗi.

Mã nguồn và thư viện nằm trong tài nguyên của plugin, tách thư mục theo bản sửa phần tích hợp. Bản đã cài thành công được giữ lại khi cài bản mới để có thể quay lại bằng tệp plugin tương ứng. Dữ liệu, SQLite, cấu hình và nhật ký nằm riêng tại `pluginData/huobaoDrama/<mã-workspace>/` bên cạnh `settings.json` của Toonflow. Tắt, gỡ hoặc cập nhật plugin sẽ dừng dịch vụ đã đăng ký; dữ liệu dự án không bị xóa. Các bước nâng cấp tự thay thế hoặc xóa phong cách mặc định của Huobao được vô hiệu hóa trong phần tích hợp. Cập nhật chương trình Huobao được thực hiện qua plugin Toonflow.

## Biên dịch

Từ thư mục gốc đã cài dependencies của Toonflow:

```sh
bun plugins/build.ts
```

Để cài trực tiếp vào thư mục dữ liệu khi phát triển, dừng Toonflow trước, rồi chạy:

```sh
TOONFLOW_DATA_DIR=/duong/dan/data bun plugins/build.ts --install
```

Sau đó khởi động lại Toonflow. Cài/cập nhật trong ứng dụng nên dùng trình quản lý plugin để áp dụng đúng vòng đời dịch vụ.

Khi cập nhật Toonflow từ upstream, duy trì bản vá điểm mở rộng menu, API và bộ bản địa hóa trong nhánh đang dùng. Bản phát hành upstream chưa có điểm mở rộng này sẽ cần áp dụng lại bản vá trước khi mở các plugin thành trang menu.

Huobao upstream: https://github.com/chatfire-AI/huobao-drama — giấy phép CC BY-NC-SA 4.0. Mã nguồn Huobao tải về giữ nguyên giấy phép và thông tin tác giả của dự án. Toonflow upstream: https://github.com/HBAI-Ltd/Toonflow-app.
