# Kết quả quét mã nguồn — 04/12/2026

Nền kiểm tra: nhánh `feat/vietnamese-studio-plugins`, commit `461e730`. Giữ Toonflow 2.0.12 và Huobao 5.0.4.

## Phạm vi thực tế

- Lập danh mục toàn bộ 3.006 tệp Git theo dõi tại thời điểm bắt đầu; bao gồm ứng dụng, thư viện dùng chung, nodes, tools, extensions, bốn plugin tùy chỉnh, cài đặt, cập nhật và mã native.
- Sau bổ sung, phân tích cú pháp 2.248 tệp TypeScript/JavaScript/Vue nguồn; không phân tích lại JavaScript đã minify trong `plugins/dist` như mã nguồn. Các bundle được dựng lại từ nguồn.
- Đọc và kiểm tra 487 tệp JSON/JSONC, gồm cấu hình và từ điển. `apps/web/tsconfig.json` có chú thích JSONC hợp lệ, không phải JSON hỏng.
- Đối chiếu các thông điệp mà bộ trích xuất nhận diện trong toàn bộ 288 tệp Vue với từ điển riêng của plugin và từ điển dùng chung. Kết quả: không còn khóa thiếu trong tập này. Đây không phải bằng chứng rằng mọi chuỗi động từ bên ngoài đã được dịch.
- Đối chiếu tên hiển thị của 81.310 mục tài nguyên 3D và biến thể: không còn tên chứa chữ Hán sau bộ dịch tên dựng sẵn. Nội dung và tên do người dùng đặt được giữ nguyên.
- Kiểm tra thêm chuỗi trong Swift, C++, ArkTS, C#, Java, NSIS, shell, cấu hình và workflow. Tệp ảnh, phông, DLL và keystore chỉ được lập danh mục; không coi chúng là mã nguồn văn bản.

## Lỗi đã sửa

| Vấn đề | Thay đổi |
| --- | --- |
| Proxy Huobao dùng Buffer không tương thích BodyInit của bộ kiểu DOM/mobile | Chuyển sang Uint8Array giữ đúng byteOffset/byteLength; trường hợp SharedArrayBuffer dùng bản sao phù hợp. |
| Extensions tài liệu chưa có đường đóng gói bản dịch | Thêm pluginI18n vào extScaffold và từ điển riêng cho canvasNode, image, md, media, txt. |
| Một số nhãn/tooltip điều khiển video còn thiếu | Bổ sung 18 thông điệp cho xem trước, chọn đoạn, phát/dừng và kiểm tra tham chiếu. |
| Bảng trình duyệt được nhập trực tiếp bởi ứng dụng nên chưa qua bộ dịch plugin | Dùng bộ dịch riêng của công cụ cho cả bảng trình duyệt và lỗi runtime; truyền thông báo vào callback chạy trong trang thay vì tham chiếu hàm của server. |
| Thông báo ASR, FFmpeg, tải/kết nối plugin và lỗi hệ thống còn nguyên văn | Bổ sung từ điển tại đúng gói và dịch ở các điểm hiển thị. Tổng cộng 454 mục từ điển mới/thay đổi trong lượt này. |
| Nhập giọng nói ở Agent và studio 3D ép tiếng Trung | Bỏ cấu hình zh-CN tại hai nơi gọi; mặc định nhận dạng theo ngôn ngữ giao diện, tiếng Việt dùng vi-VN. |
| Native macOS/Linux/HarmonyOS còn thông báo tiếng Trung | Việt hóa chuỗi cài đặt, khởi động, tải runtime và báo lỗi; giữ tham số, mã lỗi, đường dẫn và kiểm tra toàn vẹn. |
| Build ESM và phụ thuộc dịch thuật không đầy đủ | Dùng đường dẫn index.ts rõ ràng trong entry Vue; khai báo i18n cho các gói dùng trực tiếp, gồm pluginServer. |

## Xác minh

- Đã chạy các lệnh typecheck hiện có của 55 gói: 54 gói qua sau khi sửa proxy; desktop còn thiếu SDK Hutch như mô tả bên dưới.
- Kiểm tra riêng `packages/providers` bằng tsc vì gói không có script typecheck. `modelIcons` không có script/tsconfig riêng; được biên dịch qua web. Không coi lần gọi script không tồn tại của gói này là lỗi sản phẩm.
- Chạy lại typecheck cho các phần chịu ảnh hưởng. Kiểm tra placeholder số và cú pháp ICU của 454 mục từ điển bổ sung: không phát hiện sai lệch.
- Build đầy đủ server, giao diện, nodes, tools, extensions và bốn plugin tùy chỉnh; kết quả cuối cùng được ghi trong PR. Kiểm tra cú pháp hai shell installer bằng sh -n.
- Không chạy bộ test, không thêm tệp test/tự kiểm tra, không gọi API AI thật. Không chạy nâng cấp/xóa dữ liệu trên máy cá nhân.

## Phát hiện và giới hạn còn lại

1. **SDK desktop thiếu trong Cloud:** `.hutch/devkit/api/sdks/main/index.ts` chưa có. Typecheck desktop vẫn báo module electrobun/main cùng kiểu event phụ thuộc SDK. Không thêm khai báo any để che lỗi. Chưa biên dịch/xác nhận cửa sổ native bằng SDK macOS, Windows hoặc HarmonyOS.
2. **Còn thông báo tiếng Trung trong native Windows/Android:** `apps/desktop/installer/installer.nsi`, `webview2.nsh`; `apps/desktop/native/protocolLauncher.cs`, `runtimeDownloader.cs`, `saveFileDialog.cs`, `startupLauncher.cs`, `updateHelper.cs`; `apps/mobile/native/mobileActivity.java`. Chúng không đi qua bộ dịch Vue. Lượt này ghi nhận rõ, chưa Việt hóa hay xác nhận giao diện các nền tảng đó.
3. **Thông báo công cụ phát triển và CI:** một số chuỗi chẩn đoán trong build/scaffold, pluginDeveloper, sandbox, webFetch/webSearch và workflow vẫn là tiếng Trung. Không dịch mù prompt, giao thức, khóa dữ liệu hay nội dung mã nguồn mà công cụ đang phân tích. Các chuỗi này chưa được xác nhận là đã Việt hóa toàn bộ.
4. **Nhà cung cấp AI bên ngoài:** chưa xác nhận danh sách video thực tế, lỗi HTTP 400 khi gửi video, hay kết quả media/quota bằng tài khoản thật. Provider được người dùng cài và cấu hình trên máy riêng không nằm đầy đủ trong Git. HTTP 429/quota không thể được giải quyết bằng thay bản dịch.
5. **Cảnh báo build:** còn cảnh báo chunk lớn và node:fs/node:path trong phụ thuộc GLTF được externalize cho trình duyệt. Build thành công không chứng minh mọi nhánh runtime của thư viện đó đã hoạt động.

Quét cú pháp, từ điển, kiểu dữ liệu và build không thay thế kiểm thử chức năng trên từng hệ điều hành/nhà cung cấp. Báo cáo này nêu đúng phần đã xác minh và phần còn lại; không khẳng định repo hết mọi lỗi.
