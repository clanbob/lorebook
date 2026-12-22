/* ---------- timelines: what is kept ---------- */
/* A timeline has things on it the way a map has stamps, and they are stored and merged the same way.
   An event (k 'e'): x and y, when it starts and ends as numbers (y is null for a moment), d and e, those two as you typed them,
                     n, the note it stands for, name, which goes before the note's own, r, its row, and col, its color.
   An era (k 'a'):   the same without a note or a row. It always has an end.
   A row (k 'r'):    name, col, and o, its place from the top.
   even: events are spaced evenly instead of by how far apart they are. neg: what a year that counts backwards ends in. */
const TL = { k: 0, u: 0, ty: 0, fitK: 1, fitted: false, sel: null, arm: null, ptr: null, undo: [], redo: [], warp: null, rows: [], els: new Map(), at: new Map(), head: 0, tall: 0 };
const NEG = 'BC, BCE', LANE = 46, ROW_PAD = 10, ERA_H = 24, AXIS_H = 24;
const board = $('tlBoard');
const curLine = () => state.timelines[state.curTimeline] || null;
const lineList = () => Object.values(state.timelines).sort((a, b) => a.c - b.c || (a.id < b.id ? -1 : 1));
const r3 = v => Math.round(v * 1000) / 1000;
function cleanLineItem(raw) {
  if (!raw || typeof raw !== 'object' || !isId(raw.id) || !['e', 'a', 'r'].includes(raw.k)) return null;
  const num = (v, d) => typeof v === 'number' && isFinite(v) ? Math.min(1e12, Math.max(-1e12, v)) : d;
  const str = (v, n) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';
  const it = { id: raw.id, k: raw.k, name: str(raw.name, 200), col: Number.isInteger(raw.col) && raw.col >= 0 && raw.col < PALETTE.length ? raw.col : null, t: Math.max(0, num(raw.t, 0)) };
  if (raw.t > 1e12 && raw.t < 9e15) it.t = raw.t;                          // a time is larger than any year allowed here
  if (raw.k === 'r') { it.o = num(raw.o, 0); return it; }
  it.x = r3(num(raw.x, 0)); it.y = raw.y == null ? null : r3(num(raw.y, it.x));
  it.d = str(raw.d, 80); it.e = str(raw.e, 80);
  if (it.y !== null && it.y < it.x) it.y = null;
  if (raw.k === 'a') { if (it.y === null) it.y = it.x; return it; }
  it.n = isId(raw.n) ? raw.n : null; it.r = isId(raw.r) ? raw.r : null;
  return it;
}
function cleanLine(raw) {
  if (!raw || typeof raw !== 'object' || !isId(raw.id)) return null;
  const num = v => typeof v === 'number' && isFinite(v) ? Math.min(9e15, Math.max(0, v)) : 0, str = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  const l = { id: raw.id, name: str(raw.name) || 'Timeline', c: num(raw.c), t: num(raw.t), even: raw.even === true, neg: typeof raw.neg === 'string' ? str(raw.neg) : NEG, items: {}, gone: cleanTimes(raw.gone) };
  const src = raw.items && typeof raw.items === 'object' ? Object.values(raw.items) : [];
  for (const r of src.slice(0, 20000)) { const it = cleanLineItem(r); if (it) l.items[it.id] = it; }
  for (const id of Object.keys(l.items)) delete l.gone[id];
  return l;
}
const lineItemSig = it => JSON.stringify([it.k, it.name, it.col, it.o, it.x, it.y, it.d, it.e, it.n, it.r]);
const lineSig = l => H([l.id, l.name, l.even ? 1 : 0, l.neg, ...Object.keys(l.items).sort().map(id => id + ':' + lineItemSig(l.items[id]))]);

/* ---------- timelines: reading a date ---------- */
/* A date is whatever you type. If there is a year in it, that says where the event goes. Otherwise it stays where it was put. */
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const PARTS = [[/\bspring\b/i, 0.2], [/\bsummer\b/i, 0.45], [/\b(autumn|fall)\b/i, 0.7], [/\bwinter\b/i, 0.95], [/\bearly\b/i, 0.1], [/\bmid\b/i, 0.5], [/\blate\b/i, 0.85]];
const AGO = /^\s*(years?|yrs?)\s+ago\b/i;
const negMarks = line => line.neg.split(',').map(s => s.replace(/\./g, '').trim().toLowerCase()).filter(Boolean);
/* The year in a date, or null: x, the number it stands for, at and len, where in the text the year is, part, how far into the year,
   back, whether it counts backwards because of what is behind it, and minus, whether because of a minus sign. */
