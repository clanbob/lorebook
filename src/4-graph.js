
/* ---------- the graph ---------- */
/* The game sits in the middle and every note branches out from it. A solid line joins a note to the one
   it sits inside; a dotted line is a link. Positions come from a small physics run (notes push apart,
   lines pull together) and are then remembered. A note you drag stays where you put it. */
const SIM = { charge: 340, far2: 700 * 700, collide: 0.35, grav: 0.014, damp: 0.6 };
const HUB = '#hub';          // the node that stands for the game itself
const SANS = 'system-ui, "Segoe UI", sans-serif';
const LOOK = [                // notes get a little smaller the deeper they sit
  { cls: 'd0', font: '600 14px ' + SANS, h: 34, pad: 16 },
  { cls: 'd1', font: '13px ' + SANS, h: 30, pad: 13 },
  { cls: 'd2', font: '12px ' + SANS, h: 26, pad: 11 }
];
const HUB_LOOK = { cls: 'hub', font: '700 16px ' + SANS, h: 42, pad: 20 };
const textWidth = (() => {
  const ctx = document.createElement('canvas').getContext('2d'), cache = new Map();
  return (text, font) => {
    const key = font + '\n' + text;
    let w = cache.get(key);
    if (w === undefined) { ctx.font = font; w = ctx.measureText(text).width; if (cache.size > 5000) cache.clear(); cache.set(key, w); }
    return w;
  };
})();
function shape(g, title, look) {
  g.label = title.length > 30 ? title.slice(0, 29).trimEnd() + '…' : title;
  g.cls = look.cls; g.h = look.h;
  g.w = Math.max(look.h + 12, Math.ceil(textWidth(g.label, look.font)) + look.pad * 2);
  g.hw = g.w / 2 + 9; g.hh = g.h / 2 + 8;          // half the room it needs, with a gap around it
}
const linkLen = (p, g) => (p.hub ? Math.max(165, p.kids * 22) : p.depth === 0 ? Math.max(108, p.kids * 15) : Math.max(90, p.kids * 13)) + (g.kids ? 28 : 0);

