// What the app keeps as files, outside the page: a backup of each game per day, and each game's shared folder.
// The page only ever names a game and a file. Which folder that is on disk is decided here, so a page cannot reach other files.
const fs = require('fs/promises'), path = require('path');

const ID = /^[a-z0-9-]{8,64}$/i, BACKUP = /^\d{4}-\d\d-\d\d(-before)?$/, SHARED = /^lorebook-(notes|pic)-[a-z0-9-]{8,64}\.json$/i;
const KEEP_DAYS = 14, KEEP_BEFORE = 3;

const need = (ok, what) => { if (!ok) throw new Error('bad ' + what); };
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'game';
const today = (d = new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
// Written beside the file and then moved over it, so a crash halfway never leaves half a file.
async function replaceFile(file, text) {
  await fs.writeFile(file + '.tmp', text, 'utf8');
  await fs.rename(file + '.tmp', file);
}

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
  // before: the copy made right before a backup is put back
  async function backup(id, title, text, before) {
    need(typeof text === 'string' && text.startsWith('{"format":"lorebook-backup"'), 'backup');
    const dir = await gameDir(id, String(title || '')), all = await days(dir), name = today() + (before ? '-before' : '');
    const newest = all.find(d => !d.endsWith('-before'));
    if (!before && newest && newest !== name && await fs.readFile(path.join(dir, newest + '.json'), 'utf8').catch(() => '') === text) return false;      // nothing changed since
    await replaceFile(path.join(dir, name + '.json'), text);
    const now = await days(dir);
    for (const d of [...now.filter(d => !d.endsWith('-before')).slice(KEEP_DAYS), ...now.filter(d => d.endsWith('-before')).slice(KEEP_BEFORE)]) await fs.unlink(path.join(dir, d + '.json')).catch(() => {});
    return true;
  }
  const backups = async id => days(await gameDir(id));
  async function readBackup(id, name) {
    need(BACKUP.test(name), 'name');
    const dir = await gameDir(id);
    need(dir, 'game');
    return fs.readFile(path.join(dir, name + '.json'), 'utf8');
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
  return { root, backup, backups, readBackup, gameDir, folder, pick, keep, stop, list, read, write };
};
