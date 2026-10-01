/**
 * tests/fields-check.js - dev only, no dependencies:  node tests/fields-check.js
 *
 * Loads the real js/extra-fields.js and js/store.js in a vm sandbox and runs
 * the lot-field writes against an in-memory file (store._test_inject, the same
 * seam tests/test.html uses). Exits 1 on any failure.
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

const XF = sandbox.window.ABF.extraFields;
const store = sandbox.window.ABF.store;

let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}
function throws(name, fn, part) {
  try { fn(); }
  catch (e) {
    ok(name, !part || String(e.message).indexOf(part) !== -1, 'wrong error: ' + e.message);
    return;
  }
  ok(name, false, 'did not throw');
}

async function main() {
  // --- pure definition checks -------------------------------------------
  ok('label required', XF.checkFieldDef({ label: ' ', type: 'text' }) !== null);
  ok('type required', XF.checkFieldDef({ label: 'X', type: 'bogus' }) !== null);
  ok('choice needs choices',
    XF.checkFieldDef({ label: 'X', type: 'choice', choiceLabels: [] }) !== null);
  ok('min>max refused',
    XF.checkFieldDef({ label: 'X', type: 'number', min: 5, max: 2 }) !== null);
  ok('good text def', XF.checkFieldDef({ label: 'Customer', type: 'text' }) === null);

  // --- pure answer checks -------------------------------------------------
  const req = { id: 'f1', label: 'Customer', type: 'text', required: true };
  throws('required text', function () { XF.normalizeExtra([req], {}); }, 'required');
  ok('optional empty dropped', JSON.stringify(XF.normalizeExtra(
    [{ id: 'f2', label: 'Note', type: 'text' }], {})) === '{}');
  const num = { id: 'n', label: 'Panels', type: 'number', min: 1, max: 10, unit: 'pcs' };
  throws('number min', function () { XF.normalizeExtra([num], { n: 0 }); }, 'or more');
  throws('number max', function () { XF.normalizeExtra([num], { n: 99 }); }, 'or less');
  ok('number + unit text', XF.answerText(num, 4) === '4 pcs');
  const ch = { id: 'c', label: 'Shift', type: 'choice',
    choices: [{ id: 'a', label: 'Early' }, { id: 'b', label: 'Late', active: false }] };
  throws('unknown choice', function () { XF.normalizeExtra([ch], { c: 'zzz' }); }, 'unknown choice');
  ok('hidden choice still answers', XF.normalizeExtra([ch], { c: 'b' }).c === 'b');
  ok('choice text', XF.answerText(ch, 'a') === 'Early');
  const yn = { id: 'y', label: 'Urgent', type: 'yesno' };
  ok('yesno yes->true', XF.normalizeExtra([yn], { y: 'yes' }).y === true);
  ok('yesno text', XF.answerText(yn, false) === 'No');
  const mc = { id: 'm', label: 'Tags', type: 'multichoice',
    choices: [{ id: 't1', label: 'A' }, { id: 't2', label: 'B' }] };
  ok('multichoice text', XF.answerText(mc, ['t1', 't2']) === 'A, B');
  const dt = { id: 'd', label: 'Due', type: 'date' };
  throws('bad date', function () { XF.normalizeExtra([dt], { d: 'tomorrow' }); }, 'must be a date');
  ok('hidden field with answer stays shown',
    XF.shownFields([{ id: 'h', label: 'H', type: 'text', active: false }], { h: 'x' }).length === 1);
  ok('hidden field without answer hidden',
    XF.shownFields([{ id: 'h', label: 'H', type: 'text', active: false }], {}).length === 0);

  // --- store writes against an in-memory file ------------------------------
  const data = store._pure.seedData();
  store._test_inject(data, 'usr_prince');
  ok('seed has empty lot_fields', Array.isArray(data.lot_fields) && data.lot_fields.length === 0);

  const cust = await store.saveLotField({ fields: { label: 'Customer', type: 'text', required: true } });
  ok('field created', !!cust.id && cust.sort === 1 && cust.version === 1);
  const shift = await store.saveLotField({ fields: { label: 'Shift', type: 'choice',
    choiceLabels: ['Early', 'Late'] } });
  const shiftEarly = shift.choices[0].id;
  ok('choice ids minted', shift.choices.length === 2 && !!shiftEarly);

  let dupFailed = false;
  try { await store.saveLotField({ fields: { label: 'customer', type: 'text' } }); }
  catch (e) { dupFailed = /already exists/.test(e.message); }
  ok('duplicate label refused', dupFailed);

  // createLot without the required answer must fail; with it must store by ID
  let reqFailed = false;
  try {
    await store.createLot({ name: 'T1', project_id: null, buildup_id: null,
      panels_planned: 0, setups_planned: 0, extra: {} });
  } catch (e) { reqFailed = /required/.test(e.message); }
  ok('required answer enforced on create', reqFailed);
  const lot = await store.createLot({ name: 'T1', project_id: null, buildup_id: null,
    panels_planned: 1, setups_planned: 0,
    extra: (function () { const e = {}; e[cust.id] = 'ACME'; e[shift.id] = shiftEarly; return e; })() });
  ok('answers stored by field id', lot.extra[cust.id] === 'ACME' && lot.extra[shift.id] === shiftEarly);

  // delete refused while answered; hide keeps the answer readable
  let delFailed = false;
  try { await store.deleteLotField(cust.id, 'cleanup'); }
  catch (e) { delFailed = /still answered by 1 lot/.test(e.message); }
  ok('delete refused while answered', delFailed);
  await store.saveLotField({ id: cust.id, version: cust.version,
    fields: { label: 'Customer', type: 'text', required: true, active: false } });
  ok('hidden answer still resolves',
    XF.answerText(cust, lot.extra[cust.id]) === 'ACME');

  // rename a choice label: the stored choice ID keeps working
  const renamed = await store.saveLotField({ id: shift.id, version: shift.version,
    fields: { label: 'Shift', type: 'choice', choiceLabels: [
      { id: shift.choices[0].id, label: 'Early shift' },
      { id: shift.choices[1].id, label: 'Late' } ] } });
  const kept = renamed.choices.filter(function (c) { return c.label === 'Late'; })[0];
  ok('choice ids stable across rename', kept && kept.id === shift.choices[1].id);
  ok('old answer text follows rename',
    XF.answerText(renamed, lot.extra[shift.id]) === 'Early shift');

  // type change refused while answered
  let typeFailed = false;
  try {
    await store.saveLotField({ id: shift.id, version: renamed.version,
      fields: { label: 'Shift', type: 'text' } });
  } catch (e) { typeFailed = /Hide it/.test(e.message); }
  ok('type change refused while answered', typeFailed);

  // updateLot: change answers, then a no-op extra is not a change
  const lot2 = await store.updateLot({ lot_id: lot.id, version: lot.version,
    fields: { extra: (function () { const e = {}; e[cust.id] = 'Globex'; return e; })() } });
  ok('extra updated', lot2.extra[cust.id] === 'Globex');
  let noopFailed = false;
  try {
    await store.updateLot({ lot_id: lot.id, version: lot2.version,
      fields: { extra: JSON.parse(JSON.stringify(lot2.extra)) } });
  } catch (e) { noopFailed = /Nothing was changed/.test(e.message); }
  ok('identical extra is no change', noopFailed);

  // old files without lot_fields / extra still load
  const old = { schema_version: 2, revision: 3, substrate_lots: [{ id: 'l1', name: 'OLD' }] };
  const filled = store._pure.validateAndFill(old);
  ok('old file backfilled', Array.isArray(filled.lot_fields) && filled.lot_fields.length === 0);
  store._test_inject(filled, 'usr_prince');
  const oldLot = await store.updateLot({ lot_id: 'l1', version: undefined,
    fields: { description: 'touched' } }).catch(function () { return null; });
  ok('lot without extra updatable', !!oldLot);

  console.log('fields-check: ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}

main().catch(function (e) { console.log('FAIL harness: ' + (e && e.stack || e)); process.exitCode = 1; });
