// Setting an app password swaps what the page has stored for an encrypted copy of it.
// Encrypting it where it is would not do: the browser's storage keeps old text in its files long after it was changed.
// So the page hands over an encrypted copy, the app restarts, and before anything opens the old files they are put aside.
// The page then takes the copy in, and the old files are deleted. If something stops halfway, the next start carries on
// from there, or leaves everything as it was. The old files only go once the copy is in.
const fs = require('fs'), path = require('path'), v8 = require('v8');

const STORES = ['Local Storage', 'IndexedDB'];                                       // where the page keeps things
const TRACES = ['Session Storage', 'WebStorage', 'blob_storage', 'File System', 'Cache'];      // where a trace of them could be

module.exports = userData => {
  const dir = path.join(userData, 'moving'), ready = path.join(dir, 'ready'), at = n => path.join(userData, n), old = n => at(n + '.old');
  const remove = p => fs.rmSync(p, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  function rename(from, to) {                              // the app that just closed can hold its files for a moment
    for (let i = 0; ; i++) try { return fs.renameSync(from, to); } catch (e) { if (i > 50) throw e; pause(100); }
  }
  function write(file, data) {                             // on the disk for certain before going on
    const f = fs.openSync(file, 'w');
    try { fs.writeSync(f, data); fs.fsyncSync(f); } finally { fs.closeSync(f); }
  }
  let count = 0;

  /* Runs at every start, before the page's storage is opened. 'moving' when the page has a copy to take in, 'stayed' when the swap could not be done. */
  function settle() {
    try {
      if (!fs.existsSync(ready)) { for (const p of [dir, ...STORES.map(old)]) remove(p); return ''; }
    } catch (e) { return ''; }                             // tried again at the next start
    const done = [];
    try {
      for (const n of STORES) {
        if (fs.existsSync(old(n))) remove(at(n));          // stopped while the page was taking the copy in: start that over
        else if (fs.existsSync(at(n))) { rename(at(n), old(n)); done.push(n); }
      }
    } catch (e) {
      try { for (const n of done) rename(old(n), at(n)); remove(dir); } catch (e2) {}
      return 'stayed';
    }
    for (const n of TRACES) try { remove(at(n)); } catch (e) {}
    count = fs.readdirSync(dir).filter(f => f.endsWith('.bin')).length;
    return 'moving';
  }

  return {
    settle,
    start: () => { remove(dir); fs.mkdirSync(dir, { recursive: true }); count = 0; },
    out: item => { write(path.join(dir, count + '.bin'), v8.serialize(item)); return count++; },
    in: i => { if (!Number.isInteger(i) || i < 0 || i >= count) throw new Error('bad item'); return v8.deserialize(fs.readFileSync(path.join(dir, i + '.bin'))); },
    count: () => count,
    ready: () => write(ready, String(count)),
    done: () => { remove(ready); remove(dir); for (const n of STORES) remove(old(n)); count = 0; }
  };
};
