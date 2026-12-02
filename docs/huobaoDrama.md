# Chạy Huobao Drama với MacFlow

MacFlow phục vụ Huobao qua cùng địa chỉ `http://127.0.0.1:3000/huobao/`. Đường dẫn giao diện, API và tư liệu đều đi qua MacFlow. Cổng riêng của Huobao chỉ dùng nội bộ; khi dùng Docker không cần công bố cổng 5679.

Trên Mac Intel, cài hoặc nâng cấp bộ Huobao từ thư mục MacFlow (giữ toàn bộ dữ liệu trong `TOONFLOW_DATA_DIR/huobaoDrama`). Sau khi cập nhật mã MacFlow, chạy lại bước chuẩn bị để dựng bản Huobao mới từ submodule đã ghim:

```sh
git submodule update --init services/huobaoDrama/upstream
TOONFLOW_DATA_DIR=/đường/dẫn/dữ/liệu/macflow bun scripts/prepareHuobao.ts
TOONFLOW_DATA_DIR=/đường/dẫn/dữ/liệu/macflow bun run start:managed
```

MacFlow tự mở Huobao khi bộ cài đã sẵn sàng. Nếu đã có một MacFlow chạy ở cổng 3000, cần dừng đúng tiến trình quản lý cũ trước khi bật bản mới. Lệnh chuẩn bị dựng một bộ cài riêng, chỉ đổi `activeBundle.json` sau khi áp dụng các bản vá và dựng thành công. Bộ cài cũ được giữ lại; dữ liệu phim, cấu hình mô hình, token và workspace không bị ghi đè. Phiên bản hiển thị lấy từ `desktop/package.json` của commit upstream đã xác minh thay vì phiên bản backend 1.0.0. Không gửi tác vụ AI. Trong chế độ `start:managed`, Cài đặt → Giới thiệu của MacFlow và mục Cập nhật bản tích hợp MacFlow trong Cài đặt Huobao đều dùng kênh phát hành `release/macflow`. Bộ cập nhật dựng MacFlow và Huobao ở thư mục riêng, áp dụng bản vá tích hợp, chờ tác vụ hoàn tất rồi khởi động lại cả hai dịch vụ. Nếu bản mới không khởi động được, launcher mở lại bộ mã trước. Khi khởi động launcher mới với bộ Huobao cũ, launcher tự dựng lại bộ Huobao để bổ sung giao thức chờ tác vụ. Nếu chạy Huobao qua dịch vụ ngoài, hãy cập nhật dịch vụ đó theo cách triển khai tương ứng. Không dùng Docker hoặc bộ cài Huobao độc lập cho chế độ này.

**Tổng quan → Phim ngắn** mở Huobao Drama ngay trong tab hiện tại. Chọn **← MacFlow** ở đầu trang Huobao để quay lại. Khi Huobao chưa chạy, MacFlow hiện nút **Thử lại** và đường dẫn đến bảng phân cảnh đã lưu. Các bảng cũ cũng mở trực tiếp ở `/#/shortDrama/storyboard`. [Hướng dẫn bảng phân cảnh MacFlow](shortDrama.md)