function readDate(text, line) {
  const s = String(text || ''), iso = /^\s*(-?\d{1,9})-(\d{1,2})(?:-(\d{1,2}))?\s*$/.exec(s);
  if (iso && +iso[2] >= 1 && +iso[2] <= 12 && (iso[3] ? +iso[3] >= 1 && +iso[3] <= 31 : iso[2].length === 2 && Math.abs(+iso[1]) > 12)) {      // 5-12 is a stretch of years
    const y = +iso[1], part = (+iso[2] - 1 + ((+iso[3] || 1) - 1) / 31) / 12;
    return { x: y + part, at: s.indexOf(iso[1]), len: iso[1].length, part, back: false, minus: y < 0 };
  }
  const found = [];
  for (const m of s.matchAll(/(?<![\d.,])[-\u2212]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)) {
    const after = s.slice(m.index + m[0].length), before = s.slice(0, m.index);
    if (/^(st|nd|rd|th)\b/i.test(after) || (!AGO.test(after) && /^[\s-]*(second|minute|hour|day|night|week|month|year|decade|centur|generation)/i.test(after))) continue;      // 3rd Age, 2 days later
    const digits = m[0].replace(/[^\d.]/g, ''), whole = digits.split('.')[0], dash = /\d/.test(m[0][0]) ? 0 : 1, minus = !!dash && /(^|[\s(])$/.test(before) && !/\d\s*$/.test(before);
    const skip = dash && !minus ? 1 : 0;                   // a dash after a word or a number only joins them
    found.push({ at: m.index + skip, len: m[0].length - skip, n: +digits, minus, after, size: whole.length,
      sure: /\b(year|yr|anno|ad|ce)\.?\s*$/i.test(before) || negMarks(line).some(w => new RegExp('\\b' + w.replace(/[^\w]/g, '\\$&') + '$').test(before.replace(/\./g, '').trim().toLowerCase())),
      weak: /\b(day|night|week|month|hour|moon|chapter|part|book|act|scene|session|episode)\s*$/i.test(before) });
  }
  if (!found.length) return null;
  const good = found.filter(f => !f.weak), pick = found.find(f => f.sure) || (good.length ? good.reduce((a, b) => b.size >= a.size ? b : a) : found[0]);
  if (!isFinite(pick.n) || pick.n > 1e12) return null;
  let part = 0;
  const mon = MONTH_RE.exec(s), day = mon && found.find(f => f !== pick && f.n >= 1 && f.n <= 31);
  if (mon) part = (MONTHS.indexOf(mon[1].slice(0, 3).toLowerCase()) + (day ? day.n - 1 : 0) / 31) / 12;
  else for (const [re, share] of PARTS) {                  // not the winter in "Year 3 of the Long Winter"
    const w = re.exec(s), before = w && s.slice(0, w.index).trim();
    if (w && (!before || /([\d,(]|\b(early|mid|late|in|the|of|during)|\d\s*[\w.]+)$/i.test(before))) { part = share; break; }
  }
  const tail = pick.after.replace(/\./g, '').trim().toLowerCase(), head = s.slice(0, pick.at).replace(/\./g, '').trim().toLowerCase();
  const back = AGO.test(pick.after) || negMarks(line).some(w => (tail.startsWith(w) && !/^[a-z0-9]/.test(tail.slice(w.length))) || (head.endsWith(w) && !/[a-z0-9]$/.test(head.slice(0, -w.length))));
  return { x: (back || pick.minus ? -pick.n : pick.n) + part, at: pick.at, len: pick.len, part, back, minus: pick.minus && !back, comma: /,/.test(s.slice(pick.at, pick.at + pick.len)) };
}
/* The same date with another year in it, the nearest one to x that is a multiple of step. */
function moveDate(text, line, x, step) {
  const p = readDate(text, line);
  if (!p) return text;
  let y = Math.round((x - p.part) / step) * step;
  if (p.back) y = -Math.min(-1, y);
  else if (!p.minus && !/^\s*\d+\s*$/.test(text)) y = Math.max(0, y);          // only a bare number can go below zero
  return text.slice(0, p.at) + (p.comma && Math.abs(y) > 999 ? y.toLocaleString('en-US') : String(y)) + text.slice(p.at + p.len);
}
/* "312-320" and "312 to 320" typed as one date are two. */
function splitDates(text) {
  const m = /^(.*\d.*?)\s*(?:\s[-\u2013\u2014]\s|\u2013|\u2014|\bto\b|\buntil\b)\s*(.*\d.*)$/i.exec(text) || /^\s*(\d+)\s*-\s*(\d{3,}|\d+(?!\d))\s*$/.exec(text);
  if (!m || (/^\s*\d+-\d{2}\s*$/.test(text) && +m[2] <= 12 && +m[1] > 12)) return null;
  return [m[1].trim(), m[2].trim()];
}
/* A date for a new event at x, written like the one closest to it. Nothing when no event has a year yet. */
function dateLike(line, x) {
  const near = lineShown(line).filter(it => readDate(it.d, line)).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  if (!near) return '';
  let like = /^[\d,\s-]+$/.test(near.d) && readDate(near.e, line) ? near.e : near.d;             // in "312 – 320 AE" the end says it in full
  if (readDate(like, line).part) {                          // without its season or month
    for (const re of [MONTH_RE, ...PARTS.map(p => p[0])]) like = like.replace(re, ' ');
    like = like.replace(/\s+/g, ' ').replace(/^[\s,]*((the|of|in)\b[\s,]*)*/i, '').replace(/[\s,]+$/, '');
  }
  const p = readDate(like, line);
  if (!p) return '';
  return moveDate(/\d/.test(like.slice(0, p.at) + like.slice(p.at + p.len)) || p.part ? '1' : (x < 0) === (near.x < 0) ? like : '1', line, x, stepAt(x));
}
const dateText = it => it.d && it.e ? it.d + ' – ' + it.e : it.d || (it.e ? 'until ' + it.e : '');

/* ---------- timelines: where things are ---------- */
const lineNoteOf = it => it.n && state.notes[it.n] ? state.notes[it.n] : null;
/* Events and eras to draw. An event whose note was deleted is left out, and is back when the note is. */
const lineShown = line => Object.values(line.items).filter(it => it.k === 'a' || (it.k === 'e' && (!it.n || lineNoteOf(it))));
const eventName = it => { const n = lineNoteOf(it); return it.name ? it.name : n ? n.title || 'Untitled' : 'Event'; };
function eventColor(line, it) {
  const n = lineNoteOf(it), row = it.r && line.items[it.r];
  return PALETTE[it.col != null ? it.col : n ? colorIndex(n.id) : row && row.col != null ? row.col : it.k === 'a' ? 4 : 7];
}
/* Turns a time into a place along the line, and back. Evenly spaced, each time something happens is one step from the last. */
function makeWarp(line) {
  if (!line.even) return { to: x => x, from: u => u };
  const xs = [...new Set(lineShown(line).flatMap(it => it.y === null ? [it.x] : [it.x, it.y]))].sort((a, b) => a - b), n = xs.length;
  if (n < 2) { const a = xs[0] || 0; return { to: x => x - a, from: u => u + a }; }
  const gap = (xs[n - 1] - xs[0]) / (n - 1);
  return {
    to: x => {
      if (x <= xs[0]) return (x - xs[0]) / gap;
      if (x >= xs[n - 1]) return n - 1 + (x - xs[n - 1]) / gap;
      let a = 0, b = n - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (xs[m] <= x) a = m; else b = m; }
      return a + (x - xs[a]) / (xs[b] - xs[a]);
    },
    from: u => {
      if (u <= 0) return xs[0] + u * gap;
      if (u >= n - 1) return xs[n - 1] + (u - n + 1) * gap;
      const a = Math.floor(u);
      return xs[a] + (u - a) * (xs[a + 1] - xs[a]);
    }
  };
}
const gutter = () => TL.rows.length > 1 || (TL.rows[0] && TL.rows[0].id) ? 132 : 0;
const toX = u => gutter() + (u - TL.u) * TL.k;                              // from the line to the screen
const toU = px => (px - gutter()) / TL.k + TL.u;
/* How finely a year can be set by dragging: whole years, or tens and hundreds when those are less than a few pixels wide. */
function stepAt(x) {
  const w = TL.warp || { to: v => v }, px = Math.abs(w.to(x + 1) - w.to(x)) * TL.k;
  return px >= 3 || !px ? 1 : 10 ** Math.ceil(Math.log10(3 / px));
}
const cardWidth = it => Math.min(240, Math.ceil(Math.max(textWidth(eventName(it), '600 13px ' + SANS), textWidth(dateText(it), '12px ' + SANS))) + 24);
/* Works out the rows and who sits above whom in each. It depends on the zoom, not on which part is showing. */
function layLine() {
  const line = curLine(), shown = lineShown(line), named = Object.values(line.items).filter(it => it.k === 'r').sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1));
  if (!TL.ptr || !TL.ptr.moved) TL.warp = makeWarp(line);
  const { to } = TL.warp, byRow = new Map([[null, []], ...named.map(r => [r.id, []])]);
  for (const it of shown) if (it.k === 'e') byRow.get(byRow.has(it.r) ? it.r : null).push(it);
  TL.rows = [...(!named.length || byRow.get(null).length ? [{ id: null, name: '' }] : []), ...named].map(r => ({ id: r.id, name: r.name, col: r.col, lanes: 1, top: 0, h: 0 }));
  const stack = (list, width) => {
    const ends = [];
    for (const it of list.sort((a, b) => a.x - b.x || (a.id < b.id ? -1 : 1))) {
      const x0 = to(it.x) * TL.k, x1 = x0 + width(it, it.y === null ? 0 : (to(it.y) - to(it.x)) * TL.k);
      let i = ends.findIndex(e => e <= x0 + 0.01);
      if (i < 0) i = ends.length;
      ends[i] = x1 + 6;
      TL.at.set(it.id, { lane: i });
    }
    return Math.max(1, ends.length);
  };
  TL.at.clear();
  for (const r of TL.rows) r.lanes = stack(byRow.get(r.id), (it, w) => Math.max(w, cardWidth(it)));
  const eras = shown.filter(it => it.k === 'a');
  TL.axis = !line.even && shown.some(it => readDate(it.d, line));
  TL.head = (TL.axis ? AXIS_H : 0) + (eras.length ? stack(eras, (it, w) => w) * ERA_H : 0);
  let y = 0;
  const need = TL.rows.reduce((s, r) => s + r.lanes * LANE + ROW_PAD * 2, 0), spare = Math.max(0, board.clientHeight - TL.head - need) / TL.rows.length;
  for (const r of TL.rows) { r.top = y; r.h = r.lanes * LANE + ROW_PAD * 2 + spare; y += r.h; for (const it of byRow.get(r.id)) TL.at.get(it.id).row = r; }
  TL.tall = y;
}

