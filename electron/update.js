// Looks for a newer version on the GitHub releases page and, where it can, installs it.
// The installed Windows app and the Linux AppImage update themselves. The portable exe and the unsigned Mac app cannot,
// so for those the button opens the download page.
const { app, net, shell } = require('electron');
const REPO = 'clanbob/lorebook', PAGE = `https://github.com/${REPO}/releases/latest`;

module.exports = tell => {
  let self = app.isPackaged && ((process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_FILE) || (process.platform === 'linux' && !!process.env.APPIMAGE));
  let state = { state: 'none', version: '' }, updater = null;
  const set = (s, version = state.version, more) => { state = { state: s, version, ...more }; tell(state); return state; };
  // The app has to open whatever happens to its updater. Without one, the button opens the download page.
  if (self) try { updater = require('electron-updater').autoUpdater; } catch (e) { self = false; }
  if (self) {
    Object.assign(updater, { autoDownload: false, autoInstallOnAppQuit: false, allowDowngrade: false });
    updater.on('download-progress', p => set('downloading', undefined, { percent: Math.round(p.percent) }));
    updater.on('error', () => {});          // each call below reports its own
  }
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  async function check() {
    if (state.state === 'downloading' || state.state === 'ready') return state;
    try {
      let v = '';
      if (self) { const r = await updater.checkForUpdates(); v = r && r.updateInfo ? r.updateInfo.version : ''; }
      else {
        const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json' } });
        v = r.ok ? String((await r.json()).tag_name || '').replace(/^v/, '') : '';
      }
      if (!/^\d+\.\d+\.\d+$/.test(v)) return { ...state, failed: true };
      return newer(v, app.getVersion()) ? set('available', v) : set('none', '');
    } catch (e) { return { ...state, failed: true }; }
  }
  // Gets the new version. The page is told when it is ready, saves, and then the app closes and comes back as the new one.
  async function take() {
    if (state.state !== 'available') return state;
    if (!self) { shell.openExternal(PAGE); return state; }
    set('downloading', undefined, { percent: 0 });
    try { await updater.downloadUpdate(); return set('ready'); } catch (e) { return set('available', undefined, { failed: true }); }
  }
  const install = () => { if (state.state === 'ready') updater.quitAndInstall(true, true); };
  return { check, take, install, get state() { return state; } };
};
