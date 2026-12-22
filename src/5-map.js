
/* ---------- pictures ---------- */
/* Pictures are too big for the small store the notes are kept in, so they go in the browser's database (IndexedDB),
   one record per picture. Everything else about a map is kept with the game. The same database keeps
   'versions', the older versions of notes, and 'revs', the text of each version that was shared, for merging. */
const AS = { db: undefined, opening: null, blobs: new Map(), urls: new Map(), info: new Map(), ok: true, writing: Promise.resolve() };
const IMG_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], MAX_SIDE = 4096;
function openDb() {
  if (AS.db !== undefined) return Promise.resolve(AS.db);
  if (!AS.opening) AS.opening = new Promise(res => {
    const fail = () => { AS.db = null; AS.ok = false; renderWarn(); res(null); };
    let rq;
    try { rq = indexedDB.open('lorebook', 2); } catch (e) { return fail(); }
    rq.onupgradeneeded = e => {
      if (e.oldVersion < 1) rq.result.createObjectStore('assets');
      rq.result.createObjectStore('versions', { keyPath: ['note', 't'] }).createIndex('pics', 'pics', { multiEntry: true });
      rq.result.createObjectStore('revs');
    };
    rq.onsuccess = () => { AS.db = rq.result; AS.db.onversionchange = () => AS.db.close(); res(AS.db); };
    rq.onerror = rq.onblocked = fail;
  });
  return AS.opening;
}
/* Runs one request against a store, the picture one unless told otherwise, and resolves with its result, or null if it could not be done. */
async function idb(mode, run, store = 'assets') {
  const db = await openDb();
  if (!db) return null;
  return new Promise(res => {
    try {
      const tx = db.transaction(store, mode), rq = run(tx.objectStore(store));
      tx.oncomplete = () => res(rq.result === undefined ? null : rq.result);
      tx.onerror = tx.onabort = () => res(null);
    } catch (e) { res(null); }
  });
}
/* Puts a record in, encrypted when there is an app password, and gets one out. Reading waits for what is still being put in. */
function dbPut(store, key, rec) {
  const job = sealRec(recName(store, key), rec, recClear(store)).then(r => idb('readwrite', s => store === 'versions' ? s.put(r) : s.put(r, key), store)).catch(() => null);
  AS.writing = AS.writing.then(() => job);
  return job;
}
const dbGet = async (store, key) => { await AS.writing; return openRec(recName(store, key), await idb('readonly', s => s.get(key), store)); };
async function assetPut(a) {                  // a: { id, type, w, h, blob }
  AS.blobs.set(a.id, a.blob); AS.info.set(a.id, { type: a.type, w: a.w, h: a.h });
  const buf = await a.blob.arrayBuffer();
  if (!(await dbPut('assets', a.id, { type: a.type, w: a.w, h: a.h, buf }))) { AS.ok = false; renderWarn(); }
}
async function assetBlob(id) {
  if (AS.blobs.has(id)) return AS.blobs.get(id);
  const rec = await dbGet('assets', id);
  if (!rec || !rec.buf || !IMG_TYPES.includes(rec.type)) return null;
  const b = new Blob([rec.buf], { type: rec.type });
  AS.blobs.set(id, b); AS.info.set(id, { type: rec.type, w: rec.w, h: rec.h });
  return b;
}
async function assetUrl(id) {
  if (AS.urls.has(id)) return AS.urls.get(id);
  const b = await assetBlob(id);
  if (!b) return null;
  if (!AS.urls.has(id)) AS.urls.set(id, URL.createObjectURL(b));
  return AS.urls.get(id);
}
/* Fills in the pictures of a note's text once it is on the page. from is the pictures of a file being looked at, for ones you do not have. */
function showPics(el, from) {
  for (const img of el.querySelectorAll('img[data-pic]:not([src])')) assetUrl(img.dataset.pic).then(url => {
    const id = img.dataset.pic, raw = !url && from && Object.prototype.hasOwnProperty.call(from, id) ? from[id] : null;
    if (url) img.src = url;
    else if (raw && IMG_TYPES.includes(raw.type) && typeof raw.data === 'string') img.src = `data:${raw.type};base64,${raw.data}`;
  });
}
/* Pictures travel inside the exported file as text. */
async function packAssets(ids) {
  const out = {};
  for (const id of new Set(ids)) {
    const b = await assetBlob(id), info = AS.info.get(id);
    if (!b || !info) continue;
    const data = await toB64(b);
    if (data) out[id] = { type: info.type, w: info.w, h: info.h, data };
  }
  return out;
}
/* Takes one picture out of an imported file, if it is a plain image and you do not have it yet. */
function takeAsset(src, id) {
  if (!id || AS.blobs.has(id) || !src || !Object.prototype.hasOwnProperty.call(src, id)) return;
  const raw = src[id];
  if (!raw || typeof raw !== 'object' || !IMG_TYPES.includes(raw.type) || typeof raw.data !== 'string' || raw.data.length > 4e7) return;
  let buf;
  try { buf = fromB64(raw.data); } catch (e) { return; }
  const side = v => typeof v === 'number' && isFinite(v) ? Math.max(1, Math.min(16384, Math.round(v))) : 1;
  assetPut({ id, type: raw.type, w: side(raw.w), h: side(raw.h), blob: new Blob([buf], { type: raw.type }) });
}
/* When the page starts, what nothing uses any more is cleared out: pictures on no map, in no note and in no older version of
   one, versions of notes deleted a month ago, and shared versions too old to merge from. */
async function assetGC() {
  const keep = new Set(), notes = new Set();
  for (const g of meta.games) {
    const s = g.id === meta.current ? state : readGame(g.id);
    for (const m of Object.values(s.maps)) if (m.img) keep.add(m.img);
    for (const n of Object.values(s.notes)) {
      notes.add(n.id);
      for (const id of picsIn(n.body)) keep.add(id);
    }
  }
  const month = Date.now() - 30 * 864e5;
  for (const [id, t] of await idb('readonly', s => s.getAllKeys(), 'versions') || []) if (!notes.has(id) && t < month) await idb('readwrite', s => s.delete([id, t]), 'versions');
  for (const k of await idb('readonly', s => s.getAllKeys()) || [])
    if (!keep.has(k) && !AS.blobs.has(k) && !(await idb('readonly', s => s.index('pics').getKey(k), 'versions'))) await idb('readwrite', s => s.delete(k));
  return SY.run = SY.run.then(revGC).catch(() => {});             // between two rounds of the shared folder, which adds to the shared versions
}
async function revGC() {
  await AS.writing;
  const have = new Set(await idb('readonly', s => s.getAllKeys(), 'revs') || []), revs = new Map();
  // Which ones are wanted is worked out after listing them, so one that arrives meanwhile is never taken for an old one.
  for (const g of meta.games) for (const n of Object.values((g.id === meta.current ? state : readGame(g.id)).notes)) {
    for (const r of n.history) revs.set(revKey(n.id, r), null);
    const c = n.base || (n.syncedHash === hashOf(n) ? n : null);
    if (n.history.length && c) revs.set(revKey(n.id, last(n.history)), { id: n.id, r: last(n.history), c: content(c), h: n.history.slice() });
  }
  // One a note no longer lists can still be needed to merge with someone who was away, so it stays for two weeks.
  const notes = new Set([...revs.keys()].map(k => k.split(':')[0])), recent = Date.now() - 14 * 864e5;
  const fresh = k => { const [id, rev] = k.split(':'); return !!rev && notes.has(id) && byDevice(rev) && parseInt(rev.slice(12), 16) > recent; };
  for (const r of have) if (!revs.has(r) && !fresh(r)) await idb('readwrite', s => s.delete(r), 'revs');
  for (const [key, k] of revs) if (k && !have.has(key) && !(await idb('readonly', s => s.getKey(key), 'revs'))) await keepRev(k.id, k.r, k.c, k.h);
}