/* ---------- timelines: drawing ---------- */
function showTime() {
  if (!curLine()) { const first = lineList()[0]; state.curTimeline = first ? first.id : null; TL.fitted = false; }
  if (!TL.fitted) TL.k = 0;
  drawLine();
  if (curLine() && !TL.fitted) TL.fitted = fitLine();
}
/* Builds what is on the open timeline. placeLine then puts it where it goes, which is all that moving and zooming need. */
function drawLine() {
  const line = curLine();
  $('timeEmpty').hidden = !!line; $('timeTop').hidden = $('timeTools').hidden = board.hidden = !line;
  if (!line) { selectLine(null); return; }
  $('timeName').textContent = line.name;
  $('timeUndo').disabled = !TL.undo.length; $('timeRedo').disabled = !TL.redo.length;
  if (TL.sel && !(line.items[TL.sel] && (line.items[TL.sel].k === 'r' || lineShown(line).includes(line.items[TL.sel])))) TL.sel = null;
  const shown = lineShown(line), edges = '<i data-edge="l"></i><i data-edge="r"></i>';
  $('tlHint').hidden = shown.length > 0;
  $('tlEvents').innerHTML = shown.filter(it => it.k === 'e').map(it =>
    `<div class="ev${it.y === null ? '' : ' span'}${it.n ? ' linked' : ''}" data-id="${it.id}" style="--c:${eventColor(line, it)}"><b></b><small></small>${edges}</div>`).join('');
  $('tlEras').innerHTML = shown.filter(it => it.k === 'a').map(it => `<div class="era" data-id="${it.id}" style="--c:${eventColor(line, it)}"><b></b><small></small>${edges}</div>`).join('');
  $('tlBands').innerHTML = shown.filter(it => it.k === 'a').map(it => `<i data-band="${it.id}" style="--c:${eventColor(line, it)}"></i>`).join('');
  TL.els.clear();
  for (const el of board.querySelectorAll('[data-id]')) TL.els.set(el.dataset.id, { el, name: el.children[0], date: el.children[1] });
  for (const el of $('tlBands').children) TL.els.get(el.dataset.band).band = el;
  for (const it of shown) writeEvent(it);
  layLine();
  $('tlLabels').innerHTML = gutter() ? TL.rows.map((r, i) => `<button data-row="${r.id || ''}" data-i="${i}"${r.id ? '' : ' disabled'} style="--c:${r.col == null ? 'transparent' : PALETTE[r.col]}"><span>${esc(r.name || (r.id ? 'Row' : ''))}</span></button>`).join('') : '';
  $('tlLines').innerHTML = TL.rows.slice(1).map(() => '<i></i>').join('');
  markLine(); placeLine(); renderTimeEdit();
}
function writeEvent(it) {
  const e = TL.els.get(it.id);
  e.name.textContent = it.k === 'a' ? it.name || 'Era' : eventName(it); e.date.textContent = dateText(it);
}
/* A search leaves what it finds in full and fades the rest. */
function markLine() {
  const line = curLine(), q = query.trim().toLowerCase(), fits = q && matcher(q);
  if (!line) return;
  for (const [id, e] of TL.els) {
    const it = line.items[id], n = lineNoteOf(it);
    e.el.classList.toggle('off', !!q && it.k === 'e' && !(n && fits(n)) && !(q[0] !== '#' && (it.name + '\n' + dateText(it)).toLowerCase().includes(q)));
    e.el.classList.toggle('sel', id === TL.sel);
  }
  for (const b of $('tlLabels').children) b.classList.toggle('sel', !!TL.sel && b.dataset.row === TL.sel);
}
function placeLine() {
  const line = curLine(), W0 = board.clientWidth, H0 = board.clientHeight, left = gutter(), live = TL.ptr && TL.ptr.moved && TL.ptr.live;
  if (!line || !W0 || !TL.k) return;
  TL.ty = Math.max(0, Math.min(TL.tall - (H0 - TL.head), TL.ty));
  const { to } = TL.warp;
  board.style.setProperty('--gut', left + 'px'); board.style.setProperty('--head', TL.head + 'px');
  for (const [id, e] of TL.els) {
    const it = live && live.id === id ? live : line.items[id], at = TL.at.get(id), era = it.k === 'a';
    const a = toX(to(it.x)), len = it.y === null ? 0 : (to(it.y) - to(it.x)) * TL.k, card = era ? 0 : cardWidth(it);
    let x = a, w = Math.max(len, card, era ? 2 : 0), top;
    if (era) top = TL.head - (at.lane + 1) * ERA_H;
    else if (live === it && TL.ptr.kind === 'move') top = TL.ptr.top;
    else top = TL.head + at.row.top - TL.ty + ROW_PAD + at.lane * LANE;
    const out = x > W0 || x + w < left || (!era && (top > H0 || top + LANE < TL.head));
    e.el.style.display = out ? 'none' : '';
    if (e.band) { const b0 = Math.max(a, left), b1 = Math.min(a + len, W0); e.band.style.cssText = `--c:${e.el.style.getPropertyValue('--c')};` + (b1 > b0 ? `left:${b0.toFixed(1)}px;width:${(b1 - b0).toFixed(1)}px` : 'display:none'); }
    if (out) continue;
    const cut = Math.max(0, Math.min(left - x, w - card));         // a long one keeps its name in sight: what is off to the left is cut away
    x += cut; w = Math.min(w - cut, W0 - x + 40);
    e.el.classList.toggle('cut', cut > 0);
    e.el.style.transform = `translate(${x.toFixed(1)}px,${top.toFixed(1)}px)`; e.el.style.width = w.toFixed(1) + 'px';
    e.el.style.setProperty('--len', Math.max(0, Math.min(len - cut, W0 - x + 40)).toFixed(1) + 'px');
  }
  TL.rows.forEach((r, i) => {
    const top = TL.head + r.top - TL.ty, lab = $('tlLabels').children[i];
    if (lab) { lab.style.top = top.toFixed(1) + 'px'; lab.style.height = r.h.toFixed(1) + 'px'; }
    if (i) $('tlLines').children[i - 1].style.top = top.toFixed(1) + 'px';
  });
  let ticks = '', lines = '';
  if (TL.axis) {
    const raw = 84 / TL.k, p = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 5, 10].find(m => m * p >= raw) * p), minus = lineShown(line).some(it => (readDate(it.d, line) || {}).minus), mark = line.neg.split(',')[0].trim();
    for (let y = Math.ceil(toU(left) / step) * step, i = 0; toX(y) < W0 && i < 60; y += step, i++) {
      const at = `style="left:${toX(y).toFixed(1)}px"`;
      lines += `<i ${at}></i>`; ticks += `<span ${at}>${y < 0 && mark && !minus ? -y + ' ' + esc(mark) : y}</span>`;
    }
  }
  $('tlGrid').innerHTML = lines; $('tlAxis').innerHTML = ticks;
  placeTimeEdit(); if (PK && PK.box === $('timeView')) placePinPick();
}
/* The whole timeline in view, or a stretch of a hundred years when there is nothing on it. */
function fitLine() {
  const line = curLine(), W0 = board.clientWidth;
  if (!line || !W0) return false;
  layLine();
  const { to } = TL.warp, us = lineShown(line).flatMap(it => it.y === null ? [to(it.x)] : [to(it.x), to(it.y)]), room = W0 - gutter(), pad = 28;
  let a = us.length ? Math.min(...us) : 0, b = us.length ? Math.max(...us) : 100;
  const tail = us.length ? Math.min(230, room / 3) : 0;            // the last card needs room for its text
  if (b - a < 1e-9) { a -= line.even ? 0.5 : 10; b = a + (line.even ? 1 : 20); }
  TL.fitK = TL.k = Math.min(line.even ? 260 : 1e6, Math.max(1e-9, (room - pad * 2 - tail) / (b - a)));
  TL.u = a - (us.length ? pad : 0) / TL.k; TL.ty = 0;
  if (us.length && line.even) TL.u = a - Math.max(pad, (room - (b - a) * TL.k - tail) / 2) / TL.k;
  layLine(); placeLine();
  return true;
}
function zoomLine(cx, f) {
  const line = curLine(), px = cx - board.getBoundingClientRect().left, u = toU(px);
  TL.k = Math.min(line.even ? 600 : Math.max(400, TL.fitK * 50), Math.max(TL.fitK * 0.25, TL.k * f));
  TL.u = u - (px - gutter()) / TL.k;
  layLine(); placeLine();
}
/* Brings something into view if it is not. */
function seeLine(id) {
  const line = curLine(), it = line && line.items[id], at = TL.at.get(id), W0 = board.clientWidth, H0 = board.clientHeight;
  if (!it || !at || it.k === 'r') return;
  const x = toX(TL.warp.to(it.x)), end = it.y === null ? x : toX(TL.warp.to(it.y));
  if (end < gutter() + 10 || x > W0 - 80) TL.u = TL.warp.to(it.x) - (W0 - gutter()) / 3 / TL.k;
  if (at.row) { const top = at.row.top + ROW_PAD + at.lane * LANE; if (top < TL.ty) TL.ty = top - ROW_PAD; else if (top + LANE > TL.ty + H0 - TL.head) TL.ty = top + LANE + ROW_PAD - (H0 - TL.head); }
  placeLine();
}

