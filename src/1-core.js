'use strict';
/* Lorebook. Notes that hold more notes, a graph of how they connect, maps of the world with notes
   placed on them, several games side by side, and Git-style merging between people's copies.
   One file, kept in this browser, no network. */

const META_KEY = 'lorebook.meta', GAME_KEY = 'lorebook.game.', OLD_KEY = 'lorebook.v1';
const ID_RE = /^[a-z0-9-]{8,64}$/i, REV_RE = /^[0-9a-f]{6,40}$/;
/* Ids are used as keys of plain objects, so a name every object already has (like "constructor") is not a usable id. */
const isId = v => typeof v === 'string' && ID_RE.test(v) && !(v in Object.prototype);
const PALETTE = ['#ff8f5a', '#ffc857', '#8ee07f', '#4fd8c4', '#62b6ff', '#a895ff', '#ff86b8', '#c8d0e8'];
const PALETTE_NAMES = ['Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Violet', 'Pink', 'Grey'];
const THEMES = [['slate', 'Slate', '#6ea8fe'], ['moss', 'Moss', '#7fd695'], ['plum', 'Plum', '#b9a0ff'], ['ember', 'Ember', '#ff9b63']];
const NO_NAME = 'Untitled game';
const NS = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = id => document.getElementById(id);
const svg = $('graph'), world = $('world');

