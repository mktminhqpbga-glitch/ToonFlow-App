# Đặc tả tính năng Huobao tự gom ngữ cảnh

**Nhánh** `001-huobao-task-context`
**Ngày** 2026-12-02
**Trạng thái** Đã chốt cách gửi qua AI-Gateway hiện tại
**Đầu vào** Cung cấp tệp phong cách cho AI soạn prompt và AI tạo ảnh/video, thêm Cài đặt các bước, tự gom ngữ cảnh vì mỗi tác vụ mở một cuộc trò chuyện mới.

## Tình huống và nghiệm thu

### US1. Soạn prompt có đủ phong cách và dữ kiện (P1)

Người làm phim chọn phong cách cho dự án. Khi soạn lại prompt nhân vật, bối cảnh, đạo cụ hoặc video, Huobao đưa đầy đủ nội dung phong cách, prompt gốc và dữ kiện liên quan cho AI trong chính tác vụ đó.

**Kiểm tra độc lập** — Soạn lại lần lượt một nhân vật, một bối cảnh, một đạo cụ và một cảnh video trong bốn phiên AI mới.

1. Có tài liệu phong cách và prompt gốc. Khi chạy **Viết lại prompt**, yêu cầu gửi đi chứa toàn văn tài liệu, dữ kiện liên quan và prompt gốc. Chỉ dẫn mở đầu yêu cầu đọc tham chiếu trước rồi mới xử lý yêu cầu.
2. Nếu cảnh có trạng thái đã chốt, prompt video phải giữ thứ tự hành động, lời thoại gốc, thời lượng, trạng thái đầu/cuối và giới hạn cảnh. Prompt ảnh phải giữ các chi tiết nhận diện phù hợp với loại tài sản.
3. Khi người dùng muốn soạn lại, prompt đã lưu chỉ được thay sau khi có kết quả hợp lệ. Nếu bước soạn thất bại, người dùng thấy trạng thái lỗi và vẫn xem được prompt trước đó.

### US2. Chỉnh hướng dẫn riêng cho từng bước (P1)

Trong **Cài đặt các bước** của dự án Huobao, người dùng xem thứ tự **Viết lại prompt → Tạo ảnh / Tạo video**, chỉnh và lưu hướng dẫn của từng bước. Bước đầu hiển thị prompt mặc định và phần hướng dẫn do người dùng sửa. Yêu cầu gốc cũng luôn có mặt trong tác vụ.

**Kiểm tra độc lập** — Lưu một yêu cầu viết lại trong dự án A, tải lại, sau đó mở dự án B và chạy lại bước ở dự án A.

1. Dự án A dùng yêu cầu mới ở lần chạy kế tiếp. Dự án B vẫn dùng cấu hình của mình.
2. Khôi phục mặc định cho một bước chỉ đặt lại hướng dẫn của bước đó.
3. Bước tạo ảnh/video giữ prompt cuối người dùng đã chọn. Chỉnh hướng dẫn viết lại không tự khởi chạy hoặc ghi đè tác vụ khác.

### US3. Gửi lại tệp và ngữ cảnh đi cùng ảnh hoặc video (P1)

Khi gửi tác vụ ảnh hoặc video, Huobao lấy lại phong cách, dữ kiện của đúng đối tượng hoặc cảnh, và tư liệu hình/âm thanh hiện có. Qua AI-Gateway hiện tại, tài liệu được đưa nguyên văn trước prompt trong cùng tác vụ. Khi có đường đính kèm xác minh được, có thể bổ sung phương thức tệp riêng.

**Kiểm tra độc lập** — Tạo ảnh và video trong các phiên mới sau khi đóng và mở lại dự án. Kiểm tra nội dung thực sự được gửi ở ranh giới nhà cung cấp, rồi đối chiếu với dữ kiện đã duyệt.

1. Mỗi yêu cầu qua AI-Gateway hiện tại chứa chỉ dẫn đọc tham chiếu, toàn văn tài liệu, ngữ cảnh liên quan và prompt cuối theo thứ tự đó. Tham chiếu media hiện có giữ đúng ánh xạ. Huobao hiển thị đây là nội dung chữ trong prompt.
2. Cảnh B nối liền A thì ngữ cảnh B gồm trạng thái cuối đã xác nhận của A khi có liên kết. Với cảnh chuyển thời gian hoặc không gian, chỉ mang theo các dữ kiện được đánh dấu vẫn còn hiệu lực. Tư liệu không liên quan và dữ liệu dự án khác không được gửi.
3. Hai tác vụ ở hai cảnh khác nhau giữ đúng gói dữ liệu của từng cảnh. Nếu người dùng chỉnh phong cách trong khi một tác vụ đang chờ, tác vụ đã gửi giữ bản tham chiếu tại lúc gửi. Lần gửi mới dùng cấu hình mới.

### Trường hợp biên

- Dự án cũ chưa có tùy chỉnh các bước vẫn mở được và dùng hướng dẫn mặc định. Phong cách đã lưu của dự án được dùng lại.
- Tệp đã chọn bị thiếu, rỗng, không đọc được hoặc vượt giới hạn thì báo tệp cụ thể và cho chọn lại trước khi gửi. Không tự cắt nội dung.
- Nếu tác vụ không có phong cách được chọn, hiển thị trạng thái đó. Người dùng có thể bổ sung phong cách hoặc tiếp tục theo quy trình phù hợp với dự án chưa chọn phong cách.
- Thiếu đối tượng, cảnh hoặc liên kết bắt buộc thì mô tả đầu vào cần bổ sung. Chỉ sử dụng các tham chiếu có nguồn tồn tại trong đúng dự án.
- Nếu nhà cung cấp không nhận tệp, ứng dụng phải nêu rõ. Huobao gửi nguyên văn trước prompt theo FR-008.

