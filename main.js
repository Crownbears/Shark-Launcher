'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, Menu } = require('electron');
const path = require('path');
const os = require('os');
const core = require('./core');
const auth = require('./auth');
const fs = require('fs');

let autoUpdater = null;
if (app.isPackaged) {
  try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* güncelleme yok */ }
}

const BASE = path.join(app.getPath('appData'), '.shark_launcher');
// Eski adlarla kurulmuş veriler varsa yeni klasöre taşı (profiller ve hesap kaybolmasın)
if (!fs.existsSync(BASE)) {
  for (const old of ['.crownbears_launcher', '.korsan_launcher']) {
    const oldDir = path.join(app.getPath('appData'), old);
    if (fs.existsSync(oldDir)) {
      try { fs.renameSync(oldDir, BASE); break; } catch (e) { /* taşınamadı, yeni başlanır */ }
    }
  }
}
core.init(BASE, app.getVersion());
auth.init(BASE);

let win = null;
const running = new Map(); // profileId -> child process
const launching = new Set();
let manualUpdateCheck = false;

function send(type, data) {
  if (win && !win.isDestroyed()) win.webContents.send('event', Object.assign({ type }, data || {}));
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
}

function makeHooks(profileId) {
  let last = 0;
  let lastLabel = '';
  return {
    log: (line) => send('log', { profileId, line }),
    task: (label, cur, total, unit) => {
      const now = Date.now();
      const final = total && cur >= total;
      if (label === lastLabel && !final && now - last < 100) return; // sık mesajları seyrelt
      last = now;
      lastLabel = label;
      send('task', { profileId, label, cur: cur || 0, total: total || 0, unit: unit || '' });
    },
    exit: () => {},
  };
}

function applyTheme(theme) {
  nativeTheme.themeSource = ['dark', 'light', 'system'].includes(theme) ? theme : 'dark';
}

function createWindow() {
  const settings = core.loadSettings();
  applyTheme(settings.theme);
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 900,
    minHeight: 600,
    title: 'Shark Launcher',
    backgroundColor: '#16181c',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Dış linkleri tarayıcıda aç
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  win.on('closed', () => { win = null; });

  if (autoUpdater) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 3000);
    });
  }
}

// ---------------------------------------------------------------------------
// Tek örnek
// ---------------------------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => {
    for (const c of running.values()) { try { c.kill(); } catch (e) { /* zaten kapalı */ } }
    app.quit();
  });
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
handle('app:info', () => {
  const k = core.getKeys();
  return {
    version: app.getVersion(),
    platform: process.platform,
    totalMemMB: Math.floor(os.totalmem() / 1024 / 1024),
    base: BASE,
    packaged: app.isPackaged,
    hasCf: !!k.cf, hasMs: !!k.ms, cfFromBuild: k.cfFromBuild, msFromBuild: k.msFromBuild,
  };
});
handle('app:open-base', () => shell.openPath(BASE));

handle('settings:get', () => core.loadSettings());
handle('settings:set', (patch) => {
  const s = core.saveSettings(patch);
  applyTheme(s.theme);
  return s;
});

handle('versions:list', () => core.listVersions());

handle('profiles:list', () => core.listProfiles());
handle('profiles:create', (o) => core.createProfile(o));
handle('profiles:update', (id, patch) => core.updateProfile(id, patch));
handle('profiles:delete', (id) => {
  if (running.has(id)) throw new Error('Önce oyunu kapat.');
  core.deleteProfile(id);
});
handle('profiles:open', (id) => shell.openPath(core.profileDir(id)));

handle('content:list', (id) => core.listContent(id));
handle('content:toggle', (id, type, file) => core.toggleContent(id, type, file));
handle('content:delete', (id, type, file) => core.deleteContent(id, type, file));

handle('mr:search', (o) => core.mrSearch(o));
handle('cf:search', (o) => core.cfSearch(o));
handle('cf:categories', () => core.cfCategories());
handle('cf:install', async (profileId, modId) => {
  const hooks = makeHooks(profileId);
  try {
    return await core.cfInstall(profileId, modId, hooks);
  } finally {
    send('task', { done: true });
  }
});

handle('optifine:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'OptiFine .jar dosyasını seç',
    filters: [{ name: 'OptiFine', extensions: ['jar'] }],
    properties: ['openFile'],
  });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});

handle('auth:status', () => auth.status());
handle('auth:login', () => auth.startLogin(core.getKeys().ms, send));
handle('auth:cancel', () => auth.cancel());
handle('auth:logout', () => auth.logout());
handle('mr:install', async (profileId, projectId, type) => {
  const hooks = makeHooks(profileId);
  try {
    return await core.installProject(profileId, projectId, type, hooks);
  } finally {
    send('task', { done: true });
  }
});

handle('play', async (profileId) => {
  if (running.has(profileId) || launching.has(profileId)) throw new Error('Bu profil zaten çalışıyor.');
  launching.add(profileId);
  send('game', { profileId, state: 'preparing' });
  (async () => {
    const hooks = makeHooks(profileId);
    try {
      hooks.getAuth = () => auth.getLaunchAuth();
      hooks.exit = (code) => {
        running.delete(profileId);
        send('game', { profileId, state: 'stopped', code });
        if (win && !win.isDestroyed() && win.isMinimized()) win.restore();
      };
      const child = await core.launchProfile(profileId, hooks);
      running.set(profileId, child);
      launching.delete(profileId);
      send('task', { done: true });
      send('game', { profileId, state: 'running' });
      if (core.loadSettings().minimizeOnLaunch && win) win.minimize();
    } catch (err) {
      launching.delete(profileId);
      send('task', { done: true });
      hooks.log('HATA: ' + ((err && err.stack) || err));
      send('game', { profileId, state: 'stopped', error: String((err && err.message) || err) });
    }
  })();
});
handle('stop', (profileId) => {
  const c = running.get(profileId);
  if (c) c.kill();
});

handle('skin:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Skin seç',
    filters: [{ name: 'PNG skin', extensions: ['png'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  core.setSkin(r.filePaths[0]);
  return core.getSkinDataUrl();
});
handle('skin:get', () => core.getSkinDataUrl());
handle('skin:clear', () => core.clearSkin());

handle('shell:open', (url) => {
  if (/^https:\/\//.test(String(url))) shell.openExternal(url);
});

// ---------------------------------------------------------------------------
// Otomatik güncelleme (electron-updater + GitHub Releases)
// ---------------------------------------------------------------------------
if (autoUpdater) {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => send('update', { state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => send('update', { state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => send('update', { state: 'ready', version: i.version }));
  autoUpdater.on('update-not-available', () => {
    if (manualUpdateCheck) send('update', { state: 'none' });
    manualUpdateCheck = false;
  });
  autoUpdater.on('error', (e) => {
    if (manualUpdateCheck) send('update', { state: 'error', message: String((e && e.message) || e) });
    manualUpdateCheck = false;
  });
}
handle('update:check', async () => {
  if (!autoUpdater) {
    send('update', { state: 'none', dev: true });
    return;
  }
  manualUpdateCheck = true;
  await autoUpdater.checkForUpdates();
});
handle('update:install', () => {
  if (autoUpdater) autoUpdater.quitAndInstall();
});