function resetGraph() {
  cancelAnimationFrame(G.raf); cancelAnimationFrame(G.camRaf); cancelAnimationFrame(G.glideRaf);
  Object.assign(G, { nodes: [], byId: new Map(), edges: [], alpha: 0, raf: 0, camRaf: 0, glideRaf: 0,
    sel: null, hover: null, pick: null, drag: null, renaming: null, dirty: true, fitted: false });
  $('edges').textContent = ''; $('nodes').textContent = '';
  $('pickBar').hidden = true; $('rename').hidden = true; $('insp').hidden = true;
}
function syncGraph() {
  G.dirty = false;
  const old = G.byId, nodes = [], byId = new Map();
  let fresh = 0;
  const node = id => {
    let g = old.get(id);
    if (!g) {
      g = { id, x: 0, y: 0, vx: 0, vy: 0, ox: 0, oy: 0, pin: false, fresh: true };
      const l = state.layout[id];
      if (l) { g.x = l.x; g.y = l.y; g.pin = !!l.p; g.fresh = false; } else fresh++;
    }
    return g;
  };
  const hub = node(HUB);
  Object.assign(hub, { hub: true, depth: -1, kids: T.roots.length, up: null, color: '' });
  shape(hub, currentGame().title, HUB_LOOK);
  nodes.push(hub); byId.set(HUB, hub);
  const visit = (id, depth, up) => {
    const n = state.notes[id], kids = T.kids[id], g = node(id);
    g.depth = depth; g.kids = kids.length; g.up = up;
    g.color = PALETTE[colorIndex(id)];
    shape(g, n.title || 'Untitled', LOOK[Math.min(depth, 2)]);
    nodes.push(g); byId.set(id, g);
    for (const k of kids) visit(k, depth + 1, g);
  };
  for (const id of T.roots) visit(id, 0, hub);
  G.nodes = nodes; G.byId = byId;

  const edges = [], seen = new Set();
  for (const g of nodes) if (g.up) edges.push({ a: g.up, b: g, tree: true, len: linkLen(g.up, g), str: 0.22, wa: 0.3, wb: 0.7 });
  for (const g of nodes) if (!g.hub) for (const t of outLinks(state.notes[g.id])) {
    const h = byId.get(t);
    if (!h || h.up === g || g.up === h) continue;                // already joined by a branch
    const key = g.id < t ? g.id + '|' + t : t + '|' + g.id;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ a: g, b: h, tree: false, len: 260, str: 0.012, wa: 0.5, wb: 0.5 });
  }
  G.edges = edges;
  if (G.sel && !byId.has(G.sel)) G.sel = null;
  if (G.hover && !byId.has(G.hover)) G.hover = null;
  if (G.pick && !byId.has(G.pick.id)) { G.pick = null; $('pickBar').hidden = true; }

  const all = fresh === nodes.length;
  if (all) { seedRadial(); settle(300); }                        // nothing placed yet: lay the whole tree out
  else if (fresh) {
    for (const g of nodes) if (g.fresh) placeNear(g);
    heat(0.5); glide();
  }
  for (const g of nodes) g.fresh = false;
  buildSvg(); renderInspector();
  if (all) G.fitted = meta.view === 'graph' && fit(false);       // after the panel, so the fit leaves room for it
  draw();
}
const angleOf = id => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return h / 4294967296 * Math.PI * 2; };
/* A new note starts in the widest gap around its parent and slides out from it. */
function placeNear(g) {
  const p = g.up;
  if (!p) { g.x = g.y = 0; g.fresh = false; return; }
  const used = [];
  for (const o of G.nodes) if (o !== g && !o.fresh && o.up === p) used.push(Math.atan2(o.y - p.y, o.x - p.x));
  if (p.up) used.push(Math.atan2(p.up.y - p.y, p.up.x - p.x));
  let a = (p.x || p.y) ? Math.atan2(p.y, p.x) : angleOf(g.id);
  if (used.length) {
    used.sort((x, y) => x - y);
    let best = -1;
    for (let i = 0; i < used.length; i++) {
      const gap = (i + 1 < used.length ? used[i + 1] : used[0] + Math.PI * 2) - used[i];
      if (gap > best) { best = gap; a = used[i] + gap / 2; }
    }
  }
  const len = linkLen(p, g);
  g.x = p.x + Math.cos(a) * len; g.y = p.y + Math.sin(a) * len;
  if (!calm) { g.ox = p.x - g.x; g.oy = p.y - g.y; }
  g.fresh = false;
}
/* The notes at the top go around a ring, and each branch fans outward in its own wedge. */
function seedRadial() {
  const leaves = {}, perDepth = [], hub = G.byId.get(HUB);
  const count = (id, d) => {
    perDepth[d] = (perDepth[d] || 0) + 1;
    const k = T.kids[id];
    return leaves[id] = k.length ? k.reduce((s, c) => s + count(c, d + 1), 0) : 1;
  };
  let total = 0;
  for (const r of T.roots) total += count(r, 1);
  const R = [0];
  for (let d = 1; d < perDepth.length; d++) R[d] = Math.max(R[d - 1] + (d === 1 ? 170 : 135), (perDepth[d] || 0) * 104 / (2 * Math.PI));
  hub.x = hub.y = hub.vx = hub.vy = 0; hub.pin = false;
  const place = (id, a0, a1, d) => {
    const g = G.byId.get(id), mid = (a0 + a1) / 2;
    g.x = Math.cos(mid) * R[d]; g.y = Math.sin(mid) * R[d]; g.vx = g.vy = 0; g.pin = false;
    let a = a0;
    for (const k of T.kids[id]) { const span = (a1 - a0) * leaves[k] / leaves[id]; place(k, a, a + span, d + 1); a += span; }
  };
  let a = -Math.PI / 2;
  for (const r of T.roots) { const span = Math.PI * 2 * leaves[r] / total; place(r, a, a + span, 1); a += span; }
}
function tick() {
  const N = G.nodes, n = N.length, a = G.alpha;
  for (let i = 0; i < n; i++) {
    const p = N[i];
    for (let j = i + 1; j < n; j++) {
      const q = N[j];
      let dx = q.x - p.x, dy = q.y - p.y;
      if (dx === 0 && dy === 0) { dx = 0.5 + (j % 7) * 0.1; dy = 0.5 - (i % 5) * 0.1; }
      const d2 = dx * dx + dy * dy;
      if (d2 > SIM.far2) continue;
      const f = SIM.charge * a / Math.max(d2, 900);
      let fx = dx * f, fy = dy * f;
      const ox = p.hw + q.hw - Math.abs(dx), oy = p.hh + q.hh - Math.abs(dy);
      if (ox > 0 && oy > 0) {                                    // they would overlap: push apart the short way
        if (ox < oy) fx += (dx < 0 ? -ox : ox) * SIM.collide; else fy += (dy < 0 ? -oy : oy) * SIM.collide;
      }
      p.vx -= fx; p.vy -= fy; q.vx += fx; q.vy += fy;
    }
  }
  for (const e of G.edges) {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, d = Math.hypot(dx, dy) || 1, k = (d - e.len) / d * e.str * a;
    e.b.vx -= dx * k * e.wb; e.b.vy -= dy * k * e.wb;
    e.a.vx += dx * k * e.wa; e.a.vy += dy * k * e.wa;
  }
  for (const p of N) {
    if (p.pin || p === G.drag) { p.vx = p.vy = 0; continue; }
    p.vx = (p.vx - p.x * SIM.grav * a) * SIM.damp; p.vy = (p.vy - p.y * SIM.grav * a) * SIM.damp;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 30) { p.vx *= 30 / sp; p.vy *= 30 / sp; }
    p.x += p.vx; p.y += p.vy;
  }
  G.alpha = a * 0.97;
}
function settle(max) {
  G.alpha = 1;
  for (let i = 0; i < max && G.alpha > 0.01; i++) tick();
  G.alpha = 0;
  saveLayout();
}
function heat(a) {
  G.alpha = Math.max(G.alpha, a);
  if (!G.raf && meta.view === 'graph') G.raf = requestAnimationFrame(frame);
}
function frame() {
  G.raf = 0;
  if (meta.view !== 'graph') return;
  tick(); draw();
  if (G.alpha > 0.01 || G.drag) G.raf = requestAnimationFrame(frame);
  else { G.alpha = 0; saveLayout(); }
}
/* New and rearranged notes are drawn sliding from where they were to where they are. */
function glide() {
  if (calm || G.glideRaf) return;
  G.glideT = performance.now();
  G.glideRaf = requestAnimationFrame(glideStep);
}
function glideStep(now) {
  const f = Math.exp(-(now - G.glideT) / 110);
  G.glideT = now;
  let live = false;
  for (const g of G.nodes) if (g.ox || g.oy) {
    g.ox *= f; g.oy *= f;
    if (Math.abs(g.ox) < 0.4 && Math.abs(g.oy) < 0.4) g.ox = g.oy = 0; else live = true;
  }
  draw();
  G.glideRaf = live ? requestAnimationFrame(glideStep) : 0;
}
function saveLayout() {
  const L = {};
  for (const g of G.nodes) L[g.id] = { x: Math.round(g.x), y: Math.round(g.y), p: g.pin ? 1 : 0 };
  state.layout = L;
  save();
}