/* ---------- older versions of notes ---------- */
/* What a note said is kept before it is changed, once per stretch of editing, and before every merge that touches it. */
const VERSION_GAP = 6e5, VERSIONS_MAX = 50, keptAt = new Map();
const versionsOf = id => IDBKeyRange.bound([id, 0], [id, Infinity]);
async function keepVersion(n, always) {
  const now = Date.now();
  if (!always && now - (keptAt.get(n.id) || 0) < VERSION_GAP) return;
  keptAt.set(n.id, now);
  if (!n.title.trim() && !n.body.trim()) return;
  const v = { note: n.id, t: n.updatedAt || now, by: n.editedBy || '', c: content(n), pics: [...new Set(picsIn(n.body))] };
  await dbPut('versions', [v.note, v.t], v);
  const keys = await idb('readonly', s => s.getAllKeys(versionsOf(v.note)), 'versions') || [];
  for (const k of keys.slice(0, -VERSIONS_MAX)) await idb('readwrite', s => s.delete(k), 'versions');
}
/* What a shared version said (c) and the versions it contains (h). Kept per note: notes shared at the same moment have versions of the same name. */
const revKey = (id, rev) => id + ':' + rev;
const keepRev = (id, rev, n, history) => rev ? dbPut('revs', revKey(id, rev), { c: content(n), h: history.slice() }) : null;
/* The versions of a note that say something else than it does now, newest first. */
async function olderVersions(n) {
  await AS.writing;
  const found = await idb('readonly', s => s.getAll(versionsOf(n.id)), 'versions') || [];
  const all = (await Promise.all(found.map(v => openRec(recName('versions', [v.note, v.t]), v)))).filter(Boolean), seen = new Set([hashOf(n)]);
  return all.reverse().filter(v => { const h = hashOf(v.c); return !seen.has(h) && seen.add(h); });
}
let HS = null;
async function openHistory(id) {
  const n = state.notes[id];
  if (!n) return;
  const list = await olderVersions(n);
  if (state.notes[id] !== n || document.querySelector('dialog[open]')) return;
  if (!list.length) return ask({ title: 'No older versions yet', only: true });
  HS = { id, list, sel: 0 };
  $('hsTitle').textContent = n.title || 'Untitled';
  renderHistory();
  $('histDlg').showModal();
}
/* The list, and what bringing the marked version back would change. */
function renderHistory() {
  const n = content(state.notes[HS.id]), v = HS.list[HS.sel];
  $('hsList').innerHTML = HS.list.map((x, i) => `<button data-i="${i}" aria-current="${i === HS.sel}"><span class="t">${esc(fmtDate(x.t))}</span><span class="by">${esc(x.by)}</span></button>`).join('');
  $('hsDetail').innerHTML = `<h3>${esc(fmtDate(v.t))}</h3>` + changeList(n, Object.assign({}, v.c, { parent: n.parent })) + (n.body === v.c.body ? '' : diffHtml(n.body, v.c.body));
  $('hsDetail').scrollTop = 0;
}
/* A version comes back with everything but where the note sits, which may be gone by now. */
function putVersion(n, c) {
  const from = n.title;
  edit(n, () => Object.assign(n, { title: c.title, tags: c.tags.slice(), links: c.links.filter(l => state.notes[l]), color: c.color, body: c.body }));
  changed(); renameLinks(from, n.title);
}
function bringBack() {
  const n = HS && state.notes[HS.id], v = HS && HS.list[HS.sel];
  $('histDlg').close();
  if (!n) return;
  const was = content(n), put = c => { putVersion(n, c); fillEditor(); renderNote(); };
  keepVersion(n, true);
  put(v.c);
  toast('Brought back', () => { if (state.notes[n.id] === n) put(was); }, 15000);
}
/* Reads a picture file. Very large ones are scaled down and repacked so they stay quick to open and to send. */
async function readImage(file, max = MAX_SIDE) {
  if (!file || !/^image\//.test(file.type) || file.type === 'image/svg+xml' || file.size > 8e7) return null;
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    let w = img.naturalWidth, h = img.naturalHeight, blob = file;
    if (!w || !h) return null;
    const known = IMG_TYPES.includes(file.type), big = Math.max(w, h) > max;
    if (big || !known || file.size > 3e6) {
      const f = Math.min(1, max / Math.max(w, h)), cw = Math.max(1, Math.round(w * f)), ch = Math.max(1, Math.round(h * f));
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      c.getContext('2d').drawImage(img, 0, 0, cw, ch);
      const made = await new Promise(res => c.toBlob(res, 'image/webp', 0.9));
      if (made && IMG_TYPES.includes(made.type) && (big || !known || made.size < file.size)) { blob = made; w = cw; h = ch; }
      else if (big || !known) return null;
    }
    const a = { id: uid(), type: blob.type, w, h, blob };
    await assetPut(a);
    return a;
  } catch (e) { return null; }
  finally { URL.revokeObjectURL(url); }
}

/* ---------- stamps ---------- */
/* Little drawings to put on a map. Each is drawn on a 64 by 64 square in a few flat colors:
   f paper, r roof red, g green, b water blue, s stone, w wood, y gold, d dark, n the note's color; l and v are light and blue lines. */
