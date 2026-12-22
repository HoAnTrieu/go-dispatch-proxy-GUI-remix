const { app, BrowserWindow, Tray, Menu, ipcMain, Notification, nativeImage, dialog } = require('electron');
const { execFile, spawn, execSync } = require('child_process');
const net = require('net');
const https = require('https');
const path = require('path');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');

app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-dev-shm-usage');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-gpu-rasterization');
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('disable-gpu-vsync');
app.disableHardwareAcceleration();
app.setPath('userData', path.join(app.getPath('appData'), 'go-dispatch-proxy-gui', 'temp'));

// --- State ---
let mainWindow = null;
let tray = null;
let minimizeToTray = false;
let proxyProcess = null;
let lastProxyConfig = null;
let intentionalStop = false;
let watchdogEnabled = false;
let watchdogRetries = 0;
let watchdogTimeout = null;
let healthCheckInterval = null;
let systemProxyActive = false;
let originalProxySettings = null;
let proxyStartTime = null;
let connectionCount = 0;
let bandwidthProcess = null;
let trayIconRunning = null;
let trayIconStopped = null;
let trayIconOriginal = null;
let killSwitchEnabled = false;
let knownInterfaceIPs = {};
let trayProfiles = [];

const WATCHDOG_MAX_RETRIES = 5;
const WATCHDOG_DELAY = 3000;
const HEALTH_CHECK_INTERVAL = 10000;

function classifyProxyLog(text) {
  if (text.includes('[WARN]') || text.includes('[ERROR]')) return 'error';
  return 'info';
}

const exePath = app.isPackaged
  ? path.join(process.resourcesPath, 'go-dispatch-proxy.exe')
  : path.join(__dirname, 'go-dispatch-proxy.exe');
const proxyMarkerPath = path.join(app.getPath('userData'), 'system-proxy-active');
const pidFilePath = path.join(app.getPath('userData'), 'proxy.pid');

// --- Orphan Process Management ---

function savePid(pid) {
  try { fs.mkdirSync(path.dirname(pidFilePath), { recursive: true }); fs.writeFileSync(pidFilePath, String(pid)); } catch (e) {}
}

function clearPid() {
  try { fs.unlinkSync(pidFilePath); } catch (e) {}
}

function getSavedPid() {
  try { return parseInt(fs.readFileSync(pidFilePath, 'utf-8').trim()); } catch (e) { return null; }
}

function isProxyProcess(pid) {
  try {
    const out = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { encoding: 'utf-8', timeout: 5000 });
    return /^"go-dispatch-proxy\.exe"/im.test(out);
  } catch (e) { return false; }
}

function findOrphanProxies() {
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq go-dispatch-proxy.exe" /FO CSV /NH', { encoding: 'utf-8', timeout: 5000 });
    const pids = [];
    out.split('\n').forEach(line => {
      const match = line.match(/"go-dispatch-proxy\.exe","(\d+)"/i);
      if (match) pids.push(parseInt(match[1]));
    });
    return pids;
  } catch (e) { return []; }
}

function killOrphanProxies() {
  const orphans = findOrphanProxies();
  const ownPid = proxyProcess ? proxyProcess.pid : null;
  let killed = 0;
  orphans.forEach(pid => {
    if (pid !== ownPid) {
      try { process.kill(pid, 'SIGTERM'); killed++; } catch (e) {}
    }
  });
  // Also check saved PID — verify it's actually go-dispatch-proxy before killing
  const savedPid = getSavedPid();
  if (savedPid && savedPid !== ownPid && !orphans.includes(savedPid) && isProxyProcess(savedPid)) {
    try { process.kill(savedPid, 'SIGTERM'); killed++; } catch (e) {}
  }
  clearPid();
  return killed;
}

// --- Tray Icons ---

