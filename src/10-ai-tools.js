
/* ---------- what an AI can ask for ---------- */
/* Three kinds. AI_READS only look. AI_EDITS change the open game: each runs in one go and is undone as one (aiChange in 9-ai.js);
   what has to be fetched before is in AI_READY. AI_ACTS do the rest and look after themselves.
   The names and what each takes are described to the AI in electron/mcp-bridge.js. What guards the notes is left out on purpose:
   passwords, AI access itself, the shared folder, exporting, importing and updates are for you alone. */
const aiPath = id => pathOf(id).map(titleOf).join(' / ');
const aiTitle = id => { const t = titleOf(id), same = allNotes().filter(n => (n.title || 'Untitled').toLowerCase() === t.toLowerCase()); return same.length > 1 ? `${t} (id ${id})` : t; };
const aiHas = v => v !== undefined && v !== null;

/* ---------- checking what was asked ---------- */
function aiText(v, what, max, empty) {
  if (typeof v !== 'string') throw aiNo(`Give ${what} as text.`);
  const t = v.replace(/\s+/g, ' ').trim();
  if (!t && !empty) throw aiNo(`${what[0].toUpperCase() + what.slice(1)} cannot be empty.`);
  if (t.length > max) throw aiNo(`${what[0].toUpperCase() + what.slice(1)} can have at most ${max} characters.`);
  return t;
}
function aiBody(v) {
  if (typeof v !== 'string') throw aiNo('Give the text as text.');
  if (v.length > 2000000) throw aiNo('That text is too long for one note.');
  return v.replace(/\r\n?/g, '\n');
}
function aiList(v, what, max = 100) {
  const list = Array.isArray(v) ? v : aiHas(v) ? [v] : [];
  if (!list.length) throw aiNo(`Say which ${what}.`);
  if (list.length > max) throw aiNo(`At most ${max} ${what} at a time.`);
  return list;
}
const aiObjects = (v, what, max) => { const l = aiList(v, what, max); if (l.some(x => !x || typeof x !== 'object')) throw aiNo(`Give each of the ${what} with its own fields.`); return l; };
const aiTags = v => !aiHas(v) ? [] : [...new Set(aiList(v, 'tags', 50).map(t => String(t).replace(/[,\r\n]+/g, ' ').trim().slice(0, 60)).filter(Boolean))];
function aiColor(v) {
  if (!aiHas(v) || v === 'auto') return null;
  const i = PALETTE_NAMES.findIndex(n => n.toLowerCase() === String(v).toLowerCase());
  if (i < 0) throw aiNo(`Colors are ${PALETTE_NAMES.join(', ').toLowerCase()}, or auto.`);
  return i;
}
function aiPercent(v, what) {
  if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > 100) throw aiNo(`${what} is a number from 0 to 100, in percent of the map.`);
  return v / 100;
}
/* The note meant by its title or id. */
function aiNoteOf(t) {
  if (isId(t) && state.notes[t]) return state.notes[t];
  const key = String(t).trim().toLowerCase(), hits = allNotes().filter(n => (n.title.trim() || 'Untitled').toLowerCase() === key);
  if (!hits.length) throw aiNo(`No note is called “${t}”. Use list_notes or search_notes to find it.`);
  if (hits.length > 1) throw aiNo(`More than one note is called “${t}”. Use the id: ${hits.map(n => n.id + (aiPath(n.id) ? ` (in ${aiPath(n.id)})` : ' (at the top)')).join(', ')}`);
  return hits[0];
}
/* One to change, so not one you are writing in. When Lorebook is not in front, nobody is. */
function aiMine(t) {
  const n = typeof t === 'string' ? aiNoteOf(t) : t;
  if (editing && meta.view === 'pages' && currentId === n.id && document.hasFocus()) throw aiNo(`The person is writing in “${titleOf(n.id)}” right now. Nothing was changed. Try again later.`);
  return n;
}
/* The map or timeline meant by name, or the only one there is. */
function aiPick(list, name, what) {
  const names = list.map(x => x.name).join(', ');
  if (!list.length) throw aiNo(`This game has no ${what}s.`);
  if (typeof name !== 'string' || !name.trim()) { if (list.length === 1) return list[0]; throw aiNo(`Say which ${what}: ${names}`); }
  const hits = list.filter(x => x.id === name || x.name.toLowerCase() === name.trim().toLowerCase());
  if (!hits.length) throw aiNo(`No ${what} has that name. There is: ${names}`);
  if (hits.length > 1) throw aiNo(`More than one ${what} has that name. Use the id: ${hits.map(x => x.id).join(', ')}`);
  return hits[0];
}
const aiMap = name => aiPick(mapList(), name, 'map'), aiLine = name => aiPick(lineList(), name, 'timeline');
/* Something on a map or a timeline, by the start of its id, which is what the AI is shown. */
const aiShort = it => it.id.slice(0, 8);
function aiItem(board, ref) {
  const hits = typeof ref === 'string' && ref.length >= 6 ? Object.values(board.items).filter(it => it.id.startsWith(ref)) : [];
  if (hits.length !== 1) throw aiNo(`Nothing on “${board.name}” has the id “${ref}”. Read it again to see the ids.`);
  return hits[0];
}
/* Changes things on a map or timeline. On the open one, Ctrl+Z steps it back as it does yours. */
function aiBoard(b, changes) {
  if (!Object.keys(changes).length) return;
  if (b === curMap()) doOp(changes); else if (b === curLine()) doLine(changes); else { applyChanges(b, changes); forgetMerge(); }
}

