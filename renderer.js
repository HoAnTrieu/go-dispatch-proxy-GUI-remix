const { createApp, ref, onMounted, onUnmounted, nextTick, computed } = Vue;

createApp({
  setup() {
    // --- State ---
    const isRunning = ref(false);
    const mode = ref('direct');
    const addresses = ref([]);
    const listenHost = ref('127.0.0.1');
    const listenPort = ref('8080');
    const tunnelInput = ref('');
    const autostart = ref(false);
    const minimizeToTray = ref(false);
    const autoReconnect = ref(false);
    const startWithWindows = ref(false);
    const systemProxy = ref(false);
    const killSwitch = ref(false);
    const logs = ref([]);
    const logsEl = ref(null);
    const logFilter = ref('all');
    const healthMap = ref({});
    const latencyMap = ref({});
    const bandwidthMap = ref({});
    const proxyStartTime = ref(null);
    const connectionCount = ref(0);
    const uptimeDisplay = ref('--');
    const theme = ref('dark');

    // Profiles
    const profiles = ref([]);
    const currentProfileId = ref('');
    const profileNameInput = ref('');
    const showProfileSave = ref(false);

    // Speed test
    const speedTesting = ref(false);
    const speedTestStatus = ref('');

    // Updates
    const appVersion = ref('');
    const updateState = ref('idle');
    const updateVersion = ref('');
    const updatePercent = ref(0);

    // Orphan proxy detection
    const orphanFound = ref(false);
    const orphanCount = ref(0);

    let logId = 0;
    let uptimeInterval = null;

    const selectedCount = computed(() => addresses.value.filter(a => a.isOn).length);
    const filteredLogs = computed(() => logFilter.value === 'all' ? logs.value : logs.value.filter(e => e.type === logFilter.value));

    // --- Helpers ---
    function formatBytes(b) { if (b < 1024) return b.toFixed(0) + ' B/s'; if (b < 1048576) return (b / 1024).toFixed(1) + ' KB/s'; return (b / 1048576).toFixed(2) + ' MB/s'; }
    function formatSpeed(b) { if (b < 1024) return b.toFixed(0) + ' B/s'; if (b < 1048576) return (b / 1024).toFixed(1) + ' KB/s'; return (b / 1048576).toFixed(1) + ' MB/s'; }
    function formatUptime(ms) { if (!ms || ms < 0) return '--'; const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60; if (h > 0) return h + 'h ' + m + 'm ' + sec + 's'; if (m > 0) return m + 'm ' + sec + 's'; return sec + 's'; }
    function genId() { return Date.now().toString(36) + Math.random().toString(36).substr(2, 5); }

    const MAX_LOGS = 2000;
    function log(message, type = 'info') {
      const text = typeof message === 'string' ? message.trim() : String(message).trim();
      if (!text) return;
      logs.value.push({ text, type, id: ++logId, time: new Date().toLocaleTimeString() });
      if (logs.value.length > MAX_LOGS) logs.value.splice(0, logs.value.length - MAX_LOGS);
      nextTick(() => { if (logsEl.value) logsEl.value.scrollTop = logsEl.value.scrollHeight; });
    }

    // --- Interfaces ---
    async function listInterfaces() {
      try { const ifaces = await window.electronAPI.listInterfaces(); mergeInterfaces(ifaces); }
      catch (err) { log('Error listing interfaces: ' + err, 'error'); }
    }
    function mergeInterfaces(newList) {
      const cur = addresses.value;
      addresses.value = newList.map(i => { const e = cur.find(a => a.name === i.name); return { isOn: e ? e.isOn : false, name: i.name, ip: i.ip, ratio: e ? e.ratio : 1 }; });
    }
    function toggleAddress(name) { const a = addresses.value.find(x => x.name === name); if (a) a.isOn = !a.isOn; saveSettings(); }
    function updateRatio(name, v) { const a = addresses.value.find(x => x.name === name); if (a) a.ratio = parseInt(v) || 1; saveSettings(); }
    function setMode(m) { mode.value = m; saveSettings(); }
    function getHealthStatus(n) { return healthMap.value[n] || 'unknown'; }
    function getLatency(n) { return latencyMap.value[n]; }
    function getBandwidth(n) { const b = bandwidthMap.value[n]; return b ? { download: formatBytes(b.download), upload: formatBytes(b.upload) } : null; }

    // --- Proxy ---
    function buildConfig() {
      return { mode: mode.value, listenHost: listenHost.value, listenPort: listenPort.value || '8080',
        addresses: addresses.value.filter(a => a.isOn).map(a => ({ ip: a.ip, ratio: a.ratio })),
        tunnels: mode.value === 'tunnel' ? tunnelInput.value.trim().split(/\s+/) : [] };
    }

    async function startProxy() {
      if (mode.value === 'direct' && selectedCount.value === 0) { log('Error: No interface selected', 'error'); return; }
      if (mode.value === 'tunnel' && !tunnelInput.value.trim()) { log('Error: No tunnel addresses', 'error'); return; }
      saveSettings(); logs.value = [];
      const result = await window.electronAPI.startProxy(buildConfig());
      if (result.success) {
        isRunning.value = true; proxyStartTime.value = Date.now(); connectionCount.value = 0; startUptimeTimer();
        orphanFound.value = false; orphanCount.value = 0;
        log('Starting proxy with args: ' + result.args.join(' '));
        if (systemProxy.value) {
          const pr = await window.electronAPI.setSystemProxy({ enabled: true, host: listenHost.value || '127.0.0.1', port: listenPort.value || '8080' });
          log(pr.success ? 'System proxy enabled (SOCKS5)' : 'Failed to set system proxy: ' + pr.error, pr.success ? 'info' : 'error');
        }
      } else log('Failed to start: ' + result.error, 'error');
    }

    async function stopProxy() {
      await window.electronAPI.stopProxy(); isRunning.value = false; stopUptimeTimer(); log('Proxy stopped');
      if (systemProxy.value) { await window.electronAPI.setSystemProxy({ enabled: false }); log('System proxy restored'); }
    }

    async function restartWithHealthy() {
      const healthy = addresses.value.filter(a => a.isOn && getHealthStatus(a.name) !== 'down');
      if (healthy.length === 0) { log('All interfaces down. Stopping.', 'error'); await stopProxy(); window.electronAPI.showNotification('Go Dispatch Proxy', 'All interfaces down'); return; }
      const config = { ...buildConfig(), addresses: healthy.map(a => ({ ip: a.ip, ratio: a.ratio })) };
      log('Restarting without dead interfaces...');
      const result = await window.electronAPI.restartProxy(config);
      if (result.success) { isRunning.value = true; proxyStartTime.value = Date.now(); startUptimeTimer(); log('Restarted: ' + result.args.join(' ')); }
      else { log('Restart failed: ' + result.error, 'error'); isRunning.value = false; stopUptimeTimer(); }
    }

    // --- Speed Test ---
    async function runAutoRatio() {
      const selected = addresses.value.filter(a => a.isOn);
      if (selected.length === 0) { log('Select interfaces first', 'error'); return; }
      speedTesting.value = true; speedTestStatus.value = 'Starting speed test...';
      log('Running speed test on ' + selected.length + ' interface(s)...');
      try {
        const results = await window.electronAPI.runSpeedTest(selected.map(a => ({ name: a.name, ip: a.ip })));
        const speeds = results.map(r => r.speed);
        const minSpeed = Math.min(...speeds.filter(s => s > 0));
        results.forEach(r => {
          const addr = addresses.value.find(a => a.name === r.name);
          if (addr && r.speed > 0) {
            addr.ratio = Math.min(10, Math.max(1, Math.round(r.speed / minSpeed)));
            log(`${r.name}: ${formatSpeed(r.speed)} → ratio ${addr.ratio}`);
          } else if (addr) {
            addr.ratio = 1;
            log(`${r.name}: test failed (${r.error || 'unknown'}) → ratio 1`, 'error');
          }
        });
        saveSettings();
        log('Auto-ratio complete');
      } catch (err) { log('Speed test error: ' + err, 'error'); }
      speedTesting.value = false; speedTestStatus.value = '';
    }

    // --- Uptime ---
    function startUptimeTimer() { stopUptimeTimer(); uptimeInterval = setInterval(() => { if (proxyStartTime.value) uptimeDisplay.value = formatUptime(Date.now() - proxyStartTime.value); }, 1000); }
    function stopUptimeTimer() { if (uptimeInterval) { clearInterval(uptimeInterval); uptimeInterval = null; } uptimeDisplay.value = '--'; }

    // --- Logs ---
    function setLogFilter(f) { logFilter.value = f; }
    async function exportLogs() {
      const text = logs.value.map(e => `[${e.time}] [${e.type.toUpperCase()}] ${e.text}`).join('\n');
      const r = await window.electronAPI.exportLogs(text);
      if (r.success) log('Exported to: ' + r.path);
    }
    function clearLogs() { logs.value = []; }

    // --- Profiles ---
    function loadProfiles() {
      try { profiles.value = JSON.parse(localStorage.getItem('profiles') || '[]'); } catch (e) { profiles.value = []; }
      syncTrayProfiles();
    }
    function saveProfiles() {
      try { localStorage.setItem('profiles', JSON.stringify(profiles.value)); } catch (e) {}
      syncTrayProfiles();
    }
    function syncTrayProfiles() {
      window.electronAPI.updateTrayProfiles(profiles.value.map(p => ({ id: p.id, name: p.name })));
    }
    function toggleProfileSave() { showProfileSave.value = !showProfileSave.value; if (showProfileSave.value) profileNameInput.value = ''; }

    function saveProfile() {
      const name = profileNameInput.value.trim();
      if (!name) return;
      const data = { mode: mode.value, addresses: JSON.parse(JSON.stringify(addresses.value)), listenHost: listenHost.value, listenPort: listenPort.value, tunnelInput: tunnelInput.value, autoReconnect: autoReconnect.value, systemProxy: systemProxy.value, killSwitch: killSwitch.value };
      const existing = currentProfileId.value ? profiles.value.find(p => p.id === currentProfileId.value) : null;
      if (existing) { Object.assign(existing, { name, ...data }); }
      else { const p = { id: genId(), name, ...data }; profiles.value.push(p); currentProfileId.value = p.id; }
      saveProfiles();
      showProfileSave.value = false;
      log('Profile saved: ' + name);
    }

    function loadProfile(id) {
      const profileId = id || currentProfileId.value;
      const p = profiles.value.find(x => x.id === profileId);
      if (!p) { currentProfileId.value = ''; return; }
      currentProfileId.value = p.id;
      mode.value = p.mode || 'direct';
      addresses.value = JSON.parse(JSON.stringify(p.addresses || []));
      listenHost.value = p.listenHost || '127.0.0.1';
      listenPort.value = (p.listenPort === '8081' ? '8080' : p.listenPort) || '8080';
      tunnelInput.value = p.tunnelInput || '';
      autoReconnect.value = p.autoReconnect || false;
      systemProxy.value = p.systemProxy || false;
      killSwitch.value = p.killSwitch || false;
      window.electronAPI.setWatchdog(autoReconnect.value);
      window.electronAPI.setKillSwitch(killSwitch.value);
      saveSettings();
      log('Profile loaded: ' + p.name);
    }

    function deleteProfile() {
      if (!currentProfileId.value) return;
      const p = profiles.value.find(x => x.id === currentProfileId.value);
      profiles.value = profiles.value.filter(x => x.id !== currentProfileId.value);
      currentProfileId.value = '';
      saveProfiles();
      if (p) log('Profile deleted: ' + p.name);
    }

    // --- Theme ---
    function toggleTheme() {
      theme.value = theme.value === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', theme.value);
      try { localStorage.setItem('theme', theme.value); } catch (e) {}
    }

    // --- Settings ---
    function saveSettings() {
      try { localStorage.setItem('settings', JSON.stringify({ mode: mode.value, autostart: autostart.value, tunnelInput: tunnelInput.value, listenHost: listenHost.value, listenPort: listenPort.value, addresses: addresses.value, autoReconnect: autoReconnect.value, systemProxy: systemProxy.value, killSwitch: killSwitch.value })); } catch (e) {}
    }
    function loadSettings() {
      try {
        const s = JSON.parse(localStorage.getItem('settings') || '{}');
        mode.value = s.mode || 'direct'; autostart.value = s.autostart || false; tunnelInput.value = s.tunnelInput || ''; listenHost.value = s.listenHost || '127.0.0.1'; listenPort.value = (s.listenPort === '8081' ? '8080' : s.listenPort) || '8080'; addresses.value = s.addresses || []; autoReconnect.value = s.autoReconnect || false; systemProxy.value = s.systemProxy || false; killSwitch.value = s.killSwitch || false;
      } catch (e) {}
      try { minimizeToTray.value = localStorage.getItem('minimizeToTray') === 'true'; } catch (e) {}
      try { theme.value = localStorage.getItem('theme') || 'dark'; document.documentElement.setAttribute('data-theme', theme.value); } catch (e) {}
      window.electronAPI.setMinimizeToTray(minimizeToTray.value);
      window.electronAPI.setWatchdog(autoReconnect.value);
      window.electronAPI.setKillSwitch(killSwitch.value);
    }
    async function loadAutoLaunch() { try { startWithWindows.value = await window.electronAPI.getAutoLaunch(); } catch (e) {} }

    function onMinimizeToTrayChange() { try { localStorage.setItem('minimizeToTray', minimizeToTray.value); } catch (e) {} window.electronAPI.setMinimizeToTray(minimizeToTray.value); }
    function onAutoReconnectChange() { window.electronAPI.setWatchdog(autoReconnect.value); saveSettings(); }
    function onKillSwitchChange() { window.electronAPI.setKillSwitch(killSwitch.value); saveSettings(); }
    async function onStartWithWindowsChange() { const r = await window.electronAPI.setAutoLaunch(startWithWindows.value); if (!r.success) { log('Auto-launch: ' + r.error, 'error'); startWithWindows.value = !startWithWindows.value; } }
    function onSystemProxyChange() { saveSettings(); }

    // --- Events ---
    function setupEvents() {
      window.electronAPI.onProxyData(d => log(d.text, d.type));
      window.electronAPI.onProxyError(d => log('Error: ' + d, 'error'));
      window.electronAPI.onProxyExit(code => { log('Proxy exited with code ' + code); if (isRunning.value) { isRunning.value = false; stopUptimeTimer(); } });
      window.electronAPI.onTrayStartProxy(() => { if (!isRunning.value) startProxy(); });
      window.electronAPI.onTrayStopProxy(() => { if (isRunning.value) stopProxy(); });
      window.electronAPI.onTrayLoadProfile(id => { loadProfile(id); });

      window.electronAPI.onHealthStatus(results => {
        const hMap = {}, lMap = {};
        results.forEach(r => { hMap[r.name] = r.status; if (r.latency !== null) lMap[r.name] = r.latency; });
        if (isRunning.value && autoReconnect.value) {
          const down = addresses.value.filter(a => a.isOn && hMap[a.name] === 'down' && healthMap.value[a.name] !== 'down');
          if (down.length > 0) { down.forEach(a => { log('"' + a.name + '" is down!', 'error'); window.electronAPI.showNotification('Go Dispatch Proxy', '"' + a.name + '" lost connectivity'); }); restartWithHealthy(); }
        }
        healthMap.value = hMap; latencyMap.value = lMap;
      });

      window.electronAPI.onInterfacesUpdated(ifaces => {
        const curNames = addresses.value.map(a => a.name), newNames = ifaces.map(i => i.name);
        const appeared = ifaces.filter(i => !curNames.includes(i.name));
        const gone = curNames.filter(n => !newNames.includes(n));
        if (appeared.length) { appeared.forEach(i => log('New: ' + i.name + ' (' + i.ip + ')')); window.electronAPI.showNotification('Go Dispatch Proxy', appeared.length + ' new interface(s)'); }
        if (gone.length) gone.forEach(n => log('Removed: ' + n, 'error'));
        mergeInterfaces(ifaces);
      });

      window.electronAPI.onBandwidthUpdate(bw => { bandwidthMap.value = bw; });
      window.electronAPI.onStatsUpdate(s => { connectionCount.value = s.connections; if (s.startTime && !proxyStartTime.value) { proxyStartTime.value = s.startTime; startUptimeTimer(); } });
      window.electronAPI.onWatchdogRestart(info => { isRunning.value = true; log('Auto-reconnecting... ' + info.attempt + '/' + info.maxRetries); });
      window.electronAPI.onWatchdogFailed(err => { isRunning.value = false; stopUptimeTimer(); log('Auto-reconnect failed: ' + err, 'error'); window.electronAPI.showNotification('Go Dispatch Proxy', 'Reconnect failed'); });
      window.electronAPI.onSystemProxyCleared(() => log('System proxy cleared'));
      window.electronAPI.onKillswitchActivated(() => { log('Kill switch activated — traffic blocked', 'error'); window.electronAPI.showNotification('Go Dispatch Proxy', 'Kill switch: traffic blocked until proxy restarts'); });
      window.electronAPI.onIpChanged(changes => { changes.forEach(c => { log('IP changed: ' + c.name + ' ' + c.oldIP + ' → ' + c.newIP, 'error'); window.electronAPI.showNotification('Go Dispatch Proxy', c.name + ' IP changed to ' + c.newIP); }); });
      window.electronAPI.onSpeedTestProgress(d => { speedTestStatus.value = `Testing ${d.name} (${d.index + 1}/${d.total})...`; });

      // Update events
      window.electronAPI.onUpdateAvailable(d => { updateState.value = 'available'; updateVersion.value = d.version; log('Update available: v' + d.version); });
      window.electronAPI.onUpdateStatus(() => { updateState.value = 'idle'; });
      window.electronAPI.onUpdateProgress(d => { updateState.value = 'downloading'; updatePercent.value = d.percent; });
      window.electronAPI.onUpdateDownloaded(() => { updateState.value = 'ready'; log('Update downloaded, restart to install'); });
      window.electronAPI.onUpdateError(err => { updateState.value = 'error'; log('Update error: ' + err, 'error'); });

      // Orphan proxy detection
      window.electronAPI.onOrphanProxiesFound(d => {
        orphanFound.value = true; orphanCount.value = d.count;
        log(`Found ${d.count} orphan proxy process(es) from previous session`, 'error');
      });
    }

    // --- Updates ---
    function downloadUpdate() { window.electronAPI.downloadUpdate(); updateState.value = 'downloading'; updatePercent.value = 0; }
    function installUpdate() { window.electronAPI.installUpdate(); }

    // --- Orphan Proxy ---
    async function killOrphans() {
      const r = await window.electronAPI.killOrphanProxies();
      orphanFound.value = false;
      log(`Killed ${r.killed} orphan process(es)`);
    }

    // --- Lifecycle ---
    onMounted(async () => { loadSettings(); loadProfiles(); loadAutoLaunch(); setupEvents(); listInterfaces(); if (autostart.value) startProxy(); try { appVersion.value = await window.electronAPI.getVersion(); } catch (e) {} });
    onUnmounted(() => stopUptimeTimer());

    return {
      isRunning, mode, addresses, listenHost, listenPort, tunnelInput,
      autostart, minimizeToTray, autoReconnect, startWithWindows, systemProxy, killSwitch,
      logs, logsEl, logFilter, filteredLogs, healthMap, latencyMap, bandwidthMap,
      proxyStartTime, connectionCount, uptimeDisplay, selectedCount, theme,
      profiles, currentProfileId, profileNameInput, showProfileSave,
      speedTesting, speedTestStatus,
      appVersion, updateState, updateVersion, updatePercent,
      orphanFound, orphanCount,
      listInterfaces, toggleAddress, updateRatio, setMode,
      startProxy, stopProxy, saveSettings,
      getHealthStatus, getLatency, getBandwidth, formatBytes, formatSpeed,
      setLogFilter, exportLogs, clearLogs,
      runAutoRatio, toggleTheme, downloadUpdate, installUpdate, killOrphans,
      toggleProfileSave, saveProfile, loadProfile, deleteProfile,
      onMinimizeToTrayChange, onAutoReconnectChange, onKillSwitchChange,
      onStartWithWindowsChange, onSystemProxyChange
    };
  }
}).mount('#app');