/* ---------- timelines: making and choosing ---------- */
function createLine(as, quiet) {
  const now = Date.now(), names = new Set(lineList().map(l => l.name));
  let name = as || 'Timeline';
  if (!as) for (let i = 2; names.has(name); i++) name = 'Timeline ' + i;
  const l = { id: uid(), name, c: now, t: now, even: false, neg: NEG, items: {}, gone: {} };
  state.timelines[l.id] = l;
  forgetMerge();
  if (quiet && curLine()) save(); else openLine(l.id);
  return l;
}
function dropLine(l) {
  delete state.timelines[l.id]; state.timelinesGone[l.id] = later(mapNewest(l));
  forgetMerge();
  const next = curLine() || lineList()[0];
  if (!curLine()) openLine(next ? next.id : null); else save();
}
/* After other words make a year count backwards: what moves because of it. */
function resettle(l) {
  const moved = {};
  for (const it of lineShown(l)) { const now = settleDates(Object.assign({}, it), l); if (now.x !== it.x || now.y !== it.y) moved[it.id] = now; }
  return moved;
}
function resetTime() { closeTimeEdit(); Object.assign(TL, { sel: null, arm: null, ptr: null, undo: [], redo: [], fitted: false }); moveLineGhost(null); }
function openLine(id) {
  closePinPick(); resetTime();
  state.curTimeline = id && state.timelines[id] ? id : null;
  save();
  if (meta.view === 'time') showTime();
  renderSide();
}
const timeMenuHtml = () => lineList().map(l =>
  `<button role="menuitemradio" aria-checked="${l.id === state.curTimeline}" data-line="${l.id}"><span class="t">${esc(l.name)}</span>${l.id === state.curTimeline ? icon('check') : ''}</button>`).join('') +
  '<hr><button role="menuitem" data-do="new">New timeline</button>' +
  `<button role="menuitemcheckbox" aria-checked="${curLine().even}" data-do="even"><span class="t">Even spacing</span>${curLine().even ? icon('check') : ''}</button>` +
  '<button role="menuitem" data-do="neg">Years before zero</button><button role="menuitem" data-do="rename">Rename</button><button role="menuitem" data-do="delete">Delete</button>';