/* ---------- looking ---------- */
function aiNote(n) {
  const out = outLinks(n), back = allNotes().filter(o => o.id !== n.id && outLinks(o).has(n.id)).map(o => o.id);
  const linked = [...new Set([...out, ...back])].map(aiTitle), dates = lineEvents(n.id).map(({ l, it }) => `${[dateText(it) || 'no date', it.name].filter(Boolean).join(', ')} (${l.name})`);
  return ['# ' + aiTitle(n.id), aiPath(n.id) && 'Inside: ' + aiPath(n.id), n.tags.length && 'Tags: ' + n.tags.join(', '), n.color != null && 'Color: ' + PALETTE_NAMES[n.color].toLowerCase(),
    T.kids[n.id].length && 'Holds: ' + T.kids[n.id].map(aiTitle).join(', '), linked.length && 'Linked: ' + linked.join(', '), dates.length && 'When: ' + dates.join('; '),
    noteMarks(n.id).length && 'On maps: ' + [...new Set(noteMarks(n.id).map(({ m }) => m.name))].join(', ')].filter(Boolean).join('\n') + '\n\n' + (n.body.trim() || '(no text)');
}
const aiAt = (m, x, y) => `${r1(x / m.w * 100)}, ${r1(y / m.h * 100)}`;
const aiVersion = async (note, version) => {
  const n = aiNoteOf(note), v = (await olderVersions(n)).find(x => String(x.t) === String(version));
  if (!v) throw aiNo('That note has no such version. Use list_note_versions to see them.');
  return { n, v };
};
const AI_READS = {
  list_notes() {
    const out = ['Game: ' + currentGame().title, ''], walk = (id, d) => {
      const n = state.notes[id];
      out.push('  '.repeat(d) + '- ' + aiTitle(id) + (n.tags.length ? ' [' + n.tags.join(', ') + ']' : ''));
      for (const k of T.kids[id]) walk(k, d + 1);
    };
    for (const id of T.roots) walk(id, 0);
    if (!T.roots.length) out.push('(no notes)');
    out.push('', 'Timelines: ' + (lineList().map(l => l.name).join(', ') || 'none'), 'Maps: ' + (mapList().map(m => m.name).join(', ') || 'none'));
    return out.join('\n');
  },
  read_notes({ notes }) {
    return aiList(notes, 'notes', 50).map(t => { try { return aiNote(aiNoteOf(t)); } catch (e) { if (e.ai) return e.ai; throw e; } }).join('\n\n---\n\n');
  },
  search_notes({ query: what }) {
    const q = aiText(what, 'what to look for', 200).toLowerCase(), hits = allNotes().filter(matcher(q)).sort((a, b) => byName(a.title || 'Untitled', b.title || 'Untitled'));
    if (!hits.length) return 'Nothing found.';
    return plural(hits.length, 'note') + (hits.length > 50 ? ', the first 50 are:' : ':') + '\n' + hits.slice(0, 50).map(n => {
      const at = n.body.toLowerCase().indexOf(q), path = aiPath(n.id);
      const near = at < 0 ? '' : (at > 60 ? '…' : '') + oneLine(n.body.slice(Math.max(0, at - 60), at + q.length + 100)) + (at + q.length + 100 < n.body.length ? '…' : '');
      return '- ' + aiTitle(n.id) + (path ? ` (in ${path})` : '') + (near ? '\n  ' + near : '');
    }).join('\n');
  },
  async list_note_versions({ note }) {
    const n = aiNoteOf(note), list = await olderVersions(n);
    return list.length ? `Older versions of “${titleOf(n.id)}”, newest first:\n` + list.map(v => `- version ${v.t}: ${fmtDate(v.t)}${v.by ? ', by ' + v.by : ''}, “${clip(oneLine(v.c.body) || v.c.title, 80)}”`).join('\n') : 'There are no older versions yet.';
  },
  async read_note_version({ note, version }) {
    const { v } = await aiVersion(note, version);
    return `# ${v.c.title || 'Untitled'}\n${v.c.tags.length ? 'Tags: ' + v.c.tags.join(', ') + '\n' : ''}\n${v.c.body.trim() || '(no text)'}`;
  },
  read_timeline({ timeline }) {
    const l = aiLine(timeline), items = lineShown(l).sort((a, b) => a.x - b.x || (a.k === 'a' ? -1 : 1)), rows = Object.values(l.items).filter(r => r.k === 'r').sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1));
    return [`# ${l.name}`, l.even && 'Even spacing', rows.length && 'Rows, from the top: ' + rows.map(r => `${r.name || 'Row'} [${aiShort(r)}]`).join(', '), ...items.map(it => {
      const n = lineNoteOf(it), row = it.r && l.items[it.r];
      return `- ${dateText(it) || 'no date'}: ${it.k === 'a' ? 'era, ' + (it.name || 'Era') : eventName(it)}${n && it.name ? ` (note: ${aiTitle(n.id)})` : n ? ' (note)' : ''}${row ? ` in row ${row.name || 'Row'}` : ''} [${aiShort(it)}]`;
    }), !items.length && '(empty)'].filter(Boolean).join('\n');
  },
  read_map({ map }) {
    const m = aiMap(map), marks = Object.values(m.items).filter(markShown).sort((a, b) => a.y - b.y), lines = Object.values(m.items).filter(it => it.k === 'd');
    return [`# ${m.name}`, m.img ? `Picture: ${m.img} (see_picture shows it)` : 'Blank paper', 'Places are x, y in percent from the top left.', ...marks.map(it => {
      const n = markNote(it);
      return `- ${[n && aiTitle(n.id), it.p !== 'pin' && 'stamp ' + it.p].filter(Boolean).join(', ')}: at ${aiAt(m, it.x, it.y)}${it.s !== 1 ? ', size ' + it.s : ''} [${aiShort(it)}]`;
    }), ...lines.slice(0, 200).map(it => `- line, ${INK_NAMES[it.c].toLowerCase()}, ${PEN_NAMES[it.w].toLowerCase()}: from ${aiAt(m, it.pts[0], it.pts[1])} to ${aiAt(m, it.pts[it.pts.length - 2], it.pts[it.pts.length - 1])} [${aiShort(it)}]`),
    lines.length > 200 && `and ${lines.length - 200} more lines`, !marks.length && !lines.length && '(nothing on it)'].filter(Boolean).join('\n');
  },
  read_graph() {
    if (G.dirty || !G.nodes.length) syncGraph();
    return 'Places in the graph, x to the right and y down, with the game at 0, 0. Fixed ones were put there by hand.\n' + (G.nodes.filter(g => !g.hub).map(g => `- ${aiTitle(g.id)}: ${Math.round(g.x)}, ${Math.round(g.y)}${g.pin ? ', fixed' : ''}`).join('\n') || '(no notes)');
  },
  async see_picture({ picture }) {
    const map = mapList().find(m => m.name.toLowerCase() === String(picture).trim().toLowerCase()), id = map ? map.img : String(picture).replace(/^pic:/i, '');
    if (map && !id) throw aiNo('That map is blank paper.');
    const b = usedPics().includes(id) && await assetBlob(id);         // only this game's
    if (!b) throw aiNo('There is no such picture. Notes show them as ![name](pic:id), and read_map gives the one of a map.');
    const img = await createImageBitmap(b), f = Math.min(1, 1568 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * f)); c.height = Math.max(1, Math.round(img.height * f));
    const x = c.getContext('2d');
    x.fillStyle = '#e9dfc8'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); img.close();
    return { text: map ? 'The picture under ' + map.name : 'The picture', image: { mimeType: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] } };
  },
  read_history: () => state.log.map(e => `${fmtDate(e.t)}: ${e.text}`).join('\n') || 'Nothing yet.',
  list_backups: async () => (await desk.backups(meta.current)).map(d => `- ${d}: ${backupName(d)}`).join('\n') || 'There are no backups yet.',
  list_games: (a, c) => meta.games.filter(g => c.all !== null || c.games.has(g.id)).map(g => `- ${g.title}${g.id === meta.current ? ' (open)' : ''}`).join('\n') + (c.all === null ? '\nThe person only let you into what is listed here. There may be others.' : '')
};