const SWORD = '<path class="f" d="M32 3l4 6v29h-8V9z"/><path class="w" d="M22 38h20v5H22z"/><path class="w" d="M30 43h4v9h-4z"/><circle class="y" cx="32" cy="55" r="3"/>';
const WAVES = '<path class="v" d="M3 59c4-3 7-3 10 0s7 3 10 0 7-3 10 0 7 3 10 0 7-3 10 0 6 3 8 1"/>';
const STAMPS = {
  castle: { name: 'Castle', art: '<path class="s" d="M20 54V34h6v4h12v-4h6v20z"/><path class="d" d="M27 54v-7a5 5 0 0 1 10 0v7z"/><path class="s" d="M7 54V27h14v27z"/><path class="s" d="M43 54V27h14v27z"/><path class="r" d="M4 28 14 10l10 18z"/><path class="r" d="M40 28 50 10l10 18z"/><path d="M14 35v6M50 35v6"/>' },
  tower: { name: 'Tower', art: '<path class="s" d="M23 57V26h18v31z"/><path class="r" d="M19 27 32 6l13 21z"/><path class="d" d="M28.500 57v-8a3.500 3.500 0 0 1 7 0v8z"/><path d="M32 33v6"/>' },
  town: { name: 'Town', art: '<path class="f" d="M17 42V25h10v17z"/><path class="r" d="M15 26l7-11 7 11z"/><path class="f" d="M29 42V19h8v23z"/><path class="b" d="M27 20l6-15 6 15z"/><path class="f" d="M39 42V28h9v14z"/><path class="r" d="M37 29l6.500-10L50 29z"/><path class="s" d="M5 56V38h6v4h8v-4h8v4h10v-4h8v4h8v-4h6v18z"/><path class="d" d="M27 56v-5a5 5 0 0 1 10 0v5z"/>' },
  village: { name: 'Village', art: '<path class="f" d="M24 40V29h16v11z"/><path class="r" d="M21 30l11-11 11 11z"/><path class="f" d="M7 55V42h18v13z"/><path class="r" d="M4 43l12-12 12 12z"/><path class="f" d="M39 55V42h18v13z"/><path class="r" d="M36 43l12-12 12 12z"/><path class="d" d="M14 55v-7h4v7zM46 55v-7h4v7z"/>' },
  house: { name: 'House', art: '<path class="s" d="M41 24V13h7v16z"/><path class="f" d="M13 55V33h38v22z"/><path class="r" d="M7 35 32 12l25 23z"/><path class="d" d="M28 55V43h8v12z"/><path class="b" d="M17 39h7v7h-7zM40 39h7v7h-7z"/>' },
  tent: { name: 'Camp', art: '<path class="f" d="M7 55 32 15l25 40z"/><path class="d" d="M25 55l7-19 7 19z"/><path d="M32 15V7"/><path class="r" d="M32 7h10l-3 3.500 3 3.500H32z"/>' },
  windmill: { name: 'Windmill', art: '<path class="f" d="M23 57l4-28h10l4 28z"/><path class="r" d="M25 30l7-10 7 10z"/><path class="d" d="M29.500 57v-8h5v8z"/><g transform="rotate(22 32 25)"><path d="M32 3v44M10 25h44"/><path class="f" d="M32 5h7v14h-7zM52 25v7H38v-7zM32 45h-7V31h7zM12 25v-7h14v7z"/></g><circle class="d" cx="32" cy="25" r="2.500"/>' },
  farm: { name: 'Farm', art: '<path class="s" d="M9 55V27a7 7 0 0 1 14 0v28z"/><path d="M9 34h14M9 44h14"/><path class="r" d="M27 55V35l13-11 13 11v20z"/><path class="f" d="M36 55V43h8v12z"/><path d="M36 43l8 12M44 43l-8 12"/>' },
  mine: { name: 'Mine', art: '<path class="s" d="M3 55c1-18 12-31 29-31s28 13 29 31z"/><path class="d" d="M23 55V39h18v16z"/><path class="w" d="M19 55V34h26v21h-5V39H24v16z"/>' },
  bridge: { name: 'Bridge', art: '<path class="s" d="M4 27h56v24h-6v-6a8 8 0 0 0-16 0v6H26v-6a8 8 0 0 0-16 0v6H4z"/><path d="M4 27v-6h56v6"/>' + WAVES },
  ship: { name: 'Ship', art: '<path class="w" d="M7 40h50l-7 13H14z"/><path d="M32 40V7"/><path class="f" d="M35 11c9 4 14 12 14 24H35z"/><path class="f" d="M29 17c-7 3-11 9-12 18h12z"/><path class="r" d="M32 7h-9l3 3-3 3h9z"/>' + WAVES },
  lighthouse: { name: 'Lighthouse', art: '<path class="f" d="M23 57l4-34h10l4 34z"/><path class="r" d="M26.200 30h11.600l.800 7H25.400zM24.600 44h14.800l.800 7H23.800z"/><path class="y" d="M26 23v-8h12v8z"/><path class="r" d="M24 15l8-8 8 8z"/><path d="M22 23h20M19 17l-8-3M19 21H9M45 17l8-3M45 21h10"/>' },
  temple: { name: 'Temple', art: '<path class="f" d="M7 29 32 11l25 18z"/><path class="f" d="M12 29h7v20h-7zM28.500 29h7v20h-7zM45 29h7v20h-7z"/><path class="s" d="M6 49h52v7H6z"/>' },
  ruins: { name: 'Ruins', art: '<path class="s" d="M9 56V27l4-4 3 5 4-3v31z"/><path class="s" d="M27 56V40l5 3 5-6v19z"/><path class="s" d="M44 56V20h10v36z"/><path class="s" d="M41 20h16v-6H41z"/><path d="M4 57h56"/>' },
  dungeon: { name: 'Dungeon', art: '<path class="s" d="M9 56V28a23 23 0 0 1 46 0v28z"/><path class="d" d="M19 56V31a13 13 0 0 1 26 0v25z"/><path class="l" d="M25.500 22v34M32 19v37M38.500 22v34M19 36h26M19 46h26"/>' },
  cave: { name: 'Cave', art: '<path class="s" d="M3 56c0-9 3-15 8-21 3-11 12-17 21-15 9-4 19 4 21 15 5 5 8 12 8 21z"/><path class="d" d="M21 56c0-11 4-19 11-19s11 8 11 19z"/>' },
  portal: { name: 'Portal', art: '<path class="b" d="M21 56V29a11 11 0 0 1 22 0v27z"/><path class="s" d="M12 56V28a20 20 0 0 1 40 0v28h-9V29a11 11 0 0 0-22 0v27z"/><path class="l" d="M32 31a7 7 0 1 0 7 7M32 35a3 3 0 1 1-3 3"/>' },
  grave: { name: 'Graveyard', art: '<path class="s" d="M19 54V25a13 13 0 0 1 26 0v29z"/><path d="M32 22v14M26 27h12"/><path class="g" d="M7 58c2-6 8-8 13-4h24c5-4 11-2 13 4z"/>' },
  skull: { name: 'Danger', art: '<path class="f" d="M12 28c0-12 9-20 20-20s20 8 20 20c0 7-3 12-8 15v9H20v-9c-5-3-8-8-8-15z"/><circle class="d" cx="24" cy="29" r="5"/><circle class="d" cx="40" cy="29" r="5"/><path class="d" d="M32 36l-3 6h6z"/><path d="M27 47v5M32 47v5M37 47v5"/>' },
  swords: { name: 'Battle', art: '<g transform="rotate(45 32 32)">' + SWORD + '</g><g transform="rotate(-45 32 32)">' + SWORD + '</g>' },
  chest: { name: 'Treasure', art: '<path class="w" d="M8 31h48v22H8z"/><path class="w" d="M8 31c0-10 6-16 14-16h20c8 0 14 6 14 16z"/><path d="M19 15.500V53M45 15.500V53"/><path class="y" d="M28 27h8v10h-8z"/>' },
  mountain: { name: 'Mountain', art: '<path class="s" d="M3 56 26 13l23 43z"/><path class="f" d="M26 13l-7.500 14 3.500-2.500 3 4.500 3.500-4 5 2z"/><path class="s" d="M35 56l12-23 14 23z"/>' },
  volcano: { name: 'Volcano', art: '<path class="f" d="M24 17c-4-2-3-7 1-7 1-5 8-6 10-2 5-1 8 4 5 8z"/><path class="s" d="M3 56 22 22h20l19 34z"/><path class="r" d="M22 22h20l-3 7-4-4-3 6-3-6-4 4z"/>' },
  hills: { name: 'Hills', art: '<path class="g" d="M27 56c2-13 8-20 17-20s15 7 17 20z"/><path class="g" d="M3 56c3-17 10-26 20-26s17 9 20 26z"/>' },
  forest: { name: 'Forest', art: '<path class="w" d="M30 50h4v7h-4z"/><path class="g" d="M32 5 21 27h6L17 50h30L37 27h6z"/><path class="w" d="M12.500 54h3v4h-3zM48.500 54h3v4h-3z"/><path class="g" d="M14 24 7 39h4L5 54h18l-6-15h4z"/><path class="g" d="M50 24l-7 15h4l-6 15h18l-6-15h4z"/>' },
  tree: { name: 'Tree', art: '<path class="w" d="M28 57V42h8v15z"/><path class="g" d="M32 6c8 0 14 5 15 12 5 2 8 6 8 12 0 8-6 14-14 14H23c-8 0-14-6-14-14 0-6 3-10 8-12 1-7 7-12 15-12z"/>' },
  lake: { name: 'Lake', art: '<path class="b" d="M6 36c0-10 11-17 26-17s28 6 26 18c-1 9-11 14-25 14S6 46 6 36z"/><path class="l" d="M18 32c3-2 5-2 8 0s5 2 8 0M30 41c3-2 5-2 8 0s5 2 8 0"/>' },
  flag: { name: 'Flag', art: '<path d="M18 58V7M10 58h16"/><path class="r" d="M18 9h32l-9 10 9 10H18z"/>' },
  star: { name: 'Star', art: '<path class="y" d="M32 5l8 17 18.500 2.500-13.500 13 3.500 18.500L32 47l-16.500 9 3.500-18.500-13.500-13L24 22z"/>' },
  compass: { name: 'Compass', art: '<circle class="f" cx="32" cy="34" r="19"/><path class="r" d="M32 7l6 21-6 6-6-6z"/><path class="f" d="M32 61l-6-21 6-6 6 6z"/><path class="f" d="M5 34l21-6 6 6-6 6z"/><path class="f" d="M59 34l-21 6-6-6 6-6z"/>' },
  pin: { name: 'Note', ay: 59, art: '<path class="n" d="M32 59C23 46 14 37 14 26a18 18 0 0 1 36 0c0 11-9 20-18 33z"/><circle class="f" cx="32" cy="26" r="7"/>' }
};
const STAMP_ORDER = Object.keys(STAMPS).filter(k => k !== 'pin');
const hasStamp = p => typeof p === 'string' && Object.prototype.hasOwnProperty.call(STAMPS, p);
const anchorOf = p => STAMPS[p].ay || 32;          // the part of a stamp that sits on the spot: its middle, or the tip of a pin
/* A stamp is drawn twice: once fat and paper-colored as a rim, so it stands out on any picture, then properly on top. */
function stampSvg(p, title, color) {
  const st = STAMPS[p], ay = anchorOf(p);
  return `<circle class="hit" cy="${32 - ay}" r="31"/><circle class="ring" cy="${32 - ay}" r="40"/>` +
    `<g transform="translate(-32 ${-ay})"><g class="pf halo">${st.art}</g><g class="pf"${color ? ` style="--pn:${color}"` : ''}>${st.art}</g></g>` +
    (title ? `<text class="lab" y="${64 - ay + 17}">${esc(title)}</text>` : '');
}

