# Checklist chất lượng đặc tả Huobao tự gom ngữ cảnh

**Ngày** 2026-12-02
**Tính năng** [Đặc tả](../spec.md)

## Chất lượng nội dung

- [x] Không quy định framework, ngôn ngữ hoặc API triển khai.
- [x] Nêu rõ giá trị với người dùng và trình bày bằng ngôn ngữ nghiệp vụ.
- [x] Đủ các mục tình huống, yêu cầu, thực thể và tiêu chí thành công.

## Độ đầy đủ

- [x] Đã chốt FR-008 cho AI-Gateway hiện tại.
- [x] Yêu cầu đã chốt có thể kiểm tra độc lập.
- [x] Tiêu chí thành công cụ thể và độc lập với công nghệ.
- [x] Kịch bản, trường hợp lỗi, phạm vi và giả định được nêu rõ.

## Sẵn sàng để lập kế hoạch

- [x] Ba tình huống bao phủ soạn prompt, tùy chỉnh từng bước và gửi tác vụ độc lập.
- [x] Tiêu chí gồm đối chiếu đầu vào thực nhận và ranh giới dữ liệu giữa hai dự án.
- [x] FR-008 và SC-005 phản ánh cách gửi nguyên văn mà người dùng đã chọn.

## Ghi chú

Cầu nối ảnh và video ở phiên bản hiện tại nhận văn bản trong prompt. Cần kiểm tra giao thức thực tế của mô hình người dùng chọn trước khi cam kết hỗ trợ một tệp riêng. Yêu cầu gửi đủ ngữ cảnh và đọc tham chiếu trước áp dụng cho cả hai phương án.

Trên mã Huobao đã ghim, bước soạn prompt ảnh chỉ bắt đầu với yêu cầu định danh tư liệu rồi gọi công cụ của agent. Các công cụ lưu ảnh mới lấy phong cách và thêm vào prompt đã soạn. Khoảng trống cần xử lý nằm trước lần gọi mô hình viết prompt. [Gọi agent](../../../services/huobaoDrama/upstream/backend/src/services/final-prompt.ts#L22) · [Lưu prompt ảnh](../../../services/huobaoDrama/upstream/backend/src/agents/tools/image-prompt-tools.ts#L46)

Cầu nối MacFlow chuyển prompt ảnh dưới dạng văn bản và chỉ nhận tệp ảnh ở phần tham chiếu. Phần video nhận đoạn văn bản, ảnh, video và âm thanh. Không thể đánh dấu một mô hình là hỗ trợ tệp văn bản chỉ vì nó xuất hiện trong danh sách mô hình ảnh hoặc video. [Cầu nối media](../../../apps/server/src/utils/huobao/media.ts#L76)

Đã kiểm tra bản MacFlow và Huobao đang chạy cục bộ, đồng thời đối chiếu mã AI-Gateway `68c709e` theo thông tin người dùng cung cấp. Xem [kiểm tra luồng](../research.md).