function buildTrayIcons() {
  try { trayIconOriginal = nativeImage.createFromPath(path.join(__dirname, 'icons/win/app.ico')); } catch (e) {}
  try {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" rx="3" fill="#22c55e"/><rect x="2" y="2" width="12" height="12" rx="2" fill="#166534"/><polygon points="6,4 12,8 6,12" fill="#22c55e"/></svg>`;
    trayIconRunning = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
  } catch (e) { trayIconRunning = null; }
  try {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" rx="3" fill="#64748b"/><rect x="2" y="2" width="12" height="12" rx="2" fill="#334155"/><rect x="5" y="4" width="2" height="8" fill="#64748b"/><rect x="9" y="4" width="2" height="8" fill="#64748b"/></svg>`;
    trayIconStopped = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
  } catch (e) { trayIconStopped = null; }
}

function updateTrayIcon(running) {
  if (!tray) return;
  const icon = running ? trayIconRunning : trayIconStopped;
  if (icon && !icon.isEmpty()) tray.setImage(icon);
  else if (trayIconOriginal && !trayIconOriginal.isEmpty()) tray.setImage(trayIconOriginal);
}

function updateTrayTooltip() {
  if (!tray) return;
  let tip = 'Go Dispatch Proxy - ';
  if (proxyProcess) {
    const up = proxyStartTime ? formatUptime(Date.now() - proxyStartTime) : '';
    tip += `Running${up ? ' (' + up + ')' : ''} | ${connectionCount} conn`;
  } else tip += 'Stopped';
  tray.setToolTip(tip);
}

function formatUptime(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

// --- Window ---

function createWindow() {
  const startHidden = process.argv.includes('--hidden');
  mainWindow = new BrowserWindow({
    width: 620, height: 870,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: false },
    icon: path.join(__dirname, 'icons/win/app.ico'), show: false
  });
  mainWindow.setMenu(null);
  mainWindow.loadFile('index.html');
  if (!app.isPackaged) mainWindow.webContents.openDevTools({ mode: 'detach' });
  mainWindow.once('ready-to-show', () => { if (startHidden && minimizeToTray) mainWindow.hide(); else mainWindow.show(); });
  mainWindow.on('close', (event) => { if (minimizeToTray && !app.isQuitting) { event.preventDefault(); mainWindow.hide(); showNotification('Go Dispatch Proxy', 'Minimized to tray'); } });
  mainWindow.on('closed', () => { mainWindow = null; });
}

// --- Tray ---

function buildTrayMenu() {
  if (!tray) return;
  const profileItems = trayProfiles.map(p => ({
    label: p.name,
    click: () => sendToRenderer('tray-load-profile', p.id)
  }));
  const template = [
    { label: 'Show Window', click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } } },
    { type: 'separator' },
    ...(profileItems.length > 0 ? [{ label: 'Profiles', submenu: profileItems }, { type: 'separator' }] : []),
    { label: 'Start Proxy', click: () => sendToRenderer('tray-start-proxy') },
    { label: 'Stop Proxy', click: () => sendToRenderer('tray-stop-proxy') },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; cleanup(); app.quit(); } }
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  try { tray = new Tray(path.join(__dirname, 'icons/win/app.ico')); } catch (e) { return; }
  tray.setToolTip('Go Dispatch Proxy - Stopped');
  tray.on('double-click', () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } });
  buildTrayMenu();
  updateTrayIcon(false);
}

function showNotification(title, body) {
  if (Notification.isSupported()) new Notification({ title, body, icon: path.join(__dirname, 'icons/win/app.ico') }).show();
}

// --- Proxy Management ---

function getInterfaces() {
  return new Promise((resolve) => {
    execFile(exePath, ['-list'], (error, stdout) => {
      if (error) { resolve([]); return; }
      const regex = /^\[.\] ([^,]*), IPv.:(.*)/gm;
      let m; const interfaces = [];
      while ((m = regex.exec(stdout)) !== null) interfaces.push({ name: m[1], ip: m[2].trim() });
      resolve(interfaces);
    });
  });
}

