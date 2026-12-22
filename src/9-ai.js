
/* ---------- AI access ---------- */
/* AI programs on this computer can ask to be let into the open game (electron/mcp.js passes on what they ask). Each connection is a
   stranger until the app password is typed for it here. The yes counts for that one connection, for the games it was given for, and
   for reading only or for changing things too. It is in memory only, so there is no key an AI could find in a file, and it ends when
   the program disconnects, the app locks or closes, or an hour goes by without a question. What an AI can ask is in 10-ai-tools.js.
   A connection: who, what the program calls itself, which it can make up; code, shown both here and by the AI, so you can tell them
                 apart; told, the game it was given a code for; no, whether you refused it; games, the ones it was let into, each with
                 whether it may change things; all, the same for every game, or null; at, its last answer; n, how many it got;
                 wait, what to call once you decide; saved, the games a backup was made of before its first change; undo, how things
                 were before each of its last changes; tag, for its line in the history. */
const AI = { conns: new Map(), on: false, asking: false, turn: 0, as: '', run: Promise.resolve() }, AI_IDLE = 36e5, AI_WAIT = 45e3, AI_FREE = 1e4, AI_UNDO = 20;
const aiIn = c => c.games.has(meta.current) || c.all !== null;
const aiMay = c => c.games.has(meta.current) ? c.games.get(meta.current) : c.all === true;
const aiOk = c => !!c && aiIn(c) && Date.now() - c.at < AI_IDLE;
const aiPending = () => [...AI.conns].filter(([, c]) => c.told === meta.current && !c.no && !aiIn(c));
const aiNo = text => Object.assign(new Error(text), { ai: text });

async function aiListen() {
  const turn = ++AI.turn, want = !!desk && !!LK.key && meta.ai;
  AI.conns.clear(); AI.on = false;
  const on = want ? await desk.aiStart().catch(() => false) : desk && await desk.aiStop();
  if (turn !== AI.turn) return;                            // turned on or off again since
  AI.on = want && on;
  renderAi();
}
function aiGone(id) {
  const c = AI.conns.get(id);
  AI.conns.delete(id);
  if (c) for (const go of c.wait) go();
  renderAi();
}
async function aiAsk(q) {
  const reply = (text, error, more) => desk.aiAnswer(q.conn, q.id, text, error, more);
  if (!AI.on || !LK.key || LK.still) return reply('Lorebook is not taking questions right now.', true);
  let c = AI.conns.get(q.conn);
  if (!c) AI.conns.set(q.conn, c = { who: '', code: '', told: null, no: false, games: new Map(), all: null, at: 0, n: 0, wait: [], saved: new Set(), undo: [], tag: '' });
  if (!c.no && !aiOk(c)) {
    if (aiIn(c)) { c.games.clear(); c.all = null; c.told = null; }      // its time is up
    if (c.told !== meta.current) {                         // new here, or this is another game
      const name = q.client.replace(/[^\p{L}\p{N} ._()/-]/gu, '').replace(/\s+/g, ' ').trim();
      Object.assign(c, { who: clip(name, 40) || 'An AI program', code: String(crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000), told: meta.current });
      renderAi(); desk.aiNotice();
      return reply(`Not allowed yet. Tell the person: Lorebook is asking whether to let you in, and your code is ${c.code}. They click the line at the bottom left of Lorebook and type their app password there. Never ask them for that password yourself. After telling them, call this again: it waits for their answer.`, true);
    }
    await new Promise(go => { c.wait.push(go); setTimeout(go, AI_WAIT); });
    if (AI.conns.get(q.conn) !== c) return;
  }
  if (c.no) return reply('The person said no. Do not ask again.', true);
  if (!aiOk(c)) return reply(`Still waiting for the person to allow this in Lorebook. The code is ${c.code}. Call again to keep waiting.`, true);
  return AI.run = AI.run.then(() => aiDo(c, q, reply)).catch(() => {});      // one thing at a time
}
async function aiDo(c, q, reply) {
  let out = '', error = false, more = null;
  if (AI.conns.get(q.conn) !== c) return;
  try {
    if (LK.still || !aiOk(c)) throw aiNo('Another game was opened in Lorebook. Call again to ask for it.');
    const has = set => Object.hasOwn(set, q.tool);
    out = has(AI_READS) ? await AI_READS[q.tool](q.args, c) : has(AI_ACTS) ? await AI_ACTS[q.tool](q.args, c) : has(AI_EDITS) ? await aiChange(c, q) : (() => { throw aiNo('There is no such tool.'); })();
    if (out.image) { more = { image: out.image }; out = out.text; }
  } catch (e) {
    if (e.need) return reply('', false, { need: true });   // the picture file it named has to be sent along
    out = e.ai || 'Something went wrong in Lorebook. Nothing was changed.'; error = true;
  }
  c.at = Date.now(); c.n++;
  renderAi();
  reply(out, error, more);
}

