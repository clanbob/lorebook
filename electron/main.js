// The desktop app: one window showing lorebook.html, nothing else.
// The page keeps everything in its own storage (localStorage and IndexedDB), so it is served from a fixed
// address (app://lorebook/) that stays the same wherever the app is installed and across updates.
// files.js keeps backups and reads and writes shared folders, update.js gets new versions, move.js swaps the storage for an encrypted copy
// when an app password is set, mcp.js passes on what AI programs ask, and preload.js is how the page asks for any of it.
const { app, BrowserWindow, Menu, protocol, shell, screen, ipcMain, dialog } = require('electron');
const path = require('path'), fs = require('fs');
const files = require('./files')(app.getPath('userData'));
const move = require('./move')(app.getPath('userData'));
const tellPage = (name, ...a) => { if (win && !win.isDestroyed()) win.webContents.send('lorebook:' + name, ...a); };
const update = require('./update')(u => tellPage('update', u));
const mcp = require('./mcp')(app.getPath('userData'), app.getVersion(), tellPage);

const ORIGIN = 'app://lorebook';
const PAGE = path.join(__dirname, '..', 'lorebook.html');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

// Two windows on the same storage would save over each other, so a second launch only brings the first forward.
const first = app.requestSingleInstanceLock();
if (!first) app.quit();

/* An app password also keeps other programs from reading the open window: it is left out of screenshots, its text is not offered
   through the accessibility interface (so screen readers cannot read it either), and it cannot be opened with a debugging port. */
const guardFile = path.join(app.getPath('userData'), 'private.json');
let guard = { on: false, shots: false };
try { const g = JSON.parse(fs.readFileSync(guardFile, 'utf8')); guard = { on: g.on === true, shots: g.shots === true }; } catch (e) {}
if (app.isPackaged && (['remote-debugging-port', 'remote-debugging-pipe'].some(s => app.commandLine.hasSwitch(s)) || require('inspector').url())) app.exit(1);
if (guard.on) { app.commandLine.removeSwitch('force-renderer-accessibility'); app.commandLine.appendSwitch('disable-renderer-accessibility'); }
function setGuard(g) {
  const now = { on: !!(g && g.on), shots: !!(g && g.shots) };
  if (now.on !== guard.on || now.shots !== guard.shots) fs.writeFileSync(guardFile, JSON.stringify(now));
  guard = now;
  if (win && !win.isDestroyed()) win.setContentProtection(guard.on && !guard.shots);
}
let moved = first ? move.settle() : '';
function restart() {
  const file = process.env.PORTABLE_EXECUTABLE_FILE || process.env.APPIMAGE;      // these two run from a copy that is gone once they close
  app.relaunch(file ? { execPath: file, args: [] } : undefined);
  app.exit(0);
}

let win = null;
const boundsFile = () => path.join(app.getPath('userData'), 'window.json');

function loadBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'));
    // Only reuse a position that is still on a screen (a monitor may have been unplugged).
    const onScreen = screen.getAllDisplays().some(({ workArea: w }) =>
      b.x < w.x + w.width && b.x + b.width > w.x && b.y < w.y + w.height && b.y + b.height > w.y);
    return onScreen ? b : { width: b.width, height: b.height, maximized: b.maximized };
  } catch (e) { return { width: 1280, height: 820 }; }
}

