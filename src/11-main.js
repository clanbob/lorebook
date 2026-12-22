
/* ---------- wiring ---------- */
$('viewPages').onclick = () => { if (meta.view === 'pages') goHome(); else setView('pages'); };
$('viewGraph').onclick = () => setView('graph');
$('viewMap').onclick = () => setView('map');
$('viewTime').onclick = () => setView('time');
$('gameBtn').onclick = () => toggleMenu($('gameBtn'), $('gameMenu'), gameMenuHtml);
$('gameMenu').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  closeMenus();
  if (b.dataset.game) { if (b.dataset.game !== meta.current) switchGame(b.dataset.game); }
  else if (b.dataset.do === 'new') newGame();
  else if (b.dataset.do === 'rename') renameGame();
  else if (b.dataset.do === 'sort') sortAll();
  else if (b.dataset.do === 'delete') deleteGame();
};
document.addEventListener('click', e => {
  if (!e.target.closest('.gamebox, #keysBtn, #graphKeys')) closeMenus();
  if (PK && !e.target.closest('#pinPick, #markBar, #world, #tlBoard, #timeEdit, #timeTools')) closePinPick();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenus(); closePinPick(); closeColorMenu(); } });

/* Right-clicks. What is under the pointer decides what the menu offers: { rows, el }, 'done' when there is nothing more to do, or null
   to leave it to the browser, as in a text, where that has spelling and paste. keyed: asked for with the keyboard, so about what is selected. */
function contextAt(t, x, y, keyed) {
  if (t.closest('dialog, input, textarea, select, [contenteditable], a[href], #linkPop, #pinPick, #toast')) return null;
  const s = getSelection(), top = t.closest('#gameBtn, #mapBtn, #timeBtn'), row = t.closest('#tree .row'), link = t.closest('a[data-id], a[data-wiki]');
  if (!s.isCollapsed && t.closest('.prose') && s.containsNode(t, true)) return null;      // copying what is selected
  if (top) { top.click(); return 'done'; }
  if (row) return { rows: noteMenu(row.dataset.id), el: row };
  if (t.closest('#tree')) return { rows: listMenu() };
  const n = link && (link.dataset.id ? state.notes[link.dataset.id] : findByTitle(link.dataset.wiki));
  if (n) return { rows: noteMenu(n.id), el: link };
  if (!desk && t.closest('img')) return null;
  if (t.closest('#pageView')) return { rows: state.notes[currentId] ? noteMenu(currentId) : listMenu() };
  if (t.closest('#insp')) return { rows: noteMenu(G.sel) };
  if (t.closest('#graph')) {
    if (ptr) graphUp({}, true);
    if (G.pick) { endPick(); return 'done'; }
    const id = keyed ? G.sel : idOf(nodeAt(t));
    commitRename(false);
    const g = id && G.byId.has(id) ? id : null;
    return { rows: graphMenu(g, x, y), el: g && $('nodes').querySelector(`[data-id="${g}"]`) };
  }
  if (t.closest('#world') && curMap()) {
    if (W.ptr) worldUp({}, true);
    const el = keyed ? W.sel && $('wmarks').querySelector(`[data-id="${W.sel}"]`) : markAt(x, y);
    return { rows: worldMenu(el && el.getAttribute('data-id'), x, y), el };
  }
  if (t.closest('#tlBoard') && curLine()) {
    if (TL.ptr) lineUp({}, true);
    if (TL.arm) { TL.arm = null; moveLineGhost(null); renderSide(); return 'done'; }
    const at = t.closest('[data-id], [data-row]'), id = keyed ? TL.sel : at && (at.dataset.id || at.dataset.row) || null;
    selectLine(null);                                    // what was being typed in its form counts, and may move things
    const it = id && curLine().items[id];
    return { rows: lineMenu(it ? id : null, x, y), el: it && (it.k === 'r' ? $('tlLabels').querySelector(`[data-row="${id}"]`) : (TL.els.get(id) || {}).el) };
  }
  return null;
}
document.addEventListener('contextmenu', e => {
  let t = e.target;
  if (t.closest('#ctxMenu')) { e.preventDefault(); return; }
  if (CM) { closeContext(); t = document.elementFromPoint(e.clientX, e.clientY) || document.body; }
  if (!started) return;
  const keyed = e.pointerType === '' && e.button !== 2 && !e.ctrlKey, hit = contextAt(t, e.clientX, e.clientY, keyed);
  if (!hit) return;
  e.preventDefault();
  if (hit === 'done') return;
  const r = keyed && (hit.el || t).getBoundingClientRect();
  if (r) openContext(hit.el ? r.left + 12 : e.clientX, hit.el ? r.bottom - 4 : e.clientY, hit.rows, hit.el); else openContext(e.clientX, e.clientY, hit.rows, hit.el);
});
$('ctxBack').addEventListener('pointerdown', e => { if (!e.target.closest('#ctxMenu')) { e.preventDefault(); closeContext(true); } });
$('ctxBack').addEventListener('wheel', () => closeContext(true), { passive: true });
$('ctxMenu').addEventListener('click', contextClick);
$('ctxMenu').addEventListener('keydown', contextKey);
window.addEventListener('blur', () => closeContext());
window.addEventListener('resize', () => closeContext());
$('search').oninput = e => setSearch(e.target.value);
$('newNote').onclick = () => addNote(newNoteTarget());
$('homeTitle').oninput = e => setGameTitle(e.target.value);
$('homeTitle').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };

