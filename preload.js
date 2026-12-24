'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('cgamer', {
  initial: () => ipcRenderer.invoke('get-initial'),
  start: () => ipcRenderer.invoke('bot-start'),
  stop: () => ipcRenderer.invoke('bot-stop'),
  saveSettings: value => ipcRenderer.invoke('settings-save', value),
  exportLogs: filter=>ipcRenderer.invoke('logs-export',filter),
  backup: () => ipcRenderer.invoke('backup-create'),
  checkUpdates: () => ipcRenderer.invoke('update-check'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
  onTranslation: callback => ipcRenderer.on('translation-entry', (_e, value) => callback(value)),
  onLog: callback => ipcRenderer.on('log-entry', (_e, value) => callback(value)),
  onStatus: callback => ipcRenderer.on('bot-status', (_e, value) => callback(value)),
  onUpdateStatus: callback => ipcRenderer.on('update-status', (_e, value) => callback(value))
});