function saveBounds() {
  if (!win || win.isDestroyed()) return;
  try { fs.writeFileSync(boundsFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch (e) {}
}

function openOutside(url) {
  if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
}

/* Closing: the page first gets a moment to write a last backup and to put its changes in the shared folder. */
let leaving = '', quitting = false, updating = false;
function closing(e) {
  saveBounds();
  if (leaving) { leaving = 'now'; return; }              // done, or asked twice
  e.preventDefault();
  leaving = 'asked';
  tellPage('closing');
  setTimeout(leave, 6000);
}
function leave() {
  if (leaving !== 'asked') return;
  leaving = 'now';
  if (updating) update.install(); else if (quitting) app.quit(); else if (win && !win.isDestroyed()) win.close();
}

/* What the page can ask for. Only the page this app serves is answered. */
const API = {
  backup: files.backup, backups: files.backups, readBackup: files.readBackup,
  showBackups: async id => { await shell.openPath(await files.gameDir(id) || files.root); },
  folder: files.folder, keepFolder: files.keep, stopFolder: files.stop, listFolder: files.list, readFolder: files.read, writeFolder: files.write,
  showFolder: async id => { const dir = await files.folder(id); if (dir) await shell.openPath(dir); },
  pickFolder: async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Shared folder', buttonLabel: 'Use this folder', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    files.pick(r.filePaths[0]);
    return r.filePaths[0];
  },
  allBackups: files.allBackups, readAnyBackup: files.readAny, swapBackup: files.swap, hideNames: files.hideNames,
  guard: setGuard,
  moveStart: move.start, moveOut: move.out, moveIn: move.in, moveCount: move.count,
  moveReady: () => { move.ready(); setGuard({ on: true, shots: false }); },
  moveDone: async () => {                                  // what the page took in has to be on the disk before the old files go
    require('electron').session.defaultSession.flushStorageData();
    await new Promise(r => setTimeout(r, 2000));
    move.done(); moved = '';
  },
  aiStart: mcp.start, aiStop: mcp.stop, aiAnswer: mcp.answer, aiDrop: mcp.drop, aiTrust: mcp.trust, aiSetup: mcp.setup,
  aiNotice: () => { if (win && !win.isDestroyed() && !win.isFocused()) { win.flashFrame(true); win.once('focus', () => win.flashFrame(false)); } },
  restart: () => { setTimeout(restart, 50); },
  version: () => app.getVersion(), checkUpdate: update.check,
  takeUpdate: async () => {
    const s = await update.take();
    if (s.state === 'ready' && win && !win.isDestroyed()) { updating = true; setTimeout(() => win.close(), 300); }
    return s;
  },
  readyToClose: leave
};
for (const [name, run] of Object.entries(API)) ipcMain.handle('lorebook:' + name, (e, ...a) => {
  if (!e.senderFrame || !e.senderFrame.url.startsWith(ORIGIN + '/')) throw new Error('not allowed');
  return run(...a);
});

function createWindow() {
  const b = loadBounds();
  leaving = '';
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 720, minHeight: 480,
    title: 'Lorebook', backgroundColor: '#17181c', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  if (guard.on && !guard.shots) win.setContentProtection(true);
  if (b.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', closing);
  win.webContents.on('will-prevent-unload', e => { if (leaving === 'now') e.preventDefault(); });      // everything was written; nothing holds the window open

  // A page that goes away, as when it is locked, takes every AI connection with it. The next one starts again once it is unlocked.
  win.webContents.on('did-start-navigation', e => { if (e.isMainFrame && !e.isSameDocument) mcp.stop(); });
  win.webContents.on('render-process-gone', mcp.stop);
  win.on('closed', mcp.stop);

  // Links in notes open in the normal browser; the window itself never leaves the page.
  win.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN + '/')) { e.preventDefault(); openOutside(url); }
  });

  // Spelling suggestions and copy/paste on right click, as a browser would give.
  win.webContents.on('context-menu', (e, p) => {
    const items = p.dictionarySuggestions.slice(0, 5).map(s => ({ label: s, click: () => win.webContents.replaceMisspelling(s) }));
    if (p.misspelledWord) items.push({ label: 'Add to dictionary', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
    if (items.length) items.push({ type: 'separator' });
    if (p.isEditable) items.push({ role: 'cut', enabled: p.editFlags.canCut }, { role: 'copy', enabled: p.editFlags.canCopy },
      { role: 'paste', enabled: p.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll' });
    else if (p.selectionText.trim()) items.push({ role: 'copy' });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });

  win.loadURL(ORIGIN + '/' + (moved ? '?' + moved : ''));
}

const mac = process.platform === 'darwin';
Menu.setApplicationMenu(Menu.buildFromTemplate([
  ...(mac ? [{ role: 'appMenu' }] : [{ label: 'File', submenu: [{ role: 'quit' }] }]),
  { role: 'editMenu' },
  { label: 'View', submenu: [
    { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
    { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }
  ] },
  { role: 'windowMenu' }
]));

app.on('before-quit', () => { quitting = true; });
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  // The app serves one page. Anything else at this address does not exist.
  protocol.handle('app', req => {
    const { host, pathname } = new URL(req.url);
    if (host !== 'lorebook' || (pathname !== '/' && pathname !== '/index.html')) return new Response('Not found', { status: 404 });
    return new Response(fs.readFileSync(PAGE), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  });
  // The page asks for nothing beyond what a plain page has, so every permission prompt is refused.
  require('electron').session.defaultSession.setPermissionRequestHandler((wc, perm, done) => done(perm === 'clipboard-sanitized-write'));
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('window-all-closed', () => { if (!mac) app.quit(); });