/* ---------- drawing ---------- */
const idOf = el => el ? el.getAttribute('data-id') : null;
const nodeAt = el => el && el.closest ? el.closest('.node') : null;
function buildSvg() {
  const eg = $('edges'), ng = $('nodes');
  eg.textContent = ''; ng.textContent = '';
  for (const e of G.edges) {
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('class', e.tree ? 'edge tree' : 'edge ref');
    if (e.tree) l.style.setProperty('--c', e.b.color);
    eg.appendChild(l); e.el = l;
  }
  for (const g of G.nodes) {
    const el = document.createElementNS(NS, 'g');
    el.setAttribute('class', 'node ' + g.cls);
    el.setAttribute('data-id', g.id);
    if (g.color) el.style.setProperty('--c', g.color);
    el.innerHTML = `<rect class="pill" x="${-g.w / 2}" y="${-g.h / 2}" width="${g.w}" height="${g.h}" rx="${g.h / 2}"/>` +
      `<text>${esc(g.label)}</text>` +
      `<g class="handle" transform="translate(${g.w / 2 + 17} 0)"><circle r="10"/><path d="M-4.5 0h9M0 -4.5v9"/></g>`;
    ng.appendChild(el); g.el = el;
  }
  markGraph();
}
function draw() {
  for (const g of G.nodes) g.el.setAttribute('transform', `translate(${(g.x + g.ox).toFixed(1)} ${(g.y + g.oy).toFixed(1)})`);
  for (const e of G.edges) {
    const l = e.el, a = e.a, b = e.b;
    l.setAttribute('x1', (a.x + a.ox).toFixed(1)); l.setAttribute('y1', (a.y + a.oy).toFixed(1));
    l.setAttribute('x2', (b.x + b.ox).toFixed(1)); l.setAttribute('y2', (b.y + b.oy).toFixed(1));
  }
  placeRename();
}
/* Decides what is lit: a pick in progress, the note under the pointer, search hits, or nothing. */
function markGraph() {
  if (G.dirty) return;
  const q = query.trim().toLowerCase();
  let hot = null, focus = null;
  if (G.pick) {
    const ban = new Set();
    if (G.pick.kind === 'link' || !T.parent[G.pick.id]) ban.add(HUB);
    if (G.pick.kind === 'move') { for (const d of descendants(G.pick.id)) ban.add(d); if (T.parent[G.pick.id]) ban.add(T.parent[G.pick.id]); }
    hot = new Set(G.nodes.filter(g => !ban.has(g.id)).map(g => g.id));
  } else if (G.hover && G.byId.has(G.hover)) {
    focus = G.hover;
    hot = new Set([focus]);
    for (const e of G.edges) { if (e.a.id === focus) hot.add(e.b.id); else if (e.b.id === focus) hot.add(e.a.id); }
  } else if (q) hot = new Set(G.nodes.filter((hit => g => !g.hub && hit(state.notes[g.id]))(matcher(q))).map(g => g.id));
  const lit = focus || (hot ? null : G.sel);
  svg.classList.toggle('dim', !!hot);
  for (const g of G.nodes) { g.el.classList.toggle('hot', !!hot && hot.has(g.id)); g.el.classList.toggle('sel', g.id === G.sel); }
  for (const e of G.edges) e.el.classList.toggle('hot', !!lit && (e.a.id === lit || e.b.id === lit));
}
function applyCam() {
  $('vp').setAttribute('transform', `translate(${G.tx.toFixed(1)} ${G.ty.toFixed(1)}) scale(${G.k.toFixed(4)})`);
  placeRename();
}
function camTo(k, tx, ty, animate) {
  cancelAnimationFrame(G.camRaf);
  if (!animate || calm) { G.k = k; G.tx = tx; G.ty = ty; applyCam(); return; }
  const k0 = G.k, x0 = G.tx, y0 = G.ty, t0 = performance.now();
  const step = now => {
    const t = Math.min(1, (now - t0) / 360), s = 1 - Math.pow(1 - t, 3);
    G.k = k0 + (k - k0) * s; G.tx = x0 + (tx - x0) * s; G.ty = y0 + (ty - y0) * s;
    applyCam();
    if (t < 1) G.camRaf = requestAnimationFrame(step);
  };
  G.camRaf = requestAnimationFrame(step);
}
const paneWidth = r => r.width - ($('insp').hidden ? 0 : $('insp').offsetWidth + 24);    // the room left beside the panel
function fit(animate) {
  const r = svg.getBoundingClientRect();
  if (!r.width) return false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of G.nodes) { x0 = Math.min(x0, g.x - g.hw); x1 = Math.max(x1, g.x + g.hw); y0 = Math.min(y0, g.y - g.hh); y1 = Math.max(y1, g.y + g.hh); }
  if (!G.nodes.length) { x0 = y0 = -1; x1 = y1 = 1; }
  const w = Math.max(120, paneWidth(r) - 80), h = Math.max(120, r.height - 112);
  const k = Math.min(1.1, Math.max(0.2, Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0))));
  camTo(k, 40 + w / 2 - (x0 + x1) / 2 * k, 64 + h / 2 - (y0 + y1) / 2 * k, animate);
  return true;
}
function centerOn(id) {
  const g = G.byId.get(id), r = svg.getBoundingClientRect();
  if (!g || !r.width) return;
  const k = Math.max(G.k, 0.8);
  camTo(k, paneWidth(r) / 2 - g.x * k, r.height / 2 - g.y * k, true);
}
/* Brings a note into the clear part of the graph if it is off screen or under the panel. */
function ensureVisible(id, animate) {
  const g = G.byId.get(id), r = svg.getBoundingClientRect();
  if (!g || !r.width) return;
  const x = g.x * G.k + G.tx, y = g.y * G.k + G.ty, w = paneWidth(r);
  if (x < 110 || x > w - 110 || y < 90 || y > r.height - 110) camTo(G.k, w / 2 - g.x * G.k, r.height / 2 - g.y * G.k, !!animate);
}
function zoomAt(cx, cy, f) {
  const r = svg.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, k = Math.min(2.5, Math.max(0.2, G.k * f));
  cancelAnimationFrame(G.camRaf);
  f = k / G.k;
  G.tx = x - (x - G.tx) * f; G.ty = y - (y - G.ty) * f; G.k = k;
  applyCam();
}
function toWorld(cx, cy) { const r = svg.getBoundingClientRect(); return { x: (cx - r.left - G.tx) / G.k, y: (cy - r.top - G.ty) / G.k }; }
function showGraph() {
  if (currentId && state.notes[currentId]) G.sel = currentId;
  if (G.dirty) syncGraph(); else { markGraph(); renderInspector(); }
  if (!G.fitted) G.fitted = fit(false);
  if (G.alpha > 0) heat(G.alpha);
}

