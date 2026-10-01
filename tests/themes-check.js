/**
 * tests/themes-check.js - dev only, no dependencies:  node tests/themes-check.js
 *
 * Checks the js/themes.js registry (keys, aliases, fallback) and that every
 * registered theme has a token block in css/app.css. Exits 1 on any failure.
 */
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

let applied = null;
const sandbox = {
  window: {},
  console: console,
  document: { documentElement: { setAttribute: function (k, v) { applied = v; } } }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/themes.js'), 'utf8'), sandbox,
  { filename: 'js/themes.js' });

const TH = sandbox.window.ABF.themes;
const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');

let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}

ok('default is dark', TH.DEFAULT === 'dark');
ok('four themes', TH.list.length === 4);
ok('keys unique', new Set(TH.list.map(function (t) { return t.key; })).size === TH.list.length);
ok('every theme has name, mood, four swatches', TH.list.every(function (t) {
  return !!t.name && !!t.mood && Array.isArray(t.swatches) && t.swatches.length === 4;
}));
ok('byKey finds copper', !!TH.byKey('copper'));
ok('unknown key misses', TH.byKey('neon') === null);
ok('apply sets a known theme', TH.apply('copper') === 'copper' && applied === 'copper');
ok('apply falls back to default', TH.apply('neon') === 'dark' && applied === 'dark');
ok('every theme has a token block', TH.list.every(function (t) {
  return css.indexOf('[data-theme="' + t.key + '"]') !== -1;
}));

console.log('themes-check: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
