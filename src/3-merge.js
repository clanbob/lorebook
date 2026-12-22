
/* ---------- comparing text ---------- */
/* Longest common subsequence of two lists, as [i, j] pairs in order. Shared starts and ends are skipped first. */
function lcs(a, b) {
  const n = a.length, m = b.length, pairs = [];
  let s = 0, e = 0;
  while (s < n && s < m && a[s] === b[s]) { pairs.push([s, s]); s++; }
  while (e < n - s && e < m - s && a[n - 1 - e] === b[m - 1 - e]) e++;
  const N = n - s - e, M = m - s - e;
  if (N && M && N * M <= 4e6) {
    const w = M + 1, t = new Uint16Array((N + 1) * w);
    for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--)
      t[i * w + j] = a[s + i] === b[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < N && j < M) {
      if (a[s + i] === b[s + j]) { pairs.push([s + i, s + j]); i++; j++; }
      else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
      else j++;
    }
  }            // a middle too large to compare counts as one change
  for (let k = e; k > 0; k--) pairs.push([n - k, m - k]);
  return pairs;
}
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
function pushOk(out, items) {
  if (!items.length) return;
  const p = last(out);
  if (p && p.ok) p.ok.push(...items); else out.push({ ok: items.slice() });
}
/* What one side did to the base, as a list of { s, e, rep }: base lines s..e were replaced by rep. */
function hunks(base, side) {
  const out = [];
  let b = 0, s = 0;
  for (const [i, j] of [...lcs(base, side), [base.length, side.length]]) {
    if (i > b || j > s) out.push({ s: b, e: i, rep: side.slice(s, j) });
    b = i + 1; s = j + 1;
  }
  return out;
}
/* Two changes clash when they touch the same base lines, or both add something at the same point. */
const collide = (a, b) => a.s === a.e
  ? (b.s === b.e ? a.s === b.s : a.s > b.s && a.s < b.e)
  : (b.s === b.e ? b.s > a.s && b.s < a.e : a.s < b.e && b.s < a.e);
