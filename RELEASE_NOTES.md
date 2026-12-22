# Go Dispatch Proxy GUI 2.0.0 Stable — Release notes

Windows x64 · SOCKS5 · Electron + Vue + Go

## Downloads

- **Portable:** `GoDispatchProxy-2.0.0-portable.exe` — no installation.
- **Installer:** `Go-Dispatch-Proxy-Setup-2.0.0.exe` — shortcuts and uninstaller.
- **Integrity:** `SHA256SUMS.txt` includes SHA-256 digests for both executables.
- **Updater:** `latest.yml` and the setup `.blockmap` are provided for electron-updater.

Both executables are unsigned. Verify the checksum before running. Start the proxy and configure clients to use SOCKS5 `127.0.0.1:8080`. The proxy routes each connection through one selected adapter; one connection does not combine the full bandwidth of multiple links.

## Highlights

- Direct and pre-existing SSH tunnel modes, with per-adapter weights and Auto Ratio.
- Health, traffic, connection and uptime monitoring; tray controls and saved profiles.
- Auto-reconnect, optional Windows system proxy, and orphan-process cleanup.
- Light/dark themes and filterable/exportable logs.

**Safety:** Start and Kill & Clean can terminate other running processes named `go-dispatch-proxy.exe`. The system-proxy kill switch retains the Windows proxy setting after the child proxy crashes; it is not a firewall and does not constrain apps that ignore Windows proxy settings.

[English README](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/blob/v2.0.0/README.md) · [README tiếng Việt](https://github.com/HoAnTrieu/go-dispatch-proxy-GUI-remix/blob/v2.0.0/README.vi.md)