Repo gốc được ghim dưới dạng Git submodule tại `services/huobaoDrama/upstream` tới commit `24d4c17612e71cf10c8eeb1a8b6439afa73e2c07` (mã nguồn 4.0.12, mới hơn release v4.0.11). Tiếng Việt là mặc định cho giao diện và nội dung AI của bản tích hợp. Nếu đã lưu lựa chọn khác, chọn **Tiếng Việt** ở đầu trang Huobao. Các mẫu AI tiếng Việt đi kèm dùng được cả với bản đã cài. Huobao đọc mẫu người dùng đã lưu bằng tiếng Việt trước khi dùng mẫu đi kèm. Huobao Drama theo giấy phép CC BY-NC-SA 4.0. Tuân thủ điều kiện phi thương mại, ghi công và chia sẻ tương tự khi phân phối phần Huobao đã chỉnh. [Repo Huobao Drama](https://github.com/chatfire-AI/huobao-drama/tree/24d4c17612e71cf10c8eeb1a8b6439afa73e2c07) · [Giấy phép](https://github.com/chatfire-AI/huobao-drama/blob/24d4c17612e71cf10c8eeb1a8b6439afa73e2c07/LICENSE)

## Chạy hai dịch vụ bằng Docker

Từ repo MacFlow, lấy mã của Huobao ở đúng commit.

```sh
git submodule update --init --recursive services/huobaoDrama/upstream
```

Để mở cầu nối AI qua Docker, thêm các biến sau vào tệp `.env` cục bộ của MacFlow. Dùng một chuỗi riêng tạo bằng `openssl rand -hex 32` cho `MACFLOW_HUOBAO_TOKEN`. Giữ nguyên các dòng cấu hình đã có khi cập nhật tệp. Trên Mac dùng `start:managed`, khóa được tạo và giữ trong thư mục dữ liệu riêng nếu chưa cấu hình.

```dotenv
MACFLOW_HUOBAO_TOKEN=
MACFLOW_HUOBAO_PROJECT=myProject
```

`myProject` là thư mục trong vùng `workspaces` của MacFlow dùng cho hàng chờ và kết quả từ API Huobao. Với bộ Docker đi kèm, thư mục này được tạo sẵn. Có thể đặt tên một thư mục dự án khác đã tồn tại.

```sh
docker compose -f compose.yaml -f composeHuobao.yaml up -d --build
```

Chạy lại lệnh trên sau khi cập nhật Git để cả MacFlow và Huobao có phần chọn mô hình và kho ảnh mới. MacFlow mở tại `http://127.0.0.1:3000`, Huobao mở tại `http://127.0.0.1:3000/huobao/`. Docker dùng hai volume riêng cho dữ liệu của Huobao và MacFlow. Nếu mở bằng địa chỉ khác, đặt `MACFLOW_PUBLIC_URL` theo gốc của MacFlow. Dùng Huobao trong mạng riêng dành cho người được phép dùng các dự án, mô hình và kho ảnh MacFlow.

## Dùng lại mô hình MacFlow

1. Cài và kiểm tra mô hình ở phần Cài đặt của MacFlow. Mô hình văn bản dùng với Agent Huobao cần hỗ trợ gọi công cụ. Chọn mô hình ảnh/video có khả năng nhận đúng tư liệu tham chiếu và thông số bạn sẽ dùng.
2. Trong Huobao, mở **Cài đặt → Dịch vụ AI → Mô hình từ MacFlow**, chọn các mô hình cho **Viết kịch bản**, **Tạo ảnh** và **Tạo video**, rồi bấm **Lưu mô hình**. Các tập mới ưu tiên cấu hình MacFlow. Trong tập đã tạo trước đó, có thể chọn **MacFlow** ở bộ chọn mô hình trên đầu màn hình của tập.
3. Khóa nhà cung cấp được lưu trong MacFlow. Huobao dùng kết nối giữa hai dịch vụ để gửi ảnh/video vào hàng chờ MacFlow. Kết quả được lưu trong dự án đã cấu hình và Huobao tải bản sao vào kho của phim.

Cầu nối dùng một cấu hình chung cho MacFlow tự vận hành. Chỉ lưu `MACFLOW_HUOBAO_TOKEN` trong cấu hình của hai dịch vụ. Khi thay mã, khởi động lại hai dịch vụ và bấm **Lưu mô hình** trong Huobao để cập nhật kết nối.

## Thêm ảnh trong Huobao

Mở một tập, chọn **Tư liệu** rồi bấm **Tải lên** ở nhân vật, bối cảnh hoặc đạo cụ. Chọn **Tải ảnh từ máy** hoặc **Chọn từ Kho MacFlow**. Khi lấy từ Kho, chọn ảnh để xem trước rồi bấm **Dùng ảnh này**. Huobao lưu một bản sao trong dự án phim. Ảnh đó có thể được chọn trong danh sách tư liệu tham chiếu khi tạo clip của cảnh. Kho MacFlow hỗ trợ PNG, JPEG và WebP tối đa 50 MiB cho thao tác này.

## Kết nối với một Huobao đã chạy sẵn

Đặt `TOONFLOW_HUOBAO_ORIGIN` ở máy chủ MacFlow thành URL gốc của Huobao, ví dụ `http://127.0.0.1:5679`. Đặt `TOONFLOW_HUOBAO_PUBLIC_URL` thành địa chỉ Huobao mà trình duyệt mở được và `TOONFLOW_HUOBAO_PROJECT` thành tên dự án MacFlow nhận tác vụ. Dùng cùng giá trị `TOONFLOW_HUOBAO_MACFLOW_ORIGIN` (địa chỉ MacFlow mà Huobao truy cập được) và `TOONFLOW_HUOBAO_TOKEN` ở cả hai dịch vụ. Huobao cũng dùng `HUOBAO_PUBLIC_ORIGIN` cho địa chỉ trình duyệt mở và `TOONFLOW_PUBLIC_URL` cho nút quay lại MacFlow. Để tham chiếu video hoặc âm thanh cục bộ, đặt `PUBLIC_BASE_URL` của Huobao thành URL gốc mà MacFlow truy cập được. Bộ Docker tự đặt các địa chỉ nội bộ này.

Nếu tự dựng từ mã nguồn Huobao, áp dụng cả `prepareLocale.cjs` và `prepareMacFlow.cjs` lên bản sao của mã nguồn đã ghim trước khi dựng giao diện và chạy máy chủ Huobao.