const ICON = {
  chevron: '<path d="m9 18 6-6-6-6"/>',
  updown: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  pen: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  graph: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="10" cy="18" r="2.5"/><path d="m8.4 6.4 7.2 1.2"/><path d="m6.8 8.4 2.4 7.2"/><path d="m16.4 9.9-4.8 6.2"/>',
  map: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  timeline: '<circle cx="12" cy="12" r="4"/><path d="M1 12h7"/><path d="M16 12h7"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  cursor: '<path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"/>',
  castle: '<path d="M4 21V9l2-1V4h3v3h2V4h2v3h2V4h3v4l2 1v12z"/><path d="M10 21v-4a2 2 0 0 1 4 0v4"/>',
  eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.500a5.500 5.500 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.500a5.500 5.500 0 0 0 0 11H13"/>',
  gear: '<path d="M12.220 2h-.440a2 2 0 0 0-2 2v.180a2 2 0 0 1-1 1.730l-.430.250a2 2 0 0 1-2 0l-.150-.080a2 2 0 0 0-2.730.730l-.220.380a2 2 0 0 0 .730 2.730l.150.100a2 2 0 0 1 1 1.720v.510a2 2 0 0 1-1 1.740l-.150.090a2 2 0 0 0-.730 2.730l.220.380a2 2 0 0 0 2.730.730l.150-.080a2 2 0 0 1 2 0l.430.250a2 2 0 0 1 1 1.730V20a2 2 0 0 0 2 2h.440a2 2 0 0 0 2-2v-.180a2 2 0 0 1 1-1.730l.430-.250a2 2 0 0 1 2 0l.150.080a2 2 0 0 0 2.730-.730l.220-.390a2 2 0 0 0-.730-2.730l-.150-.080a2 2 0 0 1-1-1.740v-.500a2 2 0 0 1 1-1.740l.150-.090a2 2 0 0 0 .730-2.730l-.220-.380a2 2 0 0 0-2.730-.730l-.150.080a2 2 0 0 1-2 0l-.430-.250a2 2 0 0 1-1-1.730V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.540.540l3-3a5 5 0 0 0-7.070-7.070l-1.720 1.710"/><path d="M14 11a5 5 0 0 0-7.540-.540l-3 3a5 5 0 0 0 7.070 7.070l1.710-1.710"/>',
  unlink: '<path d="m18.840 12.250 1.720-1.710a5 5 0 0 0-7.070-7.070l-1.720 1.710"/><path d="m5.170 11.750-1.710 1.710a5 5 0 0 0 7.070 7.070l1.710-1.710"/><path d="M8 2v3"/><path d="M2 8h3"/><path d="M16 19v3"/><path d="M19 16h3"/>',
  layers: '<path d="M12.830 2.180a2 2 0 0 0-1.660 0L2.600 6.080a1 1 0 0 0 0 1.830l8.580 3.910a2 2 0 0 0 1.660 0l8.580-3.900a1 1 0 0 0 0-1.830z"/><path d="M2 12a1 1 0 0 0 .580.910l8.600 3.910a2 2 0 0 0 1.650 0l8.580-3.900A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .580.910l8.600 3.910a2 2 0 0 0 1.650 0l8.580-3.900A1 1 0 0 0 22 17"/>',
  tidy: '<path d="M3 12a9 9 0 0 1 9-9 9.750 9.750 0 0 1 6.740 2.740L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.750 9.750 0 0 1-6.740-2.740L3 16"/><path d="M8 16H3v5"/>',
  keys: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01"/><path d="M10 9h.01"/><path d="M14 9h.01"/><path d="M18 9h.01"/><path d="M7 15h10"/><path d="M6 12h.01"/><path d="M10 12h.01"/><path d="M14 12h.01"/><path d="M18 12h.01"/>',
  tack: '<path d="M12 17v5"/><path d="M9 10.760a2 2 0 0 1-1.110 1.790l-1.780.900A2 2 0 0 0 5 15.240V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.760a2 2 0 0 0-1.110-1.790l-1.780-.900A2 2 0 0 1 15 10.760V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  move: '<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>',
  // the note editor's toolbar
  bold: '<path d="M6 12h8a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h6a4 4 0 0 1 0 8"/>',
  italic: '<path d="M19 4h-9"/><path d="M14 20H5"/><path d="M15 4 9 20"/>',
  underline: '<path d="M6 4v6a6 6 0 0 0 12 0V4"/><path d="M4 20h16"/>',
  strike: '<path d="M16 4H9a3 3 0 0 0-2.830 4"/><path d="M14 12a4 4 0 0 1 0 8H6"/><path d="M4 12h16"/>',
  textColor: '<path d="m6 15 6-12 6 12"/><path d="M8.500 10h7"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.900a2 2 0 0 1-1.690-.900L9.600 3.900A2 2 0 0 0 7.930 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  highlight: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.600 4.600a2 2 0 0 1-2.800 0l-5.200-5.200a2 2 0 0 1 0-2.800L14 4"/>',
  list: '<path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/>',
  listNum: '<path d="M10 6h11"/><path d="M10 12h11"/><path d="M10 18h11"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.500-2-1"/>',
  listCheck: '<path d="m3 7 2 2 4-4"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  indent: '<path d="M21 6H11"/><path d="M21 12H11"/><path d="M21 18H11"/><path d="m3 8 4 4-4 4"/>',
  outdent: '<path d="M21 6H11"/><path d="M21 12H11"/><path d="M21 18H11"/><path d="m7 8-4 4 4 4"/>',
  quote: '<path d="M17 6H3"/><path d="M21 12H8"/><path d="M21 18H8"/><path d="M3 12v6"/>',
  rule: '<path d="M3 12h18"/><path d="m8 8 4-4 4 4"/><path d="m16 16-4 4-4-4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.750 9.750 0 0 0-6.740 2.740L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  clearFmt: '<path d="M4 7V4h16v3"/><path d="M5 20h6"/><path d="M13 4 8 20"/><path d="m15 15 5 5"/><path d="m20 15-5 5"/>'
};
const icon = (name, size) => `<svg class="ic" viewBox="0 0 24 24" width="${size || 16}" height="${size || 16}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

/* What is kept:
   meta  - your name, the colors you chose, the list of games, which one is open
   state - the open game: notes, tombstones of deleted notes, graph positions, folded tree rows, the order you dragged notes into,
           maps (and tombstones of deleted maps), the log of exports and merges
   There is only one kind of thing in the list: a note. A note with no parent sits at the top.
   A note: id, title, parent (the note it sits inside), tags, links (see also), color, body,
           history (the versions of it that have been shared, newest last),
           syncedHash (its content when last shared), base (that content, kept while you have unshared edits).
   An order: for the notes inside one note (or at the 'top'), their ids as you arranged them and when. Notes not in it follow, A to Z.
   A timeline: like a map, but what is on it are events, eras and rows. See 6-time.js.
   A map:  id, name, img (the picture it is drawn on, kept apart in the browser's database), w and h,
           items (stamps, note pins and pen strokes, each with the time it last changed), gone (when items were removed). */
let meta = { name: '', view: 'pages', theme: 'slate', current: null, games: [] };
let state = blankGame();
let currentId = null, query = '', editing = false, started = false, storageOk = true, saveTimer = 0, undoSnap = null;
let T = { parent: {}, kids: {}, roots: [], byTitle: new Map() };
const G = { nodes: [], byId: new Map(), edges: [], k: 1, tx: 0, ty: 0, alpha: 0, raf: 0, camRaf: 0, glideRaf: 0, glideT: 0,
  sel: null, hover: null, pick: null, drag: null, renaming: null, dirty: true, fitted: false };
const W = { k: 1, tx: 0, ty: 0, fitK: 1, tool: 'select', stamp: 'castle', size: 1, ink: 0, pen: 1,
  sel: null, arm: null, ptr: null, pick: null, space: false, undo: [], redo: [], fitted: false };

function blankGame() { return { notes: {}, deleted: {}, layout: {}, collapsed: {}, order: {}, maps: {}, mapsGone: {}, curMap: null, timelines: {}, timelinesGone: {}, curTimeline: null, log: [] }; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const allNotes = () => Object.values(state.notes);
const titleOf = id => (state.notes[id] && state.notes[id].title) || 'Untitled';
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const last = a => a[a.length - 1];
const later = t => Math.max(Date.now(), (t || 0) + 1);          // now, or just after t when that was set by a computer whose clock is ahead
const clip = (s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
const currentGame = () => meta.games.find(g => g.id === meta.current);
/* The last password is remembered too, for files in the shared folder from people who have not got the new one yet. */
function setPassword(g, password) { if (g.password && g.password !== password) g.before = g.password; g.password = password; }
function fmtDate(t) { return new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
function uid() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}
/* A shared version is named by the device that made it (12 digits) and when (12 more). A device builds each version on its last one,
   so having one of its versions means having all its earlier ones. Names from before 1.3.0 are shorter and stand only for themselves. */
const HIST_MAX = 60;                              // how many shared versions a note lists
const byDevice = r => r.length === 24, madeBy = r => r.slice(0, 12);
const histHas = (list, rev) => list.includes(rev) || (byDevice(rev) && list.some(r => byDevice(r) && madeBy(r) === madeBy(rev) && r >= rev));
function newRev(list) {                           // always later than this device's last one, even if the clock was set back
  const me = meta.device.slice(0, 12), t = Math.max(Date.now(), ...list.filter(r => byDevice(r) && madeBy(r) === me).map(r => parseInt(r.slice(12), 16) + 1));
  return me + t.toString(16).padStart(12, '0');
}
/* Shortens a list. The first to go are versions that a later one from the same device stands for. */
function trimHist(list) {
  let over = list.length - HIST_MAX;
  if (over <= 0) return list;
  const newest = new Map(list.filter(byDevice).sort().map(r => [madeBy(r), r]));
  const out = list.filter(r => !(over > 0 && byDevice(r) && newest.get(madeBy(r)) !== r && r !== last(list) && over--));
  return out.slice(-HIST_MAX);
}
/* Bytes as text and back. toB64 gives '' if they could not be read; fromB64 throws on text that is not base64. */
const toB64 = blob => new Promise(res => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result).replace(/^[^,]*,?/, '')); fr.onerror = () => res('');
  fr.readAsDataURL(blob);
});
function fromB64(s) {
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function H(parts) {
  const s = parts.join('\u0001');
  let h1 = 0x811c9dc5, h2 = 0x1b873593;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = (Math.imul(h2 ^ c, 0x85ebca6b) + (h2 >>> 13)) | 0;
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + s.length.toString(16);
}
/* The parts of a note that count as its content. Two copies with the same hash say the same thing. */
function content(n) {
  return { title: n.title, parent: n.parent || null, tags: n.tags.slice(), links: n.links.slice(), color: n.color == null ? null : n.color, body: n.body };
}
function hashOf(c) {
  return H([c.title, c.parent || '', c.tags.slice().sort().join(','), c.links.slice().sort().join(','), c.color == null ? '' : c.color, c.body]);
}
/* A short code for the whole game. Two copies that show the same code hold the same notes and maps. */
function versionCode() {
  const ids = Object.keys(state.notes).sort(), maps = Object.keys(state.maps).sort(), lines = Object.keys(state.timelines).sort();
  if (!ids.length && !maps.length && !lines.length) return '';
  return H([...ids.map(id => id + ':' + hashOf(state.notes[id])), ...maps.map(id => mapSig(state.maps[id])), ...lines.map(id => lineSig(state.timelines[id]))]).slice(0, 8);
}
const sectionId = name => 'sec-' + H([name.trim().toLowerCase()]);

/* ---------- storage ---------- */
function upgradeNote(n, g) {
  n.title = typeof n.title === 'string' ? n.title : '';
  n.body = typeof n.body === 'string' ? n.body : '';
  n.tags = Array.isArray(n.tags) ? n.tags : [];
  n.links = Array.isArray(n.links) ? n.links : [];
  n.history = Array.isArray(n.history) ? n.history : [];
  if (n.color === undefined) n.color = null;
  if (n.syncedHash === undefined) n.syncedHash = null;
  if (typeof n.category === 'string') {            // a note from before notes could hold notes
    const cat = n.category.trim();
    delete n.category; delete n.conflictOf;
    n.syncedHash = null;
    n.parent = null;
    if (cat) {
      n.parent = sectionId(cat);
      if (!g.notes[n.parent]) g.notes[n.parent] = { id: n.parent, title: cat, parent: null, tags: [], links: [], color: null, body: '', createdAt: 0, updatedAt: 0, editedBy: '', syncedHash: null, history: [] };
      delete g.deleted[n.parent];
    }
  } else if (n.parent === undefined) n.parent = null;
}
function upgradeGame(g) {
  for (const n of Object.values(g.notes)) upgradeNote(n, g);
  for (const [id, t] of Object.entries(g.deleted)) {
    if (typeof t === 'number') g.deleted[id] = { t, h: null, hist: [] };
    else if (!t || typeof t !== 'object') delete g.deleted[id];
    else { if (!Array.isArray(t.hist)) t.hist = []; if (t.h === undefined) t.h = null; }
  }
  g.order = cleanOrder(g.order);
  g.maps = cleanMaps(g.maps);
  g.mapsGone = cleanTimes(g.mapsGone);
  if (!g.maps[g.curMap]) g.curMap = null;
  g.timelines = cleanBoards('timelines', g.timelines);
  g.timelinesGone = cleanTimes(g.timelinesGone);
  if (!g.timelines[g.curTimeline]) g.curTimeline = null;
}
function cleanOrder(raw) {
  const out = {};
  if (raw && typeof raw === 'object') for (const [key, o] of Object.entries(raw))
    if ((key === 'top' || isId(key)) && o && Array.isArray(o.ids) && typeof o.t === 'number' && isFinite(o.t)) out[key] = { ids: [...new Set(o.ids.filter(isId))].slice(0, 5000), t: o.t };
  return out;
}
function readGame(id) {
  let s = null;
  try { s = JSON.parse(storeGet(GAME_KEY + id) || 'null'); } catch (e) { storageOk = false; }
  const g = blankGame();
  if (s && typeof s === 'object') {
    for (const k of ['notes', 'deleted', 'layout', 'collapsed', 'order', 'maps', 'mapsGone', 'timelines', 'timelinesGone']) if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) g[k] = s[k];
    if (Array.isArray(s.log)) g.log = s.log;
    if (typeof s.curMap === 'string') g.curMap = s.curMap;
    if (typeof s.curTimeline === 'string') g.curTimeline = s.curTimeline;
  }
  upgradeGame(g);
  return g;
}
function loadAll() {
  let m = null, old = null;
  try {
    m = JSON.parse(storeGet(META_KEY) || 'null');
    if (!m) old = JSON.parse(storeGet(OLD_KEY) || 'null');
  } catch (e) { storageOk = false; }
  if (m && Array.isArray(m.games)) {
    meta.name = typeof m.name === 'string' ? m.name : '';
    // before world maps existed, the graph was called the map
    meta.view = m.v === 2 ? (['graph', 'map', 'time'].includes(m.view) ? m.view : 'pages') : (m.view === 'map' ? 'graph' : 'pages');
    meta.theme = THEMES.some(t => t[0] === m.theme) ? m.theme : 'slate';
    meta.games = m.games.filter(g => g && isId(g.id)).map(g => ({ id: g.id, title: String(g.title || NO_NAME).slice(0, 80),
      ...(typeof g.password === 'string' && g.password ? { password: g.password.slice(0, 80) } : {}),            // saved for exports, only on this device
      ...(typeof g.before === 'string' ? { before: g.before.slice(0, 80) } : {}),                                // the one it had before that
      ...(typeof g.backed === 'string' ? { backed: g.backed } : {}),                                            // what its last encrypted backup held
      ...(typeof g.sent === 'string' ? { sent: g.sent, sentFor: g.sentFor } : {}) }));                          // what was last put in the shared folder
    meta.shots = m.shots === true;                // screenshots allowed even with an app password
    meta.ai = m.ai === true;                      // AI programs may ask to be let in, which also takes an app password
    meta.aiEdit = m.aiEdit !== false; meta.aiAll = m.aiAll === true;      // what was ticked for the last one: changing things, all games
    if (/^[0-9a-f]{24}$/.test(m.device)) meta.device = m.device;
    meta.current = meta.games.some(g => g.id === m.current) ? m.current : (meta.games[0] ? meta.games[0].id : null);
  }
  meta.v = 2;
  meta.device = meta.device || uid();             // names this copy's own file in a shared folder
  if (meta.games.length) { state = readGame(meta.current); return; }
  const g = { id: uid(), title: NO_NAME };
  meta.games = [g]; meta.current = g.id;
  state = blankGame();
  if (old && old.notes && typeof old.notes === 'object') {     // a copy from before games existed
    meta.name = typeof old.name === 'string' ? old.name : '';
    state.notes = old.notes;
    if (old.deleted && typeof old.deleted === 'object') state.deleted = old.deleted;
    upgradeGame(state);
  }
}
let saves = 0;                                    // goes up with every change, so a backup knows if there is anything new
function save() { saves++; clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); }
function saveNow() {
  clearTimeout(saveTimer);
  if (!started) return;                           // nothing has been read yet, so there is nothing to save, only something to write over
  try {
    storeSet(GAME_KEY + meta.current, JSON.stringify(state));
    storeSet(META_KEY, JSON.stringify(meta));
    if (!LK.key) storageOk = true;                // with a password it is known once it is written
  } catch (e) { storageOk = false; }
  renderWarn();
}
function logEvent(text) { state.log.unshift({ t: Date.now(), text }); if (state.log.length > 40) state.log.length = 40; }

/* ---------- the tree ---------- */
function index() {
  const N = state.notes, ids = Object.keys(N).sort(), parent = {}, kids = {}, roots = [], byTitle = new Map();
  for (const id of ids) { const p = N[id].parent; parent[id] = p && p !== id && N[p] ? p : null; kids[id] = []; }
  for (const id of ids) {            // a merge can leave two notes inside each other; cut the loop at one of them
    let cur = parent[id], steps = 0;
    while (cur && steps++ <= ids.length) { if (cur === id) { parent[id] = null; break; } cur = parent[cur]; }
  }
  const cmp = (a, b) => byName(N[a].title || 'Untitled', N[b].title || 'Untitled') || (a < b ? -1 : 1);
  const arranged = (list, key) => {
    const at = new Map(((state.order[key] || {}).ids || []).map((id, i) => [id, i])), rank = id => at.has(id) ? at.get(id) : at.size;
    list.sort((a, b) => rank(a) - rank(b) || cmp(a, b));
  };
  for (const id of ids) {
    (parent[id] ? kids[parent[id]] : roots).push(id);
    const key = N[id].title.trim().toLowerCase();
    if (key && !byTitle.has(key)) byTitle.set(key, id);
  }
  arranged(roots, 'top');
  for (const id of ids) if (kids[id].length > 1) arranged(kids[id], id);
  T = { parent, kids, roots, byTitle };
}
function pathOf(id) { const out = []; let cur = T.parent[id]; while (cur) { out.unshift(cur); cur = T.parent[cur]; } return out; }
function descendants(id) {
  const out = [], stack = (T.kids[id] || []).slice();
  while (stack.length) { const k = stack.pop(); out.push(k); stack.push(...T.kids[k]); }
  return out;
}
/* A note takes the color set on it, or that of the nearest note it sits inside, or one worked out from the top note's id. */
function colorIndex(id) {
  let cur = id, guard = 0;
  while (guard++ < 2000) {
    const n = state.notes[cur];
    if (n && n.color != null) return n.color;
    if (!T.parent[cur]) break;
    cur = T.parent[cur];
  }
  let h = 0;
  for (let i = 0; i < cur.length; i++) h = (h * 31 + cur.charCodeAt(i)) >>> 0;
  return h % 7;
}
function nextRootColor() {
  const use = [0, 0, 0, 0, 0, 0, 0];
  for (const id of T.roots) { const c = colorIndex(id); if (c < 7) use[c]++; }
  return use.indexOf(Math.min(...use));
}
const findByTitle = t => state.notes[T.byTitle.get(String(t).trim().toLowerCase())];
function wikiTargets(body) {
  const out = new Set();
  if (body.indexOf('[[') < 0) return out;
  for (const m of body.matchAll(/\[\[([^\[\]\n|]+)(?:\|[^\[\]\n]*)?\]\]/g)) { const id = T.byTitle.get(m[1].trim().toLowerCase()); if (id) out.add(id); }
  return out;
}
/* Every note this one points at: [[links]] in its text plus its linked notes. */
function outLinks(n) {
  const s = wikiTargets(n.body);
  for (const l of n.links) if (state.notes[l]) s.add(l);
  s.delete(n.id);
  return s;
}

/* ---------- markup ----------
   A note's text is kept as plain text with light markup, so it merges line by line and still reads well raw.
   In a line:  **bold**  *italic*  ++underline++  ~~struck~~  ==highlight==  {red|colored}  `code`
               [[Note]] or [[Note|shown text]] links a note, [shown text](https://…) a web page, ![name](pic:id) is a picture.
   Lines:      # ## ### #### headings, - or 1. lists (indent to nest), - [ ] and - [x] checklists, > quotes, --- a rule, ``` code.
   A backslash before punctuation keeps it as it is. md turns markup into HTML; toMarkup turns the editor's HTML back. */
