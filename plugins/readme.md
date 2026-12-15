# Bộ plugin Toonflow tiếng Việt

Nền mã nguồn: Toonflow v2.0.12 (`2112d7cd65374d11ce67f64790705618c261f597`).

## Các tệp cài đặt

Sau khi biên dịch, thư mục `plugins/dist/` chứa:

- `imageStudio.umd.js`: Xưởng tạo ảnh.
- `videoStudio.umd.js`: Xưởng tạo video.
- `huobaoDrama.umd.js`: Huobao Drama v5.0.4, kèm dịch vụ quản lý tài nguyên và kết nối AI.
- `promptLibrary.umd.js`: Thư viện prompt cộng đồng và cá nhân, mở thành mục riêng trong menu chính.

Cài từng tệp qua **Chợ plugin → Cài từ tệp → Node**. Bốn mục tương ứng xuất hiện trong menu trang chủ. Mỗi plugin được bật, tắt, gỡ và cập nhật bằng trình quản lý plugin hiện có. Bản vá menu và API trong phiên bản Toonflow này là điều kiện để mở plugin thành trang riêng.

Ứng dụng chỉ hiển thị tiếng Việt, bao gồm giao diện khởi động, cài đặt, biểu mẫu cấu hình động, thông báo và lỗi API. Các từ điển ngôn ngữ gốc được giữ lại để thuận tiện đồng bộ mã nguồn. Tên mô hình, khóa giao thức, mã nguồn và nội dung do người dùng nhập giữ nguyên ý nghĩa kỹ thuật.

Phông Be Vietnam Pro được đóng gói sẵn với các bộ ký tự Latin và tiếng Việt, các độ đậm 400/500/600/700. Giao diện chính và Huobao không cần tải phông từ Internet. Giấy phép SIL OFL nằm trong `packages/assets/fonts/license.txt` và bản dựng web giữ bản sao tại `/fonts/beVietnamProLicense.txt`.

## Hai nguồn cập nhật

Bước chờ chuyển phiên bản chỉ đếm yêu cầu ghi dữ liệu và tác vụ media. Các kết nối GET/HEAD/OPTIONS chỉ đọc, gồm kênh thông báo FFmpeg và trạng thái mô hình, không giữ bộ đếm. Trình cập nhật khóa thao tác ghi mới trước khi chờ; yêu cầu đang xử lý vẫn được chờ hoàn tất. Giao diện và nhật ký hiển thị số tác vụ media/yêu cầu ghi còn lại. Bộ đếm thiếu hoặc không hợp lệ sẽ dừng cập nhật trước khi áp dụng.

Nếu server cũ kẹt ở “Chờ tác vụ” dù không tạo nội dung, hãy đóng các tab Toonflow nhưng giữ terminal server chạy: các kênh theo dõi nền sẽ ngắt và lượt cập nhật đang chờ có thể tiếp tục. Bản vá chỉ có hiệu lực sau khi server mới khởi động; trong lượt nâng cấp từ bản cũ lên bản vá này cũng cần đóng tab sau khi bắt đầu cập nhật. Không cần xóa lịch sử, dữ liệu hay bỏ qua tác vụ thực. `updateLocal.js` mới nhận diện bộ đếm cũ và ghi hướng dẫn vào trạng thái/nhật ký.

Mở **Cài đặt → Giới thiệu → Cập nhật ứng dụng**. Có hai bảng và hai nút kiểm tra riêng: bản phát hành `HBAI-Ltd/Toonflow-app` của tác giả và nhánh trong `mktminhqpbga-glitch/ToonFlow-App`. Bảng tùy chỉnh mặc định theo nhánh đang chạy; có thể đổi nhánh trước khi kiểm tra. Trạng thái từng nguồn được lưu riêng, so sánh bằng commit, không chỉ số phiên bản.

Tự tải và khởi động lại dành cho bản server chạy từ Git trên macOS/Linux có Git và Bun. Sau khi kéo mã và biên dịch lần đầu, khởi động bằng lệnh có sẵn:

```sh
appVersion=2.0.12 bun run build:server
appVersion=2.0.12 bun run start:server
```

