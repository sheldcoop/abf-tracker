/* COPY of the legacy js/ui/scenes/bars.js, unchanged. window.THREE is set by legacy/scenes.ts. */
/**
 * ABF Tracker - scenes/bars.js (Analytics door)
 *
 * Five bars breathing out of phase, like a forecast being recomputed.
 * Calm: a ripple; hovered: taller waves.
 */
window.ABF = window.ABF || {};
window.ABF.scene3d.register('bars', function create(ctx) {
  'use strict';
  var T = ctx.T, N = 5;
  var ink = new T.Color(ctx.tokens.accent);
  var dim = new T.Color(ctx.tokens.line);

  var scene = new T.Scene();
  var camera = new T.PerspectiveCamera(34, ctx.view.w / ctx.view.h, 0.1, 50);
  camera.position.set(0, 0, 4.6);
  camera.lookAt(0, 0, 0);
  ctx.onResize(function (w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); });

  var base = new T.Mesh(new T.BoxGeometry(2.2, 0.05, 0.1),
    new T.MeshBasicMaterial({ color: dim }));
  base.position.y = -0.8;
  scene.add(base);

  var bars = [];
  for (var i = 0; i < N; i++) {
    var hot = i === 2;
    var b = new T.Mesh(new T.BoxGeometry(0.28, 1, 0.28),
      new T.MeshBasicMaterial({ color: hot ? ink : dim, transparent: true, opacity: hot ? 0.95 : 0.65 }));
    b.position.x = (i - (N - 1) / 2) * 0.42;
    b.geometry.translate(0, 0.5, 0);   // scale from the base, not the middle
    b.position.y = -0.78;
    b.userData.ph = i * 1.1;
    scene.add(b);
    bars.push(b);
  }

  function update(dt, t, energy) {
    for (var i = 0; i < bars.length; i++) {
      var b = bars[i];
      b.scale.y = 0.45 + 0.35 * Math.sin(t * 1.4 + b.userData.ph) + energy * 0.3 * Math.sin(t * 3 + b.userData.ph);
    }
  }

  return { scene: scene, camera: camera, update: update };
});
