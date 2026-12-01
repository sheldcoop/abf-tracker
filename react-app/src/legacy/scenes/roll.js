/* COPY of the legacy js/ui/scenes/roll.js, unchanged. window.THREE is set by legacy/scenes.ts. */
/**
 * ABF Tracker - scenes/roll.js (Roll Pairs door)
 *
 * Two film rolls wind a strip between them: the full roll shrinks its
 * strip while the take-up roll turns. Calm: a slow wind; hovered: faster.
 */
window.ABF = window.ABF || {};
window.ABF.scene3d.register('roll', function create(ctx) {
  'use strict';
  var T = ctx.T;
  var ink = new T.Color(ctx.tokens.accent);
  var dim = new T.Color(ctx.tokens.line);

  var scene = new T.Scene();
  var camera = new T.PerspectiveCamera(34, ctx.view.w / ctx.view.h, 0.1, 50);
  camera.position.set(0, 0, 4.6);
  camera.lookAt(0, 0, 0);
  ctx.onResize(function (w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); });

  function filmRoll(x, r) {
    var g = new T.Group();
    var core = new T.Mesh(new T.CylinderGeometry(r, r, 0.5, 28),
      new T.MeshBasicMaterial({ color: dim }));
    core.rotation.x = Math.PI / 2;
    var hub = new T.Mesh(new T.CylinderGeometry(r * 0.3, r * 0.3, 0.56, 20),
      new T.MeshBasicMaterial({ color: ink }));
    hub.rotation.x = Math.PI / 2;
    g.add(core); g.add(hub);
    g.position.x = x;
    scene.add(g);
    return g;
  }

  var left = filmRoll(-1.15, 0.62), right = filmRoll(1.15, 0.42);
  var strip = new T.Mesh(new T.BoxGeometry(1.7, 0.09, 0.02),
    new T.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.85 }));
  scene.add(strip);

  function update(dt, t, energy) {
    var speed = 0.5 + energy * 1.4;
    left.rotation.z += dt * speed * 0.7;
    right.rotation.z -= dt * speed;
    strip.position.y = Math.sin(t * 1.3) * 0.05;
    strip.scale.x = 1 + Math.sin(t * 0.9) * 0.03;
  }

  return { scene: scene, camera: camera, update: update };
});