Lệnh khởi động mở trình quản lý server tích hợp; các lần khởi động sau sử dụng phiên bản đã được kích hoạt gần nhất. Server chạy trực tiếp từ `build/server/index.js` vẫn dùng được ứng dụng nhưng cần chuyển sang lệnh quản lý trên để tự cập nhật. Bản desktop đóng gói tiếp tục dùng trình cập nhật gói cài đặt của tác giả; cập nhật repo tùy chỉnh cần bản server từ Git.

Khi bấm **Cập nhật và chạy lại**, ứng dụng tự sao lưu thay đổi mã nguồn cục bộ, kể cả tệp mới chưa commit, sau đó tải đúng commit đã kiểm tra vào thư mục riêng. Các thay đổi được áp dụng và tạo commit riêng trong thư mục cập nhật, rồi ghép với bản mới; thư mục mã nguồn ban đầu và Git index của nó không bị thay đổi. Không cần tự commit hoặc dùng Git stash. Bản sao có bản vá working tree, bản vá staged, các tệp chưa theo dõi và dấu SHA-256. Tệp bị Git bỏ qua như dữ liệu, node_modules, .env không bị tự thêm vào commit. Bản sao nằm tại `sources/<mã-giao-dịch>` trong thư mục quản lý cập nhật; giao diện hiện đường dẫn để khôi phục, không tự xóa bản sao này.

Bảng cập nhật hiển thị riêng commit nguồn đã áp dụng, commit sau khi ghép trong bản build, mã build và thời điểm biên dịch. Thông tin này được nhúng trong server lúc build, không lấy Git HEAD làm bằng chứng duy nhất; Git của thư mục được hiển thị riêng. Khi chuyển bản, trình cập nhật đối chiếu cả mã lần khởi động và thông tin build do server mới trả về. Bản server cũ chưa có thông tin sẽ báo rõ, không tự suy đoán. Trạng thái hai nguồn được tính lại theo lịch sử của bản đang chạy, kể cả khi commit nguồn là tổ tiên của commit ghép.

Trong lúc cập nhật có các bước, tổng thời gian và thời gian của giai đoạn hiện tại. Mở **Nhật ký cập nhật** để xem đầu ra cài thư viện và biên dịch theo thời gian thực; giao diện chỉ tải tối đa 64 KB cuối, chỉ làm mới khi nhật ký đang mở. Nhật ký gốc nằm tại `<mã-giao-dịch>.log` trong thư mục quản lý. API chỉ dành cho kết nối cục bộ và che các mẫu token/xác thực thông dụng trước khi trả nội dung. Đóng rồi mở lại bảng vẫn theo dõi giao dịch đang chạy; trình duyệt lưu mã giao dịch trong phiên để tải lại giao diện sau khi cập nhật xong. Chưa chạy các chức năng AI chỉ để kiểm tra bản mới.

Ứng dụng cài dependencies và biên dịch cả ứng dụng/plugin trước khi dừng server. Các tệp đóng gói do dự án tạo trong `plugins/dist` (bốn plugin và công cụ nâng cấp) được sao lưu nhưng biên dịch lại từ mã nguồn mới, tránh xung đột giả do khác bản Bun hoặc công cụ build. Nếu có xung đột mã nguồn, giao diện báo tên tệp và dừng trước bước áp dụng. Nếu có sửa đổi cục bộ mới trong lúc biên dịch, ứng dụng yêu cầu cập nhật lại để thu thập bản mới nhất. Trình cập nhật chờ các yêu cầu và tác vụ media đang chạy hoàn tất, khóa thao tác mới, dừng dịch vụ Huobao đã đăng ký, kiểm tra dung lượng rồi sao lưu thư mục dữ liệu. Dữ liệu và cấu hình dùng cùng đường dẫn tuyệt đối, không chép cấu hình mặc định lên cấu hình cá nhân.

Nếu đang chạy bản cũ còn chặn khi có thay đổi chưa commit, tải tệp `plugins/dist/updateLocal.js` từ nhánh phát triển và chạy bằng Bun trên cùng máy với server đang chạy. Ví dụ: `bun /duong/dan/updateLocal.js http://127.0.0.1:3000`. Đây là công cụ nâng cấp một lần, không phải plugin để nhập vào Chợ plugin. Nó dùng đúng nhánh và dữ liệu của server, tự tạo bản sao mã nguồn, rồi sử dụng cùng luồng tải, biên dịch, chạy lại và khôi phục. Có thể xem cách dùng bằng `bun updateLocal.js --help`. Số phiên bản mặc định được đọc từ `appVersion.json`; không còn rơi về 2.0.0 khi thiếu biến môi trường lúc build.

