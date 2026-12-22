/* ---------- the app password ---------- */
/* In the desktop app a password can be set, which is then asked for each time the app opens. With one, everything the app
   keeps on the computer is encrypted: notes, maps, pictures, older versions, saved passwords and backups. Each thing is
   encrypted on its own with AES-256-GCM under one random key. That key is kept only encrypted, under a key made from the
   password, so a new password does not mean encrypting everything again. The open key is in memory only, while the app is open. */
const LOCK_KEY = 'lorebook.lock', SEALED = 'sealed:', BACKUP_LOCKED = 'lorebook-backup-locked', PASS_MIN = 8, DB_STORES = ['assets', 'versions', 'revs'];
/* kept: what storeGet reads while there is a password, since opening an encrypted text takes a moment and reading must not. */
const LK = { key: null, rec: null, kept: new Map(), due: new Set(), run: Promise.resolve(), busy: 0, still: false, go: false, cover: false };
const bytesOf = t => new TextEncoder().encode(t), textOf = b => new TextDecoder().decode(b), b64 = b => toB64(new Blob([b]));

/* The name of a thing is tied into its encryption, so one cannot be passed off as another. */
async function seal(name, bytes, key = LK.key) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytesOf(name) }, key, bytes));
  const out = new Uint8Array(12 + data.length);
  out.set(iv); out.set(data, 12);
  return out;
}
const unseal = async (name, b, key = LK.key) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: bytesOf(name) }, key, b.slice(12)));
/* Texts are made smaller first, since the encrypted form does not shrink and the store has a limit. */
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const sealText = async (name, text, key) => b64(await seal(name, await through(bytesOf(text), new CompressionStream('deflate-raw')), key));
const unsealText = async (name, s, key) => textOf(await through(await unseal(name, fromB64(s), key), new DecompressionStream('deflate-raw')));

/* ---------- where things are kept ---------- */
/* The small store. Without a password this is localStorage as it is. */
const storeGet = k => LK.key ? (LK.kept.has(k) ? LK.kept.get(k) : null) : localStorage.getItem(k);
function storeSet(k, text) {
  if (!LK.key) { localStorage.setItem(k, text); return; }
  if (LK.kept.get(k) !== text) { LK.kept.set(k, text); LK.due.add(k); }
  if (LK.due.size) storeFlush();
}
function storeDrop(k) { LK.kept.delete(k); LK.due.delete(k); localStorage.removeItem(k); }
/* Writes what is due, one after the other. What could not be written stays due and is tried again with the next change. */
function storeFlush() {
  LK.busy++;
  return LK.run = LK.run.then(async () => {
    for (const k of [...LK.due]) {
      const text = LK.kept.get(k), was = storageOk;
      LK.due.delete(k);
      if (text === undefined || !LK.key) continue;
      try {
        const s = SEALED + await sealText(k, text);
        if (LK.kept.has(k)) localStorage.setItem(k, s);
        storageOk = true;
      } catch (e) { LK.due.add(k); storageOk = false; }
      if (was !== storageOk) renderWarn();
    }
  }).finally(() => { LK.busy--; });
}
/* Everything on its way to the disk, there. */
const allWritten = async () => { await storeFlush(); await AS.writing; };

/* A record for the database. The parts named in clear stay readable, since the database finds things by them; they are ids and times, never text. */
async function sealRec(name, rec, clear = [], key = LK.key) {
  if (!key) return rec;
  const out = {}, { buf, ...rest } = rec;
  for (const k of clear) { out[k] = rec[k]; delete rest[k]; }
  out.x = await seal(name, bytesOf(JSON.stringify(rest)), key);
  if (buf) out.xb = await seal(name + ':data', new Uint8Array(buf), key);
  return out;
}
async function openRec(name, rec, key = LK.key) {
  if (!rec || !rec.x) return rec;
  try {
    const { x, xb, ...out } = rec;
    Object.assign(out, JSON.parse(textOf(await unseal(name, x, key))));
    if (xb) out.buf = (await unseal(name + ':data', xb, key)).buffer;
    return out;
  } catch (e) { return null; }
}
const recName = (store, key) => store + ':' + (Array.isArray(key) ? key.join(':') : key), recClear = store => store === 'versions' ? ['note', 't', 'pics'] : [];