const TEXT_COLORS = PALETTE_NAMES.map(s => s.toLowerCase());
const HIGHLIGHT = 'rgba(255, 200, 87, 0.3)';
const PIC_RE = /^pic:([a-z0-9-]{8,64})$/i;
const picsIn = body => [...body.matchAll(/!\[[^\]\n]*\]\(pic:([a-z0-9-]{8,64})\)/gi)].map(m => m[1]);
const PUNCT = /[!-\/:-@\[-`{-~]/;
function inline(src) {
  // the line as characters, with the ones a backslash kept plain marked as such
  const ch = [], plain = [], at = [];
  for (let i = 0; i < src.length; i++) {
    at.push(i);
    if (src[i] === '\\' && PUNCT.test(src[i + 1] || '')) { ch.push(src[++i]); plain.push(true); }
    else { ch.push(src[i]); plain.push(false); }
  }
  const n = ch.length;
  const is = (i, c) => i >= 0 && i < n && !plain[i] && ch[i] === c;
  const blank = i => i < 0 || i >= n || /\s/.test(ch[i]);
  const run = (i, c, to) => { let j = i; while (j < to && is(j, c)) j++; return j - i; };
  const find = (c, from, to) => { for (let j = from; j < to; j++) if (is(j, c)) return j; return -1; };
  const word = (a, b) => ch.slice(a, b).join('');
  // A two-character mark (**, ==, ~~, ++) closes on a run of two or more, taking its last two; a lone * closes on a run that is not two.
  const closeTwo = (c, from, to) => {
    for (let j = from; j < to; j++) {
      if (!is(j, c)) continue;
      const k = run(j, c, to);
      if (k >= 2 && j > from && !blank(j - 1)) return j + k - 2;
      j += k - 1;
    }
    return -1;
  };
  const closeOne = (from, to) => {
    for (let j = from; j < to; j++) {
      if (!is(j, '*')) continue;
      const k = run(j, '*', to);
      if (k !== 2 && j > from && !blank(j - 1)) return j;
      j += k - 1;
    }
    return -1;
  };
  const TAG = { '*': 'strong', '=': 'mark', '~': 's', '+': 'u' };
  function parse(a, b) {
    let out = '', i = a, t = a;
    while (i < b) {
      const c = plain[i] ? '' : ch[i];
      let html = null, next = i;
      if (c === '`') {
        const j = find('`', i + 1, b);
        if (j > i + 1) { html = '<code>' + esc(src.slice(at[i] + 1, at[j])) + '</code>'; next = j + 1; }
      } else if (c === '!' && is(i + 1, '[')) {
        const j = find(']', i + 2, b), k = j > 0 && is(j + 1, '(') ? find(')', j + 2, b) : -1, pic = k > 0 ? PIC_RE.exec(word(j + 2, k)) : null;
        if (pic) { html = '<img class="pic" data-pic="' + pic[1] + '" alt="' + esc(word(i + 2, j)) + '">'; next = k + 1; }
      } else if (c === '[' && is(i + 1, '[')) {
        let j = i + 2;
        while (j < b && !is(j, '[') && !is(j, ']')) j++;
        const inside = word(i + 2, j), bar = inside.indexOf('|');
        const target = (bar < 0 ? inside : inside.slice(0, bar)).trim(), label = bar < 0 ? '' : inside.slice(bar + 1).trim();
        if (is(j, ']') && is(j + 1, ']') && target) {
          html = '<a class="wiki' + (findByTitle(target) ? '' : ' missing') + '" data-wiki="' + esc(target) + '" tabindex="0" role="link">' + esc(label || target) + '</a>';
          next = j + 2;
        }
      } else if (c === '[') {
        const j = find(']', i + 1, b), k = j > 0 && is(j + 1, '(') ? find(')', j + 2, b) : -1;
        const url = k > 0 ? word(j + 2, k) : '';
        if (k > 0 && /^(https?:\/\/|mailto:)\S+$/i.test(url)) {
          html = '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + parse(i + 1, j) + '</a>'; next = k + 1;
        }
      } else if (c === '*') {
        if (is(i + 1, '*') && !blank(i + 2)) {
          const j = closeTwo('*', i + 2, b);
          if (j > 0) { html = '<strong>' + parse(i + 2, j) + '</strong>'; next = j + 2; }
        }
        if (!html && !blank(i + 1)) {
          const j = closeOne(i + 1, b);
          if (j > 0) { html = '<em>' + parse(i + 1, j) + '</em>'; next = j + 1; }
        }
      } else if ((c === '=' || c === '~' || c === '+') && is(i + 1, c) && !blank(i + 2)) {
        const j = closeTwo(c, i + 2, b);
        if (j > 0) { html = `<${TAG[c]}>` + parse(i + 2, j) + `</${TAG[c]}>`; next = j + 2; }
      } else if (c === '{') {
        let j = i + 1;
        while (j < b && !plain[j] && /[a-z]/.test(ch[j])) j++;
        const color = TEXT_COLORS.indexOf(word(i + 1, j));
        if (color >= 0 && is(j, '|')) {
          let depth = 0, k = j + 1;
          for (; k < b; k++) {
            if (is(k, '{')) depth++;
            else if (is(k, '}')) { if (!depth) break; depth--; }
          }
          if (k < b) { html = `<span style="color:${PALETTE[color]}">` + parse(j + 1, k) + '</span>'; next = k + 1; }
        }
      }
      if (html === null) { i++; continue; }
      out += esc(word(t, i)) + html;
      i = t = next;
    }
    return out + esc(word(t, b));
  }
  return parse(0, n).replace(/<mark>/g, `<span style="background-color:${HIGHLIGHT}">`).replace(/<\/mark>/g, '</span>');
}
const RE_H = /^(#{1,4})\s+(.*)$/, RE_HR = /^(-{3,}|\*{3,})\s*$/, RE_Q = /^>\s?/, RE_F = /^```/;
const RE_LI = /^(\s*)([-*+]|(\d{1,9})[.)])\s+(?:\[([ xX])\](?:\s+|$))?(.*)$/;
/* Turns markup into HTML. base is where these lines start in the note, so a checklist box knows which line it is. */
function md(src, base = 0) {
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n'), out = [];
  const blockStart = l => RE_F.test(l) || RE_H.test(l) || RE_HR.test(l) || RE_Q.test(l) || RE_LI.test(l);
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (RE_F.test(l)) {
      const buf = []; i++;
      while (i < lines.length && !RE_F.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>');
    } else if (!l.trim()) {
      i++;
    } else if ((m = RE_H.exec(l))) {
      const lv = m[1].length + 1;
      out.push('<h' + lv + '>' + inline(m[2]) + '</h' + lv + '>'); i++;
    } else if (RE_HR.test(l)) {
      out.push('<hr>'); i++;
    } else if (RE_Q.test(l)) {
      const buf = [], from = i;
      while (i < lines.length && RE_Q.test(lines[i])) buf.push(lines[i++].replace(RE_Q, ''));
      out.push('<blockquote>' + md(buf.join('\n'), base + from) + '</blockquote>');
    } else if (RE_LI.test(l)) {
      const items = [];
      for (; i < lines.length && (m = RE_LI.exec(lines[i])); i++)
        items.push({ ind: m[1].replace(/\t/g, '    ').length, ol: !!m[3], num: +m[3] || 1, task: m[4], text: m[5], line: base + i });
      out.push(listHtml(items));
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !(buf.length && blockStart(lines[i]))) buf.push(inline(lines[i++]));
      out.push('<p>' + buf.join('<br>') + '</p>');
    }
  }
  return out.join('');
}
/* Lines of a list, nested by how far each is indented. */
function listHtml(items) {
  let i = 0;
  const level = L => {
    let out = '';
    while (i < items.length && items[i].ind >= L) {
      const tag = items[i].ol ? 'ol' : 'ul', start = items[i].num;
      out += '<' + tag + (tag === 'ol' && start !== 1 ? ` start="${start}"` : '') + '>';
      while (i < items.length && items[i].ind >= L && (items[i].ol ? 'ol' : 'ul') === tag) {
        const it = items[i++];
        let inner = inline(it.text);
        if (i < items.length && items[i].ind > it.ind) inner += level(items[i].ind);
        out += (it.task ? `<li class="task${it.task === ' ' ? '' : ' done'}" data-line="${it.line}">` : '<li>') + inner + '</li>';
      }
      out += '</' + tag + '>';
    }
    return out;
  };
  return level(0);
}