Nếu bản đang chạy báo `fatal: a branch named 'toonflowManaged' already exists`, hãy tải lại `updateLocal.js` mới nhất và chạy lệnh trên khi server vẫn đang hoạt động. Đây là lỗi của trình cập nhật cũ khi clone từ một phiên bản đã được quản lý; bấm lại nút trên bản cũ vẫn dùng tiến trình cập nhật cũ. Công cụ mới tạo lại nhánh nội bộ chỉ trong thư mục staging vừa clone, giữ nguyên checkout đang chạy và các bản sao. Sau khi nâng cấp thành công, những lần sau tiếp tục dùng nút **Cập nhật và chạy lại** trong ứng dụng. Không cần xóa nhánh, xóa bản cài, dọn dữ liệu hoặc dùng Git stash để khắc phục lỗi này.

Nếu khởi động bản mới thất bại, trình quản lý chuyển lại bản trước và bản sao dữ liệu. Dữ liệu phát sinh từ lần khởi động lỗi được chuyển sang thư mục riêng trong bản sao thay vì xóa. Nếu không khôi phục được, trạng thái báo rõ và giữ bản sao để xử lý. Các dự án nằm ngoài thư mục dữ liệu không bị chuyển hoặc dọn bởi trình cập nhật.

Thư mục quản lý là `.toonflowUpdates/<mã-thư-mục-dữ-liệu>` nằm cạnh thư mục dữ liệu. Mỗi giao dịch có nhật ký riêng; `server.log` chứa nhật ký của server được quản lý. Nút dọn dẹp chỉ liệt kê các bản chương trình và bản sao dữ liệu do trình cập nhật tạo. Mỗi mục có đường dẫn, dung lượng và yêu cầu nhập xác nhận riêng. Không tự xóa dữ liệu; bản đang chạy, bản trước và bản sao cần để khôi phục được bảo vệ.

## Kho và mô hình AI dùng chung

Chọn dự án ngay trên đầu mỗi trang plugin. Cấu hình nhà cung cấp tại **AI văn bản** và **AI ảnh và video**; hai xưởng sử dụng trực tiếp SDK AI, hàng đợi bền vững và tệp workspace của Toonflow.

Kết quả có thể tải bản gốc, lưu vào thư viện chung hoặc đưa lên Canvas. Hai xưởng cũng hoạt động như node Canvas: nhận ảnh, video, tệp và văn bản ngữ cảnh qua cổng vào; cổng ra được cập nhật khi tạo xong.

Hai plugin xưởng phiên bản 1.3.1 dùng cùng ngôn ngữ giao diện, màu và điều khiển của Toonflow. Bảng thông số có ba phần Thiết lập / Phong cách / Tham chiếu; vùng giữa dành cho sản phẩm; ô prompt và nút tạo giữ ở đáy vùng làm việc. Lịch sử tác vụ được ghim cố định ở cột trái, luôn hiển thị và không có nút đóng/thu gọn; phần thiết lập ở bên phải. Chọn tác vụ không đóng lịch sử. Trên màn hình hẹp, phần thiết lập cũng mở thành bảng phủ theo yêu cầu để giữ chỗ cho kết quả và prompt. Tham chiếu có số thứ tự và nút đổi thứ tự; ảnh đầu/cuối của video được lấy theo thứ tự đã chọn. Giữ hàng chờ, thumbnail ảnh/video/TXT, năm bản nháp, ước tính giá, dùng lại thông số, lưu kho và Canvas.

AI văn bản và AI media tải riêng. Cửa sổ viết prompt tải lại danh mục văn bản khi mở, có trạng thái đang tải/lỗi/chưa cấu hình, nút tải lại và mở đúng Cài đặt AI văn bản. Danh mục tự nhận thông báo cấu hình thay đổi và khi quay lại trang. Khi chưa từng chọn, dùng lựa chọn đã ghi nhớ hoặc mô hình đầu tiên khả dụng; mô hình đã lưu nhưng bị gỡ sẽ yêu cầu chọn lại. Không dùng mô hình ảnh/video thay cho AI văn bản. Prompt đề xuất được xem và sửa trước khi áp dụng, giữ ý tưởng gốc và không tự phát lệnh tạo media.

