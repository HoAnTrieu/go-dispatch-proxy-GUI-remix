const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  listInterfaces: () => ipcRenderer.invoke('list-interfaces'),
  startProxy: (config) => ipcRenderer.invoke('start-proxy', config),
  stopProxy: () => ipcRenderer.invoke('stop-proxy'),
  restartProxy: (config) => ipcRenderer.invoke('restart-proxy', config),
  runSpeedTest: (interfaces) => ipcRenderer.invoke('run-speed-test', interfaces),

  setMinimizeToTray: (v) => ipcRenderer.send('set-minimize-to-tray', v),
  setWatchdog: (v) => ipcRenderer.send('set-watchdog', v),
  setKillSwitch: (v) => ipcRenderer.send('set-kill-switch', v),
  setAutoLaunch: (v) => ipcRenderer.invoke('set-auto-launch', v),
  getAutoLaunch: () => ipcRenderer.invoke('get-auto-launch'),
  setSystemProxy: (opts) => ipcRenderer.invoke('set-system-proxy', opts),
  updateTrayProfiles: (profiles) => ipcRenderer.send('update-tray-profiles', profiles),

  exportLogs: (text) => ipcRenderer.invoke('export-logs', text),
  showNotification: (title, body) => ipcRenderer.send('show-notification', { title, body }),

  killOrphanProxies: () => ipcRenderer.invoke('kill-orphan-proxies'),

  onProxyData: (cb) => ipcRenderer.on('proxy-data', (_, d) => cb(d)),
  onProxyError: (cb) => ipcRenderer.on('proxy-error', (_, d) => cb(d)),
  onProxyExit: (cb) => ipcRenderer.on('proxy-exit', (_, d) => cb(d)),
  onTrayStartProxy: (cb) => ipcRenderer.on('tray-start-proxy', () => cb()),
  onTrayStopProxy: (cb) => ipcRenderer.on('tray-stop-proxy', () => cb()),
  onTrayLoadProfile: (cb) => ipcRenderer.on('tray-load-profile', (_, id) => cb(id)),
  onHealthStatus: (cb) => ipcRenderer.on('health-status', (_, d) => cb(d)),
  onInterfacesUpdated: (cb) => ipcRenderer.on('interfaces-updated', (_, d) => cb(d)),
  onBandwidthUpdate: (cb) => ipcRenderer.on('bandwidth-update', (_, d) => cb(d)),
  onStatsUpdate: (cb) => ipcRenderer.on('stats-update', (_, d) => cb(d)),
  onWatchdogRestart: (cb) => ipcRenderer.on('watchdog-restart', (_, d) => cb(d)),
  onWatchdogFailed: (cb) => ipcRenderer.on('watchdog-failed', (_, d) => cb(d)),
  onSystemProxyCleared: (cb) => ipcRenderer.on('system-proxy-cleared', () => cb()),
  onKillswitchActivated: (cb) => ipcRenderer.on('killswitch-activated', () => cb()),
  onIpChanged: (cb) => ipcRenderer.on('ip-changed', (_, d) => cb(d)),
  onSpeedTestProgress: (cb) => ipcRenderer.on('speed-test-progress', (_, d) => cb(d)),
  onOrphanProxiesFound: (cb) => ipcRenderer.on('orphan-proxies-found', (_, d) => cb(d)),

  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  getVersion: () => ipcRenderer.invoke('get-version'),
  onUpdateAvailable: (cb) => ipcRenderer.on('update-available', (_, d) => cb(d)),
  onUpdateStatus: (cb) => ipcRenderer.on('update-status', (_, d) => cb(d)),
  onUpdateProgress: (cb) => ipcRenderer.on('update-progress', (_, d) => cb(d)),
  onUpdateDownloaded: (cb) => ipcRenderer.on('update-downloaded', () => cb()),
  onUpdateError: (cb) => ipcRenderer.on('update-error', (_, d) => cb(d)),
});
