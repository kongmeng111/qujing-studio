const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qujing', {
  startup: () => ipcRenderer.invoke('studio:startup'),
  finishWelcome: () => ipcRenderer.invoke('studio:finish-welcome'),
  saveService: settings => ipcRenderer.invoke('studio:save-service', settings),
  testConnection: endpoint => ipcRenderer.invoke('studio:test-connection', endpoint),
  generate: recipe => ipcRenderer.invoke('studio:generate', recipe),
  cancelGeneration: () => ipcRenderer.invoke('studio:cancel'),
  saveFile: (name, bytes) => ipcRenderer.invoke('studio:save-file', name, bytes),
  copyImage: bytes => ipcRenderer.invoke('studio:copy-image', bytes),
  onImport: callback => ipcRenderer.on('studio:import', () => callback()),
  onSettings: callback => ipcRenderer.on('studio:settings', () => callback()),
});