/* ---------- the panel for the selected note ---------- */
function renderInspector() {
  const n = state.notes[G.sel], g = n && G.byId.get(n.id);
  $('insp').hidden = !g;
  if (!g) return;
  $('insp').style.setProperty('--c', g.color);
  $('inspTitle').textContent = n.title || 'Untitled';
  $('inspBody').innerHTML = md(n.body); showPics($('inspBody'));
  $('inspLinks').innerHTML = linkChips(n, true);
  $('inspLinks').hidden = !$('inspLinks').innerHTML;
  $('inspUnpin').hidden = !g.pin;
}
function selectNode(id) {
  G.sel = id && G.byId.has(id) ? id : null;
  markGraph(); renderInspector(); renderSide();
  if (G.sel && G.sel !== HUB) ensureVisible(G.sel, true);
}
function setHover(id) {
  if (G.hover === id) return;
  G.hover = id;
  markGraph();
}

/* ---------- building in the graph ---------- */
/* Adds a note inside parentId (or at the top) and starts naming it in place. */
function addBranch(parentId, pos) {
  commitRename(false);
  const n = createNote({ parent: parentId || null });
  if (pos) state.layout[n.id] = { x: Math.round(pos.x), y: Math.round(pos.y), p: 1 };
  G.sel = n.id;
  changed();
  ensureVisible(n.id);
  startRename(n.id, true);
}
function startRename(id, isNew) {
  const n = state.notes[id];
  if (!n || !G.byId.has(id)) return;
  G.renaming = { id, isNew: !!isNew };
  const inp = $('rename');
  inp.value = n.title; inp.hidden = false;
  placeRename();
  inp.focus(); inp.select();
}
function placeRename() {
  const r = G.renaming, g = r && G.byId.get(r.id);
  if (!g) return;
  const s = $('rename').style;
  s.left = ((g.x + g.ox) * G.k + G.tx).toFixed(1) + 'px';
  s.top = ((g.y + g.oy) * G.k + G.ty).toFixed(1) + 'px';
}
/* Ends naming. A brand-new note left without a name is dropped again. */
function commitRename(cancel, refocus) {
  const r = G.renaming;
  if (!r) return;
  G.renaming = null;
  const inp = $('rename'), v = inp.value.trim().slice(0, 300), n = state.notes[r.id];
  inp.hidden = true;
  if (n && r.isNew && (cancel || !v)) {
    delete state.notes[r.id]; delete state.layout[r.id];
    if (G.sel === r.id) G.sel = n.parent && state.notes[n.parent] ? n.parent : null;
    changed();
  } else if (n && !cancel && v !== n.title) {
    retitle(n, v);
  }
  if (refocus) svg.focus({ preventScroll: true });
}
function floatNode(id) {
  const g = G.byId.get(id);
  if (g) { g.pin = false; heat(0.4); renderInspector(); }
}
/* What a right-click in the graph offers. id is null for the empty part of it. */
function graphMenu(id, x, y) {
  const at = toWorld(x, y);
  if (id === HUB) return [['Open', goHome], ['New note', () => addBranch(null)], ['Rename', renameGame]];
  return id ? noteMenu(id) : [['New note', () => addBranch(null, at)], '-', ['Fit', () => fit(true)], ['Tidy up', tidyUp]];
}
function startPick(kind) {
  const id = G.sel;
  if (!id || !state.notes[id]) return;
  G.pick = { kind, id };
  $('pickText').textContent = kind === 'link' ? 'Pick a note to link' : 'Pick where it goes';
  $('pickTop').hidden = kind !== 'move' || !T.parent[id];
  $('pickBar').hidden = false;
  G.hover = null;
  markGraph();
  svg.focus({ preventScroll: true });
}
function endPick() {
  if (!G.pick) return;
  G.pick = null;
  $('pickBar').hidden = true;
  markGraph();
}
function applyPick(target) {
  const p = G.pick;
  if (!p || target === p.id) return;
  if (target === HUB) { if (p.kind === 'move' && T.parent[p.id]) { endPick(); moveNote(p.id, null); } return; }
  if (p.kind === 'move' && !canMove(p.id, target)) return;       // not somewhere it can go, so keep choosing
  endPick();
  if (p.kind === 'link') addLink(p.id, target); else moveNote(p.id, target);
}
async function tidyUp() {
  if (G.nodes.length < 2) return;
  if (G.nodes.some(g => g.pin) && !(await ask({ title: 'Tidy the graph?', text: 'Notes you placed by hand move too.', ok: 'Tidy' }))) return;
  const was = new Map(G.nodes.map(g => [g.id, { x: g.x + g.ox, y: g.y + g.oy }]));
  seedRadial(); settle(300);
  if (!calm) for (const g of G.nodes) { const w = was.get(g.id); g.ox = w.x - g.x; g.oy = w.y - g.y; }
  draw(); renderInspector(); glide(); fit(true);
}

