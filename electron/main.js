// The desktop app: one window showing lorebook.html, nothing else.
// The page keeps everything in its own storage (localStorage and IndexedDB), so it is served from a fixed
// address (app://lorebook/) that stays the same wherever the app is installed and across updates.
const { app, BrowserWindow, Menu, protocol, shell, screen } = require('electron');
const path = require('path'), fs = require('fs');

const ORIGIN = 'app://lorebook';
const PAGE = path.join(__dirname, '..', 'lorebook.html');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

// Two windows on the same storage would save over each other, so a second launch only brings the first forward.
if (!app.requestSingleInstanceLock()) app.quit();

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

function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 720, minHeight: 480,
    title: 'Lorebook', backgroundColor: '#17181c', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  if (b.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', saveBounds);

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

  win.loadURL(ORIGIN + '/');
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
