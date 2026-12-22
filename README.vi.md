![Go Dispatch Proxy — SOCKS5 cho Windows x64](images/banner.svg)

[![Bản ổn định](https://img.shields.io/github/v/release/HoAnTrieu/go-dispatch-proxy-GUI-remix?label=Stable)](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/latest)
[![Giấy phép MIT](https://img.shields.io/badge/license-MIT-0e7490)](LICENSE)
[English](README.md) · **Tiếng Việt**

Go Dispatch Proxy GUI phân phối các kết nối SOCKS5 qua nhiều card mạng trên Windows x64. Ví dụ, bạn có thể dùng Ethernet cùng Wi-Fi phát từ điện thoại. Mỗi kết nối đi qua một đường mạng, nên một lượt tải chỉ dùng một kết nối sẽ không cộng tốc độ hai đường truyền.

## Tải v2.0.0 Stable

| Windows x64 | Cách dùng |
|---|---|
| [**Portable**](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/download/v2.0.0/GoDispatchProxy-2.0.0-portable.exe) | Mở trực tiếp. Ứng dụng lưu cấu hình trong tài khoản Windows. |
| [**Bộ cài**](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/download/v2.0.0/Go-Dispatch-Proxy-Setup-2.0.0.exe) | Chọn thư mục cài đặt, tạo lối tắt và có trình gỡ cài đặt. |

Cả hai đã kèm lõi proxy. Các tệp chưa ký số. Hãy tải từ [GitHub Releases](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/tag/v2.0.0), chạy `Get-FileHash .\GoDispatchProxy-2.0.0-portable.exe -Algorithm SHA256` trong PowerShell rồi đối chiếu với [SHA256SUMS.txt](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/download/v2.0.0/SHA256SUMS.txt). Nếu tải bộ cài, thay tên tệp trong lệnh.

## Bắt đầu

1. Chọn **Direct Connection** và đánh dấu các card mạng muốn dùng. Để ratio `1:1` nhằm chia đều số kết nối mới. Với `3:1`, khoảng ba trong bốn kết nối mới đi qua card đầu tiên. Dung lượng thực tế tùy từng kết nối.
2. Giữ **Listen Host** là `127.0.0.1`, **Listen Port** là `8080`. Nhấn **Start Proxy** và kiểm tra dòng `Local server started` trong log.
3. Trong trình duyệt hoặc trình tải tệp, chọn **SOCKS5**, máy chủ `127.0.0.1`, cổng `8080`. Chỉ ứng dụng dùng cấu hình proxy mới gửi lưu lượng qua đây.
4. Kiểm tra IP đầu ra bằng PowerShell:

   ```powershell
   curl.exe -4 --socks5 127.0.0.1:8080 https://httpbin.org/ip
   ```

5. Nhấn **Stop Proxy** khi dùng xong. Nếu đã đặt proxy thủ công trong ứng dụng khác, hãy trả cài đặt đó về trạng thái ban đầu.

<p align="center"><img src="images/dark.png" width="44%" alt="Giao diện tối, đã chọn Ethernet"> <img src="images/light.png" width="44%" alt="Giao diện sáng, đã chọn Ethernet"></p>

*Ảnh chụp bản đóng gói đã ẩn thông tin mạng riêng của máy thử.*

## Tính năng

- **Auto Ratio** tải dữ liệu mẫu từ Cloudflare qua từng card đã chọn để tính trọng số. Với mạng tính phí theo dung lượng, bạn có thể đặt ratio thủ công từ 1 đến 10.
- **Profiles** lưu nhóm card và thiết lập proxy. Chọn lại từ danh sách hoặc menu khay hệ thống.
- **SSH Tunnel** chia kết nối qua các tunnel đã mở sẵn. Ví dụ: `127.0.0.1:7777@1 127.0.0.1:7778@3`.
- **Giám sát** hiển thị lưu lượng từng card, độ trễ, thời gian hoạt động và số kết nối. Chọn **Errors** để xem cảnh báo và lỗi, **All** để xem toàn bộ. Kiểm tra địa chỉ IP trong log trước khi chia sẻ.

## Xử lý sự cố

| Hiện tượng | Cách kiểm tra |
|---|---|
| `unsupported address type` | Dùng IPv4. Cờ `-4` trong lệnh trên tránh việc curl chọn đích IPv6. |
| Card hiện chấm đỏ | Ứng dụng thử kết nối `8.8.8.8:53` mỗi 10 giây. Một số mạng chặn phép thử này dù vẫn truy cập web được. |
| Cổng đang bận | Chọn cổng trống và sửa cả cấu hình bên ứng dụng khách. Giữ địa chỉ `127.0.0.1` để tránh mở proxy cho máy khác. |
| Banner vàng khi mở | **Start Proxy** và **Kill & Clean** có thể dừng cả tiến trình `go-dispatch-proxy.exe` chạy độc lập. Kiểm tra các phiên khác trước khi bấm. |

**Set as system proxy** thay đổi thiết lập proxy Windows. **Kill switch** giữ địa chỉ proxy đó nếu tiến trình proxy con gặp sự cố. Ứng dụng bỏ qua proxy hệ thống vẫn có thể kết nối trực tiếp. Nếu mất mạng, kiểm tra **Settings → Network & Internet → Proxy** của Windows.

## Tự build

Cài [Go](https://go.dev/dl/), [Bun](https://bun.sh/) và Git trên Windows x64. Chạy trong PowerShell:

```powershell
git clone https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix.git
cd go-dispatch-proxy-GUI-remix
go -C go-dispatch-proxy-master build -buildvcs=false -ldflags="-s -w" -o ../go-dispatch-proxy.exe .
bun install --frozen-lockfile
bun run build --publish never
```

Hai bản nằm trong `dist/`. Dùng `bun run start` để chạy thử, `bun run build:portable --publish never` hoặc `bun run build:nsis --publish never` để tạo từng bản.

## Ghi công

Bản remix của [HoAnTrieu](https://github.com/HoAnTrieu) · [MIT](LICENSE) · [Giấy phép GUI gốc](LICENSE.md) · [Lõi Go của extremecoders-re](https://github.com/extremecoders-re/go-dispatch-proxy) ([giấy phép](go-dispatch-proxy-master/LICENSE)).

[Báo lỗi](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/issues) · [Tài liệu kỹ thuật](TÀI-LIỆU.md)
