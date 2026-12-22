
/* ---------- small dialogs ---------- */
/* One dialog for confirming, naming things and plain messages. Resolves true (or the typed text), 'alt', or null.
   The answer is taken when a button is pressed, not when the browser reports the dialog closed, which can come late. */
let askDone = null;
function ask(o) {
  return new Promise(res => {
    const d = $('askDlg'), inp = $('askInput'), typed = o.input !== undefined;
    if (askDone) askDone(null);
    $('askTitle').textContent = o.title || '';
    $('askText').textContent = o.text || ''; $('askText').hidden = !o.text;
    inp.hidden = !typed; inp.value = o.input || ''; inp.placeholder = o.placeholder || '';
    inp.type = o.hide ? 'password' : 'text'; inp.spellcheck = !o.secret; inp.autocomplete = o.secret ? 'off' : '';
    $('askSaveRow').hidden = o.save === undefined; $('askSave').checked = !!o.save;
    $('askOk').textContent = o.ok || 'OK'; $('askOk').className = o.danger ? 'danger' : 'primary';
    $('askAlt').hidden = !o.alt; $('askAlt').textContent = o.alt || '';
    $('askCancel').hidden = !!o.only;
    askDone = v => { askDone = null; if (d.open) d.close(); res(v === 'ok' ? (typed ? inp.value.trim() : true) : v === 'alt' ? 'alt' : null); };
    d.showModal();
    if (typed) { inp.focus(); inp.select(); }
  });
}
/* A line at the bottom of the page. undo is what its Undo button does; without ms, one with an Undo stays until it is dismissed. */
let toastTimer = 0, undoFn = null, toastAt = 0;
function toast(text, undo, ms) {
  $('toastText').textContent = text;
  undoFn = undo || null; toastAt = Date.now();
  $('toastUndo').hidden = !undo;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  if (!undo || ms) toastTimer = setTimeout(hideToast, ms || 6000);
}
function hideToast() { clearTimeout(toastTimer); undoFn = null; $('toast').hidden = true; }
function renderWarn() { $('warn').hidden = storageOk && AS.ok; }
function applyTheme() { document.documentElement.dataset.theme = meta.theme; }
/* A menu that drops from a button: the list of games, the list of maps. */
function toggleMenu(btn, menu, html) {
  const open = menu.hidden;
  closeMenus();
  if (!open) return;
  menu.innerHTML = html();
  menu.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
}
function closeMenus() {
  for (const [b, m] of [['gameBtn', 'gameMenu'], ['mapBtn', 'mapMenu'], ['timeBtn', 'timeMenu']]) { $(m).hidden = true; $(b).setAttribute('aria-expanded', 'false'); }
  $('graphKeys').hidden = true; $('keysBtn').setAttribute('aria-expanded', 'false');
}

/* ---------- right-click menus ---------- */
/* Opens a menu at a spot in the window. rows: [text, what it does], '-' for a line, { color, set } for the colors; false leaves one out.
   el is what the menu is about, marked while it is open. */
let CM = null;
function openContext(x, y, rows, el) {
  const out = [], back = document.activeElement;
  let line = false;
  for (const r of rows) if (r === '-') line = out.length > 0; else if (r) { if (line) out.push('-'); line = false; out.push(r); }
  if (!out.length) return;
  closeContext(); closeMenus(); closePinPick(); closeColorMenu();
  CM = { rows: out, back, el };
  if (el) el.classList.add('ctx');
  const menu = $('ctxMenu');
  menu.innerHTML = out.map((r, i) => r === '-' ? '<hr>' : r.set ? `<div class="picks2">${colorPicks(r.color, 'data-pick')}</div>` : `<button role="menuitem" data-i="${i}">${esc(r[0])}</button>`).join('');
  $('ctxBack').hidden = false;
  menu.style.left = Math.max(4, Math.min(innerWidth - menu.offsetWidth - 4, x)) + 'px';
  menu.style.top = Math.max(4, Math.min(innerHeight - menu.offsetHeight - 4, y)) + 'px';
  menu.focus({ preventScroll: true });
}
function closeContext(refocus) {
  if (!CM) return;
  const { back, el } = CM;
  CM = null;
  $('ctxBack').hidden = true;
  if (el) el.classList.remove('ctx');
  if (refocus && back && back.isConnected) back.focus({ preventScroll: true });
}
function contextClick(e) {
  const b = e.target.closest('button[data-i], button[data-pick]'), was = CM;
  e.stopPropagation();                                     // what it opens must not take this click as one outside it
  if (!b || !was) return;
  closeContext(true);
  if (b.dataset.i) was.rows[+b.dataset.i][1](); else was.rows.find(r => r.set).set(b.dataset.pick === '' ? null : +b.dataset.pick);
}
function contextKey(e) {
  const all = [...$('ctxMenu').querySelectorAll('button')], i = all.indexOf(document.activeElement), n = all.length;
  const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i < 0 ? n - 1 : i - 1, ArrowLeft: i < 0 ? n - 1 : i - 1, Home: 0, End: n - 1 }[e.key];
  e.stopPropagation();
  if (to !== undefined) { e.preventDefault(); all[(to + n) % n].focus(); }
  else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeContext(true); }
}
const colorPicks = (color, at) => `<button type="button" class="auto" ${at}="" aria-pressed="${color == null}">Auto</button>` +
  PALETTE.map((c, i) => `<button type="button" ${at}="${i}" aria-pressed="${color === i}" aria-label="${PALETTE_NAMES[i]}" title="${PALETTE_NAMES[i]}" style="--c:${c}"></button>`).join('');
