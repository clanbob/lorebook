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
  move: '<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>'
};
const icon = (name, size) => `<svg class="ic" viewBox="0 0 24 24" width="${size || 16}" height="${size || 16}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

/* What is kept:
   meta  - your name, the colors you chose, the list of games, which one is open
   state - the open game: notes, tombstones of deleted notes, graph positions, folded tree rows,
           maps (and tombstones of deleted maps), the log of exports and merges
   There is only one kind of thing in the list: a note. A note with no parent sits at the top.
   A note: id, title, parent (the note it sits inside), tags, links (see also), color, body,
           history (the versions of it that have been shared, newest last),
           syncedHash (its content when last shared), base (that content, kept while you have unshared edits).
   A map:  id, name, img (the picture it is drawn on, kept apart in the browser's database), w and h,
           items (stamps, note pins and pen strokes, each with the time it last changed), gone (when items were removed). */
let meta = { name: '', view: 'pages', theme: 'slate', current: null, games: [] };
let state = blankGame();
let currentId = null, query = '', editing = false, storageOk = true, saveTimer = 0, undoSnap = null;
let T = { parent: {}, kids: {}, roots: [], byTitle: new Map() };
const G = { nodes: [], byId: new Map(), edges: [], k: 1, tx: 0, ty: 0, alpha: 0, raf: 0, camRaf: 0, glideRaf: 0, glideT: 0,
  sel: null, hover: null, pick: null, drag: null, renaming: null, dirty: true, fitted: false };
const W = { k: 1, tx: 0, ty: 0, fitK: 1, tool: 'select', stamp: 'castle', size: 1, ink: 0, pen: 1,
  sel: null, arm: null, ptr: null, pick: null, space: false, undo: [], redo: [], fitted: false };

function blankGame() { return { notes: {}, deleted: {}, layout: {}, collapsed: {}, maps: {}, mapsGone: {}, curMap: null, log: [] }; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const allNotes = () => Object.values(state.notes);
const titleOf = id => (state.notes[id] && state.notes[id].title) || 'Untitled';
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const last = a => a[a.length - 1];
const clip = (s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
const currentGame = () => meta.games.find(g => g.id === meta.current);
function fmtDate(t) { return new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
function uid() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}
const newRev = () => uid().slice(0, 12);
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
  const ids = Object.keys(state.notes).sort(), maps = Object.keys(state.maps).sort();
  if (!ids.length && !maps.length) return '';
  return H([...ids.map(id => id + ':' + hashOf(state.notes[id])), ...maps.map(id => mapSig(state.maps[id]))]).slice(0, 8);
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
  g.maps = cleanMaps(g.maps);
  g.mapsGone = cleanTimes(g.mapsGone);
  if (!g.maps[g.curMap]) g.curMap = null;
}
function readGame(id) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(GAME_KEY + id) || 'null'); } catch (e) { storageOk = false; }
  const g = blankGame();
  if (s && typeof s === 'object') {
    for (const k of ['notes', 'deleted', 'layout', 'collapsed', 'maps', 'mapsGone']) if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) g[k] = s[k];
    if (Array.isArray(s.log)) g.log = s.log;
    if (typeof s.curMap === 'string') g.curMap = s.curMap;
  }
  upgradeGame(g);
  return g;
}
function loadAll() {
  let m = null, old = null;
  try {
    m = JSON.parse(localStorage.getItem(META_KEY) || 'null');
    if (!m) old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
  } catch (e) { storageOk = false; }
  if (m && Array.isArray(m.games)) {
    meta.name = typeof m.name === 'string' ? m.name : '';
    // before world maps existed, the graph was called the map
    meta.view = m.v === 2 ? (['graph', 'map'].includes(m.view) ? m.view : 'pages') : (m.view === 'map' ? 'graph' : 'pages');
    meta.theme = THEMES.some(t => t[0] === m.theme) ? m.theme : 'slate';
    meta.games = m.games.filter(g => g && isId(g.id)).map(g => ({ id: g.id, title: String(g.title || NO_NAME).slice(0, 80) }));
    meta.current = meta.games.some(g => g.id === m.current) ? m.current : (meta.games[0] ? meta.games[0].id : null);
  }
  meta.v = 2;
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
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); }
function saveNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(GAME_KEY + meta.current, JSON.stringify(state));
    localStorage.setItem(META_KEY, JSON.stringify(meta));
    storageOk = true;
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
  for (const id of ids) {
    (parent[id] ? kids[parent[id]] : roots).push(id);
    const key = N[id].title.trim().toLowerCase();
    if (key && !byTitle.has(key)) byTitle.set(key, id);
  }
  roots.sort(cmp);
  for (const id of ids) if (kids[id].length > 1) kids[id].sort(cmp);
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

/* ---------- markdown ---------- */
function inline(s) {
  s = esc(s);
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
  s = s.replace(/\[\[([^\[\]\n|]+)(?:\|([^\[\]\n]+))?\]\]/g, (m, t, label) => {
    const raw = t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    return '<a class="wiki' + (findByTitle(raw) ? '' : ' missing') + '" data-wiki="' + t.trim() + '" tabindex="0" role="link">' + (label || t).trim() + '</a>';
  });
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (m, text, url) =>
    /^(https?:\/\/|mailto:)/i.test(url) ? '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + text + '</a>' : m);
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => '<code>' + codes[+i] + '</code>');
}
const RE_UL = /^\s*[-*+]\s+/, RE_OL = /^\s*\d+[.)]\s+/, RE_H = /^(#{1,4})\s+(.*)$/, RE_HR = /^(-{3,}|\*{3,})\s*$/, RE_Q = /^>\s?/, RE_F = /^```/;
function md(src) {
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n'), out = [];
  const blockStart = l => RE_F.test(l) || RE_H.test(l) || RE_HR.test(l) || RE_Q.test(l) || RE_UL.test(l) || RE_OL.test(l);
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
      const buf = [];
      while (i < lines.length && RE_Q.test(lines[i])) buf.push(lines[i++].replace(RE_Q, ''));
      out.push('<blockquote>' + md(buf.join('\n')) + '</blockquote>');
    } else if (RE_UL.test(l) || RE_OL.test(l)) {
      const re = RE_UL.test(l) ? RE_UL : RE_OL, tag = re === RE_UL ? 'ul' : 'ol', items = [];
      while (i < lines.length && re.test(lines[i])) items.push('<li>' + inline(lines[i++].replace(re, '')) + '</li>');
      out.push('<' + tag + '>' + items.join('') + '</' + tag + '>');
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !(buf.length && blockStart(lines[i]))) buf.push(inline(lines[i++]));
      out.push('<p>' + buf.join('<br>') + '</p>');
    }
  }
  return out.join('\n');
}