/* ---------- maps: what is kept ---------- */
const INKS = ['#2f2a25', '#b8402f', '#2f62a3', '#3d7d4d', '#8a5a2b', '#f6efdc'], INK_NAMES = ['Ink', 'Red', 'Blue', 'Green', 'Brown', 'White'];
const PEN_W = [0.0016, 0.0036, 0.008], PEN_NAMES = ['Thin', 'Medium', 'Thick'];
const r1 = v => Math.round(v * 10) / 10;
const curMap = () => state.maps[state.curMap] || null;
const mapList = () => Object.values(state.maps).sort((a, b) => a.c - b.c || (a.id < b.id ? -1 : 1));
const mapUnit = m => Math.max(m.w, m.h);
const markScale = (m, it) => mapUnit(m) / 16 * it.s / 64;         // a stamp at size 1 is a 16th of the map across
function cleanTimes(raw) {
  const out = {};
  if (raw && typeof raw === 'object') for (const [id, t] of Object.entries(raw)) if (isId(id) && typeof t === 'number' && isFinite(t)) out[id] = t;
  return out;
}
/* Checks one thing on a map, whether it comes from this browser's store or from somebody's file. */
function cleanItem(raw) {
  if (!raw || typeof raw !== 'object' || !isId(raw.id)) return null;
  const num = (v, lo, hi, d) => typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  const t = num(raw.t, 0, 9e15, 0);
  if (raw.k === 'd') {                               // a pen stroke: a list of x, y, x, y...
    if (!Array.isArray(raw.pts) || raw.pts.length < 2 || raw.pts.length > 40000) return null;
    const pts = [];
    for (const v of raw.pts) { if (typeof v !== 'number' || !isFinite(v)) return null; pts.push(r1(Math.min(1e5, Math.max(-1e5, v)))); }
    if (pts.length % 2) pts.pop();
    return { id: raw.id, k: 'd', c: Math.round(num(raw.c, 0, INKS.length - 1, 0)), w: Math.round(num(raw.w, 0, PEN_W.length - 1, 1)), pts, t };
  }
  if (raw.k === 'm' && hasStamp(raw.p)) {            // a stamp, or a pin when it stands for a note
    return { id: raw.id, k: 'm', p: raw.p, x: r1(num(raw.x, -1e5, 1e5, 0)), y: r1(num(raw.y, -1e5, 1e5, 0)), s: num(raw.s, 0.2, 6, 1), n: isId(raw.n) ? raw.n : null, t };
  }
  return null;
}
function cleanMap(raw) {
  if (!raw || typeof raw !== 'object' || !isId(raw.id)) return null;
  const num = (v, lo, hi, d) => typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  const m = { id: raw.id, name: (typeof raw.name === 'string' ? raw.name : '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Map',
    c: num(raw.c, 0, 9e15, 0), t: num(raw.t, 0, 9e15, 0), img: isId(raw.img) ? raw.img : null,
    w: Math.round(num(raw.w, 16, 16384, 2400)), h: Math.round(num(raw.h, 16, 16384, 1600)), items: {}, gone: cleanTimes(raw.gone) };
  const src = raw.items && typeof raw.items === 'object' ? Object.values(raw.items) : [];
  for (const r of src.slice(0, 20000)) { const it = cleanItem(r); if (it) m.items[it.id] = it; }
  for (const id of Object.keys(m.items)) delete m.gone[id];
  return m;
}
const itemSig = it => it.k === 'd' ? 'd' + it.c + it.w + ':' + it.pts.join(',') : 'm' + it.p + ':' + it.x + ',' + it.y + ',' + it.s + ',' + (it.n || '');
/* Maps and timelines are both a name with things on it, so they are kept, merged and put back in the same way.
   props are what changes as one, by whoever changed it last; sig is what a thing on it says. */
const BOARDS = {
  maps: { gone: 'mapsGone', cur: 'curMap', clean: r => cleanMap(r), sig: itemSig, props: ['name', 'img', 'w', 'h'], said: 'new name or picture' },
  timelines: { gone: 'timelinesGone', cur: 'curTimeline', clean: r => cleanLine(r), sig: r => lineItemSig(r), props: ['name', 'even', 'neg'], said: 'new name or settings' }
};
function cleanBoards(key, raw) {
  const out = {};
  if (raw && typeof raw === 'object') for (const r of Object.values(raw)) { const m = BOARDS[key].clean(r); if (m) out[m.id] = m; }
  return out;
}
const cleanMaps = raw => cleanBoards('maps', raw);
function mapSig(m) {
  const ids = Object.keys(m.items).sort();
  return H([m.id, m.name, m.img || '', m.w, m.h, ...ids.map(id => id + ':' + itemSig(m.items[id]))]);
}
function mapNewest(m) {
  let t = m.t;
  for (const it of Object.values(m.items)) if (it.t > t) t = it.t;
  for (const g of Object.values(m.gone)) if (g > t) t = g;
  return t;
}
/* Every place a note has been put, on any map. */
function noteMarks(id) {
  const out = [];
  for (const m of mapList()) for (const it of Object.values(m.items)) if (it.k === 'm' && it.n === id) out.push({ m, it });
  return out;
}

/* ---------- maps and timelines: merging ---------- */
/* They merge thing by thing. Each stamp, pin, stroke and event remembers when it last changed, so whichever copy
   touched it last wins, and something one person removed stays removed unless the other changed it afterwards. */
function mergeMapInto(L, R, key = 'maps') {
  const st = { add: 0, chg: 0, del: 0, props: false }, { sig, props } = BOARDS[key];
  const says = m => JSON.stringify(props.map(p => m[p]));          // at the very same moment, everybody has to pick the same one
  if (R.t > L.t || (R.t === L.t && says(R) > says(L))) {
    for (const p of props) if (R[p] !== L[p]) { L[p] = R[p]; st.props = true; }
    L.t = R.t;
  }
  for (const it of Object.values(R.items)) {
    const mine = L.items[it.id], dead = L.gone[it.id];
    if (mine) {
      if (it.t > mine.t || (it.t === mine.t && sig(it) > sig(mine))) { if (sig(it) !== sig(mine)) st.chg++; L.items[it.id] = it; }
    } else if (dead === undefined || it.t > dead) { L.items[it.id] = it; delete L.gone[it.id]; st.add++; }
  }
  for (const [id, t] of Object.entries(R.gone)) {
    const mine = L.items[id];
    if (mine) { if (mine.t <= t) { delete L.items[id]; L.gone[id] = t; st.del++; } }
    else L.gone[id] = Math.max(L.gone[id] || 0, t);
  }
  return st;
}
/* Adds what a file would do to the maps and timelines to a merge plan, without changing anything yet. b says which of the two. */
function planMaps(plan, data) {
  plan.assets = data.assets && typeof data.assets === 'object' ? data.assets : null;
  plan.quiet = []; plan.boardTombs = [];
  for (const [b, B] of Object.entries(BOARDS)) {
    const inc = cleanBoards(b, data[b]), gone = cleanTimes(data[B.gone]);
    for (const R of Object.values(inc)) {
      const L = state[b][R.id], dead = state[B.gone][R.id];
      if (!L) { if (dead === undefined || mapNewest(R) > dead) plan.items.push({ id: R.id, kind: 'mapadd', b, name: R.name, R }); continue; }
      const st = mergeMapInto(JSON.parse(JSON.stringify(L)), R, b);
      if (st.add || st.chg || st.del || st.props) plan.items.push({ id: R.id, kind: 'map', b, name: L.name, R, stats: st });
      else plan.quiet.push([b, R]);
    }
    for (const [id, t] of Object.entries(gone)) {
      if (inc[id]) continue;
      const L = state[b][id];
      if (!L) plan.boardTombs.push([b, id, t]);
      else if (mapNewest(L) <= t) plan.items.push({ id, kind: 'mapdel', b, name: L.name, t });
    }
  }
}
function applyMapItem(it, plan) {
  const all = state[it.b], gone = state[BOARDS[it.b].gone], L = all[it.id];
  if (it.kind === 'mapadd') { all[it.id] = it.R; delete gone[it.id]; takeAsset(plan.assets, it.R.img); }
  else if (it.kind === 'map') { if (L) { mergeMapInto(L, it.R, it.b); takeAsset(plan.assets, L.img); } }
  else if (L) { delete all[it.id]; gone[it.id] = it.t; }
}
function applyMapRest(plan) {
  for (const [b, R] of plan.quiet || []) if (state[b][R.id]) mergeMapInto(state[b][R.id], R, b);
  for (const [b, id, t] of plan.boardTombs || []) if (!state[b][id]) { const gone = state[BOARDS[b].gone]; gone[id] = Math.max(gone[id] || 0, t); }
}
function mapStatText(st, b) {
  const bits = [];
  if (st.add) bits.push(st.add + ' added');
  if (st.chg) bits.push(st.chg + ' changed');
  if (st.del) bits.push(st.del + ' removed');
  if (st.props) bits.push(BOARDS[b].said);
  return bits.join(' · ');
}

/* ---------- maps: making and choosing ---------- */
function nextMapName() {
  const names = new Set(mapList().map(m => m.name));
  if (!names.has('Map')) return 'Map';
  let i = 2;
  while (names.has('Map ' + i)) i++;
  return 'Map ' + i;
}
/* quiet: the map you are on stays the open one. */
function createMap(name, a, quiet) {
  const now = Date.now();
  const m = { id: uid(), name: clip((name || '').replace(/\s+/g, ' ').trim() || nextMapName(), 60), c: now, t: now,
    img: a ? a.id : null, w: a ? a.w : 2400, h: a ? a.h : 1600, items: {}, gone: {} };
  state.maps[m.id] = m;
  forgetMerge();
  if (quiet && curMap()) save(); else openMap(m.id);
  return m;
}
function openMap(id) {
  closePinPick();
  state.curMap = id && state.maps[id] ? id : null;
  Object.assign(W, { sel: null, arm: null, ptr: null, undo: [], redo: [], fitted: false });
  if (W.tool === 'pin') W.tool = 'select';
  save();
  if (meta.view === 'map') showWorld();
  renderSide();
}
function resetWorld() {
  closePinPick();
  Object.assign(W, { sel: null, arm: null, ptr: null, undo: [], redo: [], fitted: false, tool: 'select' });
  $('wstrokes').textContent = ''; $('wmarks').textContent = ''; $('wghost').textContent = '';
}
/* Puts a picture under a map. What is already on the map is scaled to keep its place. */
function setMapImage(m, a) {
  const f = a.w / m.w, now = later(mapNewest(m));
  if (Math.abs(f - 1) > 1e-6) for (const it of Object.values(m.items)) {
    if (it.k === 'd') it.pts = it.pts.map(v => r1(v * f)); else { it.x = r1(it.x * f); it.y = r1(it.y * f); }
    it.t = now;
  }
  m.img = a.id; m.w = a.w; m.h = a.h; m.t = now;
  W.undo = []; W.redo = []; W.fitted = false;
  forgetMerge(); save();
  if (meta.view === 'map') showWorld();
}
/* A picture file becomes a new map, or the picture of the open map when that one is still bare. */
async function imageToMap(file, into) {
  const a = await readImage(file);
  if (!a) { await ask({ title: `Can't read ${file.name}`, only: true }); return; }
  const cur = curMap(), bare = cur && !cur.img && !Object.keys(cur.items).length;
  if (meta.view !== 'map') setView('map', true);
  const target = into && state.maps[into] ? state.maps[into] : bare ? cur : null;
  if (target) setMapImage(target, a);
  else createMap(file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' '), a);
}
const mapMenuHtml = () => mapList().map(m =>
  `<button role="menuitemradio" aria-checked="${m.id === state.curMap}" data-map="${m.id}"><span class="t">${esc(m.name)}</span>${m.id === state.curMap ? icon('check') : ''}</button>`).join('') +
  `<hr><button role="menuitem" data-do="new">New map</button><button role="menuitem" data-do="image">${curMap() && curMap().img ? 'Change picture' : 'Add picture'}</button>` +
  '<button role="menuitem" data-do="rename">Rename</button><button role="menuitem" data-do="delete">Delete</button>';