async function timeMenuDo(what) {
  const l = curLine(), touch = () => { l.t = later(l.t); forgetMerge(); save(); };
  if (what === 'new') return createLine();
  if (!l) return;
  if (what === 'even') { l.even = !l.even; touch(); TL.fitted = false; return showTime(); }
  if (what === 'rename') {
    const t = await ask({ title: 'Rename', input: l.name, placeholder: 'Name', ok: 'Rename' });
    if (t && state.timelines[l.id]) { l.name = clip(t, 60); touch(); $('timeName').textContent = l.name; }
  } else if (what === 'neg') {
    const t = await ask({ title: 'Years before zero end in', input: l.neg, placeholder: NEG, ok: 'Save' });
    if (t === null || !state.timelines[l.id]) return;
    l.neg = t.replace(/\s+/g, ' ').slice(0, 60); touch();
    const moved = resettle(l);
    if (Object.keys(moved).length) doLine(moved);
    TL.fitted = false; showTime();
  } else if (what === 'delete') {
    if (!(await ask({ title: `Delete “${l.name}”?`, ok: 'Delete', danger: true })) || !state.timelines[l.id]) return;
    dropLine(l);
    toast(`Deleted “${clip(l.name, 40)}”`, () => {
      l.t = later(state.timelinesGone[l.id]);  // newer than the deletion, in case that already reached another copy
      state.timelines[l.id] = l; delete state.timelinesGone[l.id];
      openLine(l.id); if (meta.view === 'pages') renderNote();
    }, 15000);
  }
}

/* ---------- timelines: changing what is on one ---------- */
function doLine(changes) {
  const l = curLine();
  if (!l) return;
  const before = applyChanges(l, changes);
  TL.undo.push({ before, after: JSON.parse(JSON.stringify(changes)) });
  if (TL.undo.length > 200) TL.undo.shift();
  TL.redo.length = 0;
  afterLine();
}
function stepLine(from, to, side) {
  const l = curLine(), op = from.pop();
  if (!l || !op) return;
  applyChanges(l, op[side]);
  to.push(op);
  afterLine();
}
const undoLine = () => stepLine(TL.undo, TL.redo, 'before'), redoLine = () => stepLine(TL.redo, TL.undo, 'after');
function afterLine() { forgetMerge(); save(); if (meta.view === 'time') drawLine(); else if (meta.view === 'pages') renderNote(); }
/* Puts an event or era where its dates say, as far as they say anything. */
function settleDates(it, line) {
  const a = readDate(it.d, line), b = readDate(it.e, line), len = it.y === null ? 0 : it.y - it.x;
  if (a) { it.x = r3(a.x); if (it.y !== null && !b) it.y = r3(it.x + len); }
  if (b) it.y = r3(b.x);
  if (it.y !== null && it.y < it.x) {
    if (a && b) [it.x, it.y, it.d, it.e] = [it.y, it.x, it.e, it.d];       // typed the wrong way round
    else if (b && !a) it.x = r3(it.y - Math.max(len, 1)); else it.y = it.k === 'a' ? it.x : null;
  }
  return it;
}
/* The first year on a timeline takes everything without one along, so their order stays: what else moves when was becomes it. */
function movesAlong(l, was, it) {
  const others = lineShown(l).filter(o => o.id !== it.id), out = {};
  if (it.x !== was.x && readDate(it.d, l) && !readDate(was.d, l) && !others.some(o => readDate(o.d, l) || readDate(o.e, l)))
    for (const o of others) out[o.id] = Object.assign({}, o, { x: r3(o.x + it.x - was.x), y: o.y === null ? null : r3(o.y + it.x - was.x) });
  return out;
}
/* Sets a name or a date somebody typed. */
function setLineField(id, field, value) {
  const l = curLine(), was = l && l.items[id];
  if (!was) return;
  const it = Object.assign({}, was), text = value.replace(/\s+/g, ' ').trim(), changes = { [id]: it };
  if (field === 'name') it.name = text.slice(0, 200);
  else {
    const two = field === 'd' && !it.e ? splitDates(text) : null;
    if (two) { it.d = two[0].slice(0, 80); it.e = two[1].slice(0, 80); } else it[field] = text.slice(0, 80);
    if (field === 'e' && it.k === 'e') { if (!text) it.y = null; else if (it.y === null) it.y = r3(it.x + 80 / TL.k); }
    settleDates(it, l);
    Object.assign(changes, movesAlong(l, was, it));
  }
  if (Object.entries(changes).every(([k, v]) => lineItemSig(v) === lineItemSig(l.items[k]))) return;
  const far = it.x !== was.x;
  doLine(changes);
  if (far && meta.view === 'time') { const x = toX(TL.warp.to(it.x)); if (x < gutter() || x > board.clientWidth - 60) fitLine(); }
}
function addEvent(o) {
  const l = curLine(), it = Object.assign({ id: uid(), k: 'e', y: null, d: dateLike(l, o.x), e: '', n: null, name: '', r: null, col: null }, o);
  it.x = r3(it.x); settleDates(it, l);
  doLine({ [it.id]: it });
  selectLine(it.id, 'd'); seeLine(it.id);
}
/* A new era over the middle of what is showing, or from a spot on. And a new row, under the others. */
function addEra(from) {
  const l = curLine(), W0 = board.clientWidth, left = gutter(), at = f => TL.warp.from(toU(left + (W0 - left) * f));
  const it = { id: uid(), k: 'a', name: '', col: null, x: r3(from === undefined ? at(0.3) : from), y: r3(from === undefined ? at(0.7) : TL.warp.from(TL.warp.to(from) + (W0 - left) * 0.25 / TL.k)), d: '', e: '' };
  it.d = dateLike(l, it.x); it.e = dateLike(l, it.y); settleDates(it, l);
  doLine({ [it.id]: it });
  selectLine(it.id, 'name');
}
function addRow() {
  const l = curLine(), it = { id: uid(), k: 'r', name: '', col: null, o: Object.values(l.items).reduce((m, r) => r.k === 'r' ? Math.max(m, r.o + 1) : m, 0) };
  doLine({ [it.id]: it });
  TL.ty = 1e9; placeLine();
  selectLine(it.id, 'name');
}
function moveRow(id, by) {
  const l = curLine(), rows = Object.values(l.items).filter(r => r.k === 'r').sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1)), i = rows.findIndex(r => r.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= rows.length) return;
  rows.splice(j, 0, rows.splice(i, 1)[0]);
  const changes = {};
  rows.forEach((r, o) => { if (r.o !== o) changes[r.id] = Object.assign({}, r, { o }); });
  doLine(changes);
}
/* The place on the timeline under a point of the screen. */
function lineSpot(cx, cy) {
  const b = board.getBoundingClientRect(), y = cy - b.top - TL.head + TL.ty, row = TL.rows.find(r => y < r.top + r.h) || last(TL.rows);
  return { x: TL.warp.from(toU(cx - b.left)), r: row ? row.id : null, px: cx - b.left, py: cy - b.top };
}
function pickEvent(at, link) {
  const l = curLine(), box = $('timeView'), top = board.offsetTop;
  moveLineGhost(null);
  if (!link) selectLine(null);
  openPick({ box, back: board, plain: !link, spot: () => ({ x: toX(TL.warp.to(at.x)), y: at.py + top }), take: (id, text) => {
    if (curLine() !== l) return;
    const it = link && l.items[link];
    if (it) { doLine({ [link]: Object.assign({}, it, { n: id, name: it.name === titleOf(id) ? '' : it.name }) }); selectLine(link); }
    else if (!link) addEvent({ x: at.x, r: at.r, n: id, name: id ? '' : text.slice(0, 200) });
  } });
}

