/**
 * tests/scene-check.js - dev only, no dependencies:  node tests/scene-check.js
 *
 * Runs every Home scene's create() + update() against a stub THREE (no GL:
 * construction and animation logic only), and mounts the engine against a
 * stub DOM. Exits 1 on any failure.
 */
const vm = require('vm'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

/* --- stub THREE: records the graph, moves nothing on screen --- */
function Vec() { this.x = 0; this.y = 0; this.z = 0; }
Vec.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; };
Vec.prototype.setScalar = function (s) { this.x = s; this.y = s; this.z = s; };
function Node3() { this.children = []; this.position = new Vec(); this.rotation = new Vec();
  this.scale = new Vec(); this.scale.setScalar(1); this.userData = {}; this.visible = true; }
Node3.prototype.add = function (c) { this.children.push(c); return this; };
Node3.prototype.traverse = function (fn) {
  fn(this);
  this.children.forEach(function (c) { c.traverse(fn); });
};
function Scene() { Node3.call(this); }
Scene.prototype = Object.create(Node3.prototype);
function Group() { Node3.call(this); }
Group.prototype = Object.create(Node3.prototype);
function Mesh(geo, mat) { Node3.call(this); this.geometry = geo; this.material = mat; }
Mesh.prototype = Object.create(Node3.prototype);
function Line(geo, mat) { Mesh.call(this, geo, mat); }
Line.prototype = Object.create(Mesh.prototype);
function Geometry() { this.translated = null; }
Geometry.prototype.translate = function (x, y, z) { this.translated = [x, y, z]; };
Geometry.prototype.dispose = function () {};
function BufferGeometry() { Geometry.call(this); this.attributes = {}; }
BufferGeometry.prototype = Object.create(Geometry.prototype);
BufferGeometry.prototype.setAttribute = function (k, v) { this.attributes[k] = v; };
function BufferAttribute(arr, n) { this.array = arr; this.itemSize = n; this.needsUpdate = false; }
function Material(o) { Object.assign(this, o || {}); }
Material.prototype.dispose = function () {};
function Color(v) { this.value = v; }
function Camera() { this.position = new Vec(); this.aspect = 1; }
Camera.prototype.set = function () {};
Camera.prototype.lookAt = function () {};
Camera.prototype.updateProjectionMatrix = function () {};
const FakeT = {
  Scene: Scene, Group: Group, Mesh: Mesh, Line: Line,
  BoxGeometry: Geometry, CylinderGeometry: Geometry, SphereGeometry: Geometry,
  ConeGeometry: Geometry, TorusGeometry: Geometry, PlaneGeometry: Geometry,
  BufferGeometry: BufferGeometry, BufferAttribute: BufferAttribute,
  MeshBasicMaterial: Material, LineBasicMaterial: Material, Color: Color,
  PerspectiveCamera: function (f, a, n, fr) { Camera.call(this); this.aspect = a; },
  HemisphereLight: function () { Node3.call(this); },
  DirectionalLight: function () { Node3.call(this); }
};
FakeT.PerspectiveCamera.prototype = Object.create(Camera.prototype);
FakeT.PerspectiveCamera.prototype.lookAt = Camera.prototype.lookAt;
FakeT.PerspectiveCamera.prototype.updateProjectionMatrix = Camera.prototype.updateProjectionMatrix;

/* --- stub DOM for the engine --- */
function fakeCard(key) {
  return { __abfScene: null, isConnected: true,
    addEventListener: function () {},
    querySelector: function () { return { getBoundingClientRect: function () { return { width: 0, height: 0 }; } }; },
    querySelectorAll: function () { return []; },
    classList: { add: function () {}, remove: function () {} },
    getAttribute: function () { return key; } };
}
const cards = [fakeCard('roll'), fakeCard('bars')];
const sandbox = {
  window: {},
  console: console,
  Math: Math,
  Set: Set,
  Promise: Promise,
  document: {
    createElement: function () { return { setAttribute: function () {}, getContext: function () { return null; } }; },
    documentElement: { getAttribute: function () { return null; } },
    addEventListener: function () {},
    hidden: false,
    head: { appendChild: function () {} }
  }
};
sandbox.window = { document: sandbox.document, console: console, Math: Math };
vm.createContext(sandbox);
function load(rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
}
load('js/ui/scene3d.js');
['roll', 'hourglass', 'stack', 'gauge', 'bars', 'gear', 'welcome'].forEach(function (s) {
  load('js/ui/scenes/' + s + '.js');
});

const engine = sandbox.window.ABF.scene3d;
let passed = 0, failed = 0;
function ok(name, cond, detail) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL ' + name + (detail ? ' :: ' + detail : '')); }
}

function fakeCtx() {
  return { T: FakeT, tokens: { accent: '#38BDF8', line: '#2B3B55', danger: '#EF4444', surface: '#111822' },
    rand: Math.random, view: { w: 340, h: 200 }, onResize: function () {} };
}

const seen = engine.debug().scenes;
ok('seven scenes registered', seen.length === 7, seen.join(','));
['roll', 'hourglass', 'stack', 'gauge', 'bars', 'gear', 'welcome'].forEach(function (key) {
  ok('scene registered: ' + key, seen.indexOf(key) !== -1);
});

// capture the registered factories by re-loading with a spying register
ok('engine exposes mountAll/teardown', typeof engine.mountAll === 'function' && typeof engine.teardown === 'function');
const factories = {};
sandbox.window.ABF.scene3d.register = function (k, fn) { factories[k] = fn; };
['roll', 'hourglass', 'stack', 'gauge', 'bars', 'gear', 'welcome'].forEach(function (s) {
  load('js/ui/scenes/' + s + '.js');
});
Object.keys(factories).sort().forEach(function (key) {
  let inst = null;
  try { inst = factories[key](fakeCtx()) || {}; }
  catch (e) { ok('scene builds: ' + key, false, e.message); return; }
  ok('scene builds: ' + key, !!(inst.scene && inst.camera && inst.update));
  if (!inst.update) return;
  [[0.016, 0, 0], [0.016, 0.5, 0], [0.016, 3, 1], [0.05, 30, 1]].forEach(function (args, i) {
    try { inst.update(args[0], args[1], args[2]); ok('scene updates: ' + key + ' t' + i, true); }
    catch (e) { ok('scene updates: ' + key + ' t' + i, false, e.message); }
  });
});

// engine mounts cards without loading three.js (no timer fires in the stub)
engine.mountAll({ querySelectorAll: function () { return cards; } });
const dbg = engine.debug();
ok('cards mounted', dbg.cards === 2, JSON.stringify(dbg));
ok('nothing runs without a GL context', dbg.running === 0);
engine.teardown();
ok('teardown empties the cards', engine.debug().cards === 0);

console.log('scene-check: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