async function renameMap() {
  const m = curMap();
  if (!m) return;
  const t = await ask({ title: 'Rename', input: m.name, placeholder: 'Name', ok: 'Rename' });
  if (!t || !state.maps[m.id]) return;
  m.name = clip(t, 60); m.t = later(m.t);
  forgetMerge(); save();
  $('mapName').textContent = m.name;
}
function dropMap(m) {
  delete state.maps[m.id];
  state.mapsGone[m.id] = later(mapNewest(m));
  forgetMerge();
  const next = curMap() || mapList()[0];
  if (!curMap()) openMap(next ? next.id : null); else save();
  if (meta.view === 'pages') renderNote();
}
async function deleteMap() {
  const m = curMap();
  if (!m || !(await ask({ title: `Delete “${m.name}”?`, ok: 'Delete', danger: true })) || !state.maps[m.id]) return;
  dropMap(m);
  toast(`Deleted “${clip(m.name, 40)}”`, () => {
    m.t = later(state.mapsGone[m.id]);      // newer than the deletion, in case that already reached another copy
    state.maps[m.id] = m; delete state.mapsGone[m.id];
    openMap(m.id); renderNote();
  }, 15000);
}

/* ---------- maps: drawing the open one ---------- */
let imgTurn = 0;
function showWorld() {
  if (!curMap()) { const first = mapList()[0]; state.curMap = first ? first.id : null; W.fitted = false; }
  renderWorld();
  if (!W.fitted) W.fitted = fitWorld();
}
function renderWorld() {
  const m = curMap();
  $('mapEmpty').hidden = !!m; $('mapTop').hidden = !m; $('mapTools').hidden = !m;
  world.style.visibility = m ? '' : 'hidden';
  if (!m) { $('toolOpts').hidden = true; $('markBar').hidden = true; closePinPick(); return; }
  $('mapName').textContent = m.name;
  const img = $('wimg'), turn = ++imgTurn;
  for (const el of [$('wpaper'), img]) { el.setAttribute('width', m.w); el.setAttribute('height', m.h); }
  const show = u => { img.setAttribute('href', u); img.style.display = ''; };
  img.style.display = 'none';
  if (m.img && AS.urls.has(m.img)) show(AS.urls.get(m.img));
  else if (m.img) assetUrl(m.img).then(u => { if (u && turn === imgTurn) show(u); });
  drawStrokes(); drawMarks(); renderTools(); renderToolOpts(); applyWCam();
}
function strokePath(p) {
  const n = p.length / 2;
  if (n === 1) return `M${p[0]} ${p[1]}l0 .01`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 1; i < n - 1; i++) d += `Q${p[i * 2]} ${p[i * 2 + 1]} ${r1((p[i * 2] + p[i * 2 + 2]) / 2)} ${r1((p[i * 2 + 1] + p[i * 2 + 3]) / 2)}`;
  return d + `L${p[n * 2 - 2]} ${p[n * 2 - 1]}`;
}
const penWidth = (m, w) => mapUnit(m) * PEN_W[w];
function strokeEl(m, it) {
  const el = document.createElementNS(NS, 'path');
  el.setAttribute('class', 'stk'); el.setAttribute('data-id', it.id);
  el.setAttribute('d', strokePath(it.pts));
  el.setAttribute('stroke', INKS[it.c]); el.setAttribute('stroke-width', penWidth(m, it.w).toFixed(2));
  return el;
}
function drawStrokes() {
  const m = curMap(), box = $('wstrokes');
  box.textContent = '';
  if (!m) return;
  const list = Object.values(m.items).filter(it => it.k === 'd').sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  const frag = document.createDocumentFragment();
  for (const it of list) frag.appendChild(strokeEl(m, it));
  box.appendChild(frag);
}
const markTransform = (m, it) => `translate(${it.x} ${it.y}) scale(${markScale(m, it).toFixed(4)})`;
const markNote = it => it.n && state.notes[it.n] ? state.notes[it.n] : null;
const markShown = it => it.k === 'm' && (it.p !== 'pin' || !!markNote(it));        // a pin whose note is gone is not drawn
function drawMarks() {
  const m = curMap(), box = $('wmarks');
  if (!m) { box.textContent = ''; return; }
  if (W.sel && !(m.items[W.sel] && markShown(m.items[W.sel]))) W.sel = null;
  const list = Object.values(m.items).filter(markShown).sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1));
  box.innerHTML = list.map(it => {
    const n = markNote(it);
    return `<g class="mark${it.id === W.sel ? ' sel' : ''}${n ? ' linked' : ''}" data-id="${it.id}" transform="${markTransform(m, it)}">` +
      stampSvg(it.p, n ? clip(n.title || 'Untitled', 28) : '', n ? PALETTE[colorIndex(n.id)] : '') + '</g>';
  }).join('');
  renderMarkBar();
}
function applyWCam() {
  $('wvp').setAttribute('transform', `translate(${W.tx.toFixed(1)} ${W.ty.toFixed(1)}) scale(${W.k.toFixed(5)})`);
  placeMarkBar(); placePinPick();
}
function fitWorld() {
  const m = curMap(), r = world.getBoundingClientRect();
  if (!m || !r.width) return false;
  const padL = 72, padT = 64, padR = 24, padB = 24, w = Math.max(80, r.width - padL - padR), h = Math.max(80, r.height - padT - padB);
  W.fitK = W.k = Math.min(w / m.w, h / m.h);
  W.tx = padL + (w - m.w * W.k) / 2; W.ty = padT + (h - m.h * W.k) / 2;
  applyWCam();
  return true;
}
function zoomWorld(cx, cy, f) {
  const r = world.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
  const k = Math.min(Math.max(8, W.fitK * 16), Math.max(W.fitK * 0.4, W.k * f));
  f = k / W.k;
  W.tx = x - (x - W.tx) * f; W.ty = y - (y - W.ty) * f; W.k = k;
  applyWCam();
}
function toMap(cx, cy) { const r = world.getBoundingClientRect(); return { x: (cx - r.left - W.tx) / W.k, y: (cy - r.top - W.ty) / W.k }; }
/* Brings a stamp into view if it is off the screen or under the tools. */
function centerMark(id) {
  const m = curMap(), it = m && m.items[id], r = world.getBoundingClientRect();
  if (!it || !r.width) return;
  const x = it.x * W.k + W.tx, y = it.y * W.k + W.ty;
  if (x < 100 || x > r.width - 60 || y < 100 || y > r.height - 60) { W.tx = r.width / 2 - it.x * W.k; W.ty = r.height / 2 - it.y * W.k; applyWCam(); }
}

