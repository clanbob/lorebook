// Draws build/icon.svg into build/icon.png (1024 px), which the installers turn into each system's icon.
// Usage: npx electron electron/make-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'build');

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
  const win = new BrowserWindow({ width: 1024, height: 1024, show: false, frame: false, transparent: true,
    useContentSize: true, webPreferences: { offscreen: true, zoomFactor: 1 } });
  const html = `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', '<svg width="1024" height="1024" ')}</body></html>`;
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise(r => setTimeout(r, 300));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  fs.writeFileSync(path.join(dir, 'icon.png'), img.resize({ width: 1024, height: 1024 }).toPNG());
  console.log('wrote build/icon.png', img.getSize());
  app.quit();
});