/* ---------- timelines: the selected thing ---------- */
function selectLine(id, focus) {
  const was = lineNote();
  if (id !== TL.sel) closeTimeEdit();
  TL.sel = id || null;
  markLine(); renderTimeEdit(true);
  if (id && focus) { const f = $('timeEdit').querySelector(`[data-f="${focus}"]`); if (f) { f.focus({ preventScroll: true }); f.select(); } }
  if (lineNote() !== was) renderSide();
}
/* The note the timeline points at just now: one waiting to be placed, or the one the selected event stands for. */
function lineNote() {
  if (TL.arm && state.notes[TL.arm]) return TL.arm;
  const l = curLine(), it = l && TL.sel && l.items[TL.sel], n = it && lineNoteOf(it);
  return n ? n.id : null;
}
/* What is typed in the little form counts when you leave the field, so leaving it any other way has to leave the field first. */
function closeTimeEdit() { if ($('timeEdit').contains(document.activeElement)) document.activeElement.blur(); }
function renderTimeEdit(fresh) {
  const box = $('timeEdit'), l = curLine(), it = l && TL.sel && l.items[TL.sel];
  box.hidden = !it || meta.view !== 'time' || !!(TL.ptr && TL.ptr.moved);
  if (box.hidden) return;
  const n = lineNoteOf(it), btn = (act, ic, label) => `<button type="button" class="icon" data-do="${act}" aria-label="${label}" title="${label}">${icon(ic)}</button>`;
  const field = (f, v, ph, max) => `<input type="text" data-f="${f}" value="${esc(v)}" placeholder="${esc(ph)}" aria-label="${ph}" maxlength="${max}">`;
  if (!fresh && box.contains(document.activeElement) && box.dataset.id === it.id) {       // being typed in: only the other fields follow
    for (const i of box.querySelectorAll('input')) if (i !== document.activeElement) i.value = it[i.dataset.f] || '';
  } else {
    box.dataset.id = it.id;
    box.innerHTML = field('name', it.name, it.k === 'r' ? 'Row' : it.k === 'a' ? 'Era' : n ? n.title || 'Untitled' : 'Name', 200) +
      (it.k === 'r' ? '' : `<div class="two">${field('d', it.d, it.k === 'a' ? 'From' : 'Date', 80)}${field('e', it.e, 'Until', 80)}</div>`) +
      `<div class="picks2">${colorPicks(it.col, 'data-col')}</div>` +
      '<div class="acts">' + (it.k === 'e' ? n ? `<button type="button" class="name" data-do="open" title="Open the note">${esc(clip(n.title || 'Untitled', 30))}</button>` + btn('unlink', 'unlink', 'Unlink the note') : '<button type="button" class="name" data-do="link">Link a note</button>' : '') +
      (it.k === 'r' ? btn('up', 'up', 'Move up') + btn('down', 'down', 'Move down') : '') + '<span></span>' + btn('delete', 'trash', 'Delete') + '</div>';
  }
  placeTimeEdit();
}
function placeTimeEdit() {
  const box = $('timeEdit'), l = curLine(), it = l && l.items[TL.sel];
  if (box.hidden || !it) return;
  const off = board.offsetTop, H0 = $('timeView').clientHeight, W0 = board.clientWidth, w = box.offsetWidth, h = box.offsetHeight;
  let x, y0, y1;
  if (it.k === 'r') { const r = TL.rows.find(v => v.id === it.id); if (!r) return; x = gutter() + 8; y0 = y1 = off + TL.head + r.top - TL.ty; y1 += 8; y0 += r.h; }
  else {
    const at = TL.at.get(it.id);
    if (!at) return;
    x = Math.max(gutter() + 8, toX(TL.warp.to(it.x)));
    y0 = off + (it.k === 'a' ? TL.head - (at.lane + 1) * ERA_H : TL.head + at.row.top - TL.ty + ROW_PAD + at.lane * LANE); y1 = y0 + (it.k === 'a' ? ERA_H : LANE) + 2;
  }
  if (y1 + h > H0 - 8) y1 = Math.max(8, y0 - h - 8);
  box.style.left = Math.max(8, Math.min(W0 - w - 8, x)).toFixed(0) + 'px'; box.style.top = Math.max(off + 4, Math.min(H0 - h - 8, y1)).toFixed(0) + 'px';
}
function timeEditClick(e) {
  const c = e.target.closest('[data-col]'), b = e.target.closest('[data-do]'), l = curLine(), it = l && l.items[TL.sel];
  if (!it || (!c && !b)) return;
  if (c) { doLine({ [it.id]: Object.assign({}, it, { col: c.dataset.col === '' ? null : +c.dataset.col }) }); return renderTimeEdit(true); }
  const at = $('timeEdit');
  lineDo(it, b.dataset.do, at.offsetTop + at.offsetHeight - board.offsetTop - 12);
}
/* What the form and the right-click menu do with an event, an era or a row. py: how far down the list of notes to link opens. */
function lineDo(it, act, py) {
  if (act === 'open') { if (lineNoteOf(it)) openNote(it.n, false); }
  else if (act === 'delete') removeLine(it.id);
  else if (act === 'up' || act === 'down') moveRow(it.id, act === 'up' ? -1 : 1);
  else if (act === 'unlink') { doLine({ [it.id]: Object.assign({}, it, { n: null, name: it.name || titleOf(it.n) }) }); renderTimeEdit(true); }
  else if (act === 'link') pickEvent({ x: it.x, r: it.r, py }, it.id);
}
/* What a right-click on the timeline offers, for an event, an era or a row, or for an empty spot. */
function lineMenu(id, x, y) {
  const l = curLine(), it = id && l.items[id], at = lineSpot(x, y);
  if (!it) return [['New event here', () => pickEvent(at)], ['New era here', () => addEra(at.x)], ['New row', addRow], '-', TL.undo.length > 0 && ['Undo', undoLine], ['Fit', fitLine]];
  const n = lineNoteOf(it), rows = TL.rows.filter(r => r.id), i = rows.findIndex(r => r.id === id);
  const act = (text, what) => [text, () => { if (curLine() === l && l.items[id]) lineDo(l.items[id], what, at.py); }];
  return [n && act('Open', 'open'), ['Edit', () => { if (curLine() === l && l.items[id]) { selectLine(id, it.k === 'e' ? 'd' : 'name'); seeLine(id); } }],
    it.k === 'e' && (n ? act('Unlink the note', 'unlink') : act('Link a note', 'link')),
    it.k === 'r' && i > 0 && act('Move up', 'up'), it.k === 'r' && i < rows.length - 1 && act('Move down', 'down'),
    '-', { color: it.col, set: c => { if (curLine() === l && l.items[id]) doLine({ [id]: Object.assign({}, l.items[id], { col: c }) }); } }, '-',
    act(n ? 'Remove from timeline' : 'Delete', 'delete')];
}
/* Events in a row that is removed go back to the top one, and return with it if that is undone. */
function removeLine(id) { selectLine(null); doLine({ [id]: null }); board.focus({ preventScroll: true }); }

