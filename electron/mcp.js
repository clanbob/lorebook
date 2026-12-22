// Lets AI programs on this computer ask things of the open page. Nothing here decides who may: the page does (src/9-ai.js),
// and it only says yes after the app password was typed for that one connection.
// It listens on a named pipe (a socket file on Mac and Linux), not on the network, so web pages and other computers cannot reach it,
// and only while the page is unlocked with AI access on. An AI program starts mcp-bridge.js, which connects here.
const net = require('net'), path = require('path'), fs = require('fs'), { createHash, randomUUID } = require('crypto');

const MAX_OPEN = 8, MAX_LINE = 1e6, MAX_TRUSTED = 4e7;      // how long a question may be, before and after the connection was let in

module.exports = (userData, version, tellPage) => {
  const windows = process.platform === 'win32', bridge = path.join(userData, 'mcp-bridge.js');
  const address = windows ? '\\\\.\\pipe\\lorebook-' + createHash('sha256').update(userData.toLowerCase()).digest('hex').slice(0, 16) : path.join(userData, 'mcp.sock');
  const open = new Map(), trusted = new Set();
  let server = null;

  function join(socket) {
    if (open.size >= MAX_OPEN) return socket.destroy();
    const id = randomUUID();
    let rest = '';
    open.set(id, socket);
    socket.setEncoding('utf8');
    socket.on('data', d => {
      if (!d.includes('\n') && rest.length + d.length <= MAX_LINE) { rest += d; return; }
      const max = trusted.has(id) ? MAX_TRUSTED : MAX_LINE, lines = (rest + d).split('\n');
      rest = lines.pop();
      if (rest.length > max) return socket.destroy();
      for (const line of lines) {
        let q = null;
        try { q = JSON.parse(line); } catch (e) {}
        if (line.length > max || !q || !Number.isInteger(q.id) || typeof q.tool !== 'string') return socket.destroy();
        tellPage('aiAsk', { conn: id, id: q.id, client: String(q.client || ''), tool: q.tool, args: q.args && typeof q.args === 'object' ? q.args : {}, picture: q.picture || null });
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => { trusted.delete(id); if (open.delete(id)) tellPage('aiGone', id); });
  }
  function stop() {
    if (server) server.close();
    server = null;
    for (const s of open.values()) s.destroy();
    open.clear(); trusted.clear();
  }
  /* False when it could not listen, as when another program already took the address. */
  async function start() {
    stop();
    const text = `const ADDRESS = ${JSON.stringify(address)}, VERSION = ${JSON.stringify(version)};\n` + fs.readFileSync(path.join(__dirname, 'mcp-bridge.js'), 'utf8');
    try { if (fs.readFileSync(bridge, 'utf8') !== text) throw 0; } catch (e) { fs.writeFileSync(bridge, text); }
    if (!windows) fs.rmSync(address, { force: true });       // left behind by a crash; only one Lorebook runs on this data
    const s = server = net.createServer(join);
    return new Promise(res => {
      s.once('error', () => { if (server === s) server = null; res(false); });
      s.listen(address, () => { if (!windows) fs.chmodSync(address, 0o600); s.on('error', () => {}); res(true); });
    });
  }
  /* more: a picture to show, or that the picture file the question named is needed. */
  function answer(conn, id, text, error, more) {
    const s = open.get(conn);
    if (s) s.write(JSON.stringify({ ...more, id, text: String(text), error: !!error }) + '\n');
  }
  const trust = conn => { if (open.has(conn)) trusted.add(conn); };
  const drop = conn => { const s = open.get(conn); if (s) s.destroy(); };
  /* What an AI program has to run. The app can run the bridge itself, except the two versions that run from a copy that is gone once they close: those need Node. */
  function setup() {
    const moves = process.env.PORTABLE_EXECUTABLE_FILE || process.env.APPIMAGE;
    return moves ? { command: 'node', args: [bridge] } : { command: process.execPath, args: [bridge], env: { ELECTRON_RUN_AS_NODE: '1' } };
  }
  return { start, stop, answer, drop, trust, setup };
};