/* What can be done with a note, wherever it is shown. */
function noteMenu(id) {
  const n = state.notes[id], graph = meta.view === 'graph', here = meta.view === 'pages' && currentId === id, g = graph && G.byId.get(id);
  if (!n) return [];
  const rows = [
    !here && ['Open', () => openNote(id)],
    !(here && editing) && ['Edit', () => openNote(id, true)],
    ['Rename', () => renameNote(id)],
    ['New note inside', () => addNote(id)],
    ['Move to…', () => graph ? (selectNode(id), startPick('move')) : pickParent(id)],
    graph && ['Link to…', () => { selectNode(id); startPick('link'); }],
    g && g.pin && ['Let it float again', () => floatNode(id)],
    '-', { color: n.color, set: c => colorNote(id, c) }, '-',
    !graph && ['Show in graph', () => showInGraph(id)],
    mapList().length > 0 && (noteMarks(id).length ? ['Show on map', () => showNoteOnMap(id)] : ['Put on map', () => putOnMap(id)]),
    lineList().length > 0 && (lineEvents(id).length ? ['Show on timeline', () => showNoteOnLine(id)] : ['Put on timeline', () => putOnLine(id)]),
    '-', ['Delete', () => deleteNote(id)]
  ];
  return rows.map(r => Array.isArray(r) ? [r[0], () => { if (state.notes[id]) r[1](); }] : r);
}
/* What the empty part of the list and the front page offer. */
const listMenu = () => [['New note', () => addNote(null)], Object.values(state.order).some(o => o.ids.length) && ['Sort notes A to Z', sortAll]];
function retitle(n, title) {
  const was = n.title;
  edit(n, () => { n.title = title; });
  renameLinks(was, title);
  changed();
}
async function renameNote(id) {
  if (meta.view === 'graph') { selectNode(id); return startRename(id, false); }
  const t = await ask({ title: 'Rename', input: state.notes[id].title, placeholder: 'Name', ok: 'Rename' }), n = state.notes[id];
  if (!t || !n || t === n.title) return;
  retitle(n, t.slice(0, 300));
  if (meta.view === 'pages') { fillEditor(); renderNote(); }
}
function colorNote(id, c) {
  edit(state.notes[id], n => { n.color = c; });
  changed();
  if (meta.view === 'pages') renderNote();
}
function pickParent(id) {
  const m = $('ctxMenu').style, at = $('main').getBoundingClientRect(), x = parseFloat(m.left) - at.left + 124, y = parseFloat(m.top) - at.top - 12;
  openPick({ hint: 'Move to', box: $('main'), back: document.activeElement, spot: () => ({ x, y }), top: !!T.parent[id], skip: to => !canMove(id, to) || T.parent[id] === to, take: to => moveNote(id, to) });
}
function showInGraph(id) {
  setView('graph');
  if (G.byId.has(id)) { selectNode(id); centerOn(id); }
}

/* ---------- games ---------- */
function renderGame() {
  const g = currentGame();
  $('gameName').textContent = g.title;
  document.title = LK.key ? 'Lorebook' : g.title + ' · Lorebook';         // other programs can read the titles of windows
  if (document.activeElement !== $('homeTitle')) $('homeTitle').value = g.title === NO_NAME ? '' : g.title;
}
const gameMenuHtml = () => meta.games.map(g =>
  `<button role="menuitemradio" aria-checked="${g.id === meta.current}" data-game="${g.id}"><span class="t">${esc(g.title)}</span>${g.id === meta.current ? icon('check') : ''}</button>`).join('') +
  '<hr><button role="menuitem" data-do="new">New game</button><button role="menuitem" data-do="rename">Rename</button>' +
  (Object.values(state.order).some(o => o.ids.length) ? '<button role="menuitem" data-do="sort">Sort notes A to Z</button>' : '') +
  '<button role="menuitem" data-do="delete">Delete</button>';