/* ---------- the key ---------- */
const keyOf = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function lockFor(password, raw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), k = await seal('key', raw, await keyFrom(password, salt, KEY_ROUNDS));
  return { format: 'lorebook-lock', version: 1, rounds: KEY_ROUNDS, salt: await b64(salt), key: await b64(k) };
}
/* The key inside a lock, or null when the password is not the one. */
async function rawKey(rec, password) {
  try {
    if (rec.version !== 1 || !Number.isInteger(rec.rounds) || rec.rounds < 1 || rec.rounds > 5e6) return null;
    return await unseal('key', fromB64(rec.key), await keyFrom(password, fromB64(rec.salt), rec.rounds));
  } catch (e) { return null; }
}

/* ---------- opening ---------- */
const lockText = t => { $('lockText').textContent = t || ''; $('lockText').hidden = !t; };
/* Covers the page while something runs that must not be disturbed. */
function lockCover() { LK.cover = true; if (!$('lockDlg').open) $('lockDlg').showModal(); }
function lockWait(text) { $('lockForm').classList.add('wait'); lockText(text); lockCover(); }
function lockGone() { LK.cover = false; $('lockDlg').close(); }
/* Asks until the password fits, then opens everything in the small store. */
function openLock() {
  return new Promise(done => {
    $('lockForm').classList.remove('wait'); lockText('');
    $('lockForm').onsubmit = async e => {
      e.preventDefault();
      const password = $('lockInput').value.trim();
      if (!password || $('lockOk').disabled) return;
      $('lockOk').disabled = true;
      const raw = await rawKey(LK.rec, password);
      $('lockOk').disabled = false;
      if (!raw) { lockText("That password doesn't work"); $('lockInput').select(); return; }
      LK.key = await keyOf(raw); raw.fill(0);
      $('lockInput').value = ''; $('lockForm').onsubmit = e2 => e2.preventDefault();
      await fillStore();
      if (LK.rec.off) await takeOff();                    // the password was being removed when the app stopped
      lockGone();
      done();
    };
    lockCover();
    $('lockInput').focus();
  });
}
const storeKeys = () => Object.keys(localStorage).filter(k => k.startsWith('lorebook.') && k !== LOCK_KEY && !k.endsWith('.damaged'));
async function fillStore() {
  for (const k of storeKeys()) {
    const v = localStorage.getItem(k);
    if (!v.startsWith(SEALED)) { LK.kept.set(k, v); LK.due.add(k); continue; }
    try { LK.kept.set(k, await unsealText(k, v.slice(SEALED.length))); }
    catch (e) { localStorage.setItem(k + '.damaged', v); localStorage.removeItem(k); storageOk = false; }      // kept aside, never written over
  }
}

