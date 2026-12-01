/* COPY of the legacy js/ui/scenes/gear.js, unchanged. window.THREE is set by legacy/scenes.ts. */
/**
 * ABF Tracker - scenes/gear.js (Settings door)
 *
 * Two meshing gears turning against each other. Calm: idle ticking;
 * hovered: full motion.
 */
window.ABF = window.ABF || {};
window.ABF.scene3d.register('gear', function create(ctx) {
  'use strict';
  var T = ctx.T, TEETH = 8;
  var ink = new T.Color(ctx.tokens.accent);
  var dim = new T.Color(ctx.tokens.line);

  var scene = new T.Scene();
  var camera = new T.PerspectiveCamera(34, ctx.view.w / ctx.view.h, 0.1, 50);
  camera.position.set(0, 0, 4.6);
  camera.lookAt(0, 0, 0);
  ctx.onResize(function (w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); });

  function gear(r, mat) {
    var g = new T.Group();
    var disc = new T.Mesh(new T.CylinderGeometry(r, r, 0.16, 24), mat);
    disc.rotation.x = Math.PI / 2;
    g.add(disc);
    for (var i = 0; i < TEETH; i++) {
      var tooth = new T.Mesh(new T.BoxGeometry(0.16, 0.16, 0.16), mat);
      var a = i / TEETH * Math.PI * 2;
      tooth.position.set(Math.cos(a) * (r + 0.08), Math.sin(a) * (r + 0.08), 0);
      tooth.rotation.z = a;
      g.add(tooth);
    }
    var hub = new T.Mesh(new T.CylinderGeometry(r * 0.3, r * 0.3, 0.2, 16),
      new T.MeshBasicMaterial({ color: ink }));
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    scene.add(g);
    return g;
  }

  var big = gear(0.62, new T.MeshBasicMaterial({ color: dim, transparent: true, opacity: 0.8 }));
  big.position.x = -0.55;
  var small = gear(0.4, new T.MeshBasicMaterial({ color: dim, transparent: true, opacity: 0.8 }));
  small.position.x = 0.62;

  function update(dt, t, energy) {
    var speed = 0.25 + energy * 1.5;
    big.rotation.z += dt * speed;
    small.rotation.z -= dt * speed * (0.62 / 0.4);
  }

  return { scene: scene, camera: camera, update: update };
});