function startProxyInternal(config) {
  if (proxyProcess) return { success: false, error: 'Proxy is already running' };

  // Kill any orphan proxy processes before starting
  const killed = killOrphanProxies();
  if (killed > 0) sendToRenderer('proxy-data', { text: `Killed ${killed} orphan proxy process(es)`, type: 'info' });

  const args = [];
  if (config.listenHost && config.listenHost !== '127.0.0.1') args.push('-lhost', config.listenHost);
  if (config.listenPort && config.listenPort !== '8080') args.push('-lport', config.listenPort);
  if (config.mode === 'tunnel') { args.push('-tunnel'); args.push(...config.tunnels); }
  else config.addresses.forEach(a => args.push(a.ip + '@' + a.ratio));

  try { proxyProcess = spawn(exePath, args, { stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { return { success: false, error: e.message }; }

  savePid(proxyProcess.pid);

  lastProxyConfig = config;
  intentionalStop = false;
  watchdogRetries = 0;
  proxyStartTime = Date.now();
  connectionCount = 0;
  updateTrayIcon(true);
  updateTrayTooltip();

  proxyProcess.stdout.on('data', (data) => {
    const text = data.toString();
    const matches = text.match(/\[DEBUG\]/g);
    if (matches) { connectionCount += matches.length; sendToRenderer('stats-update', { connections: connectionCount, startTime: proxyStartTime }); updateTrayTooltip(); }
    sendToRenderer('proxy-data', { text, type: classifyProxyLog(text) });
  });
  proxyProcess.stderr.on('data', (data) => {
    const text = data.toString();
    const matches = text.match(/\[DEBUG\]/g);
    if (matches) { connectionCount += matches.length; sendToRenderer('stats-update', { connections: connectionCount, startTime: proxyStartTime }); updateTrayTooltip(); }
    sendToRenderer('proxy-data', { text, type: classifyProxyLog(text) });
  });
  proxyProcess.on('error', (err) => sendToRenderer('proxy-error', err.message));
  proxyProcess.on('close', (code) => {
    proxyProcess = null;
    proxyStartTime = null;
    clearPid();
    updateTrayIcon(false);
    updateTrayTooltip();
    sendToRenderer('proxy-exit', code);

    if (!intentionalStop) {
      if (killSwitchEnabled && systemProxyActive) {
        sendToRenderer('killswitch-activated', null);
      } else if (systemProxyActive && !killSwitchEnabled) {
        clearSystemProxy();
        sendToRenderer('system-proxy-cleared', null);
      }

      if (watchdogEnabled && lastProxyConfig && watchdogRetries < WATCHDOG_MAX_RETRIES) {
        watchdogRetries++;
        sendToRenderer('watchdog-restart', { attempt: watchdogRetries, maxRetries: WATCHDOG_MAX_RETRIES, delayMs: WATCHDOG_DELAY });
        watchdogTimeout = setTimeout(() => {
          const result = startProxyInternal(lastProxyConfig);
          if (!result.success) { sendToRenderer('watchdog-failed', result.error); if (systemProxyActive && !killSwitchEnabled) clearSystemProxy(); }
        }, WATCHDOG_DELAY);
      }
    }
  });

  return { success: true, args };
}

function stopProxyInternal() {
  intentionalStop = true;
  if (watchdogTimeout) { clearTimeout(watchdogTimeout); watchdogTimeout = null; }
  if (proxyProcess) { proxyProcess.kill('SIGTERM'); proxyProcess = null; }
  proxyStartTime = null;
  updateTrayIcon(false);
  updateTrayTooltip();
}

function sendToRenderer(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, data);
}

// --- Health Check ---

function checkInterfaceConnectivity(ip) {
  return new Promise((resolve) => {
    if (ip.includes(':')) { resolve({ status: 'unknown', latency: null }); return; }
    const startTime = Date.now();
    const socket = net.connect({ host: '8.8.8.8', port: 53, localAddress: ip, timeout: 5000 });
    socket.on('connect', () => { const latency = Date.now() - startTime; socket.destroy(); resolve({ status: 'healthy', latency }); });
    socket.on('error', () => { socket.destroy(); resolve({ status: 'down', latency: null }); });
    socket.on('timeout', () => { socket.destroy(); resolve({ status: 'down', latency: null }); });
  });
}

async function runHealthCheck() {
  const interfaces = await getInterfaces();

  // IP change detection
  const ipChanges = [];
  interfaces.forEach(iface => {
    const known = knownInterfaceIPs[iface.name];
    if (known && known !== iface.ip) ipChanges.push({ name: iface.name, oldIP: known, newIP: iface.ip });
    knownInterfaceIPs[iface.name] = iface.ip;
  });
  if (ipChanges.length > 0) sendToRenderer('ip-changed', ipChanges);

  const healthResults = [];
  for (const iface of interfaces) {
    const result = await checkInterfaceConnectivity(iface.ip);
    healthResults.push({ name: iface.name, ip: iface.ip, status: result.status, latency: result.latency });
  }
  sendToRenderer('health-status', healthResults);
  sendToRenderer('interfaces-updated', interfaces);
}

function startInterfaceMonitor() {
  if (healthCheckInterval) return;
  runHealthCheck();
  healthCheckInterval = setInterval(runHealthCheck, HEALTH_CHECK_INTERVAL);
}

function stopInterfaceMonitor() { if (healthCheckInterval) { clearInterval(healthCheckInterval); healthCheckInterval = null; } }

// --- Bandwidth Monitor ---

function startBandwidthMonitor() {
  if (bandwidthProcess) return;
  const script = "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8\nwhile($true){\n  try{Get-NetAdapterStatistics|Select-Object Name,ReceivedBytes,SentBytes|ConvertTo-Json -Compress}\n  catch{Write-Output '[]'}\n  Write-Output '---ENDSTATS---'\n  Start-Sleep -Seconds 3\n}";
  bandwidthProcess = spawn('powershell.exe', ['-NoProfile', '-Command', script], { stdio: ['ignore', 'pipe', 'ignore'] });
  let buffer = '', previousStats = null, previousTime = null;
  bandwidthProcess.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    while (buffer.includes('---ENDSTATS---')) {
      const idx = buffer.indexOf('---ENDSTATS---');
      const jsonStr = buffer.substring(0, idx).trim();
      buffer = buffer.substring(idx + 14).trimStart();
      if (!jsonStr || jsonStr === '[]') continue;
      try {
        let stats = JSON.parse(jsonStr); if (!Array.isArray(stats)) stats = [stats];
        const now = Date.now();
        if (previousStats && previousTime) {
          const elapsed = (now - previousTime) / 1000;
          if (elapsed > 0) {
            const bandwidth = {};
            stats.forEach(s => { const prev = previousStats.find(p => p.Name === s.Name); if (prev) bandwidth[s.Name] = { download: Math.max(0, (s.ReceivedBytes - prev.ReceivedBytes) / elapsed), upload: Math.max(0, (s.SentBytes - prev.SentBytes) / elapsed) }; });
            sendToRenderer('bandwidth-update', bandwidth);
          }
        }
        previousStats = stats; previousTime = now;
      } catch (e) {}
    }
  });
  bandwidthProcess.on('error', () => {});
  bandwidthProcess.on('close', () => { bandwidthProcess = null; });
}