/* ---------- setting, changing and removing it ---------- */
async function askNew(title) {
  for (let text = "Without it your notes can't be opened again."; ;) {
    const a = await ask({ title, text, input: '', placeholder: 'Password', ok: 'Next', secret: true, hide: true });
    if (a === null) return null;
    if (a.length < PASS_MIN) { text = `Use at least ${PASS_MIN} characters.`; continue; }
    const b = await ask({ title: 'Type it again', input: '', placeholder: 'Password', ok: title, secret: true, hide: true });
    if (b === null) return null;
    if (a === b) return a;
    text = 'Those two were not the same.';
  }
}
async function askCurrent(ok) {
  for (let title = 'Your password now'; ; title = "That password doesn't work") {
    const p = await ask({ title, input: '', placeholder: 'Password', ok, secret: true, hide: true });
    if (p === null) return null;
    const raw = await rawKey(LK.rec, p);
    if (raw) return raw;
  }
}
/* Nothing else may write while everything is being gone over. */
async function holdStill() {
  LK.still = true;
  forgetMerge(); saveNow();
  await SY.run; await allWritten();
}
async function setLock() {
  const password = await askNew('Set password');
  if (!password) return;
  await holdStill();
  lockWait('Encrypting');
  try {
    const raw = crypto.getRandomValues(new Uint8Array(32)), rec = await lockFor(password, raw), key = await keyOf(raw);
    raw.fill(0);
    const put = async (item, same) => {                   // handed over, read back and opened, before anything old goes away
      if (!(await same(await desk.moveIn(await desk.moveOut(item))))) throw new Error('the copy is not the same');
    };
    await desk.moveStart();
    for (const k of storeKeys()) {
      const text = localStorage.getItem(k);
      await put({ k, text: SEALED + await sealText(k, text, key) }, async i => i.k === k && await unsealText(k, i.text.slice(SEALED.length), key) === text);
    }
    await put({ k: LOCK_KEY, text: JSON.stringify(rec) }, async i => !!(await rawKey(JSON.parse(i.text), password)));
    for (const store of DB_STORES) for (const id of await idb('readonly', s => s.getAllKeys(), store) || []) {
      const was = await idb('readonly', s => s.get(id), store), name = recName(store, id);
      if (!was) throw new Error('could not read everything');
      await put({ store, id, rec: await sealRec(name, was, recClear(store), key) }, async i => i.store === store && sameRec(await openRec(name, i.rec, key), was));
    }
    await desk.moveReady();                               // from here on it is done, whatever happens
    await lockBackups(key, rec).catch(() => {});          // any it could not do are done after the password is first typed
    LK.go = true;
    await desk.restart();
  } catch (e) {
    LK.still = false; lockGone();
    await ask({ title: "Couldn't set the password", text: 'Nothing was changed.', only: true });
  }
}
function sameRec(a, b) {
  if (!a || JSON.stringify({ ...a, buf: 0 }, Object.keys(b).sort()) !== JSON.stringify({ ...b, buf: 0 }, Object.keys(b).sort())) return false;
  if (JSON.stringify(a.c || 0) !== JSON.stringify(b.c || 0) || JSON.stringify(a.h || 0) !== JSON.stringify(b.h || 0)) return false;
  if (!b.buf) return !a.buf;
  const x = new Uint8Array(a.buf), y = new Uint8Array(b.buf);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}
/* The start after setLock: the old files are out of the way, and the encrypted copy goes in. */
async function takeMoved() {
  lockWait('Encrypting');
  for (let i = 0, n = await desk.moveCount(); i < n; i++) {
    const it = await desk.moveIn(i);
    if (it.k) localStorage.setItem(it.k, it.text);
    else if ((await idb('readwrite', s => it.store === 'versions' ? s.put(it.rec) : s.put(it.rec, it.id), it.store)) === null) throw new Error('could not take everything in');
  }
  await desk.moveDone();
  history.replaceState(null, '', location.pathname);
}
async function changeLock() {
  const raw = await askCurrent('Next');
  if (!raw) return;
  const password = await askNew('Change password');
  if (!password) return raw.fill(0);
  const rec = await lockFor(password, raw);
  raw.fill(0);
  localStorage.setItem(LOCK_KEY, JSON.stringify(rec)); LK.rec = rec;
  await turnBackups(false, async text => {
    const d = JSON.parse(text);
    await openBackupText(d, LK.key);                      // throws for one that belongs to another password
    return JSON.stringify({ ...d, lock: rec });
  });
  toast('Password changed');
}
async function removeLock() {
  const raw = await askCurrent('Remove password');
  if (!raw) return;
  raw.fill(0);
  meta.ai = false; aiListen();                            // without a password there is nothing to ask for
  await holdStill();
  lockWait('Decrypting');
  LK.rec.off = true;
  localStorage.setItem(LOCK_KEY, JSON.stringify(LK.rec));
  await takeOff();
  LK.still = false;
  lockGone(); renderGame();
  toast('Password removed');
}
/* Puts everything back as plain text. The lock goes last, so stopping halfway loses nothing. */
async function takeOff() {
  for (const store of DB_STORES) for (const id of await idb('readonly', s => s.getAllKeys(), store) || []) {
    const rec = await openRec(recName(store, id), await idb('readonly', s => s.get(id), store));
    if (rec) await idb('readwrite', s => store === 'versions' ? s.put(rec) : s.put(rec, id), store);
  }
  await turnBackups(false, async text => openBackupText(JSON.parse(text), LK.key));
  for (const [k, text] of LK.kept) localStorage.setItem(k, text);
  LK.key = LK.rec = null; LK.kept.clear(); LK.due.clear();
  localStorage.removeItem(LOCK_KEY);
  await desk.guard({ on: false });
}
async function lockNow() {
  await holdStill();
  LK.go = true;
  location.reload();
}

