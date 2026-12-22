![Go Dispatch Proxy — SOCKS5 for Windows x64](images/banner.svg)

[![Stable release](https://img.shields.io/github/v/release/HoAnTrieu/go-dispatch-proxy-GUI-remix?label=Stable)](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-0e7490)](LICENSE)
**English** · [Tiếng Việt](README.vi.md)

Go Dispatch Proxy GUI distributes SOCKS5 connections across network adapters on Windows x64. Use Ethernet and a Wi-Fi hotspot together, then choose how often each link handles a new connection. A single connection still uses one link.

## Download v2.0.0 Stable

| Windows x64 | Choose this if… |
|---|---|
| [**Portable EXE**](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/download/v2.0.0/GoDispatchProxy-2.0.0-portable.exe) | You want to run the app without installing it. Settings are saved in your Windows profile. |
| [**Windows installer**](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/download/v2.0.0/Go-Dispatch-Proxy-Setup-2.0.0.exe) | You want shortcuts and an uninstaller. |

Both include the proxy engine. The executables are unsigned. Download from [GitHub Releases](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/tag/v2.0.0) and compare `Get-FileHash .\GoDispatchProxy-2.0.0-portable.exe -Algorithm SHA256` in PowerShell with [SHA256SUMS.txt](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/releases/download/v2.0.0/SHA256SUMS.txt). Use the installer's filename if you chose Setup.

## First connection

1. Open **Direct Connection**, select the adapters you want to use and leave their ratios at `1` for equal weighting. With `3:1`, the first adapter gets roughly three out of four new connections. Actual bytes transferred depend on each connection.
2. Leave **Listen Host** at `127.0.0.1` and **Listen Port** at `8080`. Click **Start Proxy** and check the log for `Local server started`.
3. In your browser or download manager choose **SOCKS5**, host `127.0.0.1`, port `8080`. Only clients configured to use the proxy will send traffic through it.
4. Check the exit IP from PowerShell:

   ```powershell
   curl.exe -4 --socks5 127.0.0.1:8080 https://httpbin.org/ip
   ```

5. Click **Stop Proxy** when finished. Reset any proxy settings you entered manually in other apps.

<p align="center"><img src="images/dark.png" width="44%" alt="Dark theme with Ethernet selected"> <img src="images/light.png" width="44%" alt="Light theme with Ethernet selected"></p>

*Screenshots of the packaged app with device-specific network details hidden.*

## More ways to use it

- **Auto Ratio** downloads a test sample from Cloudflare per selected adapter. Use manual ratios from 1 to 10 to limit how often a metered link is selected.
- **Profiles** save different adapter selections and proxy settings. Switch profiles from the dropdown or tray.
- **SSH Tunnel** distributes connections across existing tunnel endpoints. Start the tunnels separately, then enter e.g. `127.0.0.1:7777@1 127.0.0.1:7778@3`.
- **Monitoring** shows adapter traffic, latency, uptime and a connection counter. Use **Errors** for warnings and errors, **All** for the full log. Review exported logs for IP addresses before sharing.

## Troubleshooting and safety

| Symptom | What to check |
|---|---|
| `unsupported address type` | Use IPv4. The `-4` in the example prevents curl from selecting an IPv6 destination. |
| An adapter shows red | The health check tries `8.8.8.8:53` every 10 seconds. A network can block this check even when websites work. |
| Port already in use | Choose a free port and update the client to match. Keep the listener on loopback to avoid exposing it to other devices. |
| Yellow banner on launch | **Start Proxy** and **Kill & Clean** can stop other processes named `go-dispatch-proxy.exe`, including standalone copies. Check other sessions first. |

**Set as system proxy** changes Windows proxy settings. **Kill switch** keeps those settings pointed at the failed proxy if the child process crashes. Apps that ignore system proxy settings can still connect directly. If connectivity is lost, check Windows **Settings → Network & Internet → Proxy**.

## Build from source

On Windows x64 install [Go](https://go.dev/dl/), [Bun](https://bun.sh/) and Git. From a PowerShell prompt:

```powershell
git clone https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix.git
cd go-dispatch-proxy-GUI-remix
go -C go-dispatch-proxy-master build -buildvcs=false -ldflags="-s -w" -o ../go-dispatch-proxy.exe .
bun install --frozen-lockfile
bun run build --publish never
```

Find both executables in `dist/`. For development use `bun run start`. For one target use `bun run build:portable --publish never` or `bun run build:nsis --publish never`.

## Credits

Remix by [HoAnTrieu](https://github.com/HoAnTrieu) · [MIT](LICENSE) · [Original GUI license](LICENSE.md) · [Go engine by extremecoders-re](https://github.com/extremecoders-re/go-dispatch-proxy) ([license](go-dispatch-proxy-master/LICENSE)).

[Report an issue](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/issues) · [Technical guide in Vietnamese](TÀI-LIỆU.md)