/* the list: click, keys, dragging a note onto another to move it inside, between two to put it there, or onto the map to place it */
const tree = $('tree');
let dragId = null;
const clearDrop = () => { tree.classList.remove('droproot'); for (const r of tree.querySelectorAll('.drop, .before, .after')) r.classList.remove('drop', 'before', 'after'); };
/* Where a dragged note would land: near a row's top edge before it, near its bottom edge after it, in the middle inside it. */
function dropSpot(e) {
  const row = e.target.closest('.row');
  if (!row) return { row: null, to: null, before: null, how: 'root' };
  const id = row.dataset.id, r = row.getBoundingClientRect(), y = (e.clientY - r.top) / r.height, up = T.parent[id] || null;
  if (y < 0.28) return { row, to: up, before: id, how: 'before' };
  if (y <= 0.72) return { row, to: id, before: null, how: 'drop' };
  if (T.kids[id].length && !state.collapsed[id]) return { row, to: id, before: T.kids[id].find(k => k !== dragId) || null, how: 'after' };      // under an open note is its first place
  const list = (up ? T.kids[up] : T.roots).filter(k => k !== dragId);
  return { row, to: up, before: list[list.indexOf(id) + 1] || null, how: 'after' };
}
const canDrop = s => (!s.row || s.row.dataset.id !== dragId) && canMove(dragId, s.to) && ((s.how !== 'root' && s.how !== 'drop') || (T.parent[dragId] || null) !== s.to);
tree.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'), row = e.target.closest('.row');
  if (!b || !row) return;
  const id = row.dataset.id, act = b.dataset.act;
  if (act === 'toggle') { if (state.collapsed[id]) delete state.collapsed[id]; else state.collapsed[id] = 1; save(); renderSide(); }
  else if (act === 'add') addNote(id);
  else goTo(id);
});
tree.addEventListener('dblclick', e => {
  const row = e.target.closest('.row');
  if (row && meta.view !== 'pages' && e.target.closest('.open')) openNote(row.dataset.id);
});
tree.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('open')) { e.preventDefault(); goTo(e.target.parentElement.dataset.id); }
});
tree.addEventListener('dragstart', e => {
  const row = e.target.closest ? e.target.closest('.row[draggable]') : null;
  if (!row) return;
  dragId = row.dataset.id;
  e.dataTransfer.effectAllowed = 'copyMove';
  e.dataTransfer.setData('text/plain', '[[' + titleOf(dragId) + ']]');     // dropped into a note's text, it becomes a link
});
tree.addEventListener('dragover', e => {
  if (!dragId || query.trim()) return;
  const s = dropSpot(e);
  clearDrop();
  if (!canDrop(s)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  if (s.row) s.row.classList.add(s.how); else tree.classList.add('droproot');
});
tree.addEventListener('dragleave', e => { if (!tree.contains(e.relatedTarget)) clearDrop(); });
tree.addEventListener('drop', e => {
  if (!dragId || query.trim()) return;
  e.preventDefault();
  const s = dropSpot(e), id = dragId, ok = canDrop(s);
  dragId = null; clearDrop();
  if (!ok) return;
  if (s.how === 'before' || s.how === 'after') arrange(id, s.to, s.before); else moveNote(id, s.to);
});
tree.addEventListener('dragend', () => { dragId = null; clearDrop(); });

/* the notes view */
for (const id of ['title', 'tags']) $(id).oninput = onEdit;

/* the note editor */
buildToolbar();
document.execCommand('defaultParagraphSeparator', false, 'p');
$('body').addEventListener('input', edInput);
$('body').addEventListener('keydown', edKey);
$('body').addEventListener('paste', edPaste);
$('body').addEventListener('click', edClick);
$('body').addEventListener('blur', closeSuggest);
$('linkPop').addEventListener('mousedown', e => e.preventDefault());                                       // and keep it while picking a note
$('linkPop').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) takeSuggest(+b.dataset.i); });
document.addEventListener('selectionchange', () => {
  suggest();
  const s = getSelection();
  if (s.rangeCount && $('body').contains(s.anchorNode)) { edRange = s.getRangeAt(0).cloneRange(); edState(); }
});
$('fmtBar').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });   // keep the caret in the text
$('fmtBar').addEventListener('click', e => { const b = e.target.closest('button[data-f]'); if (b && !b.disabled) fmt(b.dataset.f); });
$('fmtBar').addEventListener('change', e => { if (e.target.id === 'fStyle') setStyle(e.target.value); });
$('colorMenu').addEventListener('mousedown', e => e.preventDefault());
$('colorMenu').addEventListener('click', e => { const b = e.target.closest('button[data-color]'); if (b) setColor(b.dataset.color); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('#colorMenu, #fColor')) closeColorMenu(); });
let titleBefore = '';
$('title').addEventListener('focus', () => { titleBefore = $('title').value; });
$('title').addEventListener('keydown', e => { if (e.key === 'Enter' && editing) { e.preventDefault(); $('body').focus(); } });
$('title').addEventListener('change', () => {
  const n = state.notes[currentId];
  if (!n) return;
  if (renameLinks(titleBefore, n.title)) { setBody(n.body); changed(); renderNote(); }
  titleBefore = n.title;
});
$('parent').onchange = e => moveNote(currentId, e.target.value || null);
$('swatches').onclick = e => {
  const b = e.target.closest('button');
  if (b && state.notes[currentId]) colorNote(currentId, b.dataset.c === '' ? null : +b.dataset.c);
};
$('toggle').onclick = () => { editing = !editing; fillEditor(); renderNote(); if (editing) $('body').focus(); };
$('del').onclick = () => deleteNote(currentId);
$('showHist').onclick = () => openHistory(currentId);
$('hsList').onclick = e => { const b = e.target.closest('button[data-i]'); if (b && HS) { HS.sel = +b.dataset.i; renderHistory(); } };
$('hsClose').onclick = () => $('histDlg').close();
$('hsBack').onclick = bringBack;
$('showInGraph').onclick = () => showInGraph(currentId);
$('showOnMap').onclick = () => showNoteOnMap(currentId);
$('pageView').addEventListener('click', pageClick);
$('pageView').addEventListener('keydown', pageClick);

