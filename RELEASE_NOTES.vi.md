## Go Dispatch Proxy GUI 2.0.0 Stable

Windows x64 · SOCKS5 · Electron + Vue + Go

### Tải xuống

- **Portable:** `GoDispatchProxy-2.0.0-portable.exe` — chạy trực tiếp.
- **Bộ cài:** `Go-Dispatch-Proxy-Setup-2.0.0.exe` — có lối tắt và trình gỡ cài đặt.
- **Kiểm tra:** `SHA256SUMS.txt` chứa SHA-256 của hai file thực thi.
- **Tự cập nhật:** đính kèm `latest.yml` và `.blockmap` của bộ cài.

Hai file chưa ký số. Hãy đối chiếu checksum trước khi chạy. Cấu hình ứng dụng khách dùng SOCKS5 `127.0.0.1:8080`. Mỗi kết nối đi qua một card mạng; một kết nối không cộng toàn bộ băng thông của nhiều đường truyền.

### Điểm chính

- Direct và SSH tunnel đã mở sẵn; trọng số từng card và Auto Ratio.
- Giám sát sức khỏe, lưu lượng, kết nối, uptime; khay hệ thống và Profiles.
- Tự kết nối lại, proxy Windows tùy chọn và dọn tiến trình proxy còn sót.
- Giao diện sáng/tối và bộ lọc/xuất log.

**An toàn:** Start và Kill & Clean có thể dừng tiến trình khác cùng tên `go-dispatch-proxy.exe`. Kill switch giữ thiết lập proxy Windows nếu proxy con crash; đây không phải firewall và không kiểm soát ứng dụng bỏ qua proxy Windows.

[README English](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/blob/v2.0.0/README.md) · [README tiếng Việt](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/blob/v2.0.0/README.vi.md)