/* From the editor's HTML back to markup. Reads what the browser's editing makes (b, i, font, styled spans, lists nested
   directly in lists) and what is pasted in from other pages, and keeps only what the markup can hold. */
let colorProbe = null;
function cssColor(c) {
  if (!c) return '';
  colorProbe = colorProbe || document.createElement('i');
  colorProbe.style.color = '';
  colorProbe.style.color = c;
  return colorProbe.style.color;
}
let colorKeys = null;
const colorName = c => {
  colorKeys = colorKeys || PALETTE.map(cssColor);
  const i = colorKeys.indexOf(cssColor(c));
  return i < 0 ? '' : TEXT_COLORS[i];
};
const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|HR|TABLE|THEAD|TBODY|TR|SECTION|ARTICLE|HEADER|FOOTER|ASIDE|NAV|FIGURE|DL|DT|DD)$/;
const SKIP = /^(SCRIPT|STYLE|TEMPLATE|IMG|SVG|VIDEO|AUDIO|IFRAME|OBJECT|BUTTON|INPUT|SELECT|TEXTAREA|META|LINK|TITLE)$/;
const MARK_ORDER = ['c', 'b', 'i', 'u', 's', 'h'], MARK = { b: '**', i: '*', u: '++', s: '~~', h: '==' };
function marksOf(el, m) {
  const t = el.tagName, st = el.style, w = st.fontWeight, deco = (st.textDecorationLine || st.textDecoration || '');
  const o = Object.assign({}, m);
  if (t === 'B' || t === 'STRONG') o.b = true;
  if (w) o.b = w === 'bold' || w === 'bolder' || +w >= 600;
  if (t === 'I' || t === 'EM') o.i = true;
  if (st.fontStyle) o.i = st.fontStyle === 'italic' || st.fontStyle === 'oblique';
  if (t === 'U' || t === 'INS' || /underline/.test(deco)) o.u = true;
  if (t === 'S' || t === 'STRIKE' || t === 'DEL' || /line-through/.test(deco)) o.s = true;
  const bg = st.backgroundColor;
  if (t === 'MARK') o.h = true;
  else if (bg) o.h = cssColor(bg) === cssColor(HIGHLIGHT);
  const fg = t === 'FONT' ? el.getAttribute('color') : st.color;
  if (fg) o.c = colorName(fg);
  return o;
}
/* An element's text as runs of text that share the same marks. Links and code are kept whole. */
function runsOf(node, m, out, inItem) {
  for (const k of node.childNodes) {
    if (k.nodeType === 3) { out.push({ t: k.data.replace(/ /g, ' ').replace(/[\r\n]+/g, ' '), m }); continue; }
    if (k.nodeType !== 1) continue;
    const t = k.tagName;
    if (t === 'IMG' && ID_RE.test(k.dataset.pic || '')) { out.push({ raw: '![' + (k.alt || '').replace(/[\[\]()\\\n]/g, ' ').trim() + '](pic:' + k.dataset.pic + ')', m }); continue; }
    if (SKIP.test(t)) continue;
    if (t === 'BR') { out.push({ br: true }); continue; }
    if (inItem && (t === 'UL' || t === 'OL')) continue;
    if (t === 'CODE' && !/`/.test(k.textContent)) { out.push({ raw: '`' + k.textContent.replace(/\n/g, ' ') + '`', m }); continue; }
    if (t === 'A' && k.dataset.wiki) {
      const target = k.dataset.wiki.replace(/[\[\]|\n]/g, ' ').trim(), label = k.textContent.replace(/[\[\]|\n]/g, ' ').trim();
      if (target) { out.push({ raw: '[[' + target + (label && label !== target ? '|' + label : '') + ']]', m }); continue; }
    }
    const href = t === 'A' ? k.getAttribute('href') || '' : '';
    if (/^(https?:\/\/|mailto:)\S+$/i.test(href) && !/[()]/.test(href)) {
      const label = oneLine(emit(runsOf(k, {}, [])));
      out.push({ raw: '[' + (label.replace(/]/g, '\\]') || esc(href)) + '](' + href + ')', m });
      continue;
    }
    if (BLOCK.test(t)) { out.push({ br: true }); runsOf(k, marksOf(k, m), out, inItem); out.push({ br: true }); continue; }
    runsOf(k, marksOf(k, m), out, inItem);
  }
  return out;
}
const escText = (s, inColor) => s
  .replace(/\\(?=[!-\/:-@\[-`{-~]|$)/g, '\\\\')
  .replace(/[*`]/g, '\\$&')
  .replace(/([=~+])(?=\1)/g, '\\$1')
  .replace(/\{(?=([a-z]+)\|)/g, (m, w) => TEXT_COLORS.includes(w) ? '\\{' : m)
  .replace(/\}/g, m => inColor ? '\\}' : m);
/* Writes runs out with as few marks as it takes. A mark opens right before text and closes right after it, never
   against a space, so it reads back the same. */
function emit(runs) {
  let out = '', ws = '';
  const stack = [];
  const close = keep => { while (stack.length > keep) { const k = stack.pop(); out += k[0] === 'c' ? '}' : MARK[k]; } };
  for (const r of runs) {
    if (r.br) { close(0); out += '\n'; ws = ''; continue; }
    const pieces = r.raw != null ? [r.raw] : r.t.split(/(\s+)/);
    for (const p of pieces) {
      if (!p) continue;
      if (r.raw == null && /^\s+$/.test(p)) { ws += p; continue; }
      const want = MARK_ORDER.filter(k => r.m[k]).map(k => k === 'c' ? 'c' + r.m.c : k);
      let keep = 0;
      while (keep < stack.length && stack[keep] === want[keep]) keep++;
      close(keep);
      out += ws; ws = '';
      for (const k of want.slice(stack.length)) { out += k[0] === 'c' ? '{' + k.slice(1) + '|' : MARK[k]; stack.push(k); }
      out += r.raw != null ? p : escText(p, stack.some(k => k[0] === 'c'));
    }
  }
  close(0);
  return out + ws;
}
const oneLine = s => s.replace(/\s*\n\s*/g, ' ').trim();
/* A line of a paragraph that would read as something else (a heading, a list, a quote) gets a backslash. */
const guardLine = l => l
  .replace(/^#{1,4}(?=\s)/, '\\$&')
  .replace(/^(\s*)([-+](?=\s))/, '$1\\$2')
  .replace(/^(\s*\d{1,9})([.)](?=\s))/, '$1\\$2')
  .replace(/^>/, '\\>')
  .replace(/^-{3,}\s*$/, '\\$&');
function paraMd(nodes) {
  const runs = [];
  for (const k of nodes) runsOf({ childNodes: [k] }, {}, runs);
  return emit(runs).split('\n').map(l => guardLine(l.replace(/\s+$/, ''))).join('\n').replace(/^\n+|\n+$/g, '').replace(/\n{3,}/g, '\n\n');
}
function preText(node) {
  let s = '';
  for (const k of node.childNodes) {
    if (k.nodeType === 3) s += k.data;
    else if (k.nodeType === 1 && k.tagName === 'BR') s += '\n';
    else if (k.nodeType === 1) s += preText(k) + (BLOCK.test(k.tagName) ? '\n' : '');
  }
  return s;
}
function listMd(el, indent, out) {
  const ol = el.tagName === 'OL';
  let num = ol ? (parseInt(el.getAttribute('start'), 10) || 1) : 0, sub = indent + '  ';
  for (const c of el.children) {
    if (c.tagName === 'UL' || c.tagName === 'OL') { listMd(c, sub, out); continue; }
    const marker = ol ? (num++) + '.' : '-', task = c.classList.contains('task') ? (c.classList.contains('done') ? '[x] ' : '[ ] ') : '';
    let text = oneLine(emit(runsOf(c, {}, [], true)));
    if (!task && /^\[[ xX]\](\s|$)/.test(text)) text = '\\' + text;
    out.push((indent + marker + ' ' + task + text).replace(/\s+$/, ' '));
    sub = indent + ' '.repeat(marker.length + 1);
    for (const k of c.children) if (k.tagName === 'UL' || k.tagName === 'OL') listMd(k, sub, out);
  }
  return out;
}
function blocksMd(el) {
  const out = [];
  let loose = [];
  const flush = () => { if (loose.length) { const p = paraMd(loose); if (p) out.push(p); loose = []; } };
  for (const c of el.childNodes) {
    if (c.nodeType !== 1 || !BLOCK.test(c.tagName)) {
      // an inline wrapper around whole blocks, as pages often paste (a b around everything), is read for its blocks
      if (c.nodeType === 1 && !SKIP.test(c.tagName) && [...c.querySelectorAll('*')].some(k => BLOCK.test(k.tagName))) { flush(); out.push(...blocksMd(c)); }
      else loose.push(c);
      continue;
    }
    flush();
    const t = c.tagName;
    if (/^H[1-6]$/.test(t)) {
      const s = oneLine(emit(runsOf(c, {}, [])));
      if (s) out.push('#'.repeat(Math.min(4, Math.max(1, +t[1] - 1))) + ' ' + s);
    } else if (t === 'HR') out.push('---');
    else if (t === 'PRE') {
      const s = preText(c).replace(/\n+$/, '');
      if (s.trim()) out.push('```\n' + s.replace(/^```/gm, ' ```') + '\n```');
    } else if (t === 'BLOCKQUOTE') {
      const s = blocksMd(c).join('\n\n');
      if (s) out.push(s.split('\n').map(l => l ? '> ' + l : '>').join('\n'));
    } else if (t === 'UL' || t === 'OL') out.push(listMd(c, '', []).join('\n'));
    else if ([...c.children].some(k => BLOCK.test(k.tagName))) out.push(...blocksMd(c));
    else { const p = paraMd([...c.childNodes]); if (p) out.push(p); }
  }
  flush();
  return out.filter(Boolean);
}
const toMarkup = el => blocksMd(el).join('\n\n').replace(/^\n+|\s+$/g, '');

