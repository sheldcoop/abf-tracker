/**
 * tests/make-demo.js - dev only, no dependencies:  node tests/make-demo.js
 *
 * Builds a small demo dataset through the REAL store API (seed + projects,
 * lot fields, lots, grade, pair, usage run) and writes it to
 * demo/abf_data.json. Point the app at the demo/ folder to explore it;
 * nothing here touches the live data file. Re-running overwrites demo/.
 * Exits 1 on any failure.
 */
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DEMO = path.join(ROOT, 'demo');

const sandbox = { window: {}, console: console };
vm.createContext(sandbox);
function load(rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
}
load('js/domain.js');
load('js/extra-fields.js');
load('js/store.js');
const store = sandbox.window.ABF.store;

/* Minimal File System Access folder, in memory. */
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
  return {
    getFileHandle: function (name, opts) {
      if (files[name] !== undefined) return Promise.resolve(fileHandle(name));
      if (opts && opts.create) { files[name] = ''; return Promise.resolve(fileHandle(name)); }
      const e = new Error('not found'); e.name = 'NotFoundError';
      return Promise.reject(e);
    },
    getDirectoryHandle: function () {
      const kept = {};
      return Promise.resolve({
        getFileHandle: function (name, opts) {
          if (kept[name] === undefined && !(opts && opts.create)) {
            const e = new Error('not found'); e.name = 'NotFoundError';
            return Promise.reject(e);
          }
          if (kept[name] === undefined) kept[name] = '';
          return Promise.resolve(fileHandle(name));
        },
        values: async function* () {},
        removeEntry: function () { return Promise.resolve(); }
      });
      function fileHandle(name) {
        return { name: name, kind: 'file',
          getFile: function () {
            return Promise.resolve({ lastModified: Date.now(),
              text: function () { return Promise.resolve(kept[name] || ''); } });
          },
          createWritable: function () {
            let buf = '';
            return Promise.resolve({
              write: function (t) { buf += t; return Promise.resolve(); },
              close: function () { kept[name] = buf; return Promise.resolve(); }
            });
          } };
      }
    },
    removeEntry: function (name) { delete files[name]; return Promise.resolve(); },
    values: async function* () {}
  };
}

async function main() {
  const mem = {};
  const dir = fakeDir(mem);
  store._test_handle(dir);
  await store.load(); // empty folder -> seed file is written

  // Sign in as the seed admin, keeping the real save path.
  store._test_inject(JSON.parse(mem['abf_data.json']), 'usr_prince', null);
  store._test_handle(dir);

  // Custom lot fields (Phase 1), answered by the demo lots below.
  const customer = await store.saveLotField({ fields: { label: 'Customer', type: 'text', required: true } });
  const shift = await store.saveLotField({ fields: { label: 'Shift', type: 'choice',
    choiceLabels: ['Early', 'Late'] } });
  const earlyId = shift.choices.filter(function (c) { return c.label === 'Early'; })[0].id;

  // Seed projects already include C4F; seed build-ups BU-01..OPT.
  const projects = JSON.parse(mem['abf_data.json']).projects;
  const c4f = projects.filter(function (p) { return p.code === 'C4F'; })[0];
  const buildups = JSON.parse(mem['abf_data.json']).buildups;
  const bu01 = buildups.filter(function (b) { return b.code === 'BU-01'; })[0];

  // Custom-field answers are keyed by field id.
  const ans1 = {};
  ans1[customer.id] = 'Demo customer';
  ans1[shift.id] = earlyId;
  const ans2 = {};
  ans2[customer.id] = 'Second customer';

  const lot1 = await store.createLot({ name: 'C4F-BU-01-260901-01', project_id: c4f.id, buildup_id: bu01.id,
    lot_date: '2026-09-01', seq_no: 1, panels_planned: 40, setups_planned: 4,
    panel_size: '510x515', panel_material: 'GL114', customer_doe_id: 'DOE-17',
    description: 'Demo lot for the smoke run', extra: ans1 });

  const lot2 = await store.createLot({ name: 'C4F-BU-01-260902-01', project_id: c4f.id, buildup_id: bu01.id,
    lot_date: '2026-09-02', seq_no: 1, panels_planned: 20, setups_planned: 2, extra: ans2 });

  // A grade, a pair on lot 1's material, and one lamination run against it.
  const grade = await store.saveGrade({ name: 'GL114', abf_thickness_um: 20,
    profile_id: 'prof_standard' });
  const pair = await store.createPair({ grade_id: grade.id, film_width_mm: 488,
    top_lot: '5Y14-707-B02', bottom_lot: '5Y14-707-B03', initial_length_m: 50,
    condition: 'freezer', start_ts: '2026-09-01T08:00:00.000Z', note: 'demo pair' });
  const run = await store.addUsageRun({ pair_id: pair.id, lot_id: lot1.id,
    panels: 11, setups: 3, run_ts: '2026-09-20T08:00:00.000Z', note: 'demo run: 11 panels + 3 setups' });

  // The real save path already wrote every revision; take the finished file.
  if (!fs.existsSync(DEMO)) fs.mkdirSync(DEMO);
  fs.writeFileSync(path.join(DEMO, 'abf_data.json'), mem['abf_data.json']);
  const done = JSON.parse(mem['abf_data.json']);
  console.log('demo written: demo/abf_data.json');
  console.log('  revision ' + done.revision +
    ', lots ' + done.substrate_lots.length +
    ', pairs ' + done.roll_pairs.length +
    ', runs ' + done.usage_runs.length +
    ', lot fields ' + done.lot_fields.length);
  console.log('  pair ' + pair.id + ', run used ' + run.length_used_m + ' m');
}

main().catch(function (e) { console.log('DEMO ERROR: ' + (e && e.stack || e)); process.exit(1); });
