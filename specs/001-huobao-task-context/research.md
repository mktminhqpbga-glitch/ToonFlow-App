# Kiểm tra luồng Huobao → MacFlow → AI-Gateway

**Mốc kiểm tra** MacFlow `e572b4d`, Huobao `24d4c17` (4.0.12), AI-Gateway `68c709e`.

## Luồng đã lần theo

| Tác vụ | Điểm vào và hành vi hiện tại |
| --- | --- |
| Soạn prompt ảnh | Tập phim gọi API của nhân vật, bối cảnh hoặc đạo cụ. `final-prompt.ts` gọi agent với yêu cầu và ID. Công cụ lưu prompt thêm phong cách sau khi agent đã soạn. |
| Soạn prompt video | Nút theo cảnh gọi agent trực tiếp. Nút theo lô dùng `video-prompts.ts`. Agent đọc thông tin cảnh và liên kết tư liệu. Hai điểm vào đều cần ngữ cảnh của lần chạy, kể cả khi AI mở phiên mới. |
| Tạo ảnh | Huobao tạo tác vụ từ prompt đã lưu hoặc prompt dự phòng. Cầu nối gửi prompt và ảnh tham chiếu. |
| Tạo video | Huobao ghép phong cách thành tiền tố khi lập tác vụ. Cầu nối nhận chữ, ảnh, âm thanh và video. Phần chữ đi vào prompt. Chưa có trường tệp văn bản đi từ Huobao qua cầu nối này. |
| AI-Gateway | API tạo ảnh, tạo video và chat có các hợp đồng khác nhau. Một số bộ chuyển đổi chat có hỗ trợ phần tài liệu. Đường ảnh xAI xây dựng lại dữ liệu từ prompt và ảnh. Video xAI chuẩn OpenAI tương thích chuyển đổi prompt và tham chiếu ảnh. Nhánh tương thích ảnh có thể chuyển tiếp dữ liệu tùy nhà cung cấp. Điều đó chưa xác nhận mô hình cuối đọc được tệp văn bản. |

Điểm vào MacFlow cần đối chiếu gồm [cầu nối văn bản](../../apps/server/src/utils/huobao/text.ts#L15) và [cầu nối media](../../apps/server/src/utils/huobao/media.ts#L76). Điểm vào Gateway đã đối chiếu gồm [định tuyến](https://github.com/mktminhqpbga-glitch/AI-Gateway/blob/68c709e/backend/internal/api/server_routes.go#L73), [ảnh](https://github.com/mktminhqpbga-glitch/AI-Gateway/blob/68c709e/backend/sdk/api/handlers/openai/openai_images_handlers.go#L908), [video](https://github.com/mktminhqpbga-glitch/AI-Gateway/blob/68c709e/backend/sdk/api/handlers/openai/openai_videos_handlers.go#L441) và [Grok video native](https://github.com/mktminhqpbga-glitch/AI-Gateway/blob/68c709e/backend/internal/runtime/executor/xai_executor_media.go#L83).

## Kiểm chứng bản hiện tại

- Dựng được MacFlow và chuẩn bị gói Huobao qua các script hiện có. Khởi động hai tiến trình với thư mục dữ liệu riêng tại cổng 3039 và 5693.
- Trang Huobao, hành vi chuyển hướng, kiểm tra sức khỏe và kết nối qua cầu nối MacFlow đều hoạt động. Đã đọc trang Huobao có đường dẫn asset Nuxt của bản đã dựng.
- Trên dữ liệu riêng, đã tạo một phong cách, phim, tập, ba loại tư liệu và một phân cảnh. Đã xác nhận prompt do người dùng lưu được trả lại cho cả ba loại tư liệu. Phân cảnh giữ liên kết nhân vật, bối cảnh và đạo cụ. Đã xác nhận tác vụ video báo thiếu mô hình.
- Bốn bài kiểm thử Huobao có sẵn đạt. Bản cục bộ không có cấu hình nhà cung cấp. Chưa gửi tác vụ tới AI-Gateway đang triển khai và chưa tạo ảnh/video thật.

## Thiết kế có thể làm độc lập với nhà cung cấp

1. Lưu cấu hình bước và tài liệu phong cách theo dự án trong Huobao. Đọc lại dữ liệu chuẩn của chính dự án trước khi tạo ngữ cảnh, đồng thời xác minh tập và tư liệu thuộc phạm vi yêu cầu.
2. Dùng chung phần dựng ngữ cảnh cho ba loại prompt ảnh, prompt video theo cảnh và theo lô. Đặt toàn văn tham chiếu trước chỉ dẫn và yêu cầu gốc. Giữ prompt đã lưu khi lần soạn thất bại.
3. Chụp ngữ cảnh lúc lập tác vụ ảnh/video, rồi dùng đúng bản đó nếu khôi phục tác vụ. Dữ kiện tiếp nối chỉ đến từ cảnh liên kết đã xác nhận. Giữ nguyên ánh xạ media hiện có.
4. Áp dụng thay đổi ở lớp tích hợp và script chuẩn bị để dựng lại được từ Huobao đã ghim. Xác minh biên nhận gửi tại adapter cuối cùng và báo chính xác phương thức gửi.

## Quyết định đã chốt

Qua AI-Gateway hiện tại, gửi toàn văn tài liệu như phần văn bản đứng trước prompt. Hỗ trợ đính kèm tệp riêng thuộc giai đoạn sau. Huobao giữ tư liệu gốc và báo cách gửi thực tế. Gateway giữ hợp đồng hiện tại trong giai đoạn này.

Năm bài kiểm thử hiện có về dựng yêu cầu ảnh/video của AI-Gateway đã đạt. Chúng kiểm tra đường chuyển đổi trong mã, chưa xác định được khả năng tài khoản và mô hình đang chạy trên máy của người dùng.

## Kiểm chứng sau khi sửa

Gói Huobao được tạo lại từ nguồn đã ghim, qua kiểm tra kiểu của backend và khởi động thành công qua MacFlow. Dữ liệu cục bộ xác nhận cấu hình tồn tại sau khi khởi động lại, tách giữa hai phim, báo tệp sai loại, quá kích thước và phiên bản lưu đã cũ. Các đầu vào soạn prompt và tạo media chứa toàn văn tài liệu trước yêu cầu, cùng hướng dẫn đúng bước. Cảnh nối tiếp cùng bối cảnh dùng kết quả đã lưu của cảnh trước khi có video. Cảnh độc lập không mang kết quả đó. Kiểm tra đầu vào công cụ Agent chỉ trả đúng cảnh và ba tư liệu được gắn.

Bốn bài kiểm thử Huobao và năm bài kiểm thử dựng yêu cầu ảnh/video ở AI-Gateway đều đạt. Nghiệm thu đầu ra AI thật vẫn chờ cấu hình kết nối.
