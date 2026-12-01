/* COPY of the legacy js/ui/scenes/stack.js, unchanged. window.THREE is set by legacy/scenes.ts. */
/**
 * ABF Tracker - scenes/stack.js (Substrate Lots door)
 *
 * A lot of panels: five substrates stacked with small offsets, the top
 * one turning as if just placed. Calm: a gentle breathe; hovered: livelier.
 */
window.ABF = window.ABF || {};
window.ABF.scene3d.register('stack', function create(ctx) {
  'use strict';
  var T = ctx.T, N = 5;
  var ink = new T.Color(ctx.tokens.accent);
  var dim = new T.Color(ctx.tokens.line);

  var scene = new T.Scene();
  var camera = new T.PerspectiveCamera(34, ctx.view.w / ctx.view.h, 0.1, 50);
  camera.position.set(0, 0.5, 4.6);
  camera.lookAt(0, -0.1, 0);
  ctx.onResize(function (w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); });

  var panels = [];
  for (var i = 0; i < N; i++) {
    var top = i === N - 1;
    var p = new T.Mesh(new T.BoxGeometry(1.7 - i * 0.04, 0.09, 1.1 - i * 0.03),
      new T.MeshBasicMaterial({ color: top ? ink : dim, transparent: true, opacity: top ? 0.95 : 0.6 }));
    p.position.y = -0.5 + i * 0.22;
    p.rotation.y = (i % 2 ? 1 : -1) * 0.06 * (i + 1) / N;
    scene.add(p);
    panels.push(p);
  }

  function update(dt, t, energy) {
    var amp = 0.02 + energy * 0.05;
    for (var i = 0; i < panels.length; i++) {
      panels[i].position.y = -0.5 + i * 0.22 + Math.sin(t * 1.2 + i * 0.9) * amp;
    }
    panels[N - 1].rotation.y += dt * (0.1 + energy * 0.8);
  }

  return { scene: scene, camera: camera, update: update };
});