/* ---------- pointer and keys ---------- */
let ptr = null, lastClick = { id: null, t: 0, x: 0, y: 0 };
function clickNode(id) {
  const now = performance.now();
  if (G.pick) return applyPick(id);
  if (lastClick.id === id && now - lastClick.t < 400) { lastClick.t = 0; return id === HUB ? goHome() : openNote(id); }
  lastClick = { id, t: now, x: 0, y: 0 };
  selectNode(id);
}
function clickBackground(e) {
  const now = performance.now();
  if (G.pick) return endPick();
  if (lastClick.id === '' && now - lastClick.t < 400 && Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 8) {
    lastClick.t = 0;
    return addBranch(null, toWorld(e.clientX, e.clientY));
  }
  lastClick = { id: '', t: now, x: e.clientX, y: e.clientY };
  selectNode(null);
}
function setTarget(id) {
  for (const g of G.nodes) g.el.classList.toggle('target', g.id === id);
}
function graphDown(e) {
  if (e.button !== 0) return;
  e.preventDefault();
  commitRename(false);
  const el = nodeAt(e.target), id = idOf(el), g = id && G.byId.get(id);
  const kind = !g ? 'pan' : e.target.closest('.handle') ? 'pull' : 'node';
  try { svg.setPointerCapture(e.pointerId); } catch (_) {}
  svg.focus({ preventScroll: true });
  ptr = { kind, id: g ? id : null, sx: e.clientX, sy: e.clientY, moved: false, tx: G.tx, ty: G.ty, ox: 0, oy: 0 };
  if (kind === 'node') { const w = toWorld(e.clientX, e.clientY); g.ox = g.oy = 0; ptr.ox = g.x - w.x; ptr.oy = g.y - w.y; }
}
function graphMove(e) {
  if (!ptr) { setHover(idOf(nodeAt(e.target))); return; }
  const dx = e.clientX - ptr.sx, dy = e.clientY - ptr.sy;
  if (!ptr.moved) {
    if (dx * dx + dy * dy < 16) return;
    ptr.moved = true;
    if (ptr.kind === 'pan') { svg.classList.add('panning'); cancelAnimationFrame(G.camRaf); }
  }
  if (ptr.kind === 'pan') { G.tx = ptr.tx + dx; G.ty = ptr.ty + dy; applyCam(); return; }
  const g = G.byId.get(ptr.id), w = toWorld(e.clientX, e.clientY);
  if (!g) return;
  if (ptr.kind === 'node') {
    g.x = w.x + ptr.ox; g.y = w.y + ptr.oy; g.vx = g.vy = 0; g.pin = true; G.drag = g;
    heat(0.25); draw();
  } else {
    const rb = $('rubber'), over = idOf(nodeAt(document.elementFromPoint(e.clientX, e.clientY)));
    rb.setAttribute('x1', g.x); rb.setAttribute('y1', g.y); rb.setAttribute('x2', w.x); rb.setAttribute('y2', w.y);
    rb.style.display = 'block';
    setTarget(over && over !== ptr.id ? over : null);
  }
}
function graphUp(e, cancelled) {
  if (!ptr) return;
  const p = ptr;
  ptr = null;
  svg.classList.remove('panning');
  try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
  if (p.kind === 'node') {
    G.drag = null;
    if (p.moved) { saveLayout(); renderInspector(); }
    else if (!cancelled) clickNode(p.id);
  } else if (p.kind === 'pan') {
    if (!p.moved && !cancelled) clickBackground(e);
  } else {
    $('rubber').style.display = 'none';
    setTarget(null);
    if (cancelled) return;
    const from = p.id === HUB ? null : p.id;
    if (!p.moved) return addBranch(from);                        // a plain click on the +
    const el = document.elementFromPoint(e.clientX, e.clientY), over = idOf(nodeAt(el));
    if (over) { if (from && over !== from && over !== HUB) addLink(from, over); }
    else if (el && svg.contains(el)) addBranch(from, toWorld(e.clientX, e.clientY));
  }
}
function graphWheel(e) {
  e.preventDefault();
  const dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
  zoomAt(e.clientX, e.clientY, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
}
function graphKey(e) {
  if (e.key === 'Escape') { if (G.pick) endPick(); else if (G.sel) selectNode(null); return; }
  const id = G.sel;
  if (!id || G.pick || e.ctrlKey || e.metaKey || e.altKey) return;
  if (id === HUB) {
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); addBranch(null); }
    else if (e.key === 'F2') { e.preventDefault(); renameGame(); }
    return;
  }
  if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); addBranch(id); }
  else if (e.key === 'Enter') { e.preventDefault(); addBranch(T.parent[id] || null); }
  else if (e.key === 'F2') { e.preventDefault(); startRename(id, false); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteNote(id); }
}