/* the graph */
svg.addEventListener('pointerdown', graphDown);
svg.addEventListener('pointermove', graphMove);
svg.addEventListener('pointerup', e => graphUp(e, false));
svg.addEventListener('pointercancel', e => graphUp(e, true));
svg.addEventListener('pointerleave', () => { if (!ptr) setHover(null); });
svg.addEventListener('wheel', graphWheel, { passive: false });
svg.addEventListener('keydown', graphKey);
const zoomBy = f => { const r = svg.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, f); };
$('zoomOut').onclick = () => zoomBy(1 / 1.3);
$('zoomIn').onclick = () => zoomBy(1.3);
$('zoomFit').onclick = () => fit(true);
$('tidy').onclick = tidyUp;
$('keysBtn').onclick = () => { const open = $('graphKeys').hidden; closeMenus(); $('graphKeys').hidden = !open; $('keysBtn').setAttribute('aria-expanded', open); };
$('pickCancel').onclick = endPick;
$('pickTop').onclick = () => { const p = G.pick; endPick(); if (p) moveNote(p.id, null); };
$('rename').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); commitRename(false, true); }
  else if (e.key === 'Escape') { e.preventDefault(); commitRename(true, true); }
  else if (e.key === 'Tab') {                     // name it, then carry straight on with a note inside it
    e.preventDefault();
    const id = G.renaming && G.renaming.id;
    commitRename(false, true);
    if (id && state.notes[id]) addBranch(id);
  }
});
$('rename').addEventListener('blur', () => commitRename(false));
$('insp').addEventListener('click', e => {
  const id = G.sel, act = e.target.closest('[data-act]'), un = e.target.closest('[data-unlink]'), a = e.target.closest('a[data-id], a[data-wiki]');
  if (!id) return;
  if (un) return removeLink(id, un.dataset.unlink);
  if (a) {
    e.preventDefault();
    const hit = a.dataset.id ? state.notes[a.dataset.id] : findByTitle(a.dataset.wiki);
    if (hit) { selectNode(hit.id); centerOn(hit.id); }
    return;
  }
  if (!act) return;
  const k = act.dataset.act;
  if (k === 'open') openNote(id, false);
  else if (k === 'branch') addBranch(id);
  else if (k === 'link' || k === 'move') startPick(k);
  else if (k === 'unpin') floatNode(id);
  else if (k === 'delete') deleteNote(id);
});

