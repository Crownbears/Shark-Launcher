'use strict';
const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

contextBridge.exposeInMainWorld('api', {
  info: () => call('app:info'),
  openBase: () => call('app:open-base'),
  getSettings: () => call('settings:get'),
  setSettings: (p) => call('settings:set', p),
  versions: () => call('versions:list'),

  profiles: () => call('profiles:list'),
  createProfile: (o) => call('profiles:create', o),
  updateProfile: (id, p) => call('profiles:update', id, p),
  deleteProfile: (id) => call('profiles:delete', id),
  openProfileFolder: (id) => call('profiles:open', id),

  content: (id) => call('content:list', id),
  toggleContent: (id, type, file) => call('content:toggle', id, type, file),
  deleteContent: (id, type, file) => call('content:delete', id, type, file),

  search: (o) => call('mr:search', o),
  cfSearch: (o) => call('cf:search', o),
  cfCategories: () => call('cf:categories'),
  cfInstall: (id, modId) => call('cf:install', id, modId),
  pickOptifine: () => call('optifine:pick'),
  authStatus: () => call('auth:status'),
  authLogin: () => call('auth:login'),
  authCancel: () => call('auth:cancel'),
  authLogout: () => call('auth:logout'),
  install: (id, projectId, type) => call('mr:install', id, projectId, type),

  play: (id) => call('play', id),
  stop: (id) => call('stop', id),

  pickSkin: () => call('skin:pick'),
  getSkin: () => call('skin:get'),
  clearSkin: () => call('skin:clear'),

  checkUpdate: () => call('update:check'),
  installUpdate: () => call('update:install'),
  openExternal: (u) => call('shell:open', u),

  onEvent: (cb) => ipcRenderer.on('event', (_e, ev) => cb(ev)),
});
