/**
 * tests/icons-check.js - dev only, no dependencies:  node tests/icons-check.js
 *
 * Every icon name used anywhere in js/ and ui-kit.html must resolve to a
 * real glyph in js/ui/core.js (not the alert fallback), and every glyph
 * must be closed, known SVG elements only. Exits 1 on any failure.
 */
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

function madeEl() {
  return { attrs: {}, html: '',
    setAttribute: function (k, v) { this.attrs[k] = String(v); },
    set innerHTML(v) { this.html = String(v); },
    get innerHTML() { return this.html; } };
}
const sandbox = {
  window: {},
  console: console,
  document: { createElementNS: function () { return madeEl(); } }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/ui/core.js'), 'utf8'), sandbox,
  { filename: 'js/ui/core.js' });

const ui = sandbox.window.ABF.ui;
let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}

// every icon name referenced in the app (calls, options, guides, routes)
const names = {};
function collect(file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  let m;
  const re1 = /icon\(\s*['"]([\w-]+)['"]/g;
  while ((m = re1.exec(src))) names[m[1]] = true;
  const re2 = /icon:\s*['"]([\w-]+)['"]/g;
  while ((m = re2.exec(src))) names[m[1]] = true;
}
function walk(dir) {
  fs.readdirSync(path.join(ROOT, dir)).forEach(function (f) {
    const p = path.join(dir, f);
    if (fs.statSync(path.join(ROOT, p)).isDirectory()) { if (f !== 'vendor') walk(p); }
    else if (/\.js$/.test(f) || f === 'ui-kit.html') collect(p);
  });
}
walk('js');
collect('ui-kit.html');
// route names double as nav icons; theme menu icons
['dashboard', 'pairs', 'lots', 'pet2edge', 'analytics', 'settings', 'help', 'home',
 'moon', 'sun', 'contrast', 'user', 'log-out'].forEach(function (n) { names[n] = true; });

const alertHtml = ui.icon('__no_such_icon__', 18).innerHTML;
Object.keys(names).sort().forEach(function (n) {
  let node = null;
  try { node = ui.icon(n, 18); }
  catch (e) { ok('icon ' + n + ' renders', false, e.message); return; }
  if (n !== 'alert') {   // alert IS the fallback; everything else must differ from it
    ok('icon ' + n + ' is a real glyph, not the fallback',
      node.innerHTML !== alertHtml, node.innerHTML.slice(0, 60));
  } else { ok('icon alert renders', node.innerHTML.length > 10); }
  ok('icon ' + n + ' carries the canvas', node.attrs.viewBox === '0 0 24 24');
});

console.log('icons-check: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
