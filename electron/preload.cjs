const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('helvetiaPlatform', {
  isElectron: true,
  platform: process.platform,
  notify: (title, body) => ipcRenderer.invoke('helvetia:notify', { title, body }),
});
