/**
 * tests/identity-check.js - dev only, no dependencies:  node tests/identity-check.js
 *
 * Loads the real js/store.js + js/identity.js in a vm sandbox (with a stub
 * localStorage) and checks sign-out and the first-visit welcome flag.
 * Exits 1 on any failure.
 */
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

const mem = {};
const sandbox = {
  window: {},
  console: console,
  localStorage: {
    getItem: function (k) { return k in mem ? mem[k] : null; },
    setItem: function (k, v) { mem[k] = String(v); },
    removeItem: function (k) { delete mem[k]; }
  }
};
vm.createContext(sandbox);
function load(rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
}
load('js/domain.js');
load('js/extra-fields.js');
load('js/store.js');
load('js/identity.js');

const store = sandbox.window.ABF.store;
const identity = sandbox.window.ABF.identity;

let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}

async function main() {
  const data = store._pure.seedData();
  store._test_inject(data, 'usr_prince');

  ok('seed admin remembered via picker write', identity.remembered() === null);
  store.setCurrentUser('usr_prince');
  ok('remembered after pick', identity.remembered() && identity.remembered().id === 'usr_prince');

  ok('welcome not shown yet', identity.welcomed('usr_prince') === false);
  identity.setWelcomed('usr_prince');
  ok('welcome remembered', identity.welcomed('usr_prince') === true);
  ok('welcome is per user', identity.welcomed('usr_other') === false);

  identity.signOut();
  ok('sign-out clears the session', store.currentUser() === null);
  ok('sign-out forgets the PC', store.rememberedUserId() === null);
  ok('sign-out finds nobody', identity.remembered() === null);
  ok('welcome flag survives sign-out', identity.welcomed('usr_prince') === true);

  console.log('identity-check: ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}

main().catch(function (e) { console.log('FAIL harness: ' + (e && e.stack || e)); process.exitCode = 1; });
