/**
 * tests/smoke.js - dev only, no dependencies:  node tests/smoke.js
 *
 * The engineer's smoke run in one command:
 *   1. syntax-checks every project .js file (plus the inline script in
 *      tests/test.html),
 *   2. runs every node harness and reports pass/fail per harness.
 *
 * Browser-only suites (tests/test.html in Edge, tests/preview.html,
 * the in-page a11y audit) are NOT run here; docs/TEST_RUN.md covers them.
 * Exits 1 on any failure.
 */
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

let failed = 0;
function step(name, fn) {
  try {
    const out = fn();
    const tail = String(out || '').trim().split('\n').slice(-2).join(' | ');
    console.log('PASS ' + name + (tail ? ' :: ' + tail : ''));
  } catch (e) {
    failed++;
    const msg = (e.stdout || '') + '\n' + (e.stderr || '') + '\n' + (e.message || '');
    console.log('FAIL ' + name + ' :: ' + msg.trim().split('\n').slice(-4).join(' | '));
  }
}

function jsFiles(dir) {
  let out = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (ent) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out = out.concat(jsFiles(p));
    else if (/\.js$/.test(ent.name)) out.push(p);
  });
  return out;
}

// --- 1. syntax ------------------------------------------------------------
const files = jsFiles(path.join(ROOT, 'js')).concat(jsFiles(path.join(ROOT, 'tests')));
step('syntax: ' + files.length + ' project .js files', function () {
  files.forEach(function (f) {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  });
  return files.length + ' files OK';
});

step('syntax: inline script in tests/test.html', function () {
  const html = fs.readFileSync(path.join(ROOT, 'tests', 'test.html'), 'utf8');
  const blocks = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
  if (!blocks.length) throw new Error('no inline script found');
  const code = blocks.map(function (b) { return b.replace(/^<script>/, '').replace(/<\/script>$/, ''); }).join('\n');
  const tmp = path.join(ROOT, 'tests', '.smoke-inline.js');
  fs.writeFileSync(tmp, code);
  try {
    execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
  } finally {
    fs.unlinkSync(tmp);
  }
  return blocks.length + ' block(s) OK';
});

// --- 2. harnesses ----------------------------------------------------------
const SUITES = ['fields-check', 'identity-check', 'themes-check', 'icons-check',
  'scene-check', 'contrast', 'css-check', 'ui-smoke', 'recovery-check'];
SUITES.forEach(function (name) {
  step('suite: ' + name, function () {
    return execFileSync(process.execPath, [path.join(ROOT, 'tests', name + '.js')], {
      encoding: 'utf8', stdio: 'pipe', cwd: ROOT
    });
  });
});

console.log(failed ? ('SMOKE FAIL: ' + failed + ' step(s) failed') : 'SMOKE PASS: all steps green');
process.exit(failed ? 1 : 0);
