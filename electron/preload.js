// What the page may ask the app to do. Each one is checked again in main.js.
const { contextBridge, ipcRenderer } = require('electron');
const ask = name => (...a) => ipcRenderer.invoke('lorebook:' + name, ...a);
const names = ['backup', 'backups', 'readBackup', 'showBackups', 'folder', 'pickFolder', 'keepFolder', 'stopFolder', 'showFolder', 'listFolder', 'readFolder', 'writeFolder',
  'allBackups', 'readAnyBackup', 'swapBackup', 'hideNames', 'guard', 'moveStart', 'moveOut', 'moveIn', 'moveCount', 'moveReady', 'moveDone', 'restart',
  'aiStart', 'aiStop', 'aiAnswer', 'aiDrop', 'aiTrust', 'aiSetup', 'aiNotice',
  'version', 'checkUpdate', 'takeUpdate', 'readyToClose'];
contextBridge.exposeInMainWorld('desktop', {
  ...Object.fromEntries(names.map(n => [n, ask(n)])),
  onUpdate: fn => { ipcRenderer.on('lorebook:update', (e, u) => fn(u)); },
  onAi: (ask, gone) => { ipcRenderer.on('lorebook:aiAsk', (e, q) => ask(q)); ipcRenderer.on('lorebook:aiGone', (e, conn) => gone(conn)); },
  onClosing: fn => { ipcRenderer.on('lorebook:closing', () => fn()); }
});