/* ---------- maps: changing what is on one ---------- */
/* Every change goes through here as a list of { id: the thing as it should be, or null to remove it },
   so it can be stepped back and forward, and so each thing carries the time it last changed. */
function applyChanges(m, changes) {
  const before = {};
  for (const [id, v] of Object.entries(changes)) {
    before[id] = m.items[id] ? JSON.parse(JSON.stringify(m.items[id])) : null;
    if (v) { m.items[id] = Object.assign(JSON.parse(JSON.stringify(v)), { t: later(Math.max(before[id] ? before[id].t : 0, m.gone[id] || 0)) }); delete m.gone[id]; }
    else if (m.items[id]) { delete m.items[id]; m.gone[id] = later(before[id].t); }
  }
  const dead = Object.entries(m.gone);              // the record of removed things is kept short: the oldest go first
  if (dead.length > 4000) for (const [id] of dead.sort((a, b) => a[1] - b[1]).slice(0, dead.length - 3000)) delete m.gone[id];
  return before;
}
function doOp(changes) {
  const m = curMap();
  if (!m) return;
  const before = applyChanges(m, changes);
  W.undo.push({ before, after: JSON.parse(JSON.stringify(changes)) });
  if (W.undo.length > 200) W.undo.shift();
  W.redo.length = 0;
  afterOp(changes, before);
}
function stepMap(from, to, side) {
  const m = curMap(), op = from.pop();
  if (!m || !op) return;
  const before = applyChanges(m, op[side]);
  to.push(op);
  afterOp(op[side], before);
}
const undoMap = () => stepMap(W.undo, W.redo, 'before');
const redoMap = () => stepMap(W.redo, W.undo, 'after');
/* Redraws only what a change touched: strokes one by one, stamps as a whole layer. */
function afterOp(changes, before) {
  const m = curMap(), box = $('wstrokes');
  let marks = false;
  for (const [id, v] of Object.entries(changes)) {
    const was = before[id];
    if ((v && v.k === 'm') || (was && was.k === 'm')) marks = true;
    if ((v && v.k === 'd') || (was && was.k === 'd')) {
      const old = box.querySelector(`[data-id="${id}"]`);
      if (old) old.remove();
      if (m.items[id]) box.appendChild(strokeEl(m, m.items[id]));
    }
  }
  if (marks) drawMarks();
  forgetMerge(); save(); renderTools();
  if (marks && meta.view === 'pages') renderNote();
}
function selectMark(id) {
  const m = curMap(), was = worldNote();
  W.sel = m && id && m.items[id] && markShown(m.items[id]) ? id : null;
  for (const el of $('wmarks').children) el.classList.toggle('sel', el.getAttribute('data-id') === W.sel);
  renderMarkBar();
  if (worldNote() !== was) renderSide();
}
/* The note the map points at just now: one waiting to be placed, or the one the selected stamp stands for. */
function worldNote() {
  if (W.arm && state.notes[W.arm]) return W.arm;
  const m = curMap(), it = m && W.sel && m.items[W.sel], n = it && markNote(it);
  return n ? n.id : null;
}
function placeStamp(p) {
  const it = { id: uid(), k: 'm', p: W.stamp, x: r1(p.x), y: r1(p.y), s: W.size, n: null };
  doOp({ [it.id]: it });
}
/* Puts a note on the open map. A note sits on a map once, so placing it again moves it. */
function placeNote(noteId, p) {
  const m = curMap();
  if (!m || !state.notes[noteId]) return;
  const old = Object.values(m.items).find(it => it.k === 'm' && it.n === noteId);
  const it = old ? Object.assign({}, old, { x: r1(p.x), y: r1(p.y) }) : { id: uid(), k: 'm', p: 'pin', x: r1(p.x), y: r1(p.y), s: 1, n: noteId };
  doOp({ [it.id]: it });
  if (W.tool === 'select') selectMark(it.id);
}
function changeMark(id, change) {
  const m = curMap(), it = m && m.items[id];
  if (!it || it.k !== 'm') return;
  const next = change(Object.assign({}, it));
  doOp({ [id]: next });
  if (next) selectMark(id); else selectMark(null);
}
const resizeMark = (id, f) => changeMark(id, it => { it.s = Math.min(6, Math.max(0.2, Math.round(it.s * f * 100) / 100)); return it; });
/* A click in the list while the map is showing: go to where that note is, or pick it up to place it. */
function worldGoTo(id) {
  const m = curMap();
  if (!m) return openNote(id);
  const it = Object.values(m.items).find(i => i.k === 'm' && i.n === id);
  if (it) { setTool('select'); selectMark(it.id); centerMark(it.id); return; }
  W.arm = id;
  setTool('pin');
  renderSide();
}
function showNoteOnMap(id) {
  const all = noteMarks(id), hit = all.find(x => x.m.id === state.curMap) || all[0];
  if (!hit) return;
  if (state.curMap !== hit.m.id) { state.curMap = hit.m.id; Object.assign(W, { sel: null, arm: null, undo: [], redo: [], fitted: false }); }
  setView('map', true);
  setTool('select');
  selectMark(hit.it.id); centerMark(hit.it.id);
}