/* ---------- changing notes ---------- */
/* Who a change is by: you, or an AI you let in. */
const writer = () => AI.as ? [meta.name, AI.as].filter(Boolean).join(' · ').slice(0, 60) : meta.name;
/* Every change to a note's content goes through here, so the last shared version is kept for merging. */
function edit(n, change) {
  keepVersion(n);
  if (n.syncedHash && !n.base && hashOf(n) === n.syncedHash) n.base = content(n);
  change(n);
  n.updatedAt = Date.now(); n.editedBy = writer();
  if (n.base && hashOf(n) === n.syncedHash) delete n.base;
  forgetMerge();
}
/* A merge can be undone until something else changes. */
function forgetMerge() { if (undoSnap) { undoSnap = null; hideToast(); } }
/* Call after any change to notes: saves, rebuilds the tree, redraws the list and whichever view is showing. */
function changed() {
  save(); index(); renderSide();
  if (meta.view === 'graph') syncGraph(); else G.dirty = true;
  if (meta.view === 'map') drawMarks();
  if (meta.view === 'time') drawLine();
}
function createNote(props) {
  const now = Date.now();
  const n = Object.assign({ id: uid(), title: '', parent: null, tags: [], links: [], color: null, body: '',
    createdAt: now, updatedAt: now, editedBy: writer(), syncedHash: null, history: [] }, props);
  if (!n.parent && n.color == null) n.color = nextRootColor();
  state.notes[n.id] = n;
  if (n.parent) delete state.collapsed[n.parent];
  forgetMerge();
  return n;
}
/* Where "New note" puts things: inside the note you are on, or at the top when you are on the front page.
   A note that is still blank is not somewhere to put things, so its own place is used instead. */
