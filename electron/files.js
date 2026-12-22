// What the app keeps as files, outside the page: a backup of each game per day, and each game's shared folder.
// The page only ever names a game and a file. Which folder that is on disk is decided here, so a page cannot reach other files.
const fs = require('fs/promises'), path = require('path');

const ID = /^[a-z0-9-]{8,64}$/i, BACKUP = /^\d{4}-\d\d-\d\d(-before|-ai-\d{4})?$/, SHARED = /^lorebook-(notes|pic)-[a-z0-9-]{8,64}\.json$/i;
const KEEP_DAYS = 14, KEEP_BEFORE = 3, KEEP_AI = 10;

const need = (ok, what) => { if (!ok) throw new Error('bad ' + what); };
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'game';
const today = (d = new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
// Written beside the file and then moved over it, so a crash halfway never leaves half a file.
async function replaceFile(file, text) {
  await fs.writeFile(file + '.tmp', text, 'utf8');
  await fs.rename(file + '.tmp', file);
}

// A backup is plain, or encrypted when the app has a password.
const PLAIN = '{"format":"lorebook-backup"', isText = t => typeof t === 'string' && (t.startsWith(PLAIN) || t.startsWith('{"format":"lorebook-backup-locked"'));

module.exports = userData => {
  const root = path.join(userData, 'backups'), config = path.join(userData, 'folders.json');

  /* backups: backups/<name of the game>-<start of its id>/2026-12-21.json */
  async function gameDir(id, title) {
    need(ID.test(id), 'game');
    const dirs = await fs.readdir(root).catch(() => []), tail = '-' + id.slice(0, 12).toLowerCase(), have = dirs.find(d => d.endsWith(tail));
    if (have || title === undefined) return have ? path.join(root, have) : null;
    const dir = path.join(root, slug(title) + tail);
    await fs.mkdir(dir, { recursive: true });
    return dir;
  }
  async function days(dir) {
    const names = dir ? await fs.readdir(dir).catch(() => []) : [];
    return names.filter(f => f.endsWith('.json') && BACKUP.test(f.slice(0, -5))).map(f => f.slice(0, -5)).sort().reverse();
  }
  // before: true for the copy made right before a backup is put back, 'ai' for the one before an AI changes things, which is named after the time
  async function backup(id, title, text, before) {
    need(isText(text), 'backup');
    const dir = await gameDir(id, String(title || '')), all = await days(dir), now = new Date(), clock = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
    const name = today(now) + (before === 'ai' ? '-ai-' + clock : before ? '-before' : ''), newest = all.find(d => d.length === 10);
    if (before === 'ai' && all.includes(name)) return true;       // the older of two from the same minute is the one to keep
    if (!before && newest && newest !== name && await fs.readFile(path.join(dir, newest + '.json'), 'utf8').catch(() => '') === text) return false;      // nothing changed since
    await replaceFile(path.join(dir, name + '.json'), text);
    const have = await days(dir);
    for (const d of [...have.filter(d => d.length === 10).slice(KEEP_DAYS), ...have.filter(d => d.endsWith('-before')).slice(KEEP_BEFORE), ...have.filter(d => d.includes('-ai-')).slice(KEEP_AI)]) await fs.unlink(path.join(dir, d + '.json')).catch(() => {});
    return true;
  }
  const backups = async id => days(await gameDir(id));
  async function readBackup(id, name) {
    need(BACKUP.test(name), 'name');
    const dir = await gameDir(id);
    need(dir, 'game');
    return fs.readFile(path.join(dir, name + '.json'), 'utf8');
  }

  /* for setting or removing the app password: every backup there is, also of games that were deleted */
  const DIR = /^[a-z0-9-]{1,80}$/i;
  const anyFile = (dir, name) => { need(DIR.test(dir) && BACKUP.test(name), 'name'); return path.join(root, dir, name + '.json'); };
  async function allBackups() {
    const out = [];
    for (const dir of (await fs.readdir(root).catch(() => [])).filter(d => DIR.test(d))) for (const name of await days(path.join(root, dir))) {
      const f = await fs.open(anyFile(dir, name)), b = Buffer.alloc(PLAIN.length);
      try { await f.read(b, 0, b.length, 0); } finally { await f.close(); }
      out.push({ dir, name, plain: b.toString() === PLAIN });
    }
    return out;
  }
  const readAny = (dir, name) => fs.readFile(anyFile(dir, name), 'utf8');
  async function swap(dir, name, text) { need(isText(text), 'backup'); await fs.access(anyFile(dir, name)); await replaceFile(anyFile(dir, name), text); }
  // <name of the game>-<start of its id> becomes game-<start of its id>
  async function hideNames() {
    for (const d of await fs.readdir(root).catch(() => [])) {
      const m = /-([a-z0-9-]{8,12})$/i.exec(d), to = m && 'game-' + d.slice(-12).replace(/^-/, '');
      if (m && DIR.test(d) && d !== to) await fs.rename(path.join(root, d), path.join(root, to)).catch(() => {});
    }
  }

  /* shared folders: folders.json says which folder each game uses */
  let folders = null, picked = null;
  async function load() {
    if (!folders) folders = await fs.readFile(config, 'utf8').then(JSON.parse).catch(() => ({}));
    return folders;
  }
  const folder = async id => { need(ID.test(id), 'game'); const all = await load(); return Object.hasOwn(all, id) ? all[id] : null; };
  // A folder just chosen is held as 'picked' until the page says which game it is for.
  const pick = p => { picked = p; };
  async function keep(id) {
    need(ID.test(id) && picked, 'game');
    (await load())[id] = picked;
    picked = null;
    await replaceFile(config, JSON.stringify(folders));
  }
  async function stop(id) { need(ID.test(id), 'game'); delete (await load())[id]; await replaceFile(config, JSON.stringify(folders)); }
  const where = async id => id === 'picked' ? picked : folder(id);
  // null when the folder cannot be reached
  async function list(id) {
    const dir = await where(id);
    if (!dir) return null;
    const names = await fs.readdir(dir).catch(() => null);
    if (!names) return null;
    const out = [];
    for (const name of names.filter(n => SHARED.test(n))) {
      const s = await fs.stat(path.join(dir, name)).catch(() => null);
      if (s && s.isFile()) out.push({ name, time: s.mtimeMs, size: s.size });
    }
    return out;
  }
  async function read(id, name) {
    const dir = await where(id);
    need(dir && SHARED.test(name), 'file');
    return fs.readFile(path.join(dir, name), 'utf8');
  }
  async function write(id, name, text) {
    const dir = await folder(id);
    need(dir && SHARED.test(name) && typeof text === 'string', 'file');
    await fs.writeFile(path.join(dir, name), text, 'utf8');      // in place: a second file coming and going would be synced too
  }
  return { root, backup, backups, readBackup, allBackups, readAny, swap, hideNames, gameDir, folder, pick, keep, stop, list, read, write };
};