function switchGame(id, dropOld) {
  if (!dropOld) saveNow();
  if (started && BK.saves !== saves) backupNow();         // what it writes is taken down before the switch
  meta.current = id;
  state = readGame(id); BK.saves = saves;
  currentId = null; editing = false; query = ''; $('search').value = '';
  undoSnap = null; hideToast();
  resetGraph(); resetWorld(); resetTime();
  index(); renderGame();
  setView(meta.view, true);
  renderNote(); saveNow();
  renderSync(); sync(); renderAi();
}
async function newGame() {
  const t = await ask({ title: 'New game', input: '', placeholder: 'Name', ok: 'Create' });
  if (!t) return;
  const g = { id: uid(), title: t.slice(0, 80) };
  meta.games.push(g);
  switchGame(g.id);
}
function setGameTitle(t) {
  currentGame().title = t.trim().slice(0, 80) || NO_NAME;
  renderGame(); save();
  if (meta.view === 'pages') renderNote();
  if (meta.view === 'graph') syncGraph(); else G.dirty = true;
}
async function renameGame() {
  const g = currentGame();
  const t = await ask({ title: 'Rename', input: g.title === NO_NAME ? '' : g.title, placeholder: 'Name', ok: 'Rename' });
  if (t) setGameTitle(t);
}
/* by: the AI that asked for it, if one did. */
async function deleteGame(by) {
  const g = currentGame(), n = Object.keys(state.notes).length, m = Object.keys(state.maps).length, l = Object.keys(state.timelines).length;
  const what = [n ? plural(n, 'note') : '', m ? plural(m, 'map') : '', l ? plural(l, 'timeline') : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const ok = await ask({ title: by ? `${by} wants to delete “${g.title}”` : `Delete “${g.title}”?`, text: what ? `Its ${what} will be removed from this computer.` : '', ok: 'Delete', danger: true });
  if (!ok || meta.current !== g.id) return false;
  meta.games = meta.games.filter(x => x.id !== g.id);
  if (!meta.games.length) meta.games.push({ id: uid(), title: NO_NAME });
  switchGame(meta.games[0].id, true);
  try { storeDrop(GAME_KEY + g.id); } catch (e) {}
  return true;
}

/* ---------- sidebar ---------- */
/* The note the list should mark: the one open, the one selected in the graph, or the one picked on the map. */
const activeId = () => meta.view === 'graph' ? G.sel : meta.view === 'map' ? worldNote() : meta.view === 'time' ? lineNote() : currentId;
/* What a search finds: notes with the words in them, or with "#tag", the notes with that tag (or, while it is being typed, tags that start that way). */
function matcher(q) {
  const tag = q[0] === '#' ? q.slice(1).trim() : '';
  if (!tag) return n => (n.title + '\n' + n.tags.join(' ') + '\n' + n.body).toLowerCase().includes(q);
  const whole = allNotes().some(n => n.tags.some(t => t.toLowerCase() === tag));
  return n => n.tags.some(t => whole ? t.toLowerCase() === tag : t.toLowerCase().startsWith(tag));
}
function setSearch(q) { $('search').value = query = q; renderSide(); if (meta.view === 'graph') markGraph(); if (meta.view === 'time') markLine(); }
function renderSide() {
  const q = query.trim().toLowerCase(), act = activeId();
  let html = '';
  if (q) {
    const hits = allNotes().filter(matcher(q)).sort((a, b) => byName(a.title || 'Untitled', b.title || 'Untitled'));
    for (const n of hits) {
      const path = pathOf(n.id).map(titleOf).join(' / ');
      html += `<li><div class="row two" data-id="${n.id}" draggable="true" aria-current="${n.id === act}"><div class="open" data-act="open" role="button" tabindex="0">` +
        `<span class="t">${esc(n.title || 'Untitled')}</span>${path ? `<span class="c">${esc(path)}</span>` : ''}</div></div></li>`;
    }
  } else {
    const walk = (id, d) => {
      const n = state.notes[id], kids = T.kids[id], open = !state.collapsed[id];
      html += `<li><div class="row${d ? '' : ' top'}" data-id="${id}" draggable="true" style="--d:${d}" aria-current="${id === act}">` +
        (kids.length ? `<button class="caret" data-act="toggle" aria-expanded="${open}" aria-label="${open ? 'Fold' : 'Unfold'}">${icon('chevron')}</button>` : '<span class="caret"></span>') +
        `<div class="open" data-act="open" role="button" tabindex="0"><span class="t">${esc(n.title || 'Untitled')}</span></div>` +
        `<button class="add" data-act="add" aria-label="New note inside ${esc(n.title || 'Untitled')}" title="New note inside">${icon('plus')}</button></div></li>`;
      if (open) for (const k of kids) walk(k, d + 1);
    };
    for (const id of T.roots) walk(id, 0);
  }
  $('tree').innerHTML = html;
  const into = newNoteTarget();         // the main button says where its note will go
  $('newWhere').textContent = into ? 'in ' + titleOf(into) : '';
}
/* A click in the list goes to the note in whichever view is showing. */
function goTo(id) {
  if (meta.view === 'graph') { selectNode(id); centerOn(id); }
  else if (meta.view === 'map') worldGoTo(id);
  else if (meta.view === 'time') lineGoTo(id);
  else openNote(id);
}
function goHome() {
  const dropped = currentId && dropIfEmpty(currentId);
  currentId = null; editing = false;
  if (dropped) { save(); index(); G.dirty = true; }
  if (meta.view !== 'pages') setView('pages', true);
  renderSide(); renderNote(); replay($('home'));
  $('pageView').scrollTop = 0;
}
/* Makes a note inside parentId (or at the top) and starts naming it, on the page or in the graph. */
function addNote(parentId) {
  parentId = parentId && state.notes[parentId] ? parentId : null;
  if (parentId && isBlank(parentId)) parentId = T.parent[parentId] || null;     // not inside a note that is still blank
  if (meta.view === 'graph') return addBranch(parentId);
  const n = createNote({ parent: parentId });
  changed();
  openNote(n.id, true);
}

/* ---------- notes view ---------- */
/* Plays an element's entrance again. */
function replay(el) { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
function setView(v, keep) {
  const from = meta.view;
  if (v !== 'pages' && currentId && dropIfEmpty(currentId)) { currentId = null; editing = false; index(); G.dirty = true; renderNote(); }
  meta.view = v;
  closeMenus();
  $('pageView').hidden = v !== 'pages'; $('graphView').hidden = v !== 'graph'; $('mapView').hidden = v !== 'map'; $('timeView').hidden = v !== 'time';
  $('viewPages').setAttribute('aria-selected', v === 'pages'); $('viewGraph').setAttribute('aria-selected', v === 'graph'); $('viewMap').setAttribute('aria-selected', v === 'map'); $('viewTime').setAttribute('aria-selected', v === 'time');
  if (v === 'graph') showGraph();
  else if (v === 'map') showWorld();
  else if (v === 'time') showTime();
  else if (!keep && from === 'graph' && G.sel && G.sel !== currentId && state.notes[G.sel]) return openNote(G.sel);
  renderSide(); save();
}
function fillEditor() {
  const n = state.notes[currentId];
  if (!n) return;
  $('title').value = n.title; $('tags').value = n.tags.join(', '); setBody(n.body);
}
function openNote(id, startEditing) {
  const prev = currentId;
  if (prev && prev !== id && dropIfEmpty(prev)) { save(); index(); G.dirty = true; }
  const n = state.notes[id];
  currentId = n ? id : null;
  editing = !!n && (startEditing === undefined ? (!n.body && !T.kids[id].length) : startEditing);
  if (n) for (const a of pathOf(id)) delete state.collapsed[a];
  if (meta.view !== 'pages') setView('pages', true);
  fillEditor(); renderSide(); renderNote();
  if (prev !== currentId) replay($(n ? 'note' : 'home'));
  if (editing) (n.title ? $('body') : $('title')).focus();
  $('pageView').scrollTop = 0;
}
const linkTo = (id, cls) => `<a class="${cls}" data-id="${id}" tabindex="0" role="link">${esc(titleOf(id))}</a>`;
/* Every note connected to this one, whichever of the two the link was made in, in the text or in the graph. With cut, a link that
   was only drawn in the graph has an x. One that is written in a text goes when that text does. */
function linkChips(n, cut) {
  const out = [...outLinks(n)].filter(id => state.notes[id]), back = allNotes().filter(o => o.id !== n.id && !out.includes(o.id) && outLinks(o).has(n.id)).map(o => o.id).sort((a, b) => byName(titleOf(a), titleOf(b)));
  const written = wikiTargets(n.body), all = out.concat(back);
  if (!all.length) return '';
  return `<span class="lead" title="Linked notes">${icon('link', 15)}</span>` + all.map(id => cut && !written.has(id) && !wikiTargets(state.notes[id].body).has(n.id)
    ? `<span class="chip">${linkTo(id, '')}<button class="x" data-unlink="${id}" aria-label="Remove the link to ${esc(titleOf(id))}">${icon('x', 12)}</button></span>`
    : linkTo(id, 'chip')).join('');
}
function renderLinks() {
  const n = state.notes[currentId], h = n ? linkChips(n, editing) : '';
  $('links').hidden = !h;
  $('links').innerHTML = h;
}
function treeOptions(first, skip, selected) {
  let o = `<option value="">${first}</option>`;
  const walk = (id, d) => {
    if (skip(id)) return;                                      // and everything inside it
    o += `<option value="${id}"${id === selected ? ' selected' : ''}>${'   '.repeat(d)}${esc(titleOf(id))}</option>`;
    for (const k of T.kids[id]) walk(k, d + 1);
  };
  for (const id of T.roots) walk(id, 0);
  return o;
}
/* The first line or two of a note's text, without the markup. */
const snipBox = document.createElement('div');
function snippet(body) {
  snipBox.innerHTML = md(body.slice(0, 600)).replace(/<\/(p|h\d|li|blockquote|pre)>|<br>|<hr>/g, ' $&');
  return snipBox.textContent.replace(/\s+/g, ' ').trim().slice(0, 160);
}
/* A note shown as a card: its name, a line of its text (or the names of what is inside), and how many notes it holds. */
function cardHtml(id) {
  const n = state.notes[id], kids = T.kids[id], inside = descendants(id).length;
  const line = snippet(n.body) || kids.slice(0, 4).map(titleOf).join(' · ');
  return `<a class="card" data-id="${id}" tabindex="0" role="link" style="--c:${PALETTE[colorIndex(id)]}"><span class="ct">${esc(n.title || 'Untitled')}</span>` +
    (line ? `<span class="cs">${esc(line)}</span>` : '') + (inside ? `<span class="cn" title="${plural(inside, 'note')} inside">${icon('layers', 13)}${inside}</span>` : '') + '</a>';
}
/* The dashed card that adds a note right where it sits. */
const addCard = parentId => `<button class="card add" data-add="${parentId || ''}">${icon('plus')}New note</button>`;
function renderHome() {
  $('pageView').style.removeProperty('--c');
  $('tocRoots').innerHTML = T.roots.map(id => cardHtml(id)).join('') + addCard(null);
}
function renderNote() {
  const n = state.notes[currentId];
  $('home').hidden = !!n; $('note').hidden = !n;
  if (!n) return renderHome();
  $('pageView').style.setProperty('--c', PALETTE[colorIndex(n.id)]);
  $('runhead').innerHTML = `<a class="crumb" data-home="1" tabindex="0" role="link">${esc(currentGame().title)}</a>` +
    pathOf(n.id).map(id => '<span class="sep">/</span>' + linkTo(id, 'crumb')).join('');
  $('tagrow').innerHTML = whenHtml(n.id) + (editing ? '' : n.tags.map(t => `<button class="tag" data-tag="${esc(t)}" title="Notes tagged ${esc(t)}">${esc(t)}</button>`).join(''));
  $('editWrap').hidden = !editing; $('view').hidden = editing; $('fields').hidden = !editing;
  $('toggle').textContent = editing ? 'Done' : 'Edit';
  $('toggle').className = editing ? 'primary' : '';
  $('showOnMap').hidden = !noteMarks(n.id).length;
  if (editing) {
    const inside = new Set(descendants(n.id));
    $('parent').innerHTML = treeOptions('Nothing', id => id === n.id || inside.has(id), T.parent[n.id]);
    $('swatches').innerHTML = colorPicks(n.color, 'data-c');
  } else {
    $('view').innerHTML = md(n.body); showPics($('view'));
  }
  $('insideList').innerHTML = T.kids[n.id].map(id => cardHtml(id)).join('') + addCard(n.id);
  renderLinks();
}
function onEdit() {
  const n = state.notes[currentId];
  if (!n) return;
  edit(n, () => {
    n.title = $('title').value; n.body = bodyMarkup();
    n.tags = [...new Set($('tags').value.split(',').map(s => s.trim().slice(0, 60)).filter(Boolean))].slice(0, 50);
  });
  changed();
}
/* Clicks inside the notes view: cards, crumbs, [[links]], the dashed "New note" card. A link to a note that does not exist creates it. */
function pageClick(e) {
  if (e.target.closest('#body, #fmtBar, #colorMenu')) return;          // the editor handles its own clicks and keys
  if (e.type === 'keydown' && e.key !== 'Enter') return;
  if (e.type === 'click') {
    const add = e.target.closest('[data-add]'), un = e.target.closest('[data-unlink]'), box = e.target.closest('#view li.task');
    const tag = e.target.closest('[data-tag]');
    if (tag) return setSearch('#' + tag.dataset.tag);
    const ev = e.target.closest('[data-event]');
    if (ev) return showOnLine(ev.dataset.line, ev.dataset.event);
    if (add) return addNote(add.dataset.add || null);
    if (un) return removeLink(currentId, un.dataset.unlink);
    if (box && e.target === box && e.clientX < box.getBoundingClientRect().left) return toggleTask(+box.dataset.line);
  }
  const a = e.target.closest('a[data-id], a[data-wiki], a[data-home]');
  if (!a) return;
  e.preventDefault();
  if (a.dataset.home) return goHome();
  if (a.dataset.id) return openNote(a.dataset.id, false);
  followWiki(a.dataset.wiki);
}
/* A [[link]] opens its note, or makes it when there is none yet. */
function followWiki(title) {
  const hit = findByTitle(title);
  if (hit) return openNote(hit.id, false);
  const made = createNote({ title: title.slice(0, 300), parent: T.parent[currentId] || null });
  changed();
  openNote(made.id, true);
}

/* ---------- the note editor ----------
   A note's text is edited formatted, the way a word processor shows it, and kept as markup (md reads it, toMarkup
   writes it). The browser's own editing commands do the work, so Ctrl+Z undoes formatting along with typing. */
const KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
const FMT = [
  ['undo', 'undo', 'Undo', 'Z'], ['redo', 'redo', 'Redo', 'Y'], '|', 'style', '|',
  ['bold', 'bold', 'Bold', 'B'], ['italic', 'italic', 'Italic', 'I'], ['underline', 'underline', 'Underline', 'U'],
  ['strike', 'strike', 'Strikethrough', 'Shift+X'], 'color', ['hl', 'highlight', 'Highlight', 'Shift+H'], '|',
  ['link', 'link', 'Link', 'K'], ['pic', 'image', 'Picture'], '|',
  ['ul', 'list', 'Bulleted list', 'Shift+8'], ['ol', 'listNum', 'Numbered list', 'Shift+7'], ['task', 'listCheck', 'Checklist', 'Shift+9'],
  ['outdent', 'outdent', 'Less indent', '-Shift+Tab'], ['indent', 'indent', 'More indent', '-Tab'], '|',
  ['quote', 'quote', 'Quote'], ['rule', 'rule', 'Divider'], ['clear', 'clearFmt', 'Clear formatting', '\\']
];
const STYLES = [['p', 'Normal text', '0'], ['h2', 'Heading 1', '1'], ['h3', 'Heading 2', '2'], ['h4', 'Heading 3', '3']];
function buildToolbar() {
  const keyName = k => k[0] === '-' ? k.slice(1) : KEY + k;
  $('fmtBar').innerHTML = FMT.map(f => {
    if (f === '|') return '<span class="sep"></span>';
    if (f === 'style') return '<select id="fStyle" aria-label="Text style" title="Text style">' +
      STYLES.map(([v, name, k]) => `<option value="${v}">${name}</option>`).join('') + '</select>';
    if (f === 'color') return `<button class="icon" id="fColor" data-f="color" aria-haspopup="menu" aria-expanded="false" aria-label="Text color" title="Text color">${icon('textColor')}<span class="tcline"></span></button>`;
    const [cmd, ic, name, k] = f, tip = name + (k ? ` (${keyName(k)})` : '');
    const press = ['bold', 'italic', 'underline', 'strike', 'hl', 'ul', 'ol', 'task', 'quote'].includes(cmd);
    return `<button class="icon" data-f="${cmd}"${press ? ' aria-pressed="false"' : ''} aria-label="${name}" title="${tip}">${icon(ic)}</button>`;
  }).join('');
  $('colorMenu').innerHTML = `<button data-color="" title="Default color" aria-label="Default color" class="none"></button>` +
    PALETTE.map((c, i) => `<button data-color="${i}" title="${PALETTE_NAMES[i]}" aria-label="${PALETTE_NAMES[i]}" style="--sw:${c}"></button>`).join('');
  $('fmtBar').append($('colorMenu'));   // inside the toolbar, so it stays with it while the page scrolls
}

/* putting text in and reading it back */
/* While being edited, a link to a note has an address like any other link. Only then does the browser put what is typed at its end after it, not into it. */
function linksEditable() { for (const a of $('body').querySelectorAll('a.wiki:not([href])')) a.setAttribute('href', '#'); }
function setBody(text) {
  const b = $('body');
  b.innerHTML = md(text) || '<p><br></p>';
  linksEditable(); showPics(b);
  edEmpty();
}
const bodyMarkup = () => toMarkup($('body'));
function edEmpty() { const b = $('body'); b.classList.toggle('empty', !b.textContent.trim() && !b.querySelector('li, hr, img')); }

/* where the caret is */
let edRange = null;
function edNode() {
  const s = getSelection();
  if (!s.rangeCount || !$('body').contains(s.anchorNode)) return null;
  const n = s.anchorNode;
  return n.nodeType === 1 ? n : n.parentElement;
}
function inEd(sel) { const n = edNode(), hit = n && n.closest(sel); return hit && $('body').contains(hit) ? hit : null; }
function edFocus() {
  const b = $('body');
  if (document.activeElement === b) return;
  b.focus();
  if (edRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(edRange); }
}
/* The list items the selection touches. An item counts when the selection reaches its own line, not only a list inside it. */
function selectedItems() {
  const s = getSelection();
  if (!s.rangeCount) return [];
  const r = s.getRangeAt(0);
  return [...$('body').querySelectorAll('li')].filter(li => r.intersectsNode(li) &&
    ![...li.children].some(k => /^(UL|OL)$/.test(k.tagName) && k.contains(r.startContainer) && k.contains(r.endContainer)));
}
function exec(cmd, val) { edFocus(); document.execCommand(cmd, false, val); }
/* Puts the selection back where it was before a dialog took the focus. */
function restoreRange(r) { const b = $('body'); b.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); edRange = r; }
function withCss(cmd, val) { edFocus(); document.execCommand('styleWithCSS', false, true); document.execCommand(cmd, false, val); document.execCommand('styleWithCSS', false, false); }
/* A change made to the page directly rather than through a command still has to reach the note. */
function edChanged() { edEmpty(); onEdit(); renderLinks(); edState(); }

/* the commands */
function setStyle(tag) {
  const li = inEd('li');
  if (li && tag === 'p') return;
  if (li) exec(li.parentElement.tagName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList');
  exec('formatBlock', tag);
}
function setList(kind) {
  const li = inEd('li'), list = li && li.parentElement, items = selectedItems();
  if (kind === 'task') {
    if (li && list.tagName === 'UL' && items.length && items.every(x => x.classList.contains('task'))) return exec('insertUnorderedList');
    if (!li || list.tagName !== 'UL') exec('insertUnorderedList');
    for (const x of selectedItems()) x.classList.add('task');
    return edChanged();
  }
  if (kind === 'ul' && li && list.tagName === 'UL' && items.some(x => x.classList.contains('task'))) {
    for (const x of items) x.classList.remove('task', 'done');
    return edChanged();
  }
  exec(kind === 'ol' ? 'insertOrderedList' : 'insertUnorderedList');
}
/* A quote goes on and comes off one paragraph at a time. */
function setQuote() { exec(inEd('blockquote') ? 'outdent' : 'formatBlock', 'blockquote'); }
const isHighlighted = () => cssColor(document.queryCommandValue('backColor')) === cssColor(HIGHLIGHT);
function clearFormat() {
  exec('removeFormat');
  if (inEd('h2, h3, h4, h5, h6')) exec('formatBlock', 'p');
}
async function edLink() {
  const s = getSelection();
  if (!s.rangeCount || !$('body').contains(s.anchorNode)) $('body').focus();
  const a = inEd('a');
  if (a) { const r = document.createRange(); r.selectNode(a); s.removeAllRanges(); s.addRange(r); }
  const keep = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
  if (!keep) return;
  const shown = keep.toString();
  const v = await ask({ title: a ? 'Change link' : 'Link', input: a ? a.dataset.wiki || a.getAttribute('href') || '' : '',
    placeholder: 'Note name or web address', ok: a ? 'Save' : 'Link', alt: a ? 'Remove link' : undefined });
  restoreRange(keep);
  if (v === null) return;
  if (v === 'alt' || !v) { if (a) exec('unlink'); return; }
  const note = findByTitle(v);
  const web = note ? null : /^(https?:\/\/|mailto:)\S+$/i.test(v) ? v : /^(www\.|[\w-]+(\.[\w-]+)+(\/\S*)?$)/i.test(v) && !/\s/.test(v) ? 'https://' + v : null;
  const target = note ? note.title : v.replace(/[\[\]|\n]/g, ' ').trim();
  if (shown && !a) {
    // linking selected text keeps its formatting: the browser makes the link, then a note link is made of it
    exec('createLink', web || '#lorebook-note');
    if (!web) for (const x of $('body').querySelectorAll('a[href="#lorebook-note"]')) { x.setAttribute('href', '#'); x.className = 'wiki'; x.dataset.wiki = target; }
    return edChanged();
  }
  const label = shown || (web ? v : target);
  exec('insertHTML', web ? `<a href="${esc(web)}">${esc(label)}</a>` : `<a class="wiki" href="#" data-wiki="${esc(target)}">${esc(label)}</a>`);
}
function fmt(cmd) {
  closeColorMenu();
  switch (cmd) {
    case 'undo': case 'redo': case 'bold': case 'italic': case 'underline': case 'indent': case 'outdent': return exec(cmd);
    case 'strike': return exec('strikeThrough');
    case 'hl': return withCss('hiliteColor', isHighlighted() ? 'transparent' : HIGHLIGHT);
    case 'link': return edLink();
    case 'pic': return pickImage('note');
    case 'ul': case 'ol': case 'task': return setList(cmd);
    case 'quote': return setQuote();
    case 'rule': return exec('insertHorizontalRule');
    case 'clear': return clearFormat();
    case 'color': return toggleColorMenu();
  }
}
function toggleColorMenu() {
  const m = $('colorMenu'), open = m.hidden;
  closeColorMenu();
  if (!open) return;
  const b = $('fColor');
  m.style.left = b.offsetLeft + 'px';
  m.hidden = false; b.setAttribute('aria-expanded', 'true');
}
function closeColorMenu() { $('colorMenu').hidden = true; if ($('fColor')) $('fColor').setAttribute('aria-expanded', 'false'); }
function setColor(i) {
  closeColorMenu();
  withCss('foreColor', i === '' ? getComputedStyle($('body')).color : PALETTE[+i]);
}

/* The toolbar shows what the caret sits in. */
function edState() {
  if (!editing || !edNode()) return;
  const press = (f, on) => { const b = $('fmtBar').querySelector(`[data-f="${f}"]`); if (b) b.setAttribute('aria-pressed', !!on); };
  press('bold', document.queryCommandState('bold'));
  press('italic', document.queryCommandState('italic'));
  press('underline', document.queryCommandState('underline'));
  press('strike', document.queryCommandState('strikeThrough'));
  press('hl', isHighlighted());
  const li = inEd('li'), task = li && li.classList.contains('task');
  press('ul', li && li.parentElement.tagName === 'UL' && !task);
  press('ol', li && li.parentElement.tagName === 'OL');
  press('task', task);
  press('quote', inEd('blockquote'));
  for (const f of ['indent', 'outdent']) $('fmtBar').querySelector(`[data-f="${f}"]`).disabled = !li;
  const h = inEd('h1, h2, h3, h4, h5, h6');
  $('fStyle').value = !h ? 'p' : h.tagName === 'H1' ? 'h2' : h.tagName > 'H4' ? 'h4' : h.tagName.toLowerCase();
  const c = colorName(document.queryCommandValue('foreColor'));
  $('fColor').style.setProperty('--tc', c ? PALETTE[TEXT_COLORS.indexOf(c)] : 'var(--ink2)');
}

/* suggesting notes while a [[link]] is typed */
const SG = { i: 0, rows: [], at: null, off: false };
/* The part of a link typed so far, from its [[ to the caret, or null when the caret is not in one. */
function linkTyped() {
  const s = getSelection(), n = s.anchorNode;
  if (!editing || !s.rangeCount || !s.isCollapsed || !n || n.nodeType !== 3 || !$('body').contains(n) || inEd('a, code, pre')) return null;
  const m = /\[\[([^\[\]|\n]*)$/.exec(n.data.slice(0, s.anchorOffset));
  if (!m) return null;
  const at = document.createRange();
  at.setStart(n, m.index); at.setEnd(n, s.anchorOffset);
  return { q: m[1].replace(/\u00a0/g, ' ').trim(), at };
}
function suggest() {
  const t = linkTyped();
  if (!t) SG.off = false;                     // Escape hides the list for this link only
  const rows = t && !SG.off ? notesNamed(t.q, 7, currentId).filter(n => n.title.trim()) : [];
  if (!rows.length) return closeSuggest();
  if (SG.rows.map(n => n.id).join() !== rows.map(n => n.id).join()) SG.i = 0;
  SG.rows = rows; SG.at = t.at;
  const p = $('linkPop'), box = $('editWrap').getBoundingClientRect(), r = t.at.getBoundingClientRect();
  p.innerHTML = rows.map((n, i) => {
    const up = T.parent[n.id];
    return `<button data-i="${i}" aria-current="${i === SG.i}"><span class="t">${esc(n.title)}</span>${up ? `<span class="c">${esc(titleOf(up))}</span>` : ''}</button>`;
  }).join('');
  p.hidden = false;
  p.style.left = Math.max(0, Math.min(box.width - p.offsetWidth, r.left - box.left)) + 'px';
  const below = r.bottom + 6 + p.offsetHeight < innerHeight;
  p.style.top = (below ? r.bottom - box.top + 6 : r.top - box.top - p.offsetHeight - 6) + 'px';
}
function closeSuggest() { SG.rows = []; SG.at = null; SG.i = 0; $('linkPop').hidden = true; }
function takeSuggest(i) {
  const n = SG.rows[i], at = SG.at;
  if (!n || !at) return;
  closeSuggest();
  restoreRange(at);
  // a title that cannot stand inside [[ ]] is linked by its closest plain form, as the link button does
  exec('insertHTML', `<a class="wiki" href="#" data-wiki="${esc(n.title.replace(/[\[\]|\n]/g, ' ').trim())}">${esc(n.title)}</a>`);
}
/* Keys while the list shows. True when the key was for the list. */
function suggestKey(e) {
  if (!SG.rows.length || e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { SG.i = (SG.i + (e.key === 'ArrowDown' ? 1 : SG.rows.length - 1)) % SG.rows.length; suggest(); }
  else if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey)) takeSuggest(SG.i);
  else if (e.key === 'Escape') { SG.off = true; closeSuggest(); e.stopPropagation(); }
  else return false;
  e.preventDefault();
  return true;
}

/* typing */
function edKey(e) {
  if (suggestKey(e)) return;
  const code = e.code, mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Tab' && !mod && !e.altKey && inEd('li')) { e.preventDefault(); return fmt(e.shiftKey ? 'outdent' : 'indent'); }
  if (!mod || e.getModifierState('AltGraph')) return;
  let cmd = null;
  if (e.shiftKey && !e.altKey) cmd = { Digit7: 'ol', Digit8: 'ul', Digit9: 'task', KeyX: 'strike', KeyH: 'hl' }[code];
  else if (e.altKey && !e.shiftKey) {
    const st = STYLES.find(s => code === 'Digit' + s[2]);
    if (st) { e.preventDefault(); return setStyle(st[0]); }
  } else if (!e.altKey) cmd = { KeyB: 'bold', KeyI: 'italic', KeyU: 'underline', KeyK: 'link', Backslash: 'clear' }[code];
  if (cmd) { e.preventDefault(); fmt(cmd); }
}
/* Markup typed at the start of a line turns into what it means: "- " a list, "1. " a numbered one, "# " a heading. */
const AUTO = [[/^[-*]\s$/, 'ul'], [/^1[.)]\s$/, 'ol'], [/^\[\s?\]\s$/, 'task'], [/^#\s$/, 'h2'], [/^##\s$/, 'h3'], [/^###\s$/, 'h4'], [/^>\s$/, 'quote']];
function autoFormat() {
  const s = getSelection();
  if (!s.isCollapsed) return;
  const blk = inEd('p, li, div');
  if (!blk || blk === $('body')) return;
  const r = document.createRange();
  r.setStart(blk, 0); r.setEnd(s.anchorNode, s.anchorOffset);
  const before = r.toString().replace(/ /g, ' ');
  const hit = AUTO.find(([re]) => re.test(before));
  if (!hit || (blk.tagName === 'LI' && hit[1] !== 'task')) return;
  s.removeAllRanges(); s.addRange(r);
  document.execCommand('delete');
  const what = hit[1];
  if (what === 'quote') setQuote();
  else if (what[0] === 'h') setStyle(what);
  else if (what === 'task' && blk.tagName === 'LI') { blk.classList.add('task'); edChanged(); }
  else setList(what);
}
function edInput(e) {
  if (e.inputType === 'insertText' && e.data === ' ') autoFormat();
  if (e.inputType === 'insertParagraph') {
    // a new item in a checklist is a box to tick, not one already ticked
    const li = inEd('li');
    if (li) { const prev = li.previousElementSibling; if (prev && prev.classList.contains('task')) li.classList.add('task'); li.classList.remove('done'); }
  }
  edEmpty(); onEdit(); renderLinks();
}
/* Pasted pages keep the formatting the markup can hold and nothing else. */
function edPaste(e) {
  const d = e.clipboardData;
  if (!d) return;
  const html = d.getData('text/html'), text = d.getData('text/plain'), pics = [...d.files].filter(isPicture);
  if (pics.length && !text.trim()) { e.preventDefault(); return addPics(pics); }        // a copied picture; copied text can bring a picture of itself along
  if (!html && !text) return;
  e.preventDefault();
  if (!html) return exec('insertText', text);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const m = toMarkup(doc.body);
  if (m) { exec('insertHTML', md(m).replace(/ data-line="\d+"/g, '')); linksEditable(); showPics($('body')); }
}
/* Puts picture files into the text where the caret is. */
async function addPics(files) {
  const id = currentId;
  for (const f of files) {
    const a = await readImage(f, 2000), url = a && await assetUrl(a.id);
    if (!url) { await ask({ title: `Can't read ${f.name}`, only: true }); continue; }
    if (!editing || currentId !== id) return;
    const name = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
    exec('insertHTML', `<img class="pic" data-pic="${a.id}" src="${url}" alt="${esc(name === 'image' ? '' : name)}">`);
  }
}
/* A click on a checklist box ticks it; Ctrl+click on a link follows it. */
function edClick(e) {
  const li = e.target.closest('li.task');
  if (li && e.target === li && e.clientX < li.getBoundingClientRect().left) { li.classList.toggle('done'); return edChanged(); }
  const a = e.target.closest('a');
  if (!a || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  if (a.dataset.wiki) followWiki(a.dataset.wiki);
  else if (/^(https?:\/\/|mailto:)/i.test(a.getAttribute('href') || '')) window.open(a.getAttribute('href'), '_blank', 'noopener');
}
/* In the finished note, a click on a checklist box ticks that line of the text. */
function toggleTask(line) {
  const n = state.notes[currentId];
  if (!n) return;
  const lines = n.body.split('\n');
  const l = lines[line] || '', t = l.replace(/^((?:>\s?)*\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])\]/, (m, a, x) => a + (x === ' ' ? 'x' : ' ') + ']');
  if (t === l) return;
  lines[line] = t;
  edit(n, () => { n.body = lines.join('\n'); });
  changed(); renderNote();
}

/* ---------- files with a password ---------- */
/* The whole export is encrypted with AES-256-GCM, under a key made from the password with PBKDF2. The salt, the iv
   and the number of rounds are not secret and travel in the file. The password never does. It is kept on this device,
   with the game, only if you choose to save it. */
const LOCKED = 'lorebook-encrypted', KEY_ROUNDS = 600000;
/* Someone who has the file can try passwords as fast as their computers go, so a made one is too long to guess: 140 random bits. */
const PW_CHARS = '0123456789abcdefghjkmnpqrstvwxyz';      // 32 of them; i, l, o and u are left out as easy to misread
const makePassword = () => Array.from(crypto.getRandomValues(new Uint8Array(28)), b => PW_CHARS[b & 31]).join('').match(/.{4}/g).join('-');
async function keyFrom(password, salt, rounds) {
  // normalized, because Mac and Windows can type the same accented letter as different bytes
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encryptText(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt, KEY_ROUNDS), new TextEncoder().encode(text));
  const [s, i, data] = await Promise.all([salt, iv, buf].map(x => toB64(new Blob([x]))));
  if (!s || !i || !data) throw new Error('could not encode the file');
  return JSON.stringify({ format: LOCKED, version: 1, rounds: KEY_ROUNDS, salt: s, iv: i, data });
}
/* The parts of an encrypted file, or null if it is damaged. The rounds are capped so a bad file cannot hang the page. */
function readLocked(f) {
  try {
    const p = { rounds: f.rounds, salt: fromB64(f.salt), iv: fromB64(f.iv), data: fromB64(f.data) };
    return f.version === 1 && Number.isInteger(p.rounds) && p.rounds > 0 && p.rounds <= 5e6 && p.salt.length === 16 && p.iv.length === 12 ? p : null;
  } catch (e) { return null; }
}
/* Throws if the password is wrong or the file was changed; the two cannot be told apart. */
async function decryptText(p, password) {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: p.iv }, await keyFrom(password, p.salt, p.rounds), p.data));
}