/* the map */
let imgFor = null;                                // which map the next chosen picture is for; nothing means a new map, 'note' the note being edited
const pickImage = into => { imgFor = into || null; $('imgFile').click(); };
world.addEventListener('pointerdown', worldDown);
world.addEventListener('pointermove', worldMove);
world.addEventListener('pointerup', e => worldUp(e, false));
world.addEventListener('pointercancel', e => worldUp(e, true));
world.addEventListener('pointerleave', () => { if (!W.ptr) moveGhost(null); });
world.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
world.addEventListener('wheel', worldWheel, { passive: false });
world.addEventListener('keydown', worldKey);
world.addEventListener('keyup', e => { if (e.key === ' ') { W.space = false; world.classList.remove('grab'); } });
world.addEventListener('blur', () => { W.space = false; world.classList.remove('grab'); });
world.addEventListener('dragover', e => { if (dragId && curMap()) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
world.addEventListener('drop', e => {
  if (!dragId || !curMap()) return;
  e.preventDefault();
  const id = dragId;
  dragId = null;
  placeNote(id, toMap(e.clientX, e.clientY));
});
$('mapBtn').onclick = () => toggleMenu($('mapBtn'), $('mapMenu'), mapMenuHtml);
$('mapMenu').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  closeMenus();
  if (b.dataset.map) { if (b.dataset.map !== state.curMap) openMap(b.dataset.map); }
  else if (b.dataset.do === 'new') createMap('', null);
  else if (b.dataset.do === 'image') pickImage(state.curMap);
  else if (b.dataset.do === 'rename') renameMap();
  else if (b.dataset.do === 'delete') deleteMap();
};
$('mapFromImage').onclick = () => pickImage(null);
$('mapBlank').onclick = () => createMap('', null);
$('imgFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { if (imgFor === 'note') addPics([f]); else imageToMap(f, imgFor); } };
$('mapTools').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tool) setTool(b.dataset.tool);
  else if (b.id === 'mapUndo') undoMap();
  else if (b.id === 'mapRedo') redoMap();
  else if (b.id === 'mapFit') fitWorld();
  world.focus({ preventScroll: true });
};
$('toolOpts').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.stamp) W.stamp = b.dataset.stamp;
  else if (b.dataset.ink) W.ink = +b.dataset.ink;
  else if (b.dataset.pen) W.pen = +b.dataset.pen;
  renderToolOpts();
  world.focus({ preventScroll: true });
};
$('toolOpts').oninput = e => { if (e.target.id === 'stampSize') W.size = +e.target.value; };
$('markBar').onclick = markBarClick;