/* ---------- backups ---------- */
/* An encrypted backup carries the lock, so it can be opened on another computer with the password alone. */
const lockBackup = async (text, key = LK.key, rec = LK.rec) => JSON.stringify({ format: BACKUP_LOCKED, version: 1, lock: rec, data: await sealText('backup', text, key) });
const openBackupText = (d, key) => unsealText('backup', d.data, key);
/* What a locked backup holds, null when it cannot be read, or 'no' when you did not give its password. */
async function openBackup(d, name) {
  if (!d.lock || typeof d.lock !== 'object' || typeof d.data !== 'string') return null;
  if (LK.key) try { return JSON.parse(await openBackupText(d, LK.key)); } catch (e) {}
  for (let title = `Password for ${name}`; ; title = "That password doesn't work") {
    const password = await ask({ title, input: '', placeholder: 'Password', ok: 'Open', secret: true, hide: true });
    if (password === null) return 'no';
    const raw = await rawKey(d.lock, password);
    if (raw) try { return JSON.parse(await openBackupText(d, await keyOf(raw))); } catch (e) { return null; }
  }
}
/* Goes over every backup there is, of deleted games too: the plain ones, or the encrypted ones. One that cannot be turned stays as it is. */
async function turnBackups(plain, turn) {
  for (const f of await desk.allBackups()) if (f.plain === plain)
    try { await desk.swapBackup(f.dir, f.name, await turn(await desk.readAnyBackup(f.dir, f.name))); } catch (e) {}
}
async function lockBackups(key = LK.key, rec = LK.rec) {
  await turnBackups(true, text => lockBackup(text, key, rec));
  await desk.hideNames();                                 // their folders are named after the game otherwise
}

/* ---------- its part of the settings ---------- */
function renderLock() {
  $('deskLock').hidden = false;
  $('lockBox').innerHTML = LK.key
    ? '<div class="picks"><button type="button" data-lock="now">Lock now</button><button type="button" data-lock="change">Change</button><button type="button" data-lock="off">Remove</button></div>' +
      `<label class="opt save"><input type="checkbox" id="hideShots"${meta.shots ? '' : ' checked'}> <span>Hide from screenshots</span></label>`
    : '<button type="button" data-lock="set">Set a password</button>';
  renderAi();
}
function lockClick(e) {
  const b = e.target.closest('[data-lock]');
  if (!b) return;
  $('setDlg').close();
  ({ set: setLock, now: lockNow, change: changeLock, off: removeLock })[b.dataset.lock]();
}
function shotsClick(e) {
  if (e.target.id !== 'hideShots') return;
  meta.shots = !e.target.checked; save();
  desk.guard({ on: true, shots: meta.shots });
}

/* ---------- start and end ---------- */
/* What has to happen before the notes can be read. Nothing, for a page without a password. */
const lockAtStart = () => !!desk && (location.search === '?moving' || !!localStorage.getItem(LOCK_KEY));
async function startLocked() {
  try { if (location.search === '?moving') await takeMoved(); }
  catch (e) { lockText('Close Lorebook and open it again to finish.'); return new Promise(() => {}); }
  LK.rec = JSON.parse(localStorage.getItem(LOCK_KEY));
  await openLock();
}
/* Leaving the page. Encrypting takes a moment, so if something is still on its way the page waits for it and then goes. */
function leaving(e) {
  saveNow();
  if (!LK.key || LK.go || !LK.busy) return;
  e.preventDefault();
  allWritten().then(() => { LK.go = true; location.reload(); });
}
