const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  getClipboard: () => ipcRenderer.invoke('get-clipboard'),
  getSystemTheme: () => ipcRenderer.invoke('get-system-theme'),

  // Event listeners
  onFileLoaded: (callback) => {
    ipcRenderer.on('file-loaded', (event, data) => callback(data));
  },
  onClipboardPasted: (callback) => {
    ipcRenderer.on('clipboard-pasted', (event, content) => callback(content));
  },
  onThemeChanged: (callback) => {
    ipcRenderer.on('theme-changed', (event, theme) => callback(theme));
  }
});