function stopBandwidthMonitor() { if (bandwidthProcess) { bandwidthProcess.kill(); bandwidthProcess = null; } }

// --- Speed Test ---

function runSpeedTest(ip) {
  return new Promise((resolve) => {
    if (ip.includes(':')) { resolve({ speed: 0, error: 'IPv6 not supported' }); return; }
    const startTime = Date.now();
    let totalBytes = 0;
    const opts = { hostname: 'speed.cloudflare.com', path: '/__down?bytes=500000', timeout: 15000, family: 4 };
    if (ip && ip !== '0.0.0.0') opts.localAddress = ip;
    const req = https.get(opts, (res) => {
      if (res.statusCode !== 200) { resolve({ speed: 0, error: 'HTTP ' + res.statusCode }); res.resume(); return; }
      res.on('data', (chunk) => { totalBytes += chunk.length; });
      res.on('end', () => { const elapsed = (Date.now() - startTime) / 1000; resolve({ speed: elapsed > 0 ? totalBytes / elapsed : 0, error: null }); });
    });
    req.on('error', (err) => resolve({ speed: 0, error: err.message }));
    req.on('timeout', () => { req.destroy(); resolve({ speed: 0, error: 'timeout' }); });
  });
}

// --- System Proxy ---

function saveOriginalProxySettings() {
  originalProxySettings = { enabled: 0, server: null };
  try { const r = execSync('reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable', { encoding: 'utf-8' }); const m = r.match(/ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/); if (m) originalProxySettings.enabled = parseInt(m[1], 16); } catch (e) {}
  try { const r = execSync('reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer', { encoding: 'utf-8' }); const m = r.match(/ProxyServer\s+REG_SZ\s+(.+)/); if (m) originalProxySettings.server = m[1].trim(); } catch (e) {}
}