/* ---------- timelines: from the list and from a note ---------- */
const lineEvents = id => lineList().flatMap(l => Object.values(l.items).filter(it => it.k === 'e' && it.n === id).sort((a, b) => a.x - b.x).map(it => ({ l, it })));
/* A click in the list: go to where that note is, or pick it up to place it. */
function lineGoTo(id) {
  const l = curLine();
  if (!l) return openNote(id);
  const hits = Object.values(l.items).filter(it => it.k === 'e' && it.n === id).sort((a, b) => a.x - b.x);
  if (hits.length) {                                       // on it more than once: each click goes to the next
    const it = hits[(hits.findIndex(h => h.id === TL.sel) + 1) % hits.length];
    TL.arm = null; moveLineGhost(null); selectLine(it.id); seeLine(it.id);
    return;
  }
  selectLine(null);
  TL.arm = TL.arm === id ? null : id;
  board.classList.toggle('arm', !!TL.arm);
  renderSide();
}
/* The dates of a note, one for each event it stands for. */
function whenHtml(id) {
  const all = lineEvents(id), many = lineList().length > 1;
  return all.map(({ l, it }) => `<button class="tag when" data-line="${l.id}" data-event="${it.id}" title="${esc(l.name)}">${icon('timeline', 13)}${esc([dateText(it) || (it.name ? '' : l.name), it.name].filter(Boolean).join(' · '))}${many && dateText(it) ? `<span>${esc(l.name)}</span>` : ''}</button>`).join('');
}
function showOnLine(line, id) {
  if (!state.timelines[line]) return;
  if (state.curTimeline !== line) { resetTime(); state.curTimeline = line; }
  setView('time', true);
  selectLine(id); seeLine(id);
}

function showNoteOnLine(id) {
  const all = lineEvents(id), hit = all.find(v => v.l.id === state.curTimeline) || all[0];
  if (hit) showOnLine(hit.l.id, hit.it.id);
}
function putOnLine(id) {
  if (meta.view !== 'time') setView('time', true);
  if (state.notes[id] && TL.arm !== id) lineGoTo(id);
}