/* ---------- changing ---------- */
/* Where something goes on a timeline when its date does not say: right after or before something else, or at the end. */
function aiSpot(l, a) {
  const all = lineShown(l).sort((x, y) => x.x - y.x), end = all.length ? last(all).x + 1 : 0, by = a.after || a.before;
  if (!by) return end;
  const it = aiItem(l, by), xs = [...new Set(all.map(o => o.x))], i = xs.indexOf(it.x);
  if (i < 0) return end;
  return a.after ? (i + 1 < xs.length ? (it.x + xs[i + 1]) / 2 : it.x + 1) : i > 0 ? (it.x + xs[i - 1]) / 2 : it.x - 1;
}
function aiRow(l, name) {
  if (!aiHas(name) || name === '') return null;
  const rows = Object.values(l.items).filter(r => r.k === 'r'), hit = rows.find(r => r.name.toLowerCase() === String(name).trim().toLowerCase()) || rows.find(r => String(name).length >= 6 && r.id.startsWith(name));
  if (!hit) throw aiNo(`“${l.name}” has no row called “${name}”. ${rows.length ? 'There is: ' + rows.map(r => r.name || 'Row').join(', ') : 'Make it with add_timeline_rows first.'}`);
  return hit.id;
}
/* Puts the dates in an event or era and works out where that is. An era always has an end. */
function aiDates(l, it, a) {
  if (aiHas(a.date)) it.d = aiText(a.date, 'the date', 80, true);
  if (aiHas(a.until)) it.e = aiText(a.until, 'the end', 80, true);
  const two = aiHas(a.date) && !it.e ? splitDates(it.d) : null;
  if (two) { it.d = two[0].slice(0, 80); it.e = two[1].slice(0, 80); }
  if (!it.e && it.k === 'e') it.y = null; else if (it.y === null || it.y < it.x) it.y = r3(it.x + 1);
  return settleDates(it, l);
}
const aiStamp = v => {
  const key = String(v).trim().toLowerCase(), hit = STAMP_ORDER.find(k => k === key || STAMPS[k].name.toLowerCase() === key);
  if (!hit) throw aiNo('Stamps are: ' + STAMP_ORDER.join(', '));
  return hit;
};
const aiSize = v => { if (!aiHas(v)) return 1; if (typeof v !== 'number' || !(v >= 0.2 && v <= 6)) throw aiNo('A size is a number from 0.2 to 6.'); return v; };
const aiPictureIn = async (a, picture) => {
  if (!aiHas(a.file)) return null;
  if (!picture || typeof picture.data !== 'string') throw { need: true };
  let f = null;
  try { f = new File([fromB64(picture.data)], 'picture', { type: String(picture.type) }); } catch (e) {}
  const got = f && await readImage(f);
  if (!got) throw aiNo('That file is not a picture Lorebook can read.');
  return got;
};
const AI_READY = {
  add_picture_to_note: aiPictureIn, create_map: aiPictureIn, change_map: aiPictureIn,
  restore_note_version: a => aiVersion(a.note, a.version),
  async restore_backup({ backup }) {
    if (!(await desk.backups(meta.current)).includes(backup)) throw aiNo('There is no such backup. Use list_backups to see them.');
    let d = null;
    try { d = JSON.parse(await desk.readBackup(meta.current, backup)); if (d.format === BACKUP_LOCKED) d = JSON.parse(await openBackupText(d, LK.key)); } catch (e) { d = null; }
    if (!isBackup(d)) throw aiNo('That backup cannot be opened with the password Lorebook has now.');
    return d;
  }
};
const AI_EDITS = {
  /* notes */
  create_notes({ notes }) {
    const made = aiObjects(notes, 'notes').map(a => {
      const title = aiText(a.title, 'the title', 300), twin = findByTitle(title), parent = aiHas(a.inside) && a.inside !== '' ? aiNoteOf(a.inside).id : null;
      const n = createNote({ title, parent, tags: aiTags(a.tags), color: aiColor(a.color), body: aiHas(a.text) ? aiBody(a.text) : '' });
      index();
      return { n, a, twin };
    });
    for (const { n, a } of made) if (aiHas(a.links)) for (const t of aiList(a.links, 'notes to link')) addLink(n.id, aiNoteOf(t).id);
    return `Made ${plural(made.length, 'note')}:\n` + made.map(({ n, twin }) => `- ${aiTitle(n.id)}${twin ? ', although there already was one with that title' : ''}`).join('\n');
  },
  write_note({ note, text }) {
    const n = aiMine(note), body = aiBody(text);
    edit(n, () => { n.body = body; });
    return `Wrote “${titleOf(n.id)}”.`;
  },
  edit_note({ note, find, replace, all }) {
    const n = aiMine(note), from = aiBody(find), to = aiBody(replace), parts = from ? n.body.split(from) : [];
    if (!from) throw aiNo('Give the text to find.');
    if (parts.length < 2) throw aiNo(`“${titleOf(n.id)}” does not have that text. It has to match exactly, markup included. Read the note again.`);
    if (parts.length > 2 && !all) throw aiNo(`That text is in “${titleOf(n.id)}” ${parts.length - 1} times. Give more of what is around it, or set all to true.`);
    const body = aiBody(parts.join(to));
    edit(n, () => { n.body = body; });
    return `Changed ${plural(parts.length - 1, 'place')} in “${titleOf(n.id)}”.`;
  },
  append_to_note({ note, text }) {
    const n = aiMine(note), more = aiBody(text), body = aiBody(n.body.replace(/\s+$/, '') + (n.body.trim() ? '\n\n' : '') + more);
    edit(n, () => { n.body = body; });
    return `Added to “${titleOf(n.id)}”.`;
  },
  rename_note({ note, title }) {
    const n = aiMine(note), was = titleOf(n.id);
    retitle(n, aiText(title, 'the title', 300));
    return `Renamed “${was}” to “${n.title}”. Links to it follow.`;
  },
  tag_notes({ notes, add, remove }) {
    const list = aiList(notes, 'notes').map(aiMine), on = aiTags(add), off = new Set(aiTags(remove).map(t => t.toLowerCase()));
    if (!on.length && !off.size) throw aiNo('Say which tags to add or remove.');
    for (const n of list) {
      const tags = [...new Set([...n.tags.filter(t => !off.has(t.toLowerCase())), ...on])].slice(0, 50);
      if (!sameList(tags, n.tags)) edit(n, () => { n.tags = tags; });
    }
    return `Tagged ${plural(list.length, 'note')}.`;
  },
  color_notes({ notes, color }) {
    const list = aiList(notes, 'notes').map(aiMine), c = aiColor(color);
    for (const n of list) edit(n, () => { n.color = c; });
    return `Colored ${plural(list.length, 'note')}.`;
  },
  move_notes({ notes, inside, before, last: end }) {
    const list = aiList(notes, 'notes').map(aiMine), next = aiHas(before) ? aiNoteOf(before) : null;
    if (!next && !aiHas(inside)) throw aiNo('Say what to put them inside. An empty text means the top.');
    const to = next ? T.parent[next.id] || null : inside === '' ? null : aiNoteOf(inside).id;
    for (const n of list) {
      if (n === next || !canMove(n.id, to)) throw aiNo(`“${titleOf(n.id)}” cannot go there: that is the note itself or something inside it.`);
      if (next || end) arrange(n.id, to, next && next.id); else moveNote(n.id, to);
    }
    return `Moved ${plural(list.length, 'note')} ${next ? `before “${titleOf(next.id)}”` : to ? `into “${titleOf(to)}”` : 'to the top'}.`;
  },
  sort_notes() {
    state.order = Object.fromEntries(Object.entries(state.order).map(([k, o]) => [k, { ids: [], t: later(o.t) }]));
    return 'Sorted every note A to Z.';
  },
  link_notes({ note, to }) {
    const n = aiMine(note), list = aiList(to, 'notes to link').map(aiNoteOf);
    for (const o of list) addLink(n.id, o.id);
    return `“${titleOf(n.id)}” is linked to ${list.map(o => titleOf(o.id)).join(', ')}.`;
  },
  unlink_notes({ note, from }) {
    const n = aiMine(note), list = aiList(from, 'notes to unlink').map(aiMine), kept = [];
    for (const o of list) { removeLink(n.id, o.id); if (outLinks(n).has(o.id) || outLinks(o).has(n.id)) kept.push(titleOf(o.id)); }
    return kept.length ? `Still linked to ${kept.join(', ')}, by a [[link]] in the text. Edit the text to remove it.` : 'Unlinked.';
  },
  delete_notes({ notes }) {
    const list = aiList(notes, 'notes').map(aiMine), all = new Set(list.flatMap(n => [n.id, ...descendants(n.id)])), names = list.map(n => titleOf(n.id));
    for (const id of all) { aiMine(state.notes[id]); keepVersion(state.notes[id], true); }
    for (const id of all) removeNote(id);
    forgetMerge();
    return `Deleted ${names.map(t => `“${t}”`).join(', ')}${all.size > list.length ? `, and ${plural(all.size - list.length, 'note')} inside` : ''}.`;
  },
  restore_note_version(a, { n, v }) {
    aiMine(n); keepVersion(n, true); putVersion(n, v.c);
    return `“${titleOf(n.id)}” is back to how it was on ${fmtDate(v.t)}.`;
  },
  add_picture_to_note({ note, caption }, pic) {
    if (!pic) throw aiNo('Give the path of a picture file.');
    const n = aiMine(note), name = aiHas(caption) ? aiText(caption, 'the caption', 100, true).replace(/[\[\]]/g, '') : '';
    edit(n, () => { n.body = n.body.replace(/\s+$/, '') + (n.body.trim() ? '\n\n' : '') + `![${name}](pic:${pic.id})`; });
    return `Added the picture to the end of “${titleOf(n.id)}” as ![${name}](pic:${pic.id}). Move that text to move it.`;
  },
  place_in_graph({ places, release }) {
    if (G.dirty || !G.nodes.length) syncGraph();
    const put = aiHas(places) ? aiObjects(places, 'places').map(a => {
      if (![a.x, a.y].every(v => typeof v === 'number' && Math.abs(v) <= 1e5)) throw aiNo('Give x and y as numbers.');
      return [G.byId.get(aiNoteOf(a.note).id), a];
    }) : [], free = aiHas(release) ? aiList(release, 'notes').map(t => G.byId.get(aiNoteOf(t).id)) : [];
    if (!put.length && !free.length) throw aiNo('Say which notes to place or release.');
    for (const [g, a] of put) Object.assign(g, { x: a.x, y: a.y, vx: 0, vy: 0, ox: 0, oy: 0, pin: true, fresh: false });
    for (const g of free) g.pin = false;
    saveLayout(); heat(0.4);
    return 'Placed.';
  },
  tidy_graph() {
    if (G.dirty || !G.nodes.length) syncGraph();
    if (G.nodes.length > 1) { seedRadial(); settle(300); if (meta.view === 'graph') { draw(); fit(false); } }
    return 'Tidied the graph.';
  },

  /* maps */
  create_map({ name }, pic) {
    const m = createMap(aiText(name, 'the name', 60), pic, true);
    return `Made the map “${m.name}”.`;
  },
  change_map({ map, name }, pic) {
    const m = aiMap(map);
    if (!pic && !aiHas(name)) throw aiNo('Give a new name or a picture file.');
    if (aiHas(name)) { m.name = aiText(name, 'the name', 60); m.t = later(m.t); forgetMerge(); }
    if (pic) setMapImage(m, pic);
    return `Changed the map “${m.name}”.`;
  },
  delete_map({ map }) {
    if (!aiHas(map)) throw aiNo('Say which map, by name.');
    const m = aiMap(map);
    dropMap(m);
    return `Deleted the map “${m.name}”.`;
  },
  put_on_map({ map, things }) {
    const m = aiMap(map), changes = {}, ids = [];
    for (const a of aiObjects(things, 'things', 200)) {
      const x = r1(aiPercent(a.x, 'x') * m.w), y = r1(aiPercent(a.y, 'y') * m.h), n = aiHas(a.note) ? aiNoteOf(a.note) : null;
      if (!n && !aiHas(a.stamp)) throw aiNo('Each thing needs a note, a stamp, or both.');
      const old = n && !aiHas(a.stamp) && [...Object.values(m.items), ...Object.values(changes)].find(it => it.k === 'm' && it.n === n.id);      // a note sits on a map once
      const it = old ? { ...old, x, y } : { id: uid(), k: 'm', p: aiHas(a.stamp) ? aiStamp(a.stamp) : 'pin', x, y, s: aiSize(a.size), n: n ? n.id : null };
      if (old && aiHas(a.size)) it.s = aiSize(a.size);
      changes[it.id] = it; ids.push(`${n ? titleOf(n.id) : it.p} [${aiShort(it)}]`);
    }
    aiBoard(m, changes);
    return `On “${m.name}”: ${ids.join(', ')}`;
  },
  change_on_map({ map, id, x, y, size, note, stamp }) {
    const m = aiMap(map), it = { ...aiItem(m, id) };
    if (it.k !== 'm') throw aiNo('That is a drawn line. Lines can only be removed.');
    if (aiHas(x)) it.x = r1(aiPercent(x, 'x') * m.w);
    if (aiHas(y)) it.y = r1(aiPercent(y, 'y') * m.h);
    if (aiHas(size)) it.s = aiSize(size);
    if (aiHas(stamp)) it.p = aiStamp(stamp);
    if (aiHas(note)) it.n = note === '' ? null : aiNoteOf(note).id;
    if (it.p === 'pin' && !it.n) throw aiNo('A pin always stands for a note. Remove it instead.');
    aiBoard(m, { [it.id]: it });
    return 'Changed.';
  },
  draw_on_map({ map, lines }) {
    const m = aiMap(map), changes = {};
    for (const a of aiObjects(lines, 'lines', 200)) {
      const pts = aiList(a.points, 'points', 5000).flatMap(p => { if (!Array.isArray(p) || p.length !== 2) throw aiNo('Give each point as [x, y].'); return [r1(aiPercent(p[0], 'x') * m.w), r1(aiPercent(p[1], 'y') * m.h)]; });
      const c = aiHas(a.ink) ? INK_NAMES.findIndex(n => n.toLowerCase() === String(a.ink).toLowerCase()) : 0, w = aiHas(a.pen) ? PEN_NAMES.findIndex(n => n.toLowerCase() === String(a.pen).toLowerCase()) : 1;
      if (c < 0 || w < 0) throw aiNo(`Inks are ${INK_NAMES.join(', ').toLowerCase()}. Pens are ${PEN_NAMES.join(', ').toLowerCase()}.`);
      const id = uid();
      changes[id] = { id, k: 'd', c, w, pts: simplify(pts, mapUnit(m) * 0.0003) };
    }
    aiBoard(m, changes);
    return `Drew ${plural(Object.keys(changes).length, 'line')} on “${m.name}”: ${Object.values(changes).map(it => `[${aiShort(it)}]`).join(' ')}`;
  },
  remove_from_map({ map, ids }) {
    const m = aiMap(map), list = aiList(ids, 'things', 500).map(id => aiItem(m, id));
    aiBoard(m, Object.fromEntries(list.map(it => [it.id, null])));
    return `Removed ${plural(list.length, 'thing')} from “${m.name}”.`;
  },

  /* timelines */
  create_timeline({ name, even, years_before_zero }) {
    const l = createLine(aiText(name, 'the name', 60), true);
    if (even) l.even = true;
    if (aiHas(years_before_zero)) l.neg = aiText(years_before_zero, 'the words', 60, true);
    return `Made the timeline “${l.name}”.`;
  },
  change_timeline({ timeline, name, even, years_before_zero }) {
    const l = aiLine(timeline);
    if (aiHas(name)) l.name = aiText(name, 'the name', 60);
    if (aiHas(even)) l.even = even === true;
    if (aiHas(years_before_zero)) { l.neg = aiText(years_before_zero, 'the words', 60, true); aiBoard(l, resettle(l)); }
    l.t = later(l.t); forgetMerge();
    if (l === curLine()) TL.fitted = false;
    return `Changed the timeline “${l.name}”.`;
  },
  delete_timeline({ timeline }) {
    if (!aiHas(timeline)) throw aiNo('Say which timeline, by name.');
    const l = aiLine(timeline);
    dropLine(l);
    return `Deleted the timeline “${l.name}”.`;
  },
  add_timeline_events({ timeline, events }) {
    const l = aiLine(timeline), ids = [];
    for (const a of aiObjects(events, 'events', 200)) {
      const n = aiHas(a.note) && a.note !== '' ? aiNoteOf(a.note) : null, name = aiHas(a.name) ? aiText(a.name, 'the name', 200, true) : '';
      if (!n && !name) throw aiNo('Each event needs a name, a note, or both.');
      const it = aiDates(l, { id: uid(), k: 'e', name, x: r3(aiSpot(l, a)), y: null, d: '', e: '', n: n ? n.id : null, r: aiRow(l, a.row), col: aiColor(a.color) }, a);
      aiBoard(l, { [it.id]: it });                         // one by one, so the next can come after this one
      ids.push(`${eventName(it)} [${aiShort(it)}]`);
    }
    return `On “${l.name}”: ${ids.join(', ')}`;
  },
  add_timeline_eras({ timeline, eras }) {
    const l = aiLine(timeline), ids = [];
    for (const a of aiObjects(eras, 'eras')) {
      const x = r3(aiSpot(l, a)), it = aiDates(l, { id: uid(), k: 'a', name: aiText(a.name, 'the name', 200), x, y: r3(x + 1), d: '', e: '', col: aiColor(a.color) }, a);
      aiBoard(l, { [it.id]: it });
      ids.push(`${it.name} [${aiShort(it)}]`);
    }
    return `On “${l.name}”: ${ids.join(', ')}`;
  },
  add_timeline_rows({ timeline, names }) {
    const l = aiLine(timeline), changes = {};
    let o = Object.values(l.items).reduce((m, r) => r.k === 'r' ? Math.max(m, r.o + 1) : m, 0);
    for (const name of aiList(names, 'rows')) { const id = uid(); changes[id] = { id, k: 'r', name: aiText(name, 'the name', 200), col: null, o: o++ }; }
    aiBoard(l, changes);
    return `Added to “${l.name}”: ${Object.values(changes).map(r => `${r.name} [${aiShort(r)}]`).join(', ')}`;
  },
  change_on_timeline({ timeline, id, ...a }) {
    const l = aiLine(timeline), was = aiItem(l, id), it = { ...was }, changes = { [it.id]: it };
    if (aiHas(a.name)) it.name = aiText(a.name, 'the name', 200, true);
    if (aiHas(a.color)) it.col = aiColor(a.color);
    if (it.k === 'r') {
      if (aiHas(a.place)) {
        const rows = Object.values(l.items).filter(r => r.k === 'r' && r.id !== it.id).sort((x, y) => x.o - y.o || (x.id < y.id ? -1 : 1));
        if (!Number.isInteger(a.place) || a.place < 1 || a.place > rows.length + 1) throw aiNo(`The place of a row is a number from 1, the top, to ${rows.length + 1}.`);
        rows.splice(a.place - 1, 0, it);
        rows.forEach((r, o) => { if (r === it) it.o = o; else if (r.o !== o) changes[r.id] = { ...r, o }; });
      }
    } else {
      if (it.k === 'e') {
        if (aiHas(a.note)) it.n = a.note === '' ? null : aiNoteOf(a.note).id;
        if (a.note === '' && !it.name && was.n) it.name = titleOf(was.n);
        if (aiHas(a.row)) it.r = aiRow(l, a.row);
      }
      if (aiHas(a.after) || aiHas(a.before)) { const x = r3(aiSpot(l, a)); if (it.y !== null) it.y = r3(it.y + x - it.x); it.x = x; }
      if (aiHas(a.date) || aiHas(a.until)) { aiDates(l, it, a); Object.assign(changes, movesAlong(l, was, it)); }
    }
    aiBoard(l, changes);
    return 'Changed.';
  },
  remove_from_timeline({ timeline, ids }) {
    const l = aiLine(timeline), list = aiList(ids, 'things', 500).map(id => aiItem(l, id));
    aiBoard(l, Object.fromEntries(list.map(it => [it.id, null])));
    return `Removed ${plural(list.length, 'thing')} from “${l.name}”.`;
  },

  /* the game and the app */
  rename_game({ name }) { setGameTitle(aiText(name, 'the name', 80)); return `The game is called “${currentGame().title}” now.`; },
  restore_backup(a, d) { rewind(d, `${AI.as} restored a backup`); return `Everything is back to how it was in ${a.backup}.`; },
  change_settings({ your_name, colors }) {
    const t = aiHas(colors) && THEMES.find(x => x[0] === String(colors).toLowerCase());
    if (aiHas(colors) && !t) throw aiNo('Colors are ' + THEMES.map(x => x[0]).join(', ') + '.');
    if (aiHas(your_name)) meta.name = aiText(your_name, 'the name', 60, true);
    if (t) { meta.theme = t[0]; applyTheme(); }
    return 'Changed.';
  }
};

