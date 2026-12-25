const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('APEX_APP', { quit: () => ipcRenderer.send('quit'), fullscreen: () => ipcRenderer.send('fullscreen') });