function newNoteTarget() {
  const cur = activeId();
  if (!cur || !state.notes[cur]) return null;
  return isBlank(cur) ? T.parent[cur] || null : cur;
}
/* A note left completely blank is dropped when you move on, so stray clicks do not pile up as "Untitled". */
function isBlank(id) {
  const n = state.notes[id];
  return !!n && !n.title.trim() && !n.body.trim() && !n.tags.length && !n.links.length && !n.history.length &&
    !(T.kids[id] && T.kids[id].length) && !noteMarks(id).length;
}
function dropIfEmpty(id) {
  if (!isBlank(id)) return false;
  delete state.notes[id]; delete state.layout[id];
  if (G.sel === id) G.sel = null;
  return true;
}
function canMove(id, to) { return !!state.notes[id] && id !== to && (!to || (!!state.notes[to] && !descendants(id).includes(to))); }
function moveNote(id, to) {
  to = to || null;
  if (!canMove(id, to) || (T.parent[id] || null) === to) return false;
  edit(state.notes[id], n => { n.parent = to; });
  if (to) delete state.collapsed[to];
  changed();
  if (meta.view === 'pages') renderNote();
  return true;
}
/* Puts a note inside another (or at the top), right before one of the notes there, or after them all. */
function arrange(id, to, before) {
  to = to || null;
  if (!canMove(id, to) || id === before) return false;
  const ids = (to ? T.kids[to] : T.roots).filter(x => x !== id), i = before ? ids.indexOf(before) : -1;
  ids.splice(i < 0 ? ids.length : i, 0, id);
  if ((T.parent[id] || null) !== to) edit(state.notes[id], n => { n.parent = to; });
  if (to) delete state.collapsed[to];
  const was = state.order[to || 'top'];
  state.order[to || 'top'] = { ids, t: later(was && was.t) };
  forgetMerge(); changed();
  if (meta.view === 'pages') renderNote();
  return true;
}
/* Back to A to Z everywhere. The empty orders stay, so the change reaches other copies. */
function sortAll() {
  const was = state.order;
  state.order = Object.fromEntries(Object.entries(was).map(([k, o]) => [k, { ids: [], t: later(o.t) }]));
  forgetMerge(); changed(); if (meta.view === 'pages') renderNote();
  toast('Sorted A to Z', () => { for (const [k, o] of Object.entries(was)) o.t = later(state.order[k] && state.order[k].t); state.order = was; changed(); if (meta.view === 'pages') renderNote(); }, 15000);
}
/* Removes a note and leaves a tombstone saying which shared version was deleted. A note nobody else has needs none. */
function removeNote(id, tomb) {
  const n = state.notes[id];
  if (!n) return;
  if (tomb) state.deleted[id] = tomb;
  else if (n.history.length) state.deleted[id] = { t: Date.now(), h: hashOf(n), hist: n.history.slice() };
  delete state.notes[id]; delete state.layout[id]; delete state.collapsed[id];
}
async function deleteNote(id) {
  const n = state.notes[id];
  if (!n) return false;
  const sub = descendants(id), name = n.title || 'Untitled';
  const ok = await ask({ title: `Delete “${name}”?`, text: sub.length ? `The ${plural(sub.length, 'note')} inside it ${sub.length === 1 ? 'goes' : 'go'} too.` : '', ok: 'Delete', danger: true });
  if (!ok || !state.notes[id]) return false;
  const parent = T.parent[id], was = { currentId, sel: G.sel };
  const gone = [id, ...sub].map(d => ({ n: state.notes[d], at: state.layout[d], fold: state.collapsed[d], tomb: state.deleted[d] }));
  for (const d of [id, ...sub]) removeNote(d);
  forgetMerge();
  const fallback = parent && state.notes[parent] ? parent : null;
  if (currentId && !state.notes[currentId]) { currentId = fallback; editing = false; }
  if (G.sel && !state.notes[G.sel]) G.sel = fallback;
  if (W.arm && !state.notes[W.arm]) W.arm = null;
  changed(); fillEditor(); renderNote();
  toast(`Deleted “${clip(name, 40)}”` + (sub.length ? ` and ${plural(sub.length, 'note')} inside` : ''), () => {
    for (const { n: x, at, fold, tomb } of gone) {
      state.notes[x.id] = x;
      if (at) state.layout[x.id] = at;
      if (fold) state.collapsed[x.id] = fold;
      if (state.deleted[x.id]) x.undeleted = Date.now();        // in case the deletion reached someone already
      if (tomb) state.deleted[x.id] = tomb; else delete state.deleted[x.id];
    }
    if (meta.view === 'pages' && was.currentId && state.notes[was.currentId]) { currentId = was.currentId; editing = false; }
    if (was.sel && state.notes[was.sel]) G.sel = was.sel;
    changed(); fillEditor(); renderNote();
  }, 15000);
  return true;
}
/* A link drawn in the graph. It joins two notes and has no direction, so nothing is added when they are linked already. */
function addLink(a, b) {
  const n = state.notes[a], o = state.notes[b];
  if (!n || !o || n === o || outLinks(n).has(b) || outLinks(o).has(a)) return;
  edit(n, () => n.links.push(b));
  changed();
  if (meta.view === 'pages') renderNote();
}
function removeLink(a, b) {
  const cut = [[a, b], [b, a]].filter(([x, y]) => state.notes[x] && state.notes[x].links.includes(y));
  if (!cut.length) return;
  for (const [x, y] of cut) { const n = state.notes[x]; edit(n, () => { n.links = n.links.filter(l => l !== y); }); }
  changed();
  if (meta.view === 'pages') renderNote();
}
/* After a note is renamed, [[links]] to its old title in other notes follow it. */
function renameLinks(oldT, newT) {
  oldT = (oldT || '').trim(); newT = (newT || '').trim();
  if (!oldT || !newT || oldT.toLowerCase() === newT.toLowerCase() || /[\[\]|\n]/.test(newT)) return false;
  if (allNotes().some(o => o.title.trim().toLowerCase() === oldT.toLowerCase())) return false;
  const re = new RegExp('\\[\\[\\s*' + oldT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*(\\|[^\\[\\]\\n]*)?\\]\\]', 'gi');
  let any = false;
  for (const o of allNotes()) {
    const b = o.body.replace(re, (m, label) => '[[' + newT + (label || '') + ']]');
    if (b !== o.body) { edit(o, () => { o.body = b; }); any = true; }
  }
  return any;
}
