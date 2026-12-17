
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
    $('askOk').textContent = o.ok || 'OK'; $('askOk').className = o.danger ? 'danger' : 'primary';
    $('askAlt').hidden = !o.alt; $('askAlt').textContent = o.alt || '';
    $('askCancel').hidden = !!o.only;
    askDone = v => { askDone = null; if (d.open) d.close(); res(v === 'ok' ? (typed ? inp.value.trim() : true) : v === 'alt' ? 'alt' : null); };
    d.showModal();
    if (typed) { inp.focus(); inp.select(); }
  });
}
let toastTimer = 0;
function toast(text, undo) {
  $('toastText').textContent = text;
  $('toastUndo').hidden = !undo;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  if (!undo) toastTimer = setTimeout(hideToast, 6000);
}
function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; }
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
  for (const [b, m] of [['gameBtn', 'gameMenu'], ['mapBtn', 'mapMenu']]) { $(m).hidden = true; $(b).setAttribute('aria-expanded', 'false'); }
  $('graphKeys').hidden = true; $('keysBtn').setAttribute('aria-expanded', 'false');
}

/* ---------- games ---------- */
function renderGame() {
  const g = currentGame();
  $('gameName').textContent = g.title;
  document.title = g.title + ' · Lorebook';
  if (document.activeElement !== $('homeTitle')) $('homeTitle').value = g.title === NO_NAME ? '' : g.title;
}
const gameMenuHtml = () => meta.games.map(g =>
  `<button role="menuitemradio" aria-checked="${g.id === meta.current}" data-game="${g.id}"><span class="t">${esc(g.title)}</span>${g.id === meta.current ? icon('check') : ''}</button>`).join('') +
  '<hr><button role="menuitem" data-do="new">New game</button><button role="menuitem" data-do="rename">Rename</button><button role="menuitem" data-do="delete">Delete</button>';