Hàng chờ tạo trực tiếp chạy trong dịch vụ của từng plugin, tối đa 1–10 yêu cầu cùng lúc theo cài đặt. Biên nhận nằm trong `pluginData/<tên-plugin>/<mã-workspace>/mediaQueue.json`, dùng tác vụ media bền vững của Toonflow. Đóng bảng xưởng vẫn tiếp tục các tác vụ đã được server nhận; mở lại sẽ đọc cùng mã để lấy trạng thái/kết quả. Tác vụ chưa xác nhận có nút Kiểm tra lại; Chạy lại một tác vụ thất bại tạo mã mới. Tắt/gỡ plugin dừng bộ điều phối, giữ biên nhận; các yêu cầu đã gửi vẫn thuộc cơ chế tác vụ media của host. Khi ứng dụng chuyển phiên bản, bộ điều phối tham gia khóa chờ tác vụ để không phát sinh yêu cầu mới trong lúc sao lưu.

Cần cập nhật mã nguồn Toonflow cùng đợt trước khi cài hai tệp plugin 1.3.1, vì host bổ sung các khả năng hàng chờ dùng chung. Bản ứng dụng vẫn là 2.0.12. Không cần cài thêm ứng dụng hoặc dịch vụ trung gian cho hai xưởng tạo trực tiếp.

Yêu cầu được kiểm tra trước khi tạo bản ghi lịch sử mới. Directory là ngữ cảnh dự án, được kiểm tra riêng rồi loại khỏi payload media nghiêm ngặt; lịch sử cũ vẫn được chấp nhận. Chỉ trạng thái có dấu receiptMissing từ kho tác vụ gốc mới hiển thị “Chưa gửi tới AI”. Các lỗi HTTP 404 của nhà cung cấp không được dùng để suy ra mất biên nhận hoặc tự gửi lại. Nút gửi yêu cầu đã lưu dùng cùng ID; backend đối chiếu nội dung và từ chối nếu đổi yêu cầu dưới cùng ID. Hàng chờ trống không giữ khóa xử lý sau khi hoàn tất.

Lịch sử và bản nháp được lưu tại `studioHistory/imageStudio.json` hoặc `studioHistory/videoStudio.json` trong dự án. Mỗi yêu cầu được lưu ID trước khi gửi. Mất kết nối sẽ giữ ID để khôi phục; tạo lại một tác vụ đã thất bại là thao tác riêng. Việc lưu dùng kiểm tra phiên bản tệp để tránh ghi đè lịch sử từ cửa sổ khác.

Tệp `.txt` và nội dung phong cách được chèn đầy đủ trước prompt cho các giao thức chưa nhận tệp văn bản riêng. Giới hạn mỗi tài liệu là 100 KB; tài liệu vượt giới hạn được báo lỗi thay vì cắt bớt. Mỗi tác vụ có danh sách tham chiếu được đánh số. Prompt, mô hình, tỷ lệ, kích thước, thời lượng và tham chiếu được chụp lại theo từng tác vụ.

## Thông số ảnh trong Canvas và xưởng

Canvas và xưởng ảnh dùng chung bộ chọn tỷ lệ, độ phân giải và chất lượng. Các tỷ lệ phổ biến cùng 1K/2K/4K vẫn chọn được khi mô-đun không khai báo imageRatios/imageSizes; lựa chọn cũ được giữ lại. Mỗi nút ghi rõ Qua API hoặc Qua prompt. Chất lượng mặc định không ép thay đổi; mô-đun không có cấu hình chất lượng sẽ có lựa chọn Thấp/Trung bình/Cao để gửi qua prompt.

Server đối chiếu với khả năng của mô-đun trước khi gọi tạo ảnh: thông số được khai báo hỗ trợ đi qua trường API tương ứng; giá trị chưa được khai báo được ghi đầy đủ cuối prompt và không ép vào trường API không hỗ trợ. Chất lượng dùng chung được lưu trong other.quality, chỉ chuyển thành trường quality của nhà cung cấp khi mô-đun có quy tắc tương ứng. Cơ chế này áp dụng ở tầng gửi ảnh chung, bao gồm Canvas, xưởng và các tác vụ Huobao dùng cùng host. Không tự thử gửi lại sau lỗi nhà cung cấp. Gửi qua prompt là yêu cầu cho AI, không bảo đảm đúng số pixel hoặc vượt giới hạn thực của mô hình. Cần cập nhật server, node tạo ảnh Canvas và hai plugin cùng đợt.

