# Go Dispatch Proxy GUI — Tài liệu hệ thống

Giao diện Windows cho **go-dispatch-proxy**, proxy SOCKS5 phân phối các kết nối qua nhiều card mạng. Mỗi kết nối dùng một đường ra; tải một tệp qua một kết nối không cộng được tốc độ của các đường truyền.

- **Phiên bản:** 2.0.0
- **Nền tảng:** Windows x64
- **Nhân:** Electron 45 + Vue 3 + Go

---

## Mục lục

1. [Có gì nổi bật](#1-có-gì-nổi-bật)
2. [Kiến trúc hệ thống](#2-kiến-trúc-hệ-thống)
3. [Cấu trúc thư mục](#3-cấu-trúc-thư-mục)
4. [Luồng hoạt động](#4-luồng-hoạt-động)
5. [Cách sử dụng](#5-cách-sử-dụng)
6. [Build & phát hành](#6-build--phát-hành)
7. [Xử lý sự cố](#7-xử-lý-sự-cố)

---

## 1. Có gì nổi bật

| Nhóm | Tính năng | Mô tả |
|------|-----------|-------|
| **Lõi** | Load-balance đa card mạng | Phân phối kết nối theo trọng số (ratio 1–10) |
| | Direct & SSH Tunnel | Dùng card mạng trực tiếp, hoặc dồn qua các SSH tunnel |
| | Health check | Mỗi 10 giây kiểm tra kết nối từng card tới `8.8.8.8:53`, đo latency |
| | Auto-reconnect | Thử khởi động lại proxy khi crash, loại card mất kết nối |
| | Hot-plug | Phát hiện card mạng cắm vào / rút ra theo thời gian thực |
| **Hệ thống** | System proxy | Tự cấu hình SOCKS5 proxy cho Windows qua registry |
| | Start with Windows | Khởi động cùng Windows, có thể mở ẩn xuống tray |
| | Kill switch | Giữ cấu hình proxy khi tiến trình con gặp sự cố; chỉ ảnh hưởng ứng dụng dùng proxy hệ thống |
| | Orphan detection | Phát hiện & dọn tiến trình proxy còn sót từ phiên trước (sau crash) |
| **Giám sát** | Băng thông | Theo dõi tốc độ xuống/lên từng card (3 giây/lần) |
| | Số kết nối + uptime | Đếm kết nối, thời gian chạy |
| | Tray icon | Biểu tượng khay hệ thống đổi màu theo trạng thái, menu nhanh |
| | Thông báo | Notification Windows cho các sự kiện quan trọng |
| | Bộ lọc log | Lọc log theo All / Info / Errors, xuất ra file |
| **Thông minh** | Profiles | Lưu/tải nhiều cấu hình, chuyển nhanh từ menu tray |
| | Auto Ratio | Đo tốc độ thật từng card (speed test) rồi tự đặt ratio |
| | IP change alert | Cảnh báo khi IP card mạng thay đổi |
| | Dark / Light theme | Chuyển giao diện sáng/tối |
| **Phát hành** | Auto-update | Kiểm tra GitHub Releases; người dùng chọn tải bản cập nhật |
| | Portable + Installer | Bản chạy trực tiếp và bộ cài NSIS |

---

## 2. Kiến trúc hệ thống

Ứng dụng theo mô hình Electron chuẩn, tách biệt rõ 3 lớp vì lý do bảo mật:

```
┌──────────────────────────────────────────────────────────────┐
│                      Main Process (main.js)                     │
│  Toàn quyền Node.js — nơi duy nhất chạm vào hệ điều hành        │
│                                                                 │
│  • Spawn / quản lý go-dispatch-proxy.exe                        │
│  • Health check (net.connect tới 8.8.8.8:53)                    │
│  • Băng thông (PowerShell Get-NetAdapterStatistics)             │
│  • System proxy (reg add / reg query)                           │
│  • Orphan detection (tasklist / taskkill)                       │
│  • Tray, Notification, Auto-updater                             │
└───────────────────────────┬────────────────────────────────────┘
                            │ IPC (kênh có kiểm soát)
                ┌───────────┴───────────┐
                │   Preload (preload.js) │
                │  contextBridge —       │
                │  cầu nối an toàn, chỉ   │
                │  expose đúng hàm cần    │
                └───────────┬───────────┘
                            │ window.electronAPI
┌───────────────────────────┴────────────────────────────────────┐
│                  Renderer Process (renderer.js)                  │
│  Vue 3 (Composition API) — KHÔNG có quyền Node.js                │
│                                                                 │
│  • Toàn bộ giao diện & trạng thái (index.html + style.css)      │
│  • Gọi hệ thống qua window.electronAPI.*                        │
│  • Nhận sự kiện đẩy về qua onXxx(...)                           │
└──────────────────────────────────────────────────────────────┘
                            │ được điều khiển
                            ▼
                ┌──────────────────────┐
                │  go-dispatch-proxy.exe │  ← nhị phân Go, SOCKS5 server
                └──────────────────────┘
```

### Nguyên tắc bảo mật
- `contextIsolation: true`, `nodeIntegration: false` — renderer không truy cập Node.js trực tiếp.
- `preload.js` chỉ expose đúng các hàm cần thiết qua `contextBridge` (allowlist IPC).
- CSP: `script-src 'self' 'unsafe-eval'` (`unsafe-eval` cần cho trình biên dịch template của Vue bản không-build).

### Vai trò từng tiến trình
| Tiến trình | File | Chạy gì |
|-----------|------|---------|
| Main | `main.js` | Logic hệ thống, IPC server, vòng đời app |
| Preload | `preload.js` | Khai báo API an toàn `window.electronAPI` |
| Renderer | `renderer.js` + `index.html` | Giao diện Vue, xử lý tương tác |
| Proxy con | `go-dispatch-proxy.exe` | SOCKS5 server thật, do Main spawn |
| Băng thông | `powershell.exe` (con) | Vòng lặp lấy thống kê card mạng |

---

## 3. Cấu trúc thư mục

```
go-dispatch-proxy-GUI-remix-main/
├── main.js                  # Main process — lõi hệ thống
├── preload.js               # Cầu nối IPC an toàn
├── renderer.js              # Ứng dụng Vue 3
├── index.html              # Khung giao diện
├── style.css               # Giao diện dark/light
├── vue.global.prod.js       # Vue runtime (copy ra root để nạp trong asar)
├── go-dispatch-proxy.exe    # Nhị phân Go (SOCKS5 server)
├── package.json             # Cấu hình app + electron-builder
│
├── icons/
│   ├── win/app.ico          # Icon Windows (256x256, dùng khi build)
│   ├── png/                 # Bộ icon nhiều kích thước
│   └── mac/app.icns
│
├── dist/                    # Kết quả build
│   ├── GoDispatchProxy-2.0.0-portable.exe
│   └── Go-Dispatch-Proxy-Setup-2.0.0.exe
│
├── README.md
├── TÀI-LIỆU.md              # (tài liệu này)
└── LICENSE
```

### Dữ liệu lúc chạy
Ứng dụng lưu trạng thái tại:
```
%APPDATA%\go-dispatch-proxy-gui\temp\
├── proxy.pid               # PID của proxy đang chạy (phục vụ orphan detection)
└── system-proxy-active     # Lưu cấu hình proxy gốc của Windows để khôi phục
```
Cấu hình người dùng (profiles, settings, theme) lưu trong `localStorage` của renderer.

---

## 4. Luồng hoạt động

### Khởi động proxy (Start Proxy)
```
Renderer: startProxy()
   → buildConfig() gom mode / host / port / card / ratio
   → electronAPI.startProxy(config)         ── IPC ──►  Main
                                                          │
Main: startProxyInternal(config)                          │
   → killOrphanProxies()   (dọn proxy sót nếu có)         │
   → spawn go-dispatch-proxy.exe với các cờ -lport ...     │
   → savePid(pid)          (ghi proxy.pid)                │
   → gắn listener stdout/stderr → phân loại log → đẩy về  │
   ◄──────────── proxy-data / stats-update ───────────────┘
Renderer: hiện log, bật uptime timer, (tùy chọn) bật system proxy
```

### Phân loại log
go-dispatch-proxy (Go) đẩy **mọi** output ra stderr. Vì vậy log được phân loại theo **nội dung**, không theo luồng:
- Chứa `[WARN]` hoặc `[ERROR]` → loại `error` (hiện ở bộ lọc Errors)
- Còn lại → loại `info`
- Dòng chứa `[DEBUG]` → mỗi dòng tính là một kết nối (tăng Connections)

### Auto-reconnect (watchdog)
Khi proxy thoát ngoài ý muốn và bật Auto-reconnect:
1. Main phát hiện qua sự kiện `close` (nếu không phải do người dùng bấm Stop).
2. Chờ 3 giây, thử khởi động lại với cấu hình cũ.
3. Song song, health check phát hiện card chết → renderer gọi restart và loại bỏ card đó.

### Kill switch
Khi bật cả **Set as system proxy** và **Kill switch**, nếu tiến trình proxy con gặp sự cố, GUI giữ nguyên địa chỉ proxy hệ thống. Ứng dụng bỏ qua proxy vẫn có thể kết nối. Đây không phải tường lửa.

### Orphan detection
- Lúc mở app: quét `tasklist` tìm `go-dispatch-proxy.exe` còn sót từ phiên crash trước → hiện banner vàng.
- Khi bấm **Start** hoặc **Kill & Clean**: dọn các tiến trình đó, kể cả bản chạy độc lập cùng tên. Hãy đóng các phiên khác trước.
- An toàn PID: trước khi kill theo PID lưu trong `proxy.pid`, xác minh tên tiến trình khớp chính xác `^"go-dispatch-proxy.exe"` để không giết nhầm tiến trình khác bị Windows cấp lại PID.

---

## 5. Cách sử dụng

### Cài đặt
- **Bản portable:** chạy thẳng `GoDispatchProxy-2.0.0-portable.exe`, không cần cài.
- **Bộ cài:** chạy `Go-Dispatch-Proxy-Setup-2.0.0.exe`, chọn thư mục, tạo shortcut.

> Nếu SmartScreen cảnh báo, hãy kiểm tra nguồn tải và đối chiếu SHA-256 trước khi quyết định chạy.

### Các bước cơ bản
1. **Chọn chế độ:**
   - **Direct Connection** — dùng các card mạng vật lý.
   - **SSH Tunnel** — nhập danh sách tunnel dạng `host:port@ratio` cách nhau bởi khoảng trắng.
2. **Chọn card & đặt ratio** (Direct): tick các card muốn dùng, đặt ratio 1–10. Ratio càng cao → nhận càng nhiều lưu lượng. Có thể bấm **⚡ Auto Ratio** để đo tốc độ thật và tự đặt tỉ lệ.
3. **Cấu hình cổng:** mặc định `127.0.0.1:8080`.
4. **Bấm ▶ Start Proxy.**
5. **Trỏ ứng dụng của bạn** vào SOCKS5 `127.0.0.1:8080`, hoặc bật **Set as system proxy** để Windows tự dùng.

### Cấu hình ứng dụng dùng proxy
- **Firefox:** Settings → Network Settings → Manual proxy → SOCKS5 Host `127.0.0.1`, Port `8080`.
- **Toàn hệ thống:** bật tùy chọn *Set as system proxy* trong app, hoặc vào Windows Settings → Network → Proxy.
- **Ứng dụng khác** (Telegram, uTorrent…): cấu hình SOCKS5 `127.0.0.1:8080`.

> **Lưu ý:** go-dispatch-proxy chỉ hỗ trợ SOCKS5 trên **IPv4**. Nếu công cụ dòng lệnh (vd `curl`) tự chọn IPv6 sẽ báo lỗi — ép IPv4 bằng cờ `-4`.

### Các tùy chọn nâng cao
| Tùy chọn | Tác dụng |
|----------|----------|
| Auto-reconnect on crash | Tự restart proxy khi crash |
| Start with Windows | Khởi động cùng Windows (chỉ hoạt động ở bản đã cài/đóng gói) |
| Set as system proxy | Tự cấu hình SOCKS5 cho Windows, tự khôi phục khi Stop |
| Kill switch | Giữ thiết lập proxy hệ thống khi proxy con gặp sự cố |
| Auto-start proxy on launch | Tự Start proxy ngay khi mở app |
| Minimize to tray | Đóng cửa sổ → thu xuống khay thay vì thoát |

### Profiles
- Nhập tên → **Save** để lưu cấu hình hiện tại.
- Chọn từ dropdown để tải nhanh, hoặc chọn trong menu tray.
- **Delete** để xóa profile đang chọn.

---

## 6. Build & phát hành

### Yêu cầu
- Windows x64, Go, Bun. Xem [hướng dẫn build](README.vi.md) để biên dịch lõi Go vào thư mục gốc.
- Dependencies: `bun install --frozen-lockfile`.

### Lệnh
```bash
bun run start                        # Chạy thử
bun run build:portable --publish never # Chỉ bản portable
bun run build:nsis --publish never     # Chỉ bộ cài NSIS
bun run build --publish never          # Cả portable + NSIS
```

### Ghi chú kỹ thuật
- Dùng **electron-builder 26.x** (bản 25.x lỗi `source-map` với bun).
- Icon Windows phải là `.ico` ≥ 256×256 (dùng `.png` làm build treo).
- `vue.global.prod.js` được copy ra thư mục gốc (không nạp từ `node_modules`) để chắc chắn tải được bên trong asar.
- Auto-update đọc từ GitHub Releases của repo khai báo trong `package.json > build.publish`.

---

## 7. Xử lý sự cố

| Hiện tượng | Nguyên nhân / Cách xử lý |
|-----------|--------------------------|
| Banner vàng "Found N proxy process(es)" | Còn proxy sót từ phiên crash → bấm **Kill & Clean** hoặc **Start** (tự dọn). |
| `curl` báo lỗi SOCKS5 | Do curl chọn IPv6; thêm cờ `-4`. |
| Không có card mạng trong danh sách | Bấm **Refresh**; kiểm tra `go-dispatch-proxy.exe` tồn tại ở đúng vị trí. |
| Internet mất sau khi Stop | Nếu từng bật Kill switch, app tự khôi phục; nếu không, kiểm tra Windows proxy settings. |
| SmartScreen cảnh báo | Kiểm tra nguồn tải và SHA-256; dừng nếu không khớp. |
| Log quá nhiều | Log tự giới hạn 2000 dòng gần nhất; có thể **Clear** hoặc **Export**. |

---

## Giấy phép & ghi công

- Giấy phép: MIT (xem `LICENSE`).
- Nhân proxy: [go-dispatch-proxy](https://github.com/extremecoders-re/go-dispatch-proxy).
- GUI: bản remix của HAT.