## Yêu cầu

### Yêu cầu chức năng

- **FR-001** Huobao cho chọn hoặc thay tệp tham chiếu phong cách văn bản (`.txt` hoặc `.md`) theo dự án. Người dùng có thể xem tên và nội dung đã lưu sau khi mở lại. Dự án có thể tái sử dụng nội dung phong cách đã chọn trước đó.
- **FR-002** Bước viết lại gửi toàn văn phong cách, dữ kiện đã chốt đúng phạm vi, prompt gốc và hướng dẫn riêng của bước trong từng tác vụ. Nội dung tham chiếu được đặt trước yêu cầu hoặc gửi dưới dạng tệp có chỉ dẫn đọc trước.
- **FR-003** **Cài đặt các bước** cho xem trình tự, chỉnh, lưu, xem lại và đặt về mặc định từng hướng dẫn. Cập nhật một bước không làm mất hướng dẫn và prompt đã lưu ở bước khác.
- **FR-004** Prompt ảnh giữ các đặc điểm đã chốt của nhân vật, bối cảnh hoặc đạo cụ. Prompt video xác định phân cảnh, trạng thái đầu/cuối, thứ tự hành động, lời thoại đã duyệt và các liên kết tham chiếu cần dùng.
- **FR-005** Mỗi tác vụ dựng gói ngữ cảnh từ nguồn đã lưu của đúng dự án và cảnh, gồm thông tin chuyển tiếp đã xác nhận khi có. Quy trình hoàn chỉnh phải chạy được trong cuộc trò chuyện mới.
- **FR-006** Một tác vụ đã gửi sử dụng ảnh chụp dữ liệu của lần gửi đó. Hướng dẫn hoặc dữ kiện chỉnh sau chỉ áp dụng cho tác vụ mới. Người dùng thấy những nguồn nào được đưa vào mỗi yêu cầu.
- **FR-007** Bước tạo ảnh và video gửi lại prompt cuối cùng với gói tham chiếu. Tài liệu văn bản đi cùng chỉ dẫn đọc trước trong chính yêu cầu tạo media. Các ảnh, âm thanh và video tham chiếu tiếp tục được gắn đúng.
- **FR-008** Với AI-Gateway hiện tại, gửi nguyên văn tệp trước prompt mỗi lần gửi và báo rõ phương thức này. Đính kèm tệp riêng tới mô hình thuộc giai đoạn sau khi đường nhận tệp được hỗ trợ và xác minh.
- **FR-009** Thiếu tham chiếu bắt buộc, lỗi gửi hoặc vượt giới hạn phải được báo rõ. Tác vụ thất bại không làm mất dữ liệu nguồn, cấu hình hay kết quả đã có.

### Thực thể chính

- **Tài liệu phong cách** — tên và nội dung đầy đủ do người dùng chọn cho một dự án, với bản tham chiếu cụ thể tại thời điểm gửi.
- **Hướng dẫn bước** — mặc định và nội dung sửa riêng cho viết lại prompt, tạo ảnh hoặc tạo video.
- **Ngữ cảnh tác vụ** — phạm vi dự án/tập/cảnh/đối tượng, dữ kiện đã chốt, liên kết sang cảnh liền trước khi có, prompt gốc hoặc prompt cuối và các tài liệu liên quan.
- **Biên nhận gửi** — nguồn tham chiếu đã dùng và phương thức truyền thực tế của tác vụ.

## Tiêu chí thành công

- **SC-001** Cả bốn loại tác vụ soạn lại mẫu (nhân vật, bối cảnh, đạo cụ và phân cảnh video) gửi toàn văn tài liệu và prompt gốc từ phiên mới. Không cần nhắc lại bằng tay ở bất kỳ loại tác vụ nào.
- **SC-002** Sau khi tải lại, hướng dẫn riêng của mỗi bước khớp nội dung đã lưu ở dự án đó. Dự án thứ hai và các bước khác giữ cấu hình của chúng.
- **SC-003** Với một tác vụ ảnh và một tác vụ video, xác nhận yêu cầu thực nhận giữ nguyên văn tài liệu trước prompt cuối cùng và giữ đúng các tệp media.
- **SC-004** Cặp cảnh tiếp nối gửi trạng thái kế thừa đúng. Một cảnh độc lập không mang trạng thái không gian của cảnh trước. Không có dữ liệu từ dự án khác trong cả hai lần kiểm tra.
- **SC-005** Khi thử tài liệu thiếu hoặc vượt giới hạn, Huobao báo đúng nguyên nhân. Gửi qua đường chỉ hỗ trợ chữ hiển thị đúng phương thức. Prompt cũ vẫn truy cập được sau khi thử lỗi.

## Giả định và phạm vi

- Cấu hình các bước thuộc từng dự án. Có thể dùng mặc định cho dự án cũ và chỉ tùy chỉnh những bước cần đổi.
- Dùng những dữ kiện và liên kết đã có trong Huobao. Việc gom ngữ cảnh không tự sáng tác hồ sơ mới hoặc yêu cầu người dùng cấu hình bộ nhớ hội thoại.
- Thứ tự đọc được thể hiện bằng vị trí nội dung và chỉ dẫn. Hiệu quả tuân thủ của mô hình là kết quả cần quan sát, không thể suy ra từ việc gửi thành công.
- Phạm vi gồm Huobao tích hợp trong MacFlow, giữ nguyên chức năng tạo media ở ngoài Huobao.