/* ---------- maps: tools ---------- */
function setTool(tool) {
  closePinPick();
  if (tool !== 'pin') W.arm = null;
  W.optsOpen = tool === W.tool ? !W.optsOpen : true;       // pressing the tool you are on folds its options away
  W.tool = tool;
  if (tool !== 'select') selectMark(null);
  $('wghost').textContent = ''; $('wghost').dataset.key = '';
  renderTools(); renderToolOpts(); renderSide();
}
function renderTools() {
  world.dataset.tool = W.tool;
  for (const b of $('mapTools').querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === W.tool);
  $('mapUndo').disabled = !W.undo.length; $('mapRedo').disabled = !W.redo.length;
}
function renderToolOpts() {
  const box = $('toolOpts'), on = !!curMap() && W.optsOpen !== false && (W.tool === 'stamp' || W.tool === 'pen');
  box.hidden = !on;
  if (!on) return;
  box.dataset.for = W.tool;
  if (W.tool === 'stamp') box.innerHTML = '<div class="stamps">' + STAMP_ORDER.map(k =>
    `<button data-stamp="${k}" aria-pressed="${k === W.stamp}" aria-label="${STAMPS[k].name}" title="${STAMPS[k].name}"><svg viewBox="-3 -3 70 70" aria-hidden="true"><g class="pf">${STAMPS[k].art}</g></svg></button>`).join('') +
    `</div><input type="range" id="stampSize" min="0.4" max="3" step="0.1" value="${W.size}" aria-label="Size" title="Size">`;
  else box.innerHTML = '<div class="inks">' + INKS.map((c, i) => `<button data-ink="${i}" aria-pressed="${i === W.ink}" aria-label="${INK_NAMES[i]}" title="${INK_NAMES[i]}" style="--c:${c}"></button>`).join('') +
    '</div><div class="widths">' + PEN_W.map((w, i) => `<button data-pen="${i}" aria-pressed="${i === W.pen}" aria-label="${PEN_NAMES[i]}" title="${PEN_NAMES[i]}"><i style="height:${[2, 4, 8][i]}px"></i></button>`).join('') + '</div>';
}
/* The little bar over the selected stamp. */
function renderMarkBar() {
  const m = curMap(), it = m && m.items[W.sel], bar = $('markBar');
  bar.hidden = !it || it.k !== 'm' || !!(W.ptr && W.ptr.moved);
  if (bar.hidden) return;
  const n = markNote(it), btn = (act, ic, label) => `<button class="icon" data-do="${act}" aria-label="${label}" title="${label}">${icon(ic)}</button>`;
  bar.innerHTML = (n ? `<button class="name" data-do="open" title="Open the note">${esc(clip(n.title || 'Untitled', 30))}</button>` : '') +
    (it.p === 'pin' ? '' : n ? btn('unlink', 'unlink', 'Unlink the note') : btn('link', 'link', 'Link a note')) +
    btn('smaller', 'minus', 'Smaller') + btn('bigger', 'plus', 'Bigger') + btn('delete', 'trash', 'Delete');
  placeMarkBar();
}
function placeMarkBar() {
  const bar = $('markBar'), m = curMap(), it = m && m.items[W.sel];
  if (bar.hidden || !it) return;
  const r = world.getBoundingClientRect(), top = (it.y - anchorOf(it.p) * markScale(m, it)) * W.k + W.ty - 10;
  bar.style.left = Math.max(110, Math.min(r.width - 110, it.x * W.k + W.tx)).toFixed(0) + 'px';
  bar.style.top = Math.max(52, top).toFixed(0) + 'px';
}
function markBarClick(e) {
  const b = e.target.closest('[data-do]'), m = curMap(), it = m && m.items[W.sel];
  if (!b || !it) return;
  const act = b.dataset.do;
  if (act === 'open') { if (markNote(it)) openNote(it.n, false); return; }
  if (act === 'link') openPinPick({ at: { x: it.x, y: it.y }, item: it.id });
  else if (act === 'unlink') changeMark(it.id, x => { x.n = null; return x; });
  else if (act === 'smaller') resizeMark(it.id, 0.8);
  else if (act === 'bigger') resizeMark(it.id, 1.25);
  else if (act === 'delete') changeMark(it.id, () => null);
  if (act !== 'link') world.focus({ preventScroll: true });
}
/* The stamp or pin that follows the pointer before you put it down. */
function moveGhost(p) {
  const g = $('wghost'), m = curMap(), on = m && p && !W.ptr && !PK && (W.tool === 'stamp' || W.tool === 'pin');
  if (!on) { if (g.firstChild) { g.textContent = ''; g.dataset.key = ''; } return; }
  const pin = W.tool === 'pin', note = pin && W.arm ? state.notes[W.arm] : null, key = pin ? 'pin|' + (note ? note.id : '') : W.stamp;
  if (g.dataset.key !== key) {
    g.dataset.key = key;
    g.innerHTML = stampSvg(pin ? 'pin' : W.stamp, note ? clip(note.title || 'Untitled', 28) : '', note ? PALETTE[colorIndex(note.id)] : '');
  }
  g.setAttribute('transform', markTransform(m, { x: r1(p.x), y: r1(p.y), s: pin ? 1 : W.size }));
}

/* What a right-click on the map offers, for a stamp or pin, or for a spot on the paper. */
function worldMenu(id, x, y) {
  const m = curMap(), it = id && m.items[id], p = toMap(x, y);
  if (!it) {
    const line = Object.values(m.items).filter(d => d.k === 'd' && strokeNear(m, d, p.x, p.y, 7 / W.k)).pop();
    return [['Put a note here', () => openPinPick({ at: p })], line && ['Delete this line', () => doOp({ [line.id]: null })], '-', W.undo.length > 0 && ['Undo', undoMap], ['Fit', fitWorld]];
  }
  const n = markNote(it), on = f => () => { if (W.tool !== 'select') setTool('select'); if (curMap() === m && m.items[id]) f(); };
  return [n && ['Open', () => openNote(it.n)],
    it.p !== 'pin' && (n ? ['Unlink the note', on(() => changeMark(id, x => { x.n = null; return x; }))] : ['Link a note', on(() => openPinPick({ at: { x: it.x, y: it.y }, item: id }))]),
    ['Smaller', on(() => resizeMark(id, 0.8))], ['Bigger', on(() => resizeMark(id, 1.25))], '-',
    [n ? 'Remove from map' : 'Delete', on(() => changeMark(id, () => null))]];
}
/* The stamp or pin under a point of the screen, also while drawing, when they let the pointer through. */
function markAt(x, y) {
  const tool = world.dataset.tool;
  world.dataset.tool = 'select';
  const el = document.elementFromPoint(x, y), mark = el && el.closest('#world .mark');
  world.dataset.tool = tool;
  return mark;
}
function putOnMap(id) {
  if (meta.view !== 'map') setView('map', true);
  if (state.notes[id]) worldGoTo(id);
}

/* ---------- choosing a note for a spot on a map or a timeline, or to put another one in ---------- */
/* The one that is open. box: the view it is in; spot: where, in that view; take: what to do with the choice, a note's id, or null and
   the text for something without a note, which is only offered with plain; back: what gets the keyboard afterwards.
   skip: which notes to leave out, when only one that exists will do; top: offer the top of the list as well, as null. */
let PK = null;
function openPick(o) {
  PK = Object.assign({ i: 0, rows: [] }, o);
  o.box.appendChild($('pinPick'));
  $('pinInput').value = ''; $('pinInput').placeholder = o.hint || 'Note';
  $('pinPick').hidden = false;
  placePinPick(); renderPinList();
  $('pinInput').focus();
}
function openPinPick(o) {                   // o.at: the spot; o.item: a stamp to link, instead of putting down a pin
  $('wghost').textContent = ''; $('wghost').dataset.key = '';
  openPick({ box: $('mapView'), back: world, spot: () => ({ x: o.at.x * W.k + W.tx, y: o.at.y * W.k + W.ty }), take: id => {
    const m = curMap(), it = o.item && m ? m.items[o.item] : null;
    if (it) changeMark(it.id, x => { x.n = id; return x; });
    else if (!o.item) placeNote(id, o.at);
  } });
}
function closePinPick() {
  if (!PK) return;
  PK = null;
  $('pinPick').hidden = true;
}
function placePinPick() {
  if (!PK) return;
  const r = PK.box.getBoundingClientRect(), at = PK.spot(), s = $('pinPick').style;
  s.left = Math.max(8, Math.min(r.width - 256, at.x - 124)).toFixed(0) + 'px';
  s.top = Math.max(8, Math.min(r.height - 300, at.y + 12)).toFixed(0) + 'px';
}
/* Notes whose name has q in it, the ones that start with it first. */
function notesNamed(q, max, skip) {
  const name = n => (n.title || 'Untitled');
  q = q.toLowerCase();
  return allNotes().filter(n => !(typeof skip === 'function' ? skip(n.id) : n.id === skip) && (!q || name(n).toLowerCase().includes(q)))
    .sort((a, b) => (name(b).toLowerCase().startsWith(q) - name(a).toLowerCase().startsWith(q)) || byName(name(a), name(b))).slice(0, max);
}
function renderPinList() {
  const p = PK, typed = $('pinInput').value.trim(), q = typed.toLowerCase(), hits = notesNamed(q, p.top && !q ? 6 : 7, p.skip);
  const make = q && !p.skip && !allNotes().some(n => n.title.trim().toLowerCase() === q);
  p.rows = (p.top && !q ? [''] : []).concat(hits.map(n => n.id), make ? ['+'] : [], q && p.plain ? ['-'] : []);
  p.i = Math.max(0, Math.min(p.i, p.rows.length - 1));
  $('pinList').innerHTML = p.rows.map((r, i) => `<button data-i="${i}" aria-current="${i === p.i}">` + (r === '+' || r === '-'
    ? `${icon(r === '+' ? 'plus' : 'timeline', 14)}<span class="t">${esc(typed)}</span><span class="c">${r === '+' ? p.plain ? 'new note' : '' : 'no note'}</span>`
    : `<span class="t">${r ? esc(titleOf(r)) : 'Top'}</span>`) + '</button>').join('');
}
function choosePin(i) {
  const p = PK, text = $('pinInput').value.trim().slice(0, 300);
  if (!p || p.rows[i] === undefined) return;
  let id = p.rows[i];
  if (id === '+') { id = createNote({ title: text }).id; changed(); }
  closePinPick();
  p.back.focus({ preventScroll: true });
  p.take(id === '-' || !id ? null : id, text);
}
function pinKey(e) {
  const p = PK;
  if (!p) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); p.i = (p.i + (e.key === 'ArrowDown' ? 1 : p.rows.length - 1)) % Math.max(1, p.rows.length); renderPinList(); }
  else if (e.key === 'Enter') { e.preventDefault(); choosePin(p.i); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePinPick(); p.back.focus({ preventScroll: true }); }
}