/* ---------- changes by an AI ---------- */
/* Waits until you are not in the middle of something: a dialog, a drag, an undo that is still on offer. */
async function aiFree() {
  for (const end = Date.now() + AI_FREE; !syncFree();) {
    if (Date.now() > end) throw aiNo('The person is in the middle of something in Lorebook. Nothing was changed. Try again in a moment.');
    await new Promise(r => setTimeout(r, 150));
  }
}
const aiNeedEdit = c => { if (!aiMay(c)) throw aiNo('The person let you read this game, not change it. They can allow changes by pressing Disconnect in Settings and letting you in again.'); };
/* What the game says. Two states with the same one hold the same notes, order, maps and timelines. */
const aiSig = () => H([versionCode(), JSON.stringify(Object.entries(state.order).filter(([, o]) => o.ids.length).map(([k, o]) => [k, o.ids]).sort())]);
/* One change goes in whole or not at all, and can be undone. Before the first, a backup is made that Settings can go back to. */
async function aiChange(c, q) {
  aiNeedEdit(c);
  const gid = meta.current, ready = Object.hasOwn(AI_READY, q.tool) ? await AI_READY[q.tool](q.args, q.picture) : null;
  if (meta.current === gid && !c.saved.has(gid)) {
    try { await backupNow('ai'); } catch (e) { throw aiNo('Lorebook could not save a backup first, so nothing was changed.'); }
    if (meta.current === gid) c.saved.add(gid);
  }
  await aiFree();
  if (meta.current !== gid || LK.still || !aiOk(c)) throw aiNo('Another game was opened meanwhile. Nothing was changed.');
  const before = JSON.stringify(state), was = aiSig(), on = state.notes[currentId], said = on && hashOf(on);
  let text = '';
  AI.as = c.who;
  try { text = AI_EDITS[q.tool](q.args, ready); }
  catch (e) {
    if (JSON.stringify(state) !== before) { state = JSON.parse(before); Object.assign(W, { undo: [], redo: [] }); Object.assign(TL, { undo: [], redo: [] }); }
    aiDraw(said);
    throw e;
  } finally { AI.as = ''; }
  const now = aiSig();
  if (now !== was) {
    c.undo.push({ gid, json: before, after: now });
    if (c.undo.length > AI_UNDO) c.undo.shift();
    aiLog(c);
  }
  aiDraw(said);
  return text;
}
/* Draws everything again. said: what the open note held before, so the editor is only filled again when it changed. */
function aiDraw(said) {
  index();
  if (currentId && !state.notes[currentId]) { currentId = null; editing = false; }
  if (G.sel && !state.notes[G.sel]) G.sel = null;
  if (W.arm && !state.notes[W.arm]) W.arm = null;
  if (TL.arm && !state.notes[TL.arm]) TL.arm = null;
  changed();
  const n = state.notes[currentId];
  if (n && hashOf(n) !== said) fillEditor();
  renderNote();
  if (meta.view === 'map') showWorld();
  if (meta.view === 'time') showTime();
}
/* One line in the history for a run of changes. */
function aiLog(c) {
  const e = state.log[0], n = e && e.ai === c.tag ? e.n + 1 : 1;
  if (n === 1) logEvent('');
  Object.assign(state.log[0], { t: Date.now(), ai: c.tag, n, text: `${c.who} made ${plural(n, 'change')}` });
}
/* Undoing puts things back as changes made now, so other copies in a shared folder follow. Not when something else changed since: that would go too. */
function aiUndo(c) {
  const u = last(c.undo);
  if (!u || u.gid !== meta.current) throw aiNo('There is nothing left to undo.');
  if (aiSig() !== u.after) throw aiNo('Something else changed since, so this can no longer be undone by itself. Older versions of notes and the backups are still there.');
  c.undo.pop();
  AI.as = c.who;
  try { rewind({ state: JSON.parse(u.json) }, `Undid a change by ${c.who}`); } finally { AI.as = ''; }
}