function switchGame(id, dropOld) {
  if (!dropOld) saveNow();
  meta.current = id;
  state = readGame(id);
  currentId = null; editing = false; query = ''; $('search').value = '';
  undoSnap = null; hideToast();
  resetGraph(); resetWorld();
  index(); renderGame();
  setView(meta.view, true);
  renderNote(); saveNow();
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
async function deleteGame() {
  const g = currentGame(), n = Object.keys(state.notes).length, m = Object.keys(state.maps).length;
  const what = [n ? plural(n, 'note') : '', m ? plural(m, 'map') : ''].filter(Boolean).join(' and ');
  const ok = await ask({ title: `Delete “${g.title}”?`, text: what ? `Its ${what} will be removed from this computer.` : '', ok: 'Delete', danger: true });
  if (!ok) return;
  meta.games = meta.games.filter(x => x.id !== g.id);
  if (!meta.games.length) meta.games.push({ id: uid(), title: NO_NAME });
  switchGame(meta.games[0].id, true);
  try { localStorage.removeItem(GAME_KEY + g.id); } catch (e) {}
}

/* ---------- sidebar ---------- */
/* The note the list should mark: the one open, the one selected in the graph, or the one picked on the map. */
const activeId = () => meta.view === 'graph' ? G.sel : meta.view === 'map' ? worldNote() : currentId;
const matches = (n, q) => (n.title + '\n' + n.tags.join(' ') + '\n' + n.body).toLowerCase().includes(q);
function renderSide() {
  const q = query.trim().toLowerCase(), act = activeId();
  let html = '';
  if (q) {
    const hits = allNotes().filter(n => matches(n, q)).sort((a, b) => byName(a.title || 'Untitled', b.title || 'Untitled'));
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
  $('pageView').hidden = v !== 'pages'; $('graphView').hidden = v !== 'graph'; $('mapView').hidden = v !== 'map';
  $('viewPages').setAttribute('aria-selected', v === 'pages'); $('viewGraph').setAttribute('aria-selected', v === 'graph'); $('viewMap').setAttribute('aria-selected', v === 'map');
  if (v === 'graph') showGraph();
  else if (v === 'map') showWorld();
  else if (!keep && from === 'graph' && G.sel && G.sel !== currentId && state.notes[G.sel]) return openNote(G.sel);
  renderSide(); save();
}
function fillEditor() {
  const n = state.notes[currentId];
  if (!n) return;
  $('title').value = n.title; $('tags').value = n.tags.join(', '); $('body').value = n.body;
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
function treeOptions(first, skip, selected) {
  let o = `<option value="">${first}</option>`;
  const walk = (id, d) => {
    if (skip(id) === 'branch') return;
    if (!skip(id)) o += `<option value="${id}"${id === selected ? ' selected' : ''}>${'   '.repeat(d)}${esc(titleOf(id))}</option>`;
    for (const k of T.kids[id]) walk(k, d + 1);
  };
  for (const id of T.roots) walk(id, 0);
  return o;
}
/* The first line or two of a note's text, without the markup. */
function snippet(body) {
  return body.replace(/\[\[([^\[\]\n|]+)(?:\|([^\[\]\n]*))?\]\]/g, (m, t, l) => l || t).replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, '$1')
    .replace(/^\s*(#{1,4}|>|[-*+]|\d+[.)])\s+/gm, '').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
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
  $('tagrow').innerHTML = editing ? '' : n.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('');
  $('editWrap').hidden = !editing; $('view').hidden = editing; $('fields').hidden = !editing;
  $('toggle').textContent = editing ? 'Done' : 'Edit';
  $('toggle').className = editing ? 'primary' : '';
  $('showOnMap').hidden = !noteMarks(n.id).length;
  if (editing) {
    const inside = new Set(descendants(n.id));
    $('parent').innerHTML = treeOptions('Nothing', id => id === n.id || inside.has(id) ? 'branch' : false, T.parent[n.id]);
    $('swatches').innerHTML = `<button class="auto" data-c="" aria-pressed="${n.color == null}">Auto</button>` +
      PALETTE.map((c, i) => `<button data-c="${i}" aria-pressed="${n.color === i}" aria-label="${PALETTE_NAMES[i]}" title="${PALETTE_NAMES[i]}" style="--c:${c}"></button>`).join('');
  } else {
    $('view').innerHTML = md(n.body);
  }
  $('insideList').innerHTML = T.kids[n.id].map(id => cardHtml(id)).join('') + addCard(n.id);
  // one row of linked notes: the ones this note points at, then the ones that point at it
  const out = n.links.filter(l => state.notes[l]);
  const back = allNotes().filter(o => o.id !== n.id && !out.includes(o.id) && outLinks(o).has(n.id)).map(o => o.id);
  let row = '';
  if (editing) {
    row = out.map(l => `<span class="chip">${linkTo(l, '')}<button class="x" data-unlink="${l}" aria-label="Remove the link to ${esc(titleOf(l))}">${icon('x', 12)}</button></span>`).join('') +
      back.map(l => linkTo(l, 'chip')).join('') +
      `<select id="linkPick" aria-label="Link a note">${treeOptions('Link a note…', id => id === n.id || out.includes(id))}</select>`;
  } else row = out.concat(back).map(l => linkTo(l, 'chip')).join('');
  $('links').hidden = !row;
  $('links').innerHTML = row ? `<span class="lead" title="Linked notes">${icon('link', 15)}</span>` + row : '';
}
function onEdit() {
  const n = state.notes[currentId];
  if (!n) return;
  edit(n, () => {
    n.title = $('title').value; n.body = $('body').value;
    n.tags = [...new Set($('tags').value.split(',').map(s => s.trim().slice(0, 60)).filter(Boolean))].slice(0, 50);
  });
  changed();
}
/* Clicks inside the notes view: cards, crumbs, [[links]], the dashed "New note" card. A link to a note that does not exist creates it. */
function pageClick(e) {
  if (e.type === 'keydown' && e.key !== 'Enter') return;
  if (e.type === 'click') {
    const add = e.target.closest('[data-add]'), un = e.target.closest('[data-unlink]');
    if (add) return addNote(add.dataset.add || null);
    if (un) return removeLink(currentId, un.dataset.unlink);
  }
  const a = e.target.closest('a[data-id], a[data-wiki], a[data-home]');
  if (!a) return;
  e.preventDefault();
  if (a.dataset.home) return goHome();
  if (a.dataset.id) return openNote(a.dataset.id, false);
  const hit = findByTitle(a.dataset.wiki);
  if (hit) return openNote(hit.id, false);
  const made = createNote({ title: a.dataset.wiki.slice(0, 300), parent: T.parent[currentId] || null });
  changed();
  openNote(made.id, true);
}

/* ---------- export ---------- */
let exportTarget = null;
/* Exporting is publishing: each note that changed gets a new version id, and is then counted as shared. */
function buildExport(notes, scope, withMaps) {
  const layout = {};
  for (const n of notes) {
    const h = hashOf(n);
    if (n.syncedHash !== h || !n.history.length) { n.history.push(newRev()); if (n.history.length > 60) n.history = n.history.slice(-60); }
    n.syncedHash = h; delete n.base;
    if (state.layout[n.id]) layout[n.id] = state.layout[n.id];
  }
  const g = currentGame();
  const data = {
    format: 'lorebook', version: 4, game: { id: g.id, title: g.title }, exportedAt: Date.now(), exportedBy: meta.name,
    code: versionCode(), scope,
    notes: notes.map(n => ({ id: n.id, title: n.title, parent: n.parent, tags: n.tags, links: n.links, color: n.color, body: n.body,
      createdAt: n.createdAt, updatedAt: n.updatedAt, editedBy: n.editedBy, history: n.history })),
    deleted: state.deleted, layout
  };
  if (withMaps) { data.maps = state.maps; data.mapsGone = state.mapsGone; }
  return data;
}
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
function download(data, label) {
  const d = new Date(), date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = ['lorebook', slug(data.game.title) || 'game', slug(label) || 'notes', date].join('-') + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function openExport() {
  const total = allNotes().length, maps = mapList().length, cur = state.notes[activeId()];
  if (!total && !maps) { ask({ title: 'Nothing to export yet', only: true }); return; }
  const sub = cur ? descendants(cur.id).length : 0, name = cur ? cur.title || 'Untitled' : '';
  exportTarget = cur ? cur.id : null;
  $('exSubRow').hidden = !sub; $('exSub').textContent = `“${name}” and what is inside`;
  $('exNoteRow').hidden = !cur; $('exNote').textContent = `Only “${name}”`;
  $('exMapsRow').hidden = !maps; $('exMaps').checked = true; $('exMaps').disabled = false;
  document.querySelector('input[name=scope][value=all]').checked = true;
  $('exportDlg').showModal();
}
async function doExport() {
  const scope = document.querySelector('input[name=scope]:checked').value, n = state.notes[exportTarget];
  let notes = allNotes(), label = 'all', what = 'everything';
  if (scope === 'note' && n) { notes = [n]; label = n.title || 'note'; what = `“${n.title || 'Untitled'}”`; }
  else if (scope === 'sub' && n) { notes = [n, ...descendants(n.id).map(id => state.notes[id])]; label = n.title || 'notes'; what = `“${n.title || 'Untitled'}” and what is inside`; }
  const withMaps = label === 'all' && $('exMaps').checked && mapList().length > 0;
  const data = buildExport(notes, notes.length === allNotes().length ? 'all' : 'part', withMaps);
  if (withMaps) data.assets = await packAssets(mapList().map(m => m.img).filter(Boolean));
  download(data, label);
  logEvent(`Exported ${what}${withMaps ? ', with maps' : ''}`);
  save();
}
function openSettings() {
  $('name').value = meta.name;
  renderThemes();
  $('logBox').hidden = !state.log.length;
  $('logList').innerHTML = state.log.map(e => `<li><span class="when">${esc(fmtDate(e.t))}</span><span>${esc(e.text)}</span></li>`).join('');
  $('setDlg').showModal();
}
function renderThemes() {
  $('themes').innerHTML = THEMES.map(([k, name, c]) => `<button type="button" data-theme="${k}" aria-pressed="${k === meta.theme}"><i style="background:${c}"></i>${name}</button>`).join('');
}