/* ---------- the rest ---------- */
const AI_ACTS = {
  async undo_last_change(a, c) { aiNeedEdit(c); await aiFree(); aiUndo(c); return 'Undone.' + (c.undo.length ? ' The change before it can be undone too.' : ''); },
  /* Puts something on the screen for you to look at. */
  async show_in_app({ note, map, timeline, view }) {
    await aiFree();
    if (editing && meta.view === 'pages' && document.hasFocus()) throw aiNo('The person is writing right now.');
    const v = { notes: 'pages', graph: 'graph', map: 'map', timeline: 'time' }[view], n = aiHas(note) ? aiNoteOf(note) : null;
    if (aiHas(view) && !v) throw aiNo('A view is notes, graph, map or timeline.');
    if (n) {
      if (v === 'graph') showInGraph(n.id);
      else if (v === 'map') { if (!noteMarks(n.id).length) throw aiNo('That note is not on a map.'); showNoteOnMap(n.id); }
      else if (v === 'time') { if (!lineEvents(n.id).length) throw aiNo('That note is not on a timeline.'); showNoteOnLine(n.id); }
      else openNote(n.id, false);
    } else if (aiHas(map)) { const m = aiMap(map); setView('map', true); if (m !== curMap()) openMap(m.id); }
    else if (aiHas(timeline)) { const l = aiLine(timeline); setView('time', true); if (l !== curLine()) openLine(l.id); }
    else if (v) setView(v, true);
    else throw aiNo('Say what to show.');
    return 'It is on the screen.';
  },
  async open_game({ name }, c) {
    const key = aiText(name, 'the name', 80).toLowerCase(), hits = meta.games.filter(g => (c.all !== null || c.games.has(g.id)) && g.title.toLowerCase() === key);
    if (!hits.length) throw aiNo('You were not let into a game with that name. ' + (c.all === null ? 'The person can tick “All my games” when they let you in, or open it themselves.' : 'Use list_games to see them.'));
    await aiFree();
    if (hits[0].id !== meta.current) switchGame(hits[0].id);
    return `“${hits[0].title}” is open.`;
  },
  async create_game({ name }, c) {
    aiNeedEdit(c);
    const g = { id: uid(), title: aiText(name, 'the name', 80) };
    await aiFree(); aiNeedEdit(c);
    meta.games.push(g); switchGame(g.id);
    c.games.set(g.id, true);
    return `Made “${g.title}” and opened it.`;
  },
  /* The one thing that cannot be undone from inside, so you are always asked. */
  async delete_game({ name }, c) {
    aiNeedEdit(c);
    const g = currentGame();
    if (aiText(name, 'the name', 80).toLowerCase() !== g.title.toLowerCase()) throw aiNo('Only the open game can be deleted. Open it first.');
    try { await backupNow('ai'); } catch (e) { throw aiNo('Lorebook could not save a backup first, so nothing was deleted.'); }
    await aiFree();
    if (meta.current !== g.id) throw aiNo('Another game was opened meanwhile. Nothing was deleted.');
    desk.aiNotice();
    let late = 0;
    const asked = deleteGame(c.who), done = askDone;
    late = setTimeout(() => { if (askDone && askDone === done) askDone(null); }, AI_WAIT);
    const gone = await asked;
    clearTimeout(late);
    if (!gone) throw aiNo('The person did not agree to that. The game is still there.');
    return `Deleted “${g.title}”. “${currentGame().title}” is open now.`;
  }
};