/* Three-way merge. Returns chunks: { ok: [...] } where the answer is clear, { mine, theirs, base } where both sides changed the same spot. */
function diff3(base, mine, theirs) {
  const A = hunks(base, mine), B = hunks(base, theirs), out = [];
  const applyTo = (hs, s, e) => {
    const o = [];
    let p = s;
    for (const h of hs) { o.push(...base.slice(p, h.s), ...h.rep); p = h.e; }
    o.push(...base.slice(p, e));
    return o;
  };
  let i = 0, j = 0, pos = 0;
  while (i < A.length || j < B.length) {
    const a = A[i], b = B[j], ga = [], gb = [];
    if (!b || (a && (a.s < b.s || (a.s === b.s && a.s === a.e && b.s !== b.e)))) ga.push(A[i++]); else gb.push(B[j++]);
    for (let grew = true; grew;) {             // gather every change that clashes with one already gathered
      grew = false;
      while (i < A.length && gb.some(h => collide(A[i], h))) { ga.push(A[i++]); grew = true; }
      while (j < B.length && ga.some(h => collide(B[j], h))) { gb.push(B[j++]); grew = true; }
    }
    const all = ga.concat(gb), s = Math.min(...all.map(h => h.s)), e = Math.max(...all.map(h => h.e));
    pushOk(out, base.slice(pos, s));
    const ls = applyTo(ga, s, e), rs = applyTo(gb, s, e);
    if (!gb.length || sameList(ls, rs)) pushOk(out, ls);
    else if (!ga.length) pushOk(out, rs);
    else out.push({ mine: ls, theirs: rs, base: base.slice(s, e), pick: null });
    pos = e;
  }
  pushOk(out, base.slice(pos));
  return out;
}
/* With no shared earlier version, every difference is a spot to choose. */
function diff2(mine, theirs) {
  const out = [];
  let l = 0, r = 0;
  for (const [i, j] of [...lcs(mine, theirs), [mine.length, theirs.length]]) {
    if (i > l || j > r) out.push({ mine: mine.slice(l, i), theirs: theirs.slice(r, j), base: null, pick: null });
    if (i < mine.length) pushOk(out, [mine[i]]);
    l = i + 1; r = j + 1;
  }
  return out;
}
const sentences = s => s.match(/[^.!?…\n]*[.!?…]+["'”’)\]]*[ \t]*|[^.!?…\n]+|\n/g) || [];
function mergeText(base, mine, theirs) {
  const L = mine.split('\n'), R = theirs.split('\n');
  if (base == null) return diff2(L, R);
  const out = [];
  for (const c of diff3(base.split('\n'), L, R)) {
    if (c.ok) { pushOk(out, c.ok); continue; }
    // both sides edited the same paragraph: it still merges cleanly if they touched different sentences
    const w = c.mine.length + c.theirs.length <= 80
      ? diff3(sentences(c.base.join('\n')), sentences(c.mine.join('\n')), sentences(c.theirs.join('\n'))) : null;
    if (w && !w.some(x => x.mine)) pushOk(out, w.map(x => x.ok.join('')).join('').split('\n'));
    else out.push(c);
  }
  return out;
}
function mergeSet(b, l, r) {
  const B = b ? new Set(b) : null, Ls = new Set(l), Rs = new Set(r), seen = new Set(), out = [];
  for (const x of [...l, ...r]) {
    if (seen.has(x)) continue;
    seen.add(x);
    if (B && B.has(x) && !(Ls.has(x) && Rs.has(x))) continue;      // one side took it out
    out.push(x);
  }
  return out;
}
/* Merge two versions of a note, field by field. B is the version both started from, or null if that is unknown. */
function merge3(B, L, R) {
  const out = { clean: true, merged: {}, fields: {}, body: null };
  for (const f of ['title', 'parent', 'color']) {
    if (L[f] === R[f] || (B && R[f] === B[f])) out.merged[f] = L[f];
    else if (B && L[f] === B[f]) out.merged[f] = R[f];
    else { out.merged[f] = L[f]; out.fields[f] = { mine: L[f], theirs: R[f], pick: null }; out.clean = false; }
  }
  out.merged.tags = mergeSet(B && B.tags, L.tags, R.tags);
  out.merged.links = mergeSet(B && B.links, L.links, R.links);
  if (L.body === R.body || (B && R.body === B.body)) out.merged.body = L.body;
  else if (B && L.body === B.body) out.merged.body = R.body;
  else {
    const chunks = mergeText(B ? B.body : null, L.body, R.body);
    if (chunks.some(c => c.mine)) { out.body = { chunks, manual: null }; out.merged.body = L.body; out.clean = false; }
    else out.merged.body = assemble(chunks);
  }
  return out;
}
function assemble(chunks, markers) {
  const out = [];
  for (const c of chunks) {
    if (c.ok) out.push(...c.ok);
    else if (c.pick === 'theirs') out.push(...c.theirs);
    else if (c.pick === 'both') out.push(...c.mine, ...c.theirs);
    else if (c.pick === 'mine' || !markers) out.push(...c.mine);
    else out.push('<<<<<<< yours', ...c.mine, '=======', ...c.theirs, '>>>>>>> theirs');
  }
  return out.join('\n');
}
function finalContent(it) {
  const M = Object.assign({}, it.merged);
  for (const [f, c] of Object.entries(it.fields)) M[f] = c.pick === 'theirs' ? c.theirs : c.mine;
  if (it.body) M.body = it.body.manual != null ? it.body.manual : assemble(it.body.chunks);
  return M;
}
/* Two lists as one. The last of b stays last: it names the text the note has from here on, which is what the next merge goes by. */
const mergeHist = (a, b) => trimHist([...new Set([...a, ...b])].filter(h => h !== last(b)).concat(b.slice(-1)));

/* ---------- reading a file ---------- */
function cleanNote(raw) {
  if (!raw || typeof raw !== 'object' || !isId(raw.id)) return null;
  const str = (v, max) => (typeof v === 'string' ? v : '').slice(0, max);
  const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const n = {
    id: raw.id, title: str(raw.title, 300).replace(/[\r\n]+/g, ' '), parent: null,
    tags: Array.isArray(raw.tags) ? [...new Set(raw.tags.filter(t => typeof t === 'string').map(t => t.replace(/[,\r\n]+/g, ' ').trim().slice(0, 60)).filter(Boolean))].slice(0, 50) : [],
    links: Array.isArray(raw.links) ? [...new Set(raw.links.filter(l => isId(l) && l !== raw.id))].slice(0, 500) : [],
    color: Number.isInteger(raw.color) && raw.color >= 0 && raw.color < PALETTE.length ? raw.color : null,
    body: str(raw.body, 2000000).replace(/\r\n?/g, '\n'),
    createdAt: num(raw.createdAt), updatedAt: num(raw.updatedAt), editedBy: str(raw.editedBy, 60),
    history: Array.isArray(raw.history) ? trimHist(raw.history.filter(h => typeof h === 'string' && REV_RE.test(h))) : []
  };
  if (num(raw.undeleted) > 0) n.undeleted = raw.undeleted;    // when it was brought back after being deleted
  if (isId(raw.parent) && raw.parent !== raw.id) n.parent = raw.parent;
  else if (typeof raw.category === 'string' && raw.category.trim()) n.parent = sectionId(raw.category.slice(0, 100));
  if (!n.history.length) n.history.push(hashOf(n));        // files from before versions were tracked
  return n;
}
function cleanTomb(raw) {
  if (typeof raw === 'number' && isFinite(raw)) return { t: raw, h: null, hist: [] };
  if (!raw || typeof raw !== 'object') return null;
  return {
    t: typeof raw.t === 'number' && isFinite(raw.t) ? raw.t : 0,
    h: typeof raw.h === 'string' && REV_RE.test(raw.h) ? raw.h : null,
    hist: Array.isArray(raw.hist) ? trimHist(raw.hist.filter(x => typeof x === 'string' && REV_RE.test(x))) : []
  };
}
/* Works out what merging a file would do, without changing anything yet.
   Each note carries the list of shared versions it has been through, so the two copies can tell
   "theirs is just older", "theirs is newer" and "we both moved on" apart, the way Git does with commits.
   bases holds, for each note both copies changed, the text they both started from. basesFor finds it. */
async function basesFor(data) {
  const out = new Map();
  await keepTexts(data.texts);
  for (const raw of data.notes) {
    const L = raw && isId(raw.id) && state.notes[raw.id];
    const theirs = L && Array.isArray(raw.history) ? raw.history.filter(r => typeof r === 'string' && REV_RE.test(r)) : [];
    if (!theirs.length || histHas(L.history, last(theirs))) continue;
    const S = last(L.history), mine = L.base || (L.syncedHash === hashOf(L) ? content(L) : null), h = L.history.slice();
    // what was kept with a version says what that version contained; this copy's own list may have more in it by now
    const base = await commonBase(h, theirs, async rev => await dbGet('revs', revKey(L.id, rev)) || (rev === S && mine ? { c: mine, h } : null));
    if (base) out.set(raw.id, base);
  }
  return out;
}
/* The text two histories have in common. Two people who took in each other's changes at the same moment have more than one
   newest version in common; those are merged into one first, as Git does. null when a text is missing or they do not merge
   cleanly, since guessing could quietly bring back or drop somebody's words. */
async function commonBase(mine, theirs, get, run = { left: 400, known: new Map(), texts: new Map() }) {
  const newest = new Map(), older = new Set(), lost = [];
  for (const r of [...mine, ...theirs]) if (histHas(mine, r) && histHas(theirs, r)) {
    if (!byDevice(r)) older.add(r);
    else if (!(newest.get(madeBy(r)) > r)) newest.set(madeBy(r), r);
  }
  let tops = [];                                   // of those, the ones no other one contains
  for (const rev of [...newest.values(), ...[...older].reverse()]) {
    if (tops.some(t => histHas(t.h, rev))) continue;
    if (!run.texts.has(rev)) run.texts.set(rev, await get(rev));
    const kept = run.texts.get(rev);
    if (!kept || !kept.c || !kept.h) { lost.push(rev); continue; }
    tops = tops.filter(t => !histHas(kept.h, t.rev));
    tops.push({ rev, c: kept.c, h: kept.h });
  }
  if (!tops.length || tops.length > 8 || lost.some(r => !tops.some(t => histHas(t.h, r)))) return null;
  // Those can have crossed too, and what is under them, for as long as people kept writing at the same time. Each set is worked out once.
  tops.sort((a, b) => a.rev < b.rev ? -1 : 1);
  const key = tops.map(t => t.rev).join();
  if (run.known.has(key)) return run.known.get(key);
  run.known.set(key, null);
  let { c, h } = tops[0];
  for (const t of tops.slice(1)) {
    const under = run.left-- > 0 ? await commonBase(h, t.h, get, run) : null, m = merge3(under, c, t.c);
    if (!m.clean) return null;
    c = m.merged; h = mergeHist(h, t.h);
  }
  run.known.set(key, c);
  return c;
}
/* A file in a shared folder also brings the last few texts of its freshly changed notes, for versions this copy never saw. */
async function keepTexts(texts) {
  if (!texts || typeof texts !== 'object') return;
  for (const [id, some] of Object.entries(texts)) for (const [rev, t] of Object.entries(some || {}).slice(0, 40)) {
    const n = REV_RE.test(rev) && t ? cleanNote(Object.assign({}, t.c, { id, history: t.h })) : null;
    if (n && last(n.history) === rev && !(await idb('readonly', s => s.getKey(revKey(id, rev)), 'revs'))) await keepRev(id, rev, n, n.history);
  }
}
function planMerge(data, fileName, bases = new Map()) {
  const plan = {
    file: fileName, from: (typeof data.exportedBy === 'string' ? data.exportedBy : '').slice(0, 60).trim() || 'someone',
    code: typeof data.code === 'string' && /^[0-9a-f]{4,12}$/.test(data.code) ? data.code : '',
    items: [], same: [], absorb: [], tombs: {}, incoming: {}, older: 0, gone: 0,
    layout: data.layout && typeof data.layout === 'object' ? data.layout : {}, order: cleanOrder(data.order)
  };
  const inc = plan.incoming, cats = {};
  for (const raw of data.notes) {
    const n = cleanNote(raw);
    if (!n) continue;
    inc[n.id] = n;
    if (n.parent && typeof raw.parent !== 'string') cats[n.parent] = raw.category.trim().slice(0, 100);
  }
  for (const [id, title] of Object.entries(cats)) if (!inc[id] && !state.notes[id]) inc[id] = cleanNote({ id, title });

  for (const R of Object.values(inc)) {
    const hR = hashOf(R), revR = last(R.history), L = state.notes[R.id], tomb = state.deleted[R.id];
    if (!L) {
      if (!tomb || (R.undeleted || 0) >= tomb.t) plan.items.push({ id: R.id, kind: 'add', R });
      else if (hR === tomb.h || histHas(tomb.hist, revR) || (!tomb.h && !tomb.hist.length && R.updatedAt <= tomb.t)) plan.gone++;
      else plan.items.push({ id: R.id, kind: 'revive', R, pick: null });
      continue;
    }
    const hL = hashOf(L), S = last(L.history), knew = histHas(L.history, revR);
    if (hL === hR) { if (!knew || revR === S) plan.same.push(R); else plan.older++; }
    else if (knew) plan.older++;                                   // theirs is a version you already had
    else if (S && histHas(R.history, S) && L.syncedHash === hL && (!bases.has(R.id) || hashOf(bases.get(R.id)) === hL)) plan.items.push({ id: R.id, kind: 'update', L: content(L), R });
    else {                                                         // both moved on
      const B = bases.get(R.id) || null;
      const m = merge3(B, content(L), content(R));
      if (m.clean && hashOf(m.merged) === hL) plan.absorb.push({ id: R.id, R, merged: m.merged });
      else plan.items.push(Object.assign({ id: R.id, kind: m.clean ? 'merge' : 'conflict', L: content(L), R, B }, m));
    }
  }
  const del = data.deleted && typeof data.deleted === 'object' ? data.deleted : {};
  for (const [id, raw] of Object.entries(del)) {
    if (!isId(id) || inc[id]) continue;
    const tb = cleanTomb(raw);
    if (!tb) continue;
    const L = state.notes[id];
    if (!L) { plan.tombs[id] = tb; continue; }
    if (L.undeleted && tb.t <= L.undeleted) continue;              // you already chose to keep it
    const hL = hashOf(L), S = last(L.history);
    const plain = !tb.h && !tb.hist.length
      ? L.updatedAt <= tb.t
      : hL === tb.h || (L.syncedHash === hL && !!S && histHas(tb.hist, S));
    plan.items.push(plain ? { id, kind: 'delete', L: content(L), tomb: tb } : { id, kind: 'delconflict', L: content(L), tomb: tb, pick: null });
  }
  planMaps(plan, data);
  const order = { conflict: 0, delconflict: 0, revive: 0, add: 1, update: 2, merge: 3, delete: 4, mapadd: 5, map: 5, mapdel: 5 };
  plan.items.sort((a, b) => order[a.kind] - order[b.kind] || itemTitle(a).localeCompare(itemTitle(b), undefined, { sensitivity: 'base', numeric: true }));
  return plan;
}
const isMapItem = it => it.kind === 'mapadd' || it.kind === 'map' || it.kind === 'mapdel';
const itemTitle = it => isMapItem(it) ? it.name : (it.R ? it.R.title : it.L.title) || 'Untitled';
const isClash = it => it.kind === 'conflict' || it.kind === 'delconflict' || it.kind === 'revive';
function settled(it) {
  if (it.kind === 'delconflict' || it.kind === 'revive') return !!it.pick;
  if (it.kind !== 'conflict') return true;
  for (const f of Object.values(it.fields)) if (!f.pick) return false;
  if (!it.body) return true;
  return it.body.manual != null ? !/^(<{7}|={7}|>{7})/m.test(it.body.manual) : it.body.chunks.every(c => !c.mine || c.pick);
}

/* ---------- applying a merge ---------- */
/* how: nothing for a merge someone reviewed, true to say nothing about it, 'sync' for one that came in from the shared folder by itself. */
function applyMerge(plan, how) {
  const bySelf = how === 'sync', snap = how ? '' : JSON.stringify(state), count = { add: 0, update: 0, merge: 0, settled: 0, delete: 0, maps: 0, timelines: 0 };
  for (const R of Object.values(plan.incoming)) {
    const L = state.notes[R.id];
    if (!L || !histHas(L.history, last(R.history))) keepRev(R.id, last(R.history), R, R.history);
    if (L && R.undeleted > (L.undeleted || 0)) L.undeleted = R.undeleted;
  }
  for (const it of plan.items) if (it.L && state.notes[it.id]) keepVersion(state.notes[it.id], true);
  const adopt = R => { state.notes[R.id] = Object.assign({}, R, { syncedHash: hashOf(R) }); delete state.deleted[R.id]; };
  // After combining, the note counts as "their version plus your changes on top", which is what the next merge compares against.
  const combine = (L, R, M) => {
    const before = hashOf(L), hR = hashOf(R);
    Object.assign(L, M);
    L.history = mergeHist(L.history, R.history); L.syncedHash = hR;
    const now = hashOf(L);
    if (now === hR) { delete L.base; L.updatedAt = R.updatedAt; L.editedBy = R.editedBy; }
    else { L.base = content(R); if (now !== before) { L.updatedAt = Date.now(); L.editedBy = meta.name; } }
  };
  const bury = (L, tb) => removeNote(L.id, { t: tb.t, h: tb.h, hist: mergeHist(tb.hist, L.history) });
  for (const R of plan.same) {
    const L = state.notes[R.id];
    if (L) { L.history = mergeHist(L.history, R.history); L.syncedHash = hashOf(R); delete L.base; }
  }
  for (const a of plan.absorb) { const L = state.notes[a.id]; if (L) combine(L, a.R, a.merged); }
  for (const it of plan.items) {
    if (isMapItem(it)) { applyMapItem(it, plan); count[it.b]++; continue; }
    const L = state.notes[it.id], R = it.R;
    if (it.kind === 'add') { adopt(R); count.add++; }
    else if (it.kind === 'revive') {
      const tb = state.deleted[it.id];
      if (it.pick === 'theirs') { adopt(R); state.notes[R.id].undeleted = Date.now(); }
      else if (tb && !tb.hist.includes(last(R.history))) tb.hist.push(last(R.history));
      count.settled++;
    }
    else if (!L) continue;
    else if (it.kind === 'update') {
      Object.assign(L, content(R), { updatedAt: R.updatedAt, editedBy: R.editedBy, history: mergeHist(L.history, R.history), syncedHash: hashOf(R) });
      delete L.base; count.update++;
    }
    else if (it.kind === 'merge') { combine(L, R, it.merged); count.merge++; }
    else if (it.kind === 'conflict') { combine(L, R, finalContent(it)); count.settled++; }
    else if (it.kind === 'delete') { bury(L, it.tomb); count.delete++; }
    else if (it.kind === 'delconflict') {
      if (it.pick === 'delete') bury(L, it.tomb); else L.undeleted = Math.max(L.undeleted || 0, it.tomb.t);
      count.settled++;
    }
  }
  for (const [id, tb] of Object.entries(plan.tombs)) {
    if (state.notes[id]) continue;
    const mine = state.deleted[id];
    state.deleted[id] = mine ? { t: Math.max(mine.t, tb.t), h: mine.h || tb.h, hist: mergeHist(mine.hist, tb.hist) } : tb;
  }
  applyMapRest(plan);
  if (plan.assets) for (const n of Object.values(state.notes)) for (const id of picsIn(n.body)) takeAsset(plan.assets, id);
  const cap = v => Math.max(-1e5, Math.min(1e5, Math.round(v)));
  for (const [id, l] of Object.entries(plan.layout)) {          // where they put things on the map, for notes you have not placed
    if (!isId(id) || !state.notes[id] || state.layout[id] || G.byId.has(id) || !l || typeof l.x !== 'number' || typeof l.y !== 'number' || !isFinite(l.x) || !isFinite(l.y)) continue;
    state.layout[id] = { x: cap(l.x), y: cap(l.y), p: l.p ? 1 : 0 };
  }
  let moved = false;
  for (const [key, o] of Object.entries(plan.order)) {          // whoever arranged them last; at the very same moment, everybody has to pick the same one
    const mine = state.order[key];
    if (!mine || o.t > mine.t || (o.t === mine.t && o.ids.join() > mine.ids.join())) { state.order[key] = o; moved = true; }
  }
  const parts = [];
  if (count.add) parts.push(count.add + ' new');
  if (count.update) parts.push(count.update + ' changed');
  if (count.merge) parts.push(count.merge + ' combined');
  if (count.settled) parts.push(count.settled + ' settled');
  if (count.delete) parts.push(count.delete + ' deleted');
  if (count.maps) parts.push(plural(count.maps, 'map'));
  if (count.timelines) parts.push(plural(count.timelines, 'timeline'));
  if (bySelf) {
    if (!parts.length && !moved) return save();
    const said = `From ${plan.from}: ${parts.join(', ') || 'new order'}`;
    forgetMerge(); logEvent(said);
    if (!undoFn) toast(said);
  } else if (!how) {
    logEvent(`Merged ${plan.file}: ${parts.join(', ')}`);
    undoSnap = { game: meta.current, json: snap, from: plan.from };
    toast('Merged: ' + parts.join(', '), undoMerge);
  }
  afterBulkChange(bySelf, count.maps > 0, count.timelines > 0);
}
/* bySelf: the change came in by itself, so the note being written in and the map being worked on are left as they are. */
function afterBulkChange(bySelf, maps, lines) {
  index();
  if (currentId && !state.notes[currentId]) { currentId = null; editing = false; }
  if (G.sel && !state.notes[G.sel]) G.sel = null;
  if (!bySelf || maps) Object.assign(W, { sel: null, arm: null, undo: [], redo: [] });
  if (!bySelf || lines) Object.assign(TL, { undo: [], redo: [] });
  if (!bySelf) { selectLine(null); TL.arm = null; }
  changed();
  if (!bySelf || !editing) fillEditor();
  renderNote();
  if (meta.view === 'map' && (!bySelf || maps)) showWorld();
  if (meta.view === 'time' && (!bySelf || lines)) showTime();
}
function undoMerge() {
  const u = undoSnap;
  if (!u || u.game !== meta.current) return;
  state = JSON.parse(u.json);
  undoSnap = null; hideToast();
  logEvent(u.restore ? 'Undid a restore' : 'Undid a merge');
  afterBulkChange();
  toast(u.restore ? 'Restore undone' : 'Merge undone');
}

/* ---------- showing a diff ---------- */
/* Marks the words that differ between two lines. Lines with little in common are left unmarked. */
function wordDiff(a, b) {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/), pairs = lcs(A, B);
  const keepA = new Set(pairs.map(p => p[0])), keepB = new Set(pairs.map(p => p[1]));
  const shared = pairs.filter(p => A[p[0]].trim()).length, words = Math.max(A.filter(x => x.trim()).length, B.filter(x => x.trim()).length);
  if (!words || shared / words < 0.35) return [esc(a), esc(b)];
  const mark = (toks, keep, tag) => {
    let out = '', run = '';
    const flush = () => { if (run) { out += run.trim() ? `<${tag}>${esc(run)}</${tag}>` : esc(run); run = ''; } };
    toks.forEach((t, i) => { if (keep.has(i)) { flush(); out += esc(t); } else run += t; });
    flush();
    return out;
  };
  return [mark(A, keepA, 'del'), mark(B, keepB, 'ins')];
}
const diffLine = ([t, h]) => `<div class="dl ${t}"><span class="g">${t === 'del' ? '−' : t === 'add' ? '+' : ''}</span><span>${h}</span></div>`;
function diffHtml(a, b) {
  if (a === b) return '<p class="lbl">The text is the same.</p>';
  const A = a.split('\n'), B = b.split('\n'), rows = [];
  let l = 0, r = 0;
  for (const [i, j] of [...lcs(A, B), [A.length, B.length]]) {
    const del = A.slice(l, i), add = B.slice(r, j);
    if (del.length && del.length === add.length) del.forEach((d, k) => { const [x, y] = wordDiff(d, add[k]); rows.push(['del', x], ['add', y]); });
    else { for (const d of del) rows.push(['del', esc(d)]); for (const d of add) rows.push(['add', esc(d)]); }
    if (i < A.length) rows.push(['', esc(A[i])]);
    l = i + 1; r = j + 1;
  }
  let html = '', k = 0;
  while (k < rows.length) {            // long unchanged stretches fold down to the lines next to a change
    if (rows[k][0]) { html += diffLine(rows[k++]); continue; }
    let e = k;
    while (e < rows.length && !rows[e][0]) e++;
    const run = rows.slice(k, e);
    if (run.length > 4) {
      const head = k === 0 ? [] : run.slice(0, 1), tail = e === rows.length ? [] : run.slice(-1);
      html += head.map(diffLine).join('') + `<div class="dl fold"><span class="g">⋯</span><span>${plural(run.length - head.length - tail.length, 'unchanged line')}</span></div>` + tail.map(diffLine).join('');
    } else html += run.map(diffLine).join('');
    k = e;
  }
  return '<div class="diff">' + html + '</div>';
}

/* ---------- the review screen ---------- */
let MG = null, reviewDone = null;
const planTitle = id => (MG && MG.plan.incoming[id] && MG.plan.incoming[id].title) || (state.notes[id] && state.notes[id].title) || 'a note you do not have';
function changeList(a, b) {
  const out = [], where = p => p ? '“' + planTitle(p) + '”' : 'the top level';
  const names = ids => ids.map(id => '“' + planTitle(id) + '”').join(', ');
  if (a.title !== b.title) out.push(`Renamed from “${a.title || 'Untitled'}” to “${b.title || 'Untitled'}”`);
  if (a.parent !== b.parent) out.push(`Moved from ${where(a.parent)} to ${where(b.parent)}`);
  const plus = (x, y) => y.filter(v => !x.includes(v)), tagsIn = plus(a.tags, b.tags), tagsOut = plus(b.tags, a.tags), linksIn = plus(a.links, b.links), linksOut = plus(b.links, a.links);
  if (tagsIn.length) out.push('Tags added: ' + tagsIn.join(', '));
  if (tagsOut.length) out.push('Tags removed: ' + tagsOut.join(', '));
  if (linksIn.length) out.push('Now links to ' + names(linksIn));
  if (linksOut.length) out.push('No longer links to ' + names(linksOut));
  if (a.color !== b.color) out.push('Color: ' + (b.color == null ? 'Auto' : PALETTE_NAMES[b.color]));
  return out.length ? '<ul class="chg">' + out.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '';
}
const preview = (body, dim) => `<div class="prose small pv${dim ? ' dim' : ''}">${md(body) || '<p class="muted">No text</p>'}</div>`;
const picker = (name, options, value) => `<div class="picks" data-name="${name}">` +
  options.map(([k, t]) => `<button data-pick="${k}" aria-pressed="${value === k}">${esc(t)}</button>`).join('') + '</div>';
function clashHtml(c, i, from) {
  let a = c.mine.map(esc), b = c.theirs.map(esc);
  if (c.mine.length === c.theirs.length) { a = []; b = []; c.mine.forEach((x, k) => { const [p, q] = wordDiff(x, c.theirs[k]); a.push(p); b.push(q); }); }
  const side = (who, key, lines) => `<div class="side${c.pick === key || c.pick === 'both' ? ' on' : ''}"><span class="who cap">${who}</span>` +
    (lines.join('').trim() ? lines.join('\n') : '<span class="muted">Nothing here</span>') + '</div>';
  return `<div class="clash${c.pick ? ' picked' : ''}">` + side('Yours', 'mine', a) + side('From ' + from, 'theirs', b) +
    `<div class="picks" data-chunk="${i}">` + [['mine', 'Yours'], ['theirs', 'Theirs'], ['both', 'Both']]
      .map(([k, t]) => `<button data-pick="${k}" aria-pressed="${c.pick === k}">${t}</button>`).join('') + '</div></div>';
}
function contextHtml(lines, first, lastOne) {
  if (lines.length <= 6) return `<div class="ctx">${esc(lines.join('\n'))}</div>`;
  const head = first ? [] : lines.slice(0, 2), tail = lastOne ? [] : lines.slice(-2);
  return (head.length ? `<div class="ctx">${esc(head.join('\n'))}</div>` : '') +
    `<div class="ctx fold">⋯ ${plural(lines.length - head.length - tail.length, 'unchanged line')}</div>` +
    (tail.length ? `<div class="ctx">${esc(tail.join('\n'))}</div>` : '');
}
function conflictHtml(it, from) {
  let h = `<p class="lbl">You and ${from} both changed this.</p>`;
  const label = { title: 'Title', parent: 'Inside', color: 'Color' };
  const show = (f, v) => f === 'title' ? (v || 'Untitled') : f === 'parent' ? (v ? planTitle(v) : 'Nothing') : (v == null ? 'Auto' : PALETTE_NAMES[v]);
  for (const [f, c] of Object.entries(it.fields))
    h += `<div class="fclash"><span class="cap">${label[f]}</span>` + picker('f:' + f, [['mine', 'Yours: ' + show(f, c.mine)], ['theirs', 'Theirs: ' + show(f, c.theirs)]], c.pick) + '</div>';
  h += changeList(it.L, Object.assign({}, it.merged, { title: it.L.title, parent: it.L.parent, color: it.L.color }));
  if (it.body) {
    const hand = it.body.manual != null;
    h += `<div class="sub"><span class="cap">Text</span><button class="link" data-manual="${hand ? 0 : 1}">${hand ? 'Back' : 'Edit by hand'}</button></div>`;
    if (hand) h += `<textarea id="mgManual" spellcheck="false" aria-label="Merged text">${esc(it.body.manual)}</textarea>` +
      '<p class="hint">Delete the marker lines when you are done.</p>';
    else h += it.body.chunks.map((c, i) => c.mine ? clashHtml(c, i, from) : contextHtml(c.ok, i === 0, i === it.body.chunks.length - 1)).join('');
  } else if (it.L.body !== it.merged.body) {
    h += '<div class="sub"><span class="cap">Text</span></div>' + diffHtml(it.L.body, it.merged.body);
  }
  return h;
}
const MARK_ICON = { todo: 'alert', ok: 'check', add: 'plus', update: 'pen', merge: 'merge', delete: 'minus', mapadd: 'map', map: 'map', mapdel: 'minus' };
const markOf = it => isClash(it) ? (settled(it) ? 'ok' : 'todo') : it.kind;
function renderMergeList() {
  const groups = [['Needs you', isClash], ['New', it => it.kind === 'add'], ['Changed', it => it.kind === 'update'],
    ['Combined', it => it.kind === 'merge'], ['Deleted', it => it.kind === 'delete'], ['Maps', it => it.b === 'maps'], ['Timelines', it => it.b === 'timelines']];
  let html = '';
  for (const [label, test] of groups) {
    const rows = MG.plan.items.map((it, i) => [it, i]).filter(([it]) => test(it));
    if (!rows.length) continue;
    html += `<div class="grp cap">${label}<span class="n">${rows.length}</span></div>` + rows.map(([it, i]) =>
      `<button data-i="${i}" aria-current="${i === MG.sel}"><span class="mk ${markOf(it)}">${icon(it.b === 'timelines' && it.kind !== 'mapdel' ? 'timeline' : MARK_ICON[markOf(it)], 14)}</span><span class="t">${esc(itemTitle(it))}</span></button>`).join('');
  }
  $('mgList').innerHTML = html;
}
function renderMergeDetail(keepScroll) {
  const it = MG.plan.items[MG.sel], from = esc(MG.plan.from), box = $('mgDetail'), top = box.scrollTop;
  let h = `<h3>${esc(itemTitle(it))}</h3>`;
  if (it.kind === 'mapadd') h += `<p class="lbl">${it.b === 'maps' ? 'New map' : 'New timeline'}</p>`;
  else if (it.kind === 'map') h += `<p class="lbl">${esc(mapStatText(it.stats, it.b))}</p>`;
  else if (it.kind === 'mapdel') h += `<p class="lbl">Deleted by ${from}</p>`;
  else if (it.kind === 'add') h += `<p class="lbl">New${it.R.parent ? ', inside “' + esc(planTitle(it.R.parent)) + '”' : ''}</p>` + preview(it.R.body);
  else if (it.kind === 'update') h += `<p class="lbl">Changed by ${from}</p>` + changeList(it.L, it.R) + diffHtml(it.L.body, it.R.body);
  else if (it.kind === 'merge') h += `<p class="lbl">You and ${from} both changed this. Combined.</p>` + changeList(it.L, it.merged) + diffHtml(it.L.body, it.merged.body);
  else if (it.kind === 'delete') h += `<p class="lbl">Deleted by ${from}</p>` + preview(it.L.body, true);
  else if (it.kind === 'delconflict') h += `<p class="lbl">${from} deleted this. You changed it.</p>` + picker('pick', [['keep', 'Keep mine'], ['delete', 'Delete']], it.pick) + preview(it.L.body);
  else if (it.kind === 'revive') h += `<p class="lbl">You deleted this. ${from} changed it.</p>` + picker('pick', [['deleted', 'Keep deleted'], ['theirs', 'Bring back']], it.pick) + preview(it.R.body);
  else h += conflictHtml(it, from);
  box.innerHTML = h;
  showPics(box, MG.plan.assets);
  box.scrollTop = keepScroll ? top : 0;
}
function renderMergeFoot() {
  const items = MG.plan.items, clashes = items.filter(isClash), left = clashes.filter(it => !settled(it)).length;
  $('mgStatus').textContent = left ? left + ' left to settle' : '';
  $('mgMine').hidden = $('mgTheirs').hidden = !clashes.length;
  $('mgApply').disabled = left > 0;
}
function settleAll(side) {
  for (const it of MG.plan.items) {
    if (it.kind === 'delconflict') it.pick = side === 'mine' ? 'keep' : 'delete';
    else if (it.kind === 'revive') it.pick = side === 'mine' ? 'deleted' : 'theirs';
    else if (it.kind === 'conflict') {
      for (const f of Object.values(it.fields)) f.pick = side;
      if (it.body) { it.body.manual = null; for (const c of it.body.chunks) if (c.mine) c.pick = side; }
    }
  }
  renderMergeList(); renderMergeDetail(true); renderMergeFoot();
}
function review(plan) {
  return new Promise(res => {
    MG = { plan, sel: 0 };
    $('mgTitle').textContent = 'Merge from ' + plan.from;
    $('mgSub').textContent = plan.file;
    renderMergeList(); renderMergeDetail(); renderMergeFoot();
    const d = $('mergeDlg');
    reviewDone = ok => { reviewDone = null; MG = null; if (d.open) d.close(); res(ok); };
    d.showModal();
  });
}
function mergeClick(e) {
  const it = MG && MG.plan.items[MG.sel];
  if (!it) return;
  const b = e.target.closest('button[data-pick]'), hand = e.target.closest('button[data-manual]');
  if (b) {
    const box = b.parentElement, v = b.dataset.pick;
    if (box.dataset.chunk !== undefined) { const c = it.body.chunks[+box.dataset.chunk]; c.pick = c.pick === v ? null : v; }
    else if (box.dataset.name === 'pick') it.pick = v;
    else it.fields[box.dataset.name.slice(2)].pick = v;
  } else if (hand) it.body.manual = hand.dataset.manual === '1' ? assemble(it.body.chunks, true) : null;
  else return;
  renderMergeList(); renderMergeDetail(true); renderMergeFoot();
}

/* ---------- importing ---------- */
/* A file belongs to a game. It goes into that game if you have it; otherwise you choose. */
async function chooseGame(data) {
  const g = data.game;
  if (!g || typeof g !== 'object' || !isId(g.id) || g.id === meta.current) return true;
  const title = String(g.title || NO_NAME).slice(0, 80), cur = currentGame();
  if (meta.games.some(x => x.id === g.id)) { switchGame(g.id); return true; }
  if (!Object.keys(state.notes).length && !Object.keys(state.deleted).length && !Object.keys(state.maps).length && !Object.keys(state.timelines).length && cur.title === NO_NAME) {
    const old = cur.id;                  // the open game is still blank, so it becomes the one in the file
    cur.id = g.id; cur.title = title; meta.current = g.id;
    try { storeDrop(GAME_KEY + old); } catch (e) {}
    renderGame(); saveNow();
    return true;
  }
  const a = await ask({ title: `Add “${title}”?`, ok: 'Add as a new game', alt: `Merge into “${clip(cur.title, 24)}”` });
  if (a === true) { meta.games.push({ id: g.id, title }); switchGame(g.id); }
  return !!a;
}
/* Tries the passwords saved on this device, then asks until one fits. Gives the text inside, the password, and whether to
   save it (keep), or null if you give up. always: it is saved in any case, so that is not asked. */
async function unlock(parts, fileName, always) {
  for (const password of new Set([currentGame(), ...meta.games].map(g => g.password).filter(Boolean))) {
    try { return { text: await decryptText(parts, password), password }; } catch (e) {}
  }
  for (let title = `Password for ${fileName}`, keep = false; ; title = "That password doesn't work") {
    const password = await ask({ title, input: '', placeholder: 'Password', ok: 'Open', secret: true, save: always ? undefined : keep });
    if (password === null) return null;
    keep = $('askSave').checked;
    try { return { text: await decryptText(parts, password), password, keep }; } catch (e) {}
  }
}
async function importFiles(files) {
  for (const f of files) {
    let data = null, opened = null;
    try { data = JSON.parse(await f.text()); } catch (e) {}
    const parts = data && data.format === LOCKED ? readLocked(data) : null;
    if (parts) {
      opened = await unlock(parts, f.name);
      if (!opened) continue;
      try { data = JSON.parse(opened.text); } catch (e) { data = null; }
    }
    if (data && data.format === BACKUP_LOCKED) { data = await openBackup(data, f.name); if (data === 'no') continue; }
    if (isBackup(data)) { await importBackup(data); continue; }
    if (!data || data.format !== 'lorebook' || !Array.isArray(data.notes)) {
      await ask({ title: `Can't read ${f.name}`, only: true });
      continue;
    }
    if (!(await chooseGame(data))) continue;
    if (opened && opened.keep) { setPassword(currentGame(), opened.password); save(); }
    const plan = planMerge(data, f.name, await basesFor(data));
    if (!plan.items.length) {
      applyMerge(plan, true);
      await ask({ title: 'Already up to date', only: true });
    } else if (await review(plan)) applyMerge(plan);
  }
}