## Kho phong cách chung

Hai xưởng và Huobao cùng dùng thư mục `assets/styles/` trong dữ liệu Toonflow. Mỗi phong cách là một tệp UTF-8 `<uuid>.txt`: dòng đầu `# Tên phong cách`, dòng trống, rồi toàn bộ tài liệu. Bộ chọn có tìm kiếm, tạo/sửa, nhập .txt và áp dụng; dữ liệu phong cách cũ trong nháp vẫn là bổ sung riêng, có thể lưu vào kho chung. Không có thao tác tự xóa phong cách.

Mỗi lần viết prompt hoặc tạo ảnh/video đọc lại tài liệu đã chọn, chèn đủ nội dung trước yêu cầu, đánh số tham chiếu và ghi rõ thông số đầu ra. Yêu cầu được đưa vào hàng chờ đã là bản chụp cố định; sửa phong cách sau đó không sửa các tác vụ đã gửi. Tạo lại tác vụ giữ yêu cầu cũ. Dùng lại nháp từ một tác vụ mới khôi phục phong cách/tham chiếu của bản chụp. Tệp phong cách tối đa 100 KB; lỗi đọc hoặc thiếu tệp sẽ dừng trước khi gửi. Việc lưu dùng revision và hàng ghi chung giữa các plugin để từ chối lưu đè từ cửa sổ cũ.

Trong Huobao có cùng bộ chọn tại cài đặt kết nối. Sau khi chọn, bấm Lưu và đồng bộ cấu hình. Kho chung cũng được đưa vào danh sách phong cách dự án của Huobao khi mở/đồng bộ plugin. Phong cách dự án liên kết từ kho chung được đọc lại khi tạo media, không phụ thuộc nội dung lưu đệm trong SQLite. Các phong cách riêng và dữ liệu Huobao trước đó vẫn được giữ nguyên.

## Thư viện prompt dạng plugin

Cài `promptLibrary.umd.js` bằng trình quản lý Node như các plugin khác. Thư viện có mục riêng trong menu chính, xem được khi chưa chọn dự án. Chọn dự án khi cần đưa prompt hoặc ảnh tham chiếu sang hai xưởng/Canvas. Model, tỷ lệ, độ phân giải và thời lượng hiện có không bị tự thay bằng gợi ý trong mẫu.

Thư viện khôi phục bảy nguồn JSON của bản MacFlow trước: Banana Prompt Quicker, DavidWu GPT Image 2, Freestylefly GPT Image 2, Awesome GPT Image, Awesome GPT-4o, YouMind GPT Image 2 và YouMind Nano Banana Pro. Có 28 mẫu công khai đi kèm để mở ngay khi chưa tải nguồn; dữ liệu lấy nguyên từ các tệp `research/prompt-library-samples` của commit `e572b4d7c9acee5bd9a542395a754c9760d94c84`, giữ tên tác giả, bài nguồn và URL ảnh. Nguồn cập nhật trong nền, tối đa hai lượt tải đồng thời, giữ bộ nhớ đệm nếu lỗi; tự kiểm tra lại dữ liệu cũ hơn sáu giờ.

Có tìm kiếm, lọc nguồn/thẻ, phân trang 24 mẫu, yêu thích, tạo/nhân bản/sửa/xóa prompt cá nhân, bật/tắt và thêm/sửa/xóa nguồn JSON tùy chỉnh. Xóa cần xác nhận đúng mục; cập nhật có kiểm tra revision để tránh ghi đè thay đổi từ cửa sổ khác. Nút dùng prompt có thể đưa sang xưởng ảnh, xưởng video hoặc tạo một tệp Canvas mới với node ảnh tham chiếu được nối sẵn. Chỉ tải ảnh tham chiếu khi người dùng chọn dùng ảnh; trình tải dùng bộ kiểm tra URL công khai và giới hạn kích thước của Toonflow. Chuyển sang xưởng không tự tạo media; nếu có bản nháp thì chờ người dùng chọn áp dụng.