function setSystemProxy(host, port) {
  saveOriginalProxySettings();
  try {
    execSync(`reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable /t REG_DWORD /d 1 /f`, { stdio: 'ignore' });
    execSync(`reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer /t REG_SZ /d "socks=${host}:${port}" /f`, { stdio: 'ignore' });
    refreshSystemProxyNotification();
    systemProxyActive = true;
    fs.mkdirSync(path.dirname(proxyMarkerPath), { recursive: true });
    fs.writeFileSync(proxyMarkerPath, JSON.stringify(originalProxySettings));
    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
}

function clearSystemProxy() {
  if (!originalProxySettings) { try { originalProxySettings = JSON.parse(fs.readFileSync(proxyMarkerPath, 'utf-8')); } catch (e) { originalProxySettings = { enabled: 0, server: null }; } }
  try {
    execSync(`reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable /t REG_DWORD /d ${originalProxySettings.enabled} /f`, { stdio: 'ignore' });
    if (originalProxySettings.server) execSync(`reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer /t REG_SZ /d "${originalProxySettings.server}" /f`, { stdio: 'ignore' });
    else try { execSync('reg delete "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer /f', { stdio: 'ignore' }); } catch (e) {}
    refreshSystemProxyNotification();
  } catch (e) {}
  systemProxyActive = false; originalProxySettings = null;
  try { fs.unlinkSync(proxyMarkerPath); } catch (e) {}
}

function refreshSystemProxyNotification() {
  execFile('powershell.exe', ['-NoProfile', '-Command', "Add-Type 'using System; using System.Runtime.InteropServices; public class WinInet { [DllImport(\"wininet.dll\")] public static extern bool InternetSetOption(IntPtr h, int o, IntPtr b, int l); }'; [WinInet]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0); [WinInet]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0)"], () => {});
}

function cleanupStaleProxy() { try { if (fs.existsSync(proxyMarkerPath)) clearSystemProxy(); } catch (e) {} }

// --- Cleanup ---

function cleanup() {
  stopInterfaceMonitor();
  stopBandwidthMonitor();
  stopProxyInternal();
  if (systemProxyActive) clearSystemProxy();
}

// --- IPC Handlers ---

ipcMain.on('set-minimize-to-tray', (_, v) => { minimizeToTray = v; });
ipcMain.on('show-notification', (_, { title, body }) => showNotification(title, body));
ipcMain.on('set-watchdog', (_, v) => { watchdogEnabled = v; });
ipcMain.on('set-kill-switch', (_, v) => { killSwitchEnabled = v; });
ipcMain.on('update-tray-profiles', (_, profiles) => { trayProfiles = profiles; buildTrayMenu(); });

ipcMain.handle('list-interfaces', () => getInterfaces());
ipcMain.handle('start-proxy', (_, config) => startProxyInternal(config));
ipcMain.handle('stop-proxy', () => { stopProxyInternal(); return { success: true }; });
ipcMain.handle('kill-orphan-proxies', () => {
  const killed = killOrphanProxies();
  return { killed };
});
ipcMain.handle('restart-proxy', async (_, config) => { stopProxyInternal(); await new Promise(r => setTimeout(r, 500)); return startProxyInternal(config); });

ipcMain.handle('set-auto-launch', async (_, enabled) => {
  if (!app.isPackaged) return { success: false, error: 'Only works in packaged app' };
  app.setLoginItemSettings({ openAtLogin: enabled, args: enabled && minimizeToTray ? ['--hidden'] : [] });
  return { success: true };
});
ipcMain.handle('get-auto-launch', () => app.isPackaged ? app.getLoginItemSettings().openAtLogin : false);
ipcMain.handle('set-system-proxy', async (_, { enabled, host, port }) => { if (enabled) return setSystemProxy(host, port); clearSystemProxy(); return { success: true }; });

ipcMain.handle('export-logs', async (_, logText) => {
  const result = await dialog.showSaveDialog(mainWindow, { defaultPath: `go-dispatch-proxy-${new Date().toISOString().slice(0, 10)}.log`, filters: [{ name: 'Log Files', extensions: ['log', 'txt'] }] });
  if (!result.canceled && result.filePath) { fs.writeFileSync(result.filePath, logText, 'utf-8'); return { success: true, path: result.filePath }; }
  return { success: false };
});

ipcMain.handle('run-speed-test', async (_, interfaces) => {
  const results = [];
  for (let i = 0; i < interfaces.length; i++) {
    sendToRenderer('speed-test-progress', { index: i, total: interfaces.length, name: interfaces[i].name });
    const result = await runSpeedTest(interfaces[i].ip);
    results.push({ name: interfaces[i].name, ip: interfaces[i].ip, speed: result.speed, error: result.error });
  }
  return results;
});

// --- Auto Updater ---

function setupAutoUpdater() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (info) => {
    sendToRenderer('update-available', { version: info.version });
    showNotification('Update Available', `Version ${info.version} is available`);
  });
  autoUpdater.on('update-not-available', () => sendToRenderer('update-status', 'up-to-date'));
  autoUpdater.on('download-progress', (p) => sendToRenderer('update-progress', { percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', () => { sendToRenderer('update-downloaded', null); showNotification('Update Ready', 'Restart to apply update'); });
  autoUpdater.on('error', (err) => sendToRenderer('update-error', err.message || 'Update error'));

  autoUpdater.checkForUpdates().catch(() => {});
}

ipcMain.handle('download-update', () => { autoUpdater.downloadUpdate().catch(() => {}); return { success: true }; });
ipcMain.handle('install-update', () => { cleanup(); autoUpdater.quitAndInstall(); });
ipcMain.handle('get-version', () => app.getVersion());

// --- App Lifecycle ---

app.whenReady().then(() => {
  buildTrayIcons(); cleanupStaleProxy(); createWindow(); createTray(); startInterfaceMonitor(); startBandwidthMonitor(); setupAutoUpdater();
  // Detect orphan proxy processes after renderer is ready
  mainWindow.webContents.once('did-finish-load', () => {
    const orphans = findOrphanProxies();
    if (orphans.length > 0) sendToRenderer('orphan-proxies-found', { count: orphans.length, pids: orphans });
  });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('before-quit', () => { app.isQuitting = true; cleanup(); });