/* ---------- changing notes ---------- */
/* Every change to a note's content goes through here, so the last shared version is kept for merging. */
function edit(n, change) {
  if (n.syncedHash && !n.base && hashOf(n) === n.syncedHash) n.base = content(n);
  change(n);
  n.updatedAt = Date.now(); n.editedBy = meta.name;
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
}
function createNote(props) {
  const now = Date.now();
  const n = Object.assign({ id: uid(), title: '', parent: null, tags: [], links: [], color: null, body: '',
    createdAt: now, updatedAt: now, editedBy: meta.name, syncedHash: null, history: [] }, props);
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
/* Removes a note and leaves a tombstone saying which shared version was deleted. A note nobody else has needs none. */
function removeNote(id, tomb) {
  const n = state.notes[id];
  if (!n) return;
  if (tomb) state.deleted[id] = tomb;
  else if (n.history.length) state.deleted[id] = { t: Date.now(), h: hashOf(n), hist: n.history.slice(-60) };
  delete state.notes[id]; delete state.layout[id]; delete state.collapsed[id];
}
async function deleteNote(id) {
  const n = state.notes[id];
  if (!n) return false;
  const sub = descendants(id), name = n.title || 'Untitled';
  const ok = await ask({ title: `Delete “${name}”?`, text: sub.length ? `The ${plural(sub.length, 'note')} inside it ${sub.length === 1 ? 'goes' : 'go'} too.` : '', ok: 'Delete', danger: true });
  if (!ok || !state.notes[id]) return false;
  const parent = T.parent[id];
  for (const d of [id, ...sub]) removeNote(d);
  forgetMerge();
  const fallback = parent && state.notes[parent] ? parent : null;
  if (currentId && !state.notes[currentId]) { currentId = fallback; editing = false; }
  if (G.sel && !state.notes[G.sel]) G.sel = fallback;
  if (W.arm && !state.notes[W.arm]) W.arm = null;
  changed(); fillEditor(); renderNote();
  return true;
}
function addLink(a, b) {
  const n = state.notes[a];
  if (!n || a === b || !state.notes[b] || n.links.includes(b)) return;
  edit(n, () => n.links.push(b));
  changed();
  if (meta.view === 'pages') renderNote();
}
function removeLink(a, b) {
  const n = state.notes[a];
  if (!n || !n.links.includes(b)) return;
  edit(n, () => { n.links = n.links.filter(l => l !== b); });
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