/* the timeline */
board.addEventListener('pointerdown', lineDown);
board.addEventListener('pointermove', lineMove);
board.addEventListener('pointerup', e => lineUp(e, false));
board.addEventListener('pointercancel', e => lineUp(e, true));
board.addEventListener('pointerleave', () => { if (!TL.ptr) moveLineGhost(null); });
board.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
board.addEventListener('dblclick', lineDouble);
board.addEventListener('wheel', lineWheel, { passive: false });
board.addEventListener('keydown', lineKey);
board.addEventListener('dragover', e => { if (dragId && curLine()) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; moveLineGhost(e, dragId); } });
board.addEventListener('dragleave', e => { if (!board.contains(e.relatedTarget)) moveLineGhost(null); });
board.addEventListener('drop', e => {
  if (!dragId || !curLine()) return;
  e.preventDefault();
  const id = dragId, at = lineSpot(e.clientX, e.clientY);
  dragId = null; moveLineGhost(null);
  addEvent({ x: at.x, r: at.r, n: id });
});
$('timeBtn').onclick = () => toggleMenu($('timeBtn'), $('timeMenu'), timeMenuHtml);
$('timeMenu').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  closeMenus();
  if (b.dataset.line) { if (b.dataset.line !== state.curTimeline) openLine(b.dataset.line); } else timeMenuDo(b.dataset.do);
};
$('timeNew').onclick = () => createLine();
$('timeTools').onclick = e => {
  const b = e.target.closest('button'), r = board.getBoundingClientRect(), mid = r.left + (r.width + gutter()) / 2;
  if (!b) return;
  board.focus({ preventScroll: true });
  ({ event: newEvent, era: addEra, row: addRow, undo: undoLine, redo: redoLine, fit: fitLine, in: () => zoomLine(mid, 1.4), out: () => zoomLine(mid, 1 / 1.4) })[b.dataset.do]();
};
$('timeEdit').onclick = timeEditClick;
$('timeEdit').addEventListener('change', e => {
  const f = e.target.dataset.f, id = $('timeEdit').dataset.id;
  if (!f) return;
  setLineField(id, f, e.target.value);
  if (curLine() && curLine().items[id]) e.target.value = curLine().items[id][f] || '';      // "312 to 320" was put in both
});
$('timeEdit').addEventListener('keydown', e => {
  if (!e.target.dataset.f) return;
  if (e.key === 'Enter') { e.preventDefault(); board.focus({ preventScroll: true }); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); selectLine(null); board.focus({ preventScroll: true }); }
});
$('pinInput').oninput = () => { if (PK) { PK.i = 0; renderPinList(); } };
$('pinInput').onkeydown = pinKey;
$('pinList').onclick = e => { const b = e.target.closest('button[data-i]'); if (b) choosePin(+b.dataset.i); };
document.addEventListener('paste', e => {          // a copied picture pasted while the map is showing
  if (meta.view !== 'map' || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
  const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(isPicture);
  if (f) { e.preventDefault(); imageToMap(f, null); }
});

/* files, dialogs, toast */
const isPicture = f => /^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(f.type);
async function takeFiles(files, at) {
  if (editing && meta.view === 'pages' && files.some(isPicture)) {        // dropped while writing: into the text, where they were let go
    const r = at && document.caretRangeFromPoint(at.x, at.y);
    if (r && $('body').contains(r.startContainer)) restoreRange(r);
    await addPics(files.filter(isPicture));
    files = files.filter(f => !isPicture(f));
  }
  for (const f of files.filter(isPicture)) await imageToMap(f, null);
  const rest = files.filter(f => !isPicture(f));
  if (rest.length) await importFiles(rest);
}
$('import').onclick = () => $('file').click();
$('file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) takeFiles(f); };
$('export').onclick = openExport;
$('exCancel').onclick = () => $('exportDlg').close();
$('exMake').onclick = () => { $('exPass').value = makePassword(); $('exSave').checked = true; $('exPass').focus(); $('exPass').select(); };
$('exportDlg').querySelector('form').onsubmit = e => { e.preventDefault(); $('exportDlg').close(); doExport(); };
$('exportDlg').addEventListener('change', e => {
  if (e.target.name !== 'scope') return;
  const all = e.target.value === 'all';
  $('exMaps').disabled = !all; $('exMaps').checked = all;
});
$('settings').onclick = openSettings;
$('shareBox').onclick = shareClick;
$('bkRestore').onclick = () => { const d = $('bkPick').value; $('setDlg').close(); if (d) restoreBackup(d); };
$('bkShow').onclick = () => desk.showBackups(meta.current);
$('verCheck').onclick = checkUpdate;
$('syncLine').onclick = syncClick;
$('aiLine').onclick = aiClick;
$('aiBox').onclick = aiBoxClick;
$('aiBox').onchange = aiSwitch;
$('aiDlg').querySelector('form').onsubmit = e => { e.preventDefault(); if (aiDone) aiDone('ok'); };
$('aiCancel').onclick = () => { if (aiDone) aiDone(null); };
$('aiNo').onclick = () => { if (aiDone) aiDone('no'); };
$('aiDlg').onclose = () => { if (!$('aiDlg').open && aiDone) aiDone(null); };            // closed with Escape
$('updateBtn').onclick = takeUpdate;
$('name').oninput = e => { meta.name = e.target.value.trim().slice(0, 60); save(); };
$('themes').onclick = e => {
  const b = e.target.closest('button[data-theme]');
  if (!b) return;
  meta.theme = b.dataset.theme;
  applyTheme(); renderThemes(); save();
};
$('askDlg').querySelector('form').onsubmit = e => { e.preventDefault(); if (askDone) askDone('ok'); };
$('askCancel').onclick = () => { if (askDone) askDone(null); };
$('askAlt').onclick = () => { if (askDone) askDone('alt'); };
$('askDlg').onclose = () => { if (!$('askDlg').open && askDone) askDone(null); };          // closed with Escape
$('toastUndo').onclick = () => { const f = undoFn; hideToast(); if (f) f(); };
$('toastClose').onclick = hideToast;
$('mgList').onclick = e => {
  const b = e.target.closest('button[data-i]');
  if (!b || !MG) return;
  MG.sel = +b.dataset.i;
  renderMergeList(); renderMergeDetail();
};
$('mgDetail').addEventListener('click', mergeClick);
$('mgDetail').addEventListener('input', e => {
  if (!MG || e.target.id !== 'mgManual') return;
  MG.plan.items[MG.sel].body.manual = e.target.value;
  renderMergeList(); renderMergeFoot();
});
$('mgMine').onclick = () => settleAll('mine');
$('mgTheirs').onclick = () => settleAll('theirs');
$('mgCancel').onclick = () => { if (reviewDone) reviewDone(false); };
$('mgApply').onclick = () => { if (reviewDone) reviewDone(true); };
$('mergeDlg').onclose = () => { if (!$('mergeDlg').open && reviewDone) reviewDone(false); };   // closed with Escape

let dragDepth = 0;
const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
window.addEventListener('dragenter', e => { if (hasFiles(e)) { dragDepth++; document.body.classList.add('dragging'); } });
window.addEventListener('dragleave', e => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0; document.body.classList.remove('dragging');
  if (!document.querySelector('dialog[open]')) takeFiles([...e.dataTransfer.files], { x: e.clientX, y: e.clientY });
});
window.addEventListener('resize', () => { if (meta.view === 'map') { placeMarkBar(); placePinPick(); } else if (meta.view === 'time' && curLine()) { layLine(); placeLine(); } });
window.addEventListener('beforeunload', leaving);
$('lockDlg').addEventListener('cancel', e => e.preventDefault());
$('lockDlg').onclose = () => { if (LK.cover) lockCover(); };           // nothing closes it but the password; if something does, it comes back
$('lockBox').onclick = lockClick;
$('lockBox').onchange = shotsClick;

/* ---------- start ---------- */
function start() {
  loadAll();
  started = true;
  applyTheme();
  index();
  renderGame();
  setView(meta.view, true);
  renderNote();
  saveNow();
  setTimeout(assetGC, 5000);
  startDesk();
  if (location.search === '?stayed') toast("Couldn't set the password");
}
for (const [id, ic] of [['zoomOut', 'minus'], ['zoomIn', 'plus'], ['zoomFit', 'fit'], ['tidy', 'tidy'], ['keysBtn', 'keys'], ['toastClose', 'x'], ['settings', 'gear'],
  ['showOnMap', 'pin'], ['showInGraph', 'graph'], ['showHist', 'history'], ['del', 'trash'], ['bkShow', 'folder'], ['mapUndo', 'undo'], ['mapRedo', 'redo'], ['mapFit', 'fit'], ['timeUndo', 'undo'], ['timeRedo', 'redo'], ['timeOut', 'minus'], ['timeIn', 'plus'], ['timeFit', 'fit']]) $(id).innerHTML = icon(ic);
for (const b of document.querySelectorAll('#mapTools [data-tool]')) b.innerHTML = icon({ select: 'cursor', pin: 'pin', stamp: 'castle', pen: 'pen', erase: 'eraser' }[b.dataset.tool]);
for (const b of document.querySelectorAll('#insp [data-act]')) { const ic = { branch: 'plus', link: 'link', move: 'move', unpin: 'tack', delete: 'trash' }[b.dataset.act]; if (ic) b.innerHTML = icon(ic); }
$('gameBtn').insertAdjacentHTML('beforeend', icon('updown'));
$('mapBtn').insertAdjacentHTML('beforeend', icon('updown'));
$('timeBtn').insertAdjacentHTML('beforeend', icon('updown'));
if (desk) desk.onClosing(closeDesk);
if (lockAtStart()) startLocked().then(start); else start();
