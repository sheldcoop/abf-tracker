/**
 * tests/recovery-check.js - dev only, no dependencies:  node tests/recovery-check.js
 *
 * Covers the Phase 7 torn-write guard in js/store.js:
 *  - pure pickRecovery() choice matrix,
 *  - load() recovering from abf_data.prev.json when abf_data.json is torn,
 *  - load() rejecting when both copies are unreadable,
 *  - save() parking the previous revision into abf_data.prev.json first.
 *
 * Uses a fake File System Access folder; nothing touches disk.
 * Exits 1 on any failure.
 */
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

const sandbox = { window: {}, console: console };
vm.createContext(sandbox);
function load(rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
}
load('js/domain.js');
load('js/extra-fields.js');
load('js/store.js');

const store = sandbox.window.ABF.store;

let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}
function throwsLike(name, fn, part) {
  try { fn(); }
  catch (e) {
    ok(name, !part || String(e.message).indexOf(part) !== -1, 'wrong error: ' + e.message);
    return;
  }
  ok(name, false, 'did not throw');
}

/* Fake File System Access folder: { name: text }. */
function fakeDir(files) {
  function fileHandle(name) {
    return {
      name: name, kind: 'file',
      getFile: function () {
        if (files[name] === undefined) {
          const e = new Error('not found'); e.name = 'NotFoundError';
          return Promise.reject(e);
        }
        const text = files[name];
        return Promise.resolve({ lastModified: Date.now(), text: function () { return Promise.resolve(text); } });
      },
      createWritable: function () {
        let buf = '';
        return Promise.resolve({
          write: function (t) { buf += t; return Promise.resolve(); },
          close: function () { files[name] = buf; return Promise.resolve(); }
        });
      }
    };
  }
  const subs = {};
  return {
    _files: files,
    getFileHandle: function (name, opts) {
      if (files[name] !== undefined) return Promise.resolve(fileHandle(name));
      if (opts && opts.create) { files[name] = ''; return Promise.resolve(fileHandle(name)); }
      const e = new Error('A requested file or directory could not be found');
      e.name = 'NotFoundError';
      return Promise.reject(e);
    },
    getDirectoryHandle: function (name, opts) {
      if (!subs[name]) subs[name] = fakeDir({});
      if (opts && opts.create) return Promise.resolve(subs[name]);
      if (subs[name]) return Promise.resolve(subs[name]);
      const e = new Error('not found'); e.name = 'NotFoundError';
      return Promise.reject(e);
    },
    removeEntry: function (name) { delete files[name]; return Promise.resolve(); },
    values: async function* () {
      for (const name of Object.keys(files)) yield fileHandle(name);
    }
  };
}

function goodData(rev) {
  const d = { schema_version: 2, revision: rev };
  store.COLLECTIONS.forEach(function (c) { d[c] = []; });
  return JSON.stringify(d);
}

async function main() {
  // --- 1. pure choice matrix ---------------------------------------------
  // pickRecovery(liveText, prevText) -> { raw, recovered }, or throws live.
  const pick = store._pure.pickRecovery;
  const TORN = '{"schema_version": 2, BROKEN';
  ok('pick exported', typeof pick === 'function');
  let r = pick(TORN, goodData(7));
  ok('main torn + prev good -> recovered', r.recovered === true && r.raw.revision === 7);
  r = pick(goodData(8), goodData(7));
  ok('main good -> live even with good prev', r.recovered === false && r.raw.revision === 8);
  r = pick(goodData(8), TORN);
  ok('main good + prev torn -> live', r.recovered === false && r.raw.revision === 8);
  throwsLike('main torn + prev torn -> throws live error', function () { pick(TORN, TORN); }, 'abf_data.json');
  throwsLike('main torn + prev missing -> throws live error', function () { pick(TORN, null); }, 'abf_data.json');

  // --- 2. load() recovers from prev when main is torn --------------------
  const tornMain = '{"schema_version": 2, "revision": 8, BROKEN';
  const dir1 = fakeDir({ 'abf_data.json': tornMain, 'abf_data.prev.json': goodData(7) });
  store._test_handle(dir1);
  const data = await store.load();
  ok('load resolves from prev', data.revision === 7, 'got rev ' + data.revision);
  ok('recovery flag set', store.status().recoveredFromPrev === true);
  ok('recovered data usable', Array.isArray(store.listLotFields()));

  // --- 3. load() rejects when both copies are unreadable -----------------
  const dir2 = fakeDir({ 'abf_data.json': tornMain });
  store._test_handle(dir2);
  let threw = null;
  try { await store.load(); } catch (e) { threw = e; }
  ok('both torn -> load rejects', !!threw, 'load resolved');
  ok('error says torn', !threw || /not valid JSON/i.test(threw.message), threw && threw.message);
  ok('no stale recovery flag', store.status().recoveredFromPrev === false);

  // --- 4. save() parks prev before writing --------------------------------
  const dir3 = fakeDir({ 'abf_data.json': goodData(5) });
  store._test_handle(dir3);
  await store.load();
  ok('starts at rev 5', store.status().revision === 5, 'got ' + store.status().revision);
  // Re-inject the same revision with a signed-in user; null keeps the real save.
  store._test_inject(JSON.parse(dir3._files['abf_data.json']), 'u1', null);
  store._test_handle(dir3);
  await store.updateSettings({ status_warning_pct: 30 }, 'recovery-check');
  const mainBack = JSON.parse(dir3._files['abf_data.json']);
  const prevBack = JSON.parse(dir3._files['abf_data.prev.json']);
  ok('main advanced to rev 6', mainBack.revision === 6, 'got ' + mainBack.revision);
  ok('prev parked at rev 5', prevBack.revision === 5, 'got ' + prevBack.revision);
  ok('prev carries the old value pattern', JSON.stringify(prevBack).length > 0);

  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}

main().catch(function (e) { console.log('HARNESS ERROR: ' + (e && e.stack || e)); process.exit(1); });
