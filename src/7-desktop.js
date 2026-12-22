
/* ---------- the desktop app ---------- */
/* In the desktop app, window.desktop (electron/preload.js) can keep backups, use a shared folder and update the app.
   A browser has none of that, and everything here stays off. */
const desk = window.desktop || null;
/* Every picture the open game uses, on maps and in notes. */
const usedPics = () => [...new Set([...mapList().map(m => m.img).filter(Boolean), ...allNotes().flatMap(n => picsIn(n.body))])];

/* ---------- backups ---------- */
/* The app keeps a copy of each game for every day it changed, pictures and all. */
const BACKUP_GAP = 6e5, BK = { saves: -1, t: 0, told: false };
async function backupText() {
  const g = currentGame(), { notes, deleted, layout, order, maps, mapsGone, timelines, timelinesGone, log } = state;
  const head = JSON.stringify({ id: g.id, title: g.title }), kept = JSON.stringify({ notes, deleted, layout, order, maps, mapsGone, timelines, timelinesGone, log }), pics = usedPics();
  return `{"format":"lorebook-backup","version":1,"game":${head},"state":${kept},"assets":${JSON.stringify(await packAssets(pics))}}`;
}
const isBare = () => !Object.keys(state.notes).length && !Object.keys(state.maps).length && !Object.keys(state.timelines).length;
/* before: true for the copy made before a restore, 'ai' for the one made before an AI changes anything. */
async function backupNow(before) {
  if (!desk || LK.still || isBare()) return;
  const g = currentGame();
  BK.saves = saves; BK.t = Date.now();
  try {
    const text = await backupText();
    if (!LK.key) { await desk.backup(g.id, g.title, text, before || false); return; }
    const sig = H([text]);                                // encrypted, no two look the same, so what the last one held is remembered
    if (!before && g.backed === sig) return;
    await desk.backup(g.id, '', await lockBackup(text), before || false);
    if (!before) { g.backed = sig; saveNow(); }
  }
  catch (e) { if (!BK.told) { BK.told = true; toast("Couldn't write a backup"); } if (before) throw e; }
}
const backupDue = () => { if (BK.saves !== saves && Date.now() - BK.t > BACKUP_GAP) return backupNow(); };
const backupName = d => new Date(d.slice(0, 10) + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + (d.endsWith('-before') ? ', before a restore' : d.includes('-ai-') ? ', ' + new Date(`${d.slice(0, 10)}T${d.slice(-4, -2)}:${d.slice(-2)}`).toLocaleTimeString(undefined, { timeStyle: 'short' }) + ', before AI changes' : '');
async function restoreBackup(name) {
  const g = currentGame();
  let d = null;
  try { d = JSON.parse(await desk.readBackup(g.id, name)); } catch (e) {}
  if (d && d.format === BACKUP_LOCKED) { d = await openBackup(d, 'this backup'); if (d === 'no') return; }
  if (!isBackup(d)) return ask({ title: "Can't read that backup", only: true });
  if (!(await ask({ title: `Go back to ${backupName(name)}?`, text: 'Changes made since then are undone.', ok: 'Restore', danger: true })) || meta.current !== g.id) return;
  try { await backupNow(true); } catch (e) { return ask({ title: "Couldn't save a copy first", text: 'Nothing was restored.', only: true }); }
  if (meta.current === g.id) rewind(d);
}
const isBackup = d => !!d && d.format === 'lorebook-backup' && !!d.game && isId(d.game.id) && !!d.state && typeof d.state === 'object' && !!d.state.notes && typeof d.state.notes === 'object';
/* A backup picked with Import, on a new computer or for a game that was deleted. */
async function importBackup(d) {
  const title = String(d.game.title || NO_NAME).slice(0, 80);
  if (!meta.games.some(g => g.id === d.game.id)) { meta.games.push({ id: d.game.id, title }); switchGame(d.game.id); }
  else {
    if (d.game.id !== meta.current) switchGame(d.game.id);
    if (!isBare() &&
      !(await ask({ title: `Restore “${title}”?`, text: 'What you have now is replaced by the backup.', ok: 'Restore', danger: true }))) return;
    if (desk) await backupNow(true).catch(() => {});
  }
  if (meta.current === d.game.id) rewind(d);
}
/* Puts the game back to what a backup holds. It is done as changes made now, on top of what other people already have,
   so their copies follow it instead of bringing the newer text straight back. said: what the history calls it, when an AI did it. */
function rewind(d, said) {
  const now = Date.now(), snap = JSON.stringify(state), old = d.state, want = {};
  for (const raw of Object.values(old.notes)) {
    const n = cleanNote(raw);
    if (n) { n.syncedHash = raw.syncedHash === hashOf(n) ? raw.syncedHash : null; want[n.id] = n; }
  }
  for (const id of Object.keys(state.notes)) if (!want[id]) { keepVersion(state.notes[id], true); removeNote(id); }
  for (const n of Object.values(want)) {
    const cur = state.notes[n.id], tomb = state.deleted[n.id];
    if (!cur) {
      if (tomb) { n.history = mergeHist(n.history, tomb.hist); n.syncedHash = null; n.undeleted = now; delete state.deleted[n.id]; }
      state.notes[n.id] = n;
    } else if (hashOf(cur) !== hashOf(n)) { keepVersion(cur, true); edit(cur, () => Object.assign(cur, content(n))); }
  }
  for (const [key, b] of Object.entries(BOARDS)) {
    const had = cleanBoards(key, old[key]), all = state[key], gone = state[b.gone];
    for (const id of Object.keys(all)) if (!had[id]) { gone[id] = later(mapNewest(all[id])); delete all[id]; }
    for (const m of Object.values(had)) {
      const cur = all[m.id], at = later(cur ? mapNewest(cur) : gone[m.id]);
      if (!cur) { m.t = at; all[m.id] = m; delete gone[m.id]; continue; }
      for (const it of Object.values(m.items)) { const c = cur.items[it.id]; it.t = c && b.sig(c) === b.sig(it) ? c.t : at; }
      m.gone = Object.assign({}, cur.gone, m.gone);
      for (const id of Object.keys(cur.items)) m.gone[id] = at;
      for (const id of Object.keys(m.items)) delete m.gone[id];
      m.t = at;
      all[m.id] = m; delete gone[m.id];
    }
    if (!all[state[b.cur]]) state[b.cur] = null;
  }
  const order = cleanOrder(old.order);
  for (const key of new Set([...Object.keys(state.order), ...Object.keys(order)])) state.order[key] = { ids: order[key] ? order[key].ids : [], t: later(state.order[key] && state.order[key].t) };
  state.layout = {};
  for (const [id, l] of Object.entries(old.layout || {})) if (state.notes[id] && l && Number.isFinite(l.x) && Number.isFinite(l.y)) state.layout[id] = { x: l.x, y: l.y, p: l.p ? 1 : 0 };
  if (d.assets && typeof d.assets === 'object') for (const id of usedPics()) takeAsset(d.assets, id);
  resetGraph();
  logEvent(said || 'Restored a backup');
  undoSnap = said ? null : { game: meta.current, json: snap, restore: true };
  afterBulkChange();
  if (meta.view === 'graph') showGraph();
  if (!said) toast('Restored', undoMerge);
}

/* ---------- the shared folder ---------- */
/* Everyone picks the same folder, one that a service like OneDrive or Google Drive keeps the same on all their computers.
   Each person's app writes only its own file there, encrypted, and merges in everyone else's. What merges cleanly goes in by
   itself. What two people changed in the same place waits until someone settles it. Pictures are files of their own, written once. */
const SYNC_EVERY = 1e4, SY = { game: null, run: Promise.resolve(), queued: 0 };
const syncReset = game => Object.assign(SY, { game, path: null, status: '', seen: new Map(), open: new Map(), clashes: new Set(), have: new Set(), tried: new Map(), sig: '', since: 0 });
const myFile = () => `lorebook-notes-${meta.device}.json`, picFile = id => `lorebook-pic-${id}.json`;
const stampOf = f => f.time + ':' + f.size;
/* What the others would see of this copy. When it changes, there is something to write. */
const shareSig = () => H([versionCode(), JSON.stringify([state.order, state.deleted, state.mapsGone, state.timelinesGone, allNotes().map(n => n.undeleted || 0)]), meta.name, currentGame().title, currentGame().password || '']);
/* Nothing is merged in while a dialog is open or something is being dragged, named or undone. */
const syncFree = () => !document.querySelector('dialog[open]') && !dragId && !ptr && !W.ptr && !TL.ptr && !PK && !CM && !G.pick && !G.renaming && !(undoSnap && Date.now() - toastAt < 3e4);
/* flush: 1 writes without waiting for a pause in the changes, 2 also when an undo is still on offer, for closing the app. */
function sync(flush = 0) {
  if (!desk || LK.still || (SY.queued && !flush)) return SY.run;
  SY.queued++;
  return SY.run = SY.run.then(() => syncOnce(flush)).catch(() => { if (SY.path) SY.status = 'gone'; }).then(() => { SY.queued--; renderSync(); });
}
/* A file from the folder, opened. null when it is not all there yet, 'locked' when the password does not fit. */
async function openShared(gid, name) {
  let f = null;
  try { f = JSON.parse(await desk.readFolder(gid, name)); } catch (e) { return null; }
  const parts = f && f.format === LOCKED ? readLocked(f) : null, g = meta.games.find(x => x.id === gid);
  if (!parts || !g) return null;
  for (const password of [g.password || '', g.before]) {
    if (password !== undefined) try { return JSON.parse(await decryptText(parts, password)); } catch (e) {}
  }
  return 'locked';
}
async function syncOnce(flush) {
  const gid = meta.current, here = () => meta.current === gid;
  if (SY.game !== gid) { syncReset(gid); SY.path = await desk.folder(gid); }
  if (!SY.path || !here()) return;
  const files = await desk.listFolder(gid);
  if (!here()) return;
  if (!files) { SY.status = 'gone'; return; }
  let locked = false;
  for (const f of files) {
    if (!f.name.startsWith('lorebook-notes-') || f.name === myFile() || SY.seen.get(f.name) === stampOf(f)) continue;
    const key = stampOf(f) + ':' + (currentGame().password || '');
    let was = SY.open.get(f.name);
    if (!was || was.key !== key) { was = { key, data: await openShared(gid, f.name) }; if (was.data) SY.open.set(f.name, was); }
    if (!here()) return;
    if (was.data === 'locked') { locked = true; continue; }
    if (!was.data || was.data.format !== 'lorebook' || !Array.isArray(was.data.notes)) continue;
    const bases = await basesFor(was.data);
    if (!here()) return;
    if (syncFree() && takeShared(was.data, f.name, bases)) SY.seen.set(f.name, stampOf(f));
  }
  for (const name of [...SY.clashes]) if (!files.some(f => f.name === name)) SY.clashes.delete(name);
  await sharedPics(gid, files);
  if (!here()) return;
  await publish(gid, files, flush);
  if (here()) SY.status = locked ? 'locked' : 'ok';
}
/* Merges in what needs no answer. False when something has to wait because its note is being written in right now. */
function takeShared(data, name, bases) {
  const plan = planMerge(data, name, bases), busy = editing && meta.view === 'pages' ? currentId : null, all = plan.items;
  plan.items = all.filter(it => !isClash(it) && it.id !== busy);
  if (all.some(isClash)) SY.clashes.add(name); else SY.clashes.delete(name);
  applyMerge(plan, 'sync');
  return !all.some(it => !isClash(it) && it.id === busy);
}
/* Fetches pictures used here that only the folder has. */
async function sharedPics(gid, files) {
  let got = false;
  for (const id of usedPics()) {
    if (SY.have.has(id)) continue;
    if (AS.blobs.has(id) || await idb('readonly', s => s.getKey(id))) { SY.have.add(id); continue; }
    const f = files.find(x => x.name === picFile(id));
    if (!f || SY.tried.get(id) === stampOf(f)) continue;
    const d = await openShared(gid, f.name);
    if (meta.current !== gid) return;
    if (!d || d === 'locked') continue;
    SY.tried.set(id, stampOf(f));
    takeAsset({ [id]: d.pic }, id);
    if (AS.blobs.has(id)) { SY.have.add(id); got = true; }
  }
  if (!got) return;
  for (const el of [$('body'), $('view'), $('inspBody')]) showPics(el);
  if (meta.view === 'map' && !W.ptr) renderWorld();
}
async function publish(gid, files, flush) {
  const g = currentGame(), mine = files.some(f => f.name === myFile()), now = Date.now();
  let sig = shareSig();
  if (mine && sig === g.sent) { SY.since = 0; return; }
  if (!flush && mine) {                                 // wait for a pause in the changes, but not for more than a minute
    const still = SY.sig === sig;
    SY.sig = sig; SY.since = SY.since || now;
    if (!still && now - SY.since < 6e4) return;
  }
  if (undoFn && flush < 2) {                            // an undo after others have the change would not reach them
    if (now - toastAt < 3e4) return;
    undoSnap = null; hideToast();
  }
  if (!g.password) g.password = makePassword();
  const lock = H([g.password]), again = g.sentFor !== lock;       // a new password: the pictures are written again too
  for (const id of usedPics()) {
    if (!again && files.some(f => f.name === picFile(id))) continue;
    const pic = (await packAssets([id]))[id];
    if (pic) await desk.writeFolder(gid, picFile(id), await encryptText(JSON.stringify({ pic }), g.password));
    if (meta.current !== gid) return;
  }
  const data = buildExport(allNotes().filter(n => !isBlank(n.id)), 'all', true);
  sig = shareSig();
  data.texts = {};
  for (const n of data.notes) if (n.updatedAt > now - 14 * 864e5) for (const rev of new Set([...n.history.slice(-6), ...new Map(n.history.filter(byDevice).map(r => [madeBy(r), r])).values()])) {
    const k = await dbGet('revs', revKey(n.id, rev));
    if (k && k.h) (data.texts[n.id] = data.texts[n.id] || {})[rev] = k;
  }
  if (meta.current !== gid) return;
  await desk.writeFolder(gid, myFile(), await encryptText(JSON.stringify(data), g.password));
  g.sent = sig; g.sentFor = lock; SY.since = 0;
  save();
}
/* The line above Import and Export that says how the folder is doing. Pressing it does what it asks for. */
function renderSync() {
  const b = $('syncLine'), n = SY.clashes ? SY.clashes.size : 0, on = !!desk && SY.game === meta.current && !!SY.path && !!SY.status;
  b.hidden = !on;
  if (!on) return;
  const [text, todo] = SY.status === 'gone' ? ["Can't reach the shared folder", 1] : SY.status === 'locked' ? ['Shared folder needs a password', 1]
    : n ? ['Changes to settle', 1] : SY.since ? ['Syncing', 0] : ['Synced', 0];
  b.innerHTML = icon(todo ? 'alert' : 'folder', 14) + `<span>${text}</span>`;
  b.classList.toggle('todo', !!todo);
}
async function syncClick() {
  if (SY.status === 'locked') {
    for (const [name, was] of SY.open) {
      if (was.data !== 'locked') continue;
      let f = null;
      try { f = readLocked(JSON.parse(await desk.readFolder(meta.current, name))); } catch (e) {}
      const opened = f && await unlock(f, 'the shared folder', true);
      if (!opened) return;
      setPassword(currentGame(), opened.password); save();
      break;
    }
    return sync(1);
  }
  if (SY.status === 'gone') { openSettings(); return sync(); }
  for (const name of [...SY.clashes]) {
    const was = SY.open.get(name), gid = meta.current;
    if (!was || !was.data.notes) { SY.clashes.delete(name); continue; }
    const plan = planMerge(was.data, name, await basesFor(was.data));
    plan.file = 'Shared folder';
    if (plan.items.length) { if (!(await review(plan)) || meta.current !== gid) return renderSync(); applyMerge(plan); }
    SY.clashes.delete(name);
  }
  return sync(1);
}
async function linkFolder() {
  const path = await desk.pickFolder();
  if (!path) return;
  const files = (await desk.listFolder('picked') || []).filter(f => f.name.startsWith('lorebook-notes-')).sort((a, b) => b.time - a.time);
  if (files.length) {                                    // someone is already in it: their game and password are the ones to use
    let f = null, data = null;
    try { f = readLocked(JSON.parse(await desk.readFolder('picked', files[0].name))); } catch (e) {}
    const opened = f && await unlock(f, 'this folder', true);
    if (f && !opened) return;
    try { data = JSON.parse(opened.text); } catch (e) {}
    if (!data || data.format !== 'lorebook') return ask({ title: "Can't read the files in that folder", only: true });
    if (!(await chooseGame(data))) return;
    setPassword(currentGame(), opened.password);
  } else if (!currentGame().password) currentGame().password = makePassword();
  save();
  await desk.keepFolder(meta.current);
  SY.game = null;
  await sync(1);
}
async function unlinkFolder() {
  await desk.stopFolder(meta.current);
  SY.game = null;
  await sync();
}

/* ---------- the app's part of the settings ---------- */
async function renderDesk() {
  $('deskShare').hidden = $('deskBack').hidden = $('deskVer').hidden = !desk;
  if (!desk) return;
  const g = currentGame(), [path, days, version] = await Promise.all([desk.folder(g.id), desk.backups(g.id), desk.version()]);
  $('shareBox').innerHTML = path
    ? `<button type="button" class="path" data-share="show" title="${esc(path)}">${icon('folder', 14)}<span>${esc(path.split(/[\\/]/).filter(Boolean).pop() || path)}</span></button>` +
      `<div class="pass"><input type="text" id="sharePass" readonly aria-label="Password for the shared folder" value="${esc(g.password || '')}"><button type="button" data-share="copy">Copy password</button></div>` +
      '<button type="button" class="link" data-share="stop">Stop sharing</button>'
    : '<button type="button" data-share="pick">Choose a folder</button>';
  $('bkPick').innerHTML = days.map(d => `<option value="${d}">${esc(backupName(d))}</option>`).join('') || '<option value="">None yet</option>';
  $('bkPick').disabled = $('bkRestore').disabled = !days.length;
  $('verText').textContent = 'Lorebook ' + version;
  renderLock();
}
async function shareClick(e) {
  const b = e.target.closest('[data-share]'), what = b && b.dataset.share;
  if (what === 'show') return desk.showFolder(meta.current);
  if (what === 'copy') { $('sharePass').select(); document.execCommand('copy'); b.textContent = 'Copied'; return; }
  if (what === 'pick') { $('setDlg').close(); await linkFolder(); if ((await desk.folder(meta.current)) && !document.querySelector('dialog[open]')) openSettings(); return; }
  if (what === 'stop') { await unlinkFolder(); renderDesk(); }
}

/* ---------- updates ---------- */
let UP = { state: 'none', version: '' };
function renderUpdate(u) {
  UP = u;
  const b = $('updateBtn');
  b.hidden = !['available', 'downloading', 'ready'].includes(u.state);
  b.disabled = u.state !== 'available';
  b.textContent = u.state === 'available' ? 'Update to ' + u.version : u.state === 'ready' ? 'Restarting' : `Updating ${u.percent || 0}%`;
}
async function takeUpdate() {
  saveNow();
  const u = await desk.takeUpdate();
  renderUpdate(u);
  if (u.failed) toast("Couldn't get the update");
}
async function checkUpdate() {
  $('verCheck').textContent = 'Checking';
  const u = await desk.checkUpdate();
  renderUpdate(u);
  $('verCheck').textContent = u.failed ? "Can't check right now" : u.state === 'none' ? 'Up to date' : 'Version ' + u.version + ' is out';
}

/* The app is closing: a last backup, and the folder gets the last changes. */
async function closeDesk() {
  try {
    if (!started) return;
    saveNow(); await Promise.all([BK.saves !== saves ? backupNow() : null, sync(2)]); saveNow(); await allWritten();
  } finally { desk.readyToClose(); }
}
function startDesk() {
  if (!desk) return;
  desk.guard({ on: !!LK.key, shots: meta.shots });
  if (LK.key) setTimeout(() => lockBackups().catch(() => {}), 3000);
  desk.onAi(aiAsk, aiGone);
  aiListen();
  desk.onUpdate(renderUpdate);
  sync();
  setInterval(sync, SYNC_EVERY);
  setInterval(backupDue, 6e4);
  setTimeout(backupDue, 15000);
  window.addEventListener('focus', () => sync());
  window.addEventListener('blur', () => sync(1));
  setTimeout(checkUpdate, 8000);
  setInterval(checkUpdate, 6 * 36e5);
}