/* ---------- timelines: pointer and keys ---------- */
let lastEvent = { id: null, t: 0 };
function moveLineGhost(e, id = TL.arm) {
  const g = $('tlGhost'), n = e && id && state.notes[id];
  g.hidden = !n;
  if (!n) { if (!TL.arm) board.classList.remove('arm'); return; }
  const b = board.getBoundingClientRect();
  g.style.setProperty('--c', PALETTE[colorIndex(n.id)]);
  g.textContent = n.title || 'Untitled';
  g.style.transform = `translate(${(e.clientX - b.left).toFixed(0)}px,${(e.clientY - b.top - 16).toFixed(0)}px)`;
}
function lineDown(e) {
  const l = curLine();
  if (!l || (e.button !== 0 && e.button !== 1)) return;
  e.preventDefault();
  closeTimeEdit(); closePinPick(); closeMenus();
  board.focus({ preventScroll: true });
  const lab = e.target.closest('[data-row]');
  if (lab) { if (lab.dataset.row && e.button === 0) selectLine(lab.dataset.row); return; }
  try { board.setPointerCapture(e.pointerId); } catch (_) {}
  const t = { kind: 'pan', sx: e.clientX, sy: e.clientY, u: TL.u, ty: TL.ty, moved: false }, el = e.target.closest('[data-id]'), edge = e.target.closest('[data-edge]');
  TL.ptr = t;
  if (e.button === 1 || TL.arm) return;
  const it = el && l.items[el.dataset.id];
  if (!it || !TL.els.has(it.id)) { t.click = true; return; }
  const { to } = TL.warp, u = toU(e.clientX - board.getBoundingClientRect().left), at = TL.els.get(it.id).el.getBoundingClientRect();      // leaving the form may have drawn it anew
  Object.assign(t, { kind: edge ? edge.dataset.edge : 'move', id: it.id, off: u - to(it.x), len: it.y === null ? null : to(it.y) - to(it.x), dy: e.clientY - at.top });
}
/* The thing being dragged as it would be if let go now. A date with a year in it follows; one without stays as it is. */
function dragged(l, t, e) {
  const was = l.items[t.id], it = Object.assign({}, was), b = board.getBoundingClientRect(), u = toU(e.clientX - b.left), { from } = TL.warp, dated = s => !!readDate(s, l);
  const put = (f, text, x) => { it[text] = moveDate(it[text], l, x, stepAt(x)); it[f] = dated(it[text]) ? r3(readDate(it[text], l).x) : r3(x); };
  if (t.kind === 'move') {
    if (it.k === 'e') it.r = lineSpot(e.clientX, e.clientY).r;
    if (Math.abs(e.clientX - t.sx) >= 6 || t.slid) {       // straight up or down only changes the row
      t.slid = true;
      put('x', 'd', from(u - t.off));
      if (t.len !== null) put('y', 'e', from(u - t.off + t.len));
    }
    t.top = e.clientY - b.top - t.dy;
  } else if (t.kind === 'r') {
    if (!it.e && dated(it.d)) it.e = it.d;                 // stretched for the first time: an end written like the start
    put('y', 'e', Math.max(from(u), it.x));
    if (it.y <= it.x) { it.y = it.k === 'a' ? it.x : null; if (it.k === 'e') it.e = ''; }
  } else {
    put('x', 'd', it.y === null ? from(u) : Math.min(from(u), it.y));
    if (it.y !== null && it.x > it.y) return was;
  }
  return it;
}
function lineMove(e) {
  const l = curLine(), t = TL.ptr;
  if (!l) return;
  if (!t) { if (TL.arm) moveLineGhost(e); return; }
  const dx = e.clientX - t.sx, dy = e.clientY - t.sy;
  if (!t.moved) {
    if (dx * dx + dy * dy < 16) return;
    t.moved = true;
    board.classList.add(t.kind === 'pan' ? 'panning' : 'dragging');
    if (t.kind !== 'pan') $('timeEdit').hidden = true;
    moveLineGhost(null);
  }
  if (t.kind === 'pan') { TL.u = t.u - dx / TL.k; TL.ty = t.ty - dy; placeLine(); return; }
  t.live = dragged(l, t, e);
  const el = TL.els.get(t.id).el;
  el.classList.add('live'); el.classList.toggle('span', t.live.y !== null);
  writeEvent(t.live); placeLine();
}
function lineUp(e, cancelled) {
  const t = TL.ptr, l = curLine();
  if (!t) return;
  TL.ptr = null;
  board.classList.remove('panning', 'dragging');
  try { board.releasePointerCapture(e.pointerId); } catch (_) {}
  if (!l) return;
  if (t.kind === 'pan') {
    if (t.moved || cancelled) return placeLine();
    if (TL.arm && e.button === 0) { const id = TL.arm, at = lineSpot(e.clientX, e.clientY); TL.arm = null; moveLineGhost(null); addEvent({ x: at.x, r: at.r, n: id }); return renderSide(); }
    if (t.click) selectLine(null);
    return;
  }
  if (!t.moved) {
    if (cancelled) return;
    const now = performance.now(), it = l.items[t.id];
    if (lastEvent.id === t.id && now - lastEvent.t < 400 && lineNoteOf(it)) { lastEvent.t = 0; return openNote(it.n, false); }      // a second click opens the note
    lastEvent = { id: t.id, t: now };
    return selectLine(t.id);
  }
  TL.sel = t.id;
  if (!cancelled && lineItemSig(t.live) !== lineItemSig(l.items[t.id])) doLine({ [t.id]: t.live }); else drawLine();
  renderSide();
}
function lineDouble(e) {
  if (!curLine() || e.target.closest('[data-id], [data-row]')) return;
  pickEvent(lineSpot(e.clientX, e.clientY));
}
function lineWheel(e) {
  if (!curLine()) return;
  e.preventDefault();
  const m = e.deltaMode === 1 ? 32 : 1;
  if (!e.ctrlKey && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) { TL.u += (e.deltaX || e.deltaY) * m / TL.k; placeLine(); }
  else zoomLine(e.clientX, Math.exp(-e.deltaY * m * (e.ctrlKey ? 0.01 : 0.0015)));
}
function lineKey(e) {
  const l = curLine(), key = e.key.length === 1 ? e.key.toLowerCase() : e.key, mod = e.ctrlKey || e.metaKey, it = l && l.items[TL.sel], b = board.getBoundingClientRect();
  if (!l) return;
  if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redoLine(); else undoLine(); return; }
  if (mod && key === 'y') { e.preventDefault(); redoLine(); return; }
  if (mod || e.altKey) return;
  if (key === 'Escape') { TL.arm = null; moveLineGhost(null); selectLine(null); renderSide(); }
  else if ((key === 'Delete' || key === 'Backspace') && it) { e.preventDefault(); removeLine(it.id); }
  else if (key === 'Enter' && it) { e.preventDefault(); if (lineNoteOf(it)) openNote(it.n, false); else selectLine(it.id, 'name'); }
  else if (key === 'n') { e.preventDefault(); newEvent(); }
  else if (key === 'f' || key === '0') fitLine();
  else if (key === '+' || key === '=' || key === '-') zoomLine(b.left + b.width / 2, key === '-' ? 0.8 : 1.25);
  else if (key === 'ArrowLeft' || key === 'ArrowRight') { e.preventDefault(); TL.u += (key === 'ArrowLeft' ? -80 : 80) / TL.k; placeLine(); }
  else if (key === 'ArrowUp' || key === 'ArrowDown') { e.preventDefault(); TL.ty += key === 'ArrowUp' ? -LANE : LANE; placeLine(); }
}
/* The Event button: in the middle of what is showing. */
function newEvent() {
  const b = board.getBoundingClientRect();
  pickEvent(lineSpot(b.left + gutter() + (b.width - gutter()) / 2, b.top + TL.head + 30));
}