/* ---------- export ---------- */
let exportTarget = null;
/* Exporting is publishing: each note that changed gets a new version id, and is then counted as shared. */
function buildExport(notes, scope, withMaps) {
  const layout = {};
  for (const n of notes) {
    const h = hashOf(n);
    if (n.syncedHash !== h || !n.history.length) { n.history = trimHist([...n.history, newRev(n.history)]); keepRev(n.id, last(n.history), n, n.history); }
    n.syncedHash = h; delete n.base;
    if (state.layout[n.id]) layout[n.id] = state.layout[n.id];
  }
  const g = currentGame();
  const data = {
    format: 'lorebook', version: 4, game: { id: g.id, title: g.title }, exportedAt: Date.now(), exportedBy: meta.name,
    code: versionCode(), scope,
    notes: notes.map(n => ({ id: n.id, title: n.title, parent: n.parent, tags: n.tags, links: n.links, color: n.color, body: n.body,
      createdAt: n.createdAt, updatedAt: n.updatedAt, editedBy: n.editedBy, history: n.history, undeleted: n.undeleted })),
    deleted: state.deleted, layout, order: state.order
  };
  if (withMaps) { data.maps = state.maps; data.mapsGone = state.mapsGone; data.timelines = state.timelines; data.timelinesGone = state.timelinesGone; }
  return data;
}
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
function download(text, ...name) {
  const d = new Date(), date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = ['lorebook', ...name, date].join('-') + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function openExport() {
  const total = allNotes().length, lines = lineList().length, maps = mapList().length + lines, cur = state.notes[activeId()];
  if (!total && !maps) { ask({ title: 'Nothing to export yet', only: true }); return; }
  const sub = cur ? descendants(cur.id).length : 0, name = cur ? cur.title || 'Untitled' : '';
  exportTarget = cur ? cur.id : null;
  $('exSubRow').hidden = !sub; $('exSub').textContent = `“${name}” and what is inside`;
  $('exNoteRow').hidden = !cur; $('exNote').textContent = `Only “${name}”`;
  $('exMapsText').textContent = lines ? lines < maps ? 'Maps and timelines' : 'Timelines' : 'Maps';
  $('exMapsRow').hidden = !maps; $('exMaps').checked = true; $('exMaps').disabled = false;
  const saved = currentGame().password || '';
  $('exPass').value = saved; $('exSave').checked = !!saved;
  document.querySelector('input[name=scope][value=all]').checked = true;
  $('exportDlg').showModal();
}
async function doExport() {
  const password = $('exPass').value.trim(), g = currentGame(), keep = $('exSave').checked;      // trimmed, as the one typed on import is
  $('exPass').value = '';
  const scope = document.querySelector('input[name=scope]:checked').value, n = state.notes[exportTarget];
  let notes = allNotes(), label = 'all', what = 'everything';
  if (scope === 'note' && n) { notes = [n]; label = n.title || 'note'; what = `“${n.title || 'Untitled'}”`; }
  else if (scope === 'sub' && n) { notes = [n, ...descendants(n.id).map(id => state.notes[id])]; label = n.title || 'notes'; what = `“${n.title || 'Untitled'}” and what is inside`; }
  const withMaps = label === 'all' && $('exMaps').checked && mapList().length + lineList().length > 0;
  forgetMerge();                                      // once others may have it, a merge can no longer be undone here alone
  const data = buildExport(notes, notes.length === allNotes().length ? 'all' : 'part', withMaps);
  const pics = [...(withMaps ? mapList().map(m => m.img).filter(Boolean) : []), ...notes.flatMap(x => picsIn(x.body))];
  if (pics.length) data.assets = await packAssets(pics);
  const text = JSON.stringify(data);
  if (password) {
    let locked;
    try { locked = await encryptText(text, password); } catch (e) { await ask({ title: "Couldn't encrypt the file", text: 'Nothing was exported.', only: true }); return; }
    download(locked, 'encrypted');                    // no titles in the name, since anyone can read it
  } else download(text, slug(data.game.title) || 'game', slug(label) || 'notes');
  if (!keep) delete g.password; else if (password) setPassword(g, password);
  logEvent(`Exported ${what}${withMaps && mapList().length ? ', with maps' : ''}${withMaps && lineList().length ? ', with timelines' : ''}${password ? ', encrypted' : ''}`);
  save();
}
function openSettings() {
  $('name').value = meta.name;
  renderThemes();
  $('logBox').hidden = !state.log.length;
  $('logList').innerHTML = state.log.map(e => `<li><span class="when">${esc(fmtDate(e.t))}</span><span>${esc(e.text)}</span></li>`).join('');
  renderDesk().then(() => { if (!$('setDlg').open && !document.querySelector('dialog[open]')) $('setDlg').showModal(); });
}
function renderThemes() {
  $('themes').innerHTML = THEMES.map(([k, name, c]) => `<button type="button" data-theme="${k}" aria-pressed="${k === meta.theme}"><i style="background:${c}"></i>${name}</button>`).join('');
}