Tiêu đề công khai từ bảy nguồn có sẵn được dịch tiếng Việt bằng dịch vụ Google Translate giống luồng cũ và lưu đệm trên máy; nếu không dịch được thì giữ tên nguồn. Tiêu đề kho cá nhân và nguồn tùy chỉnh không gửi đến dịch vụ này. Dịch đầy đủ prompt là thao tác riêng, chỉ gọi AI văn bản đã chọn khi người dùng bấm nút; bản nguồn được giữ nguyên.

Dữ liệu riêng của plugin ở `pluginData/promptLibrary/library.json`, dùng chung giữa các dự án; cache từng nguồn được lưu riêng. Khi mở lần đầu, plugin đọc và sao chép các tệp nguồn/cá nhân/yêu thích/cache từ thư mục `promptLibrary/` cũ cùng thư mục dữ liệu Toonflow nếu có, không sửa hoặc xóa tệp gốc. Gỡ plugin không xóa các dữ liệu này. Phần thư viện và dịch vụ lưu trữ nằm trong tệp plugin; host chỉ cung cấp điểm mở rộng trang, workspace, AI và tải tài nguyên dùng chung.

## Huobao tích hợp

Mở **Huobao Drama** từ menu MacFlow. Plugin tự chuẩn bị tài nguyên và khởi động; nút **Mở Huobao** kết nối lại nếu đã dừng. Lần đầu plugin tải đúng mã nguồn v5.0.4, kiểm tra SHA-256, bổ sung tiếng Việt và kết nối Toonflow, rồi cài thư viện và biên dịch. Cần Internet để tải mã nguồn và thư viện. Plugin dùng Node.js 22 LTS và npm; trên macOS/Linux sẽ tải runtime riêng nếu cần. Node.js tải tự động được kiểm tra SHA-256 theo bản phát hành chính thức.

Nguồn được chốt tại commit `9c08538cc380f0c397cc8a793573cacdf35dcb44`; SHA-256 gói mã nguồn: `d41ae0bf6ae773484607a19fcc5b444182fe2394c627131af92b22d3c870c3b1`.

Huobao mở ngay trong MacFlow qua `/api/pluginPages/proxy/huobaoDrama/<mã-workspace>/`, cùng địa chỉ/cổng của ứng dụng. Bộ xử lý Node chạy bằng cổng loopback riêng có khóa ngẫu nhiên, chỉ proxy được cấp quyền bởi MacFlow mới truy cập API/media; trình duyệt không chuyển sang cổng đó. Proxy kiểm tra plugin được bật, nguồn trang và quyền workspace trước khi chuyển API, tệp multipart, luồng SSE và video Range. Cần cập nhật cả server và tệp plugin để có điểm mở rộng proxy/kho chung.

Khi đã chọn dự án, Huobao mặc định phủ toàn bộ vùng ứng dụng với một thanh điều khiển nhỏ. Nút **Thu về Toonflow** hiện lại menu và bộ chọn dự án; **Toàn màn hình** mở rộng lại. Phóng/thu chỉ đổi bố cục, giữ nguyên iframe và trang Huobao đang mở. AI, phong cách, các bước và vị trí dữ liệu nằm trong bảng **Cài đặt tích hợp** bên phải.

Cấu hình từng bước, tài liệu phong cách và mô hình được lưu bằng nút **Lưu và đồng bộ cấu hình**. Huobao chỉ thực thi bằng các mô hình hiện có của MacFlow; cấu hình Huobao độc lập cũ vẫn được giữ trong SQLite. Khóa nhà cung cấp ở lại MacFlow. Khi chọn tải ảnh/tệp, bộ chọn cho phép lấy từ máy hoặc kho Toonflow.

Ảnh, video, âm thanh tải lên và sản phẩm Huobao được lưu trực tiếp trong kho tài nguyên MacFlow, mục `plugins/huobaoDrama/<mã-workspace>/`. Thư mục `static` của Huobao liên kết đến kho chung để các đường dẫn trong dự án cũ tiếp tục hoạt động. Lần chuyển đầu sao chép không ghi đè, kiểm tra nội dung tệp cùng tên và giữ nguyên thư mục gốc dưới tên `staticBeforeMacflow…`; nếu lỗi sẽ dừng và giữ dữ liệu. Việc dọn tệp dựa trên tham chiếu riêng của Huobao bị chặn để không xóa nhầm tài nguyên MacFlow đang dùng. Dự án và cấu hình Huobao vẫn có định dạng riêng, không biến thành tệp Canvas.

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