/* ---------- maps: pen and eraser ---------- */
/* Drops the points a line does not need, so a stroke stays small. */
function simplify(p, eps) {
  const n = p.length / 2;
  if (n < 3) return p.map(r1);
  const keep = new Uint8Array(n), stack = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(), ax = p[a * 2], ay = p[a * 2 + 1], dx = p[b * 2] - ax, dy = p[b * 2 + 1] - ay, len = dx * dx + dy * dy;
    let far = -1, max = eps * eps;
    for (let i = a + 1; i < b; i++) {
      const px = p[i * 2] - ax, py = p[i * 2 + 1] - ay, u = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const ex = px - u * dx, ey = py - u * dy, d = ex * ex + ey * ey;
      if (d > max) { max = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(r1(p[i * 2]), r1(p[i * 2 + 1]));
  return out;
}
function liveStroke(t) {
  const m = curMap(), el = $('wlive');
  el.setAttribute('d', strokePath(t.pts));
  el.setAttribute('stroke', INKS[W.ink]); el.setAttribute('stroke-width', penWidth(m, W.pen).toFixed(2));
}
function strokeNear(m, it, x, y, reach) {
  const p = it.pts, tol = reach + penWidth(m, it.w) / 2, t2 = tol * tol;
  if (p.length === 2) return (p[0] - x) ** 2 + (p[1] - y) ** 2 <= t2;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1], dx = p[i + 2] - ax, dy = p[i + 3] - ay, len = dx * dx + dy * dy;
    const u = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0, ex = x - ax - u * dx, ey = y - ay - u * dy;
    if (ex * ex + ey * ey <= t2) return true;
  }
  return false;
}
/* Rubs out whole strokes under the pointer. They only leave the map for good when the pointer lifts. */
function eraseAt(t, p) {
  const m = curMap(), reach = 7 / W.k;
  for (const it of Object.values(m.items)) {
    if (it.k !== 'd' || it.id in t.hit || !strokeNear(m, it, p.x, p.y, reach)) continue;
    t.hit[it.id] = null;
    const el = $('wstrokes').querySelector(`[data-id="${it.id}"]`);
    if (el) el.remove();
  }
}

/* ---------- maps: pointer and keys ---------- */
let lastMark = { id: null, t: 0 };
function worldDown(e) {
  const m = curMap();
  if (!m || (e.button !== 0 && e.button !== 1)) return;
  e.preventDefault();
  closePinPick(); closeMenus();
  world.focus({ preventScroll: true });
  try { world.setPointerCapture(e.pointerId); } catch (_) {}
  const p = toMap(e.clientX, e.clientY), t = { kind: 'pan', sx: e.clientX, sy: e.clientY, tx: W.tx, ty: W.ty, moved: false, p };
  W.ptr = t;
  if (e.button === 1 || W.space) return;
  const el = e.target.closest ? e.target.closest('.mark') : null, id = el ? el.getAttribute('data-id') : null;
  if (W.tool === 'select') {
    if (id && m.items[id]) { selectMark(id); Object.assign(t, { kind: 'move', id, ox: m.items[id].x - p.x, oy: m.items[id].y - p.y, x: m.items[id].x, y: m.items[id].y }); }
    else t.click = true;
  } else if (W.tool === 'pen') { Object.assign(t, { kind: 'draw', pts: [p.x, p.y] }); liveStroke(t); }
  else if (W.tool === 'erase') { Object.assign(t, { kind: 'erase', hit: {} }); eraseAt(t, p); }
  else t.kind = 'tap';                               // pin and stamp: a click puts one down, a drag moves the map
}
function worldMove(e) {
  const m = curMap(), t = W.ptr;
  if (!m) return;
  const p = toMap(e.clientX, e.clientY);
  if (!t) { moveGhost(p); return; }
  const dx = e.clientX - t.sx, dy = e.clientY - t.sy;
  if (t.kind === 'draw') {
    for (const ev of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) {
      const q = toMap(ev.clientX, ev.clientY), n = t.pts.length;
      if (Math.hypot(q.x - t.pts[n - 2], q.y - t.pts[n - 1]) * W.k >= 1.5) t.pts.push(q.x, q.y);
    }
    liveStroke(t);
    return;
  }
  if (t.kind === 'erase') { eraseAt(t, p); return; }
  if (!t.moved) {
    if (dx * dx + dy * dy < 16) return;
    t.moved = true;
    if (t.kind === 'tap') t.kind = 'pan';
    if (t.kind === 'pan') world.classList.add('panning');
    if (t.kind === 'move') $('markBar').hidden = true;
    moveGhost(null);
  }
  if (t.kind === 'pan') { W.tx = t.tx + dx; W.ty = t.ty + dy; applyWCam(); }
  else if (t.kind === 'move') {
    t.x = r1(p.x + t.ox); t.y = r1(p.y + t.oy);
    const el = $('wmarks').querySelector(`[data-id="${t.id}"]`);
    if (el) el.setAttribute('transform', markTransform(m, Object.assign({}, m.items[t.id], { x: t.x, y: t.y })));
  }
}
function worldUp(e, cancelled) {
  const t = W.ptr, m = curMap();
  if (!t) return;
  W.ptr = null;
  world.classList.remove('panning');
  try { world.releasePointerCapture(e.pointerId); } catch (_) {}
  if (!m) return;
  if (t.kind === 'move') {
    const it = m.items[t.id];
    if (t.moved && !cancelled && it) doOp({ [t.id]: Object.assign({}, it, { x: t.x, y: t.y }) });
    else if (t.moved) drawMarks();
    else if (!cancelled && it) {                     // a second click on a stamp that stands for a note opens the note
      const now = performance.now();
      if (lastMark.id === t.id && now - lastMark.t < 400 && markNote(it)) { lastMark.t = 0; return openNote(it.n, false); }
      lastMark = { id: t.id, t: now };
    }
    renderMarkBar();
  } else if (t.kind === 'pan') { if (t.click && !t.moved && !cancelled) selectMark(null); }
  else if (t.kind === 'tap') {
    if (cancelled) return;
    if (W.tool === 'stamp') placeStamp(t.p);
    else if (W.arm && state.notes[W.arm]) { const id = W.arm; setTool('select'); placeNote(id, t.p); }
    else openPinPick({ at: t.p });
  } else if (t.kind === 'draw') {
    $('wlive').removeAttribute('d');
    if (!cancelled) { const id = uid(); doOp({ [id]: { id, k: 'd', c: W.ink, w: W.pen, pts: simplify(t.pts, 0.7 / W.k) } }); }
  } else if (t.kind === 'erase') {
    if (cancelled || !Object.keys(t.hit).length) { if (cancelled) drawStrokes(); return; }
    doOp(t.hit);
  }
}
function worldWheel(e) {
  if (!curMap()) return;
  e.preventDefault();
  const dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
  zoomWorld(e.clientX, e.clientY, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
}
function worldKey(e) {
  if (!curMap()) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, mod = e.ctrlKey || e.metaKey;
  if (key === ' ') { e.preventDefault(); W.space = true; world.classList.add('grab'); return; }
  if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redoMap(); else undoMap(); return; }
  if (mod && key === 'y') { e.preventDefault(); redoMap(); return; }
  if (mod || e.altKey) return;
  const m = curMap(), it = W.sel && m.items[W.sel];
  if (key === 'Escape') { if (W.tool !== 'select') setTool('select'); else selectMark(null); }
  else if ((key === 'Delete' || key === 'Backspace') && it) { e.preventDefault(); changeMark(it.id, () => null); }
  else if ((key === '[' || key === ']') && it) resizeMark(it.id, key === ']' ? 1.25 : 0.8);
  else if (key === 'Enter' && it && markNote(it)) openNote(it.n, false);
  else if (key === 'f' || key === '0') fitWorld();
  else { const tool = { v: 'select', n: 'pin', s: 'stamp', d: 'pen', p: 'pen', e: 'erase' }[key]; if (tool && tool !== W.tool) setTool(tool); }
}