/* ---------- letting one in ---------- */
/* The line above Import and Export: who is asking, or who is in. */
function renderAi() {
  const b = $('aiLine'), todo = aiPending(), on = [...AI.conns.values()].filter(aiOk), can = c => aiMay(c) ? ' can edit' : ' can read';
  b.hidden = !todo.length && !on.length;
  b.innerHTML = icon(todo.length ? 'alert' : 'link', 14) + `<span>${esc(todo.length ? clip(todo[0][1].who, 18) + ' wants to come in' : on.length > 1 ? on.length + ' AIs are in' : on.length ? clip(on[0].who, 18) + can(on[0]) : '')}</span>`;
  b.classList.toggle('todo', !!todo.length);
  $('deskAi').hidden = !desk;
  $('aiBox').innerHTML = !LK.key ? '<div class="lbl">Set an app password first</div>'
    : `<label class="opt"><input type="checkbox" id="aiOn"${meta.ai ? ' checked' : ''}> <span>Let AI programs ask to come in</span></label>` +
      (!meta.ai ? '' : !AI.on ? '<div class="lbl">Couldn\'t start it. Turn it off and on again.</div>'
        : '<div class="picks"><button type="button" data-ai="claude">Copy for Claude Code</button><button type="button" data-ai="json">Copy for other apps</button></div>') +
      [...AI.conns].filter(([, c]) => aiOk(c)).map(([id, c]) => `<div class="who"><span>${esc(c.who + can(c))}</span>` +
        (c.undo.length && last(c.undo).gid === meta.current ? `<button type="button" class="link" data-undo="${id}">Undo last change</button>` : '') +
        `<button type="button" class="link" data-drop="${id}">Disconnect</button></div>`).join('');
}
let aiDone = null;
/* Resolves 'ok', 'no', or null when it was put off. */
function aiPrompt(title, text) {
  return new Promise(res => {
    $('aiTitle').textContent = title; $('aiText').textContent = text; $('aiPass').value = '';
    aiDone = v => { aiDone = null; if ($('aiDlg').open) $('aiDlg').close(); res(v); };
    if (!$('aiDlg').open) $('aiDlg').showModal();
    $('aiPass').focus();
  });
}
async function aiClick() {
  const next = aiPending()[0];
  if (!next) return openSettings();
  if (AI.asking) return;
  AI.asking = true;
  try {
    const [id, c] = next, gid = meta.current, code = c.code, still = () => AI.conns.get(id) === c && c.code === code && meta.current === gid;
    $('aiEdit').checked = meta.aiEdit; $('aiAll').checked = meta.aiAll; $('aiAllRow').hidden = meta.games.length < 2;
    for (let text = `It calls itself ${c.who}. Only allow it if your AI shows you the code ${code}.`; ;) {
      const a = await aiPrompt(`Let an AI into “${currentGame().title}”?`, text), p = $('aiPass').value.trim(), edit = $('aiEdit').checked, all = $('aiAll').checked;
      $('aiPass').value = '';
      if (a === null) return;
      if (!still()) return toast('It is no longer asking');
      if (a === 'no') { c.no = true; break; }
      const raw = await rawKey(LK.rec, p);
      if (!raw) { text = `That password doesn't work. The code is ${code}.`; continue; }
      raw.fill(0);
      await desk.aiTrust(id);
      if (!still()) return toast('It is no longer asking');
      if (all && meta.games.length > 1) c.all = edit; else c.games.set(gid, edit);
      Object.assign(c, { at: Date.now(), undo: [], tag: uid() });
      c.saved.clear();
      meta.aiEdit = edit; if (meta.games.length > 1) meta.aiAll = all;
      logEvent(`Let ${c.who} ${edit ? 'read and change things' : 'read'}`); save();
      break;
    }
    for (const go of c.wait.splice(0)) go();
  } finally { AI.asking = false; renderAi(); }
}
async function aiSwitch(e) {
  if (e.target.id !== 'aiOn') return;
  meta.ai = e.target.checked; save();
  await aiListen();
}
async function aiBoxClick(e) {
  const b = e.target.closest('button'), what = b && b.dataset.ai;
  if (!b) return;
  if (b.dataset.drop) return desk.aiDrop(b.dataset.drop);
  if (b.dataset.undo) {
    const c = AI.conns.get(b.dataset.undo);
    try { if (c) { aiUndo(c); toast('Undone'); } } catch (err) { toast(err.ai ? 'Something else changed since. Use a backup instead.' : "Couldn't undo it"); }
    $('setDlg').close();
    return renderAi();
  }
  const s = await desk.aiSetup(), q = t => `"${t}"`;
  const env = Object.entries(s.env || {}).map(([k, v]) => ` -e ${k}=${v}`).join('');
  await navigator.clipboard.writeText(what === 'claude' ? `claude mcp add lorebook --scope user${env} -- ${[s.command, ...s.args].map(q).join(' ')}`
    : JSON.stringify({ mcpServers: { lorebook: s } }, null, 2));
  b.textContent = 'Copied';
}
