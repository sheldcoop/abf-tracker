/* COPY of the legacy js/ui/scenes/hourglass.js, unchanged. window.THREE is set by legacy/scenes.ts. */
/**
 * ABF Tracker - scenes/hourglass.js (Dashboard door)
 *
 * Floor life draining: sand grains fall through the waist while the top
 * cone empties. Calm: a trickle; hovered: a pour.
 */
window.ABF = window.ABF || {};
window.ABF.scene3d.register('hourglass', function create(ctx) {
  'use strict';
  var T = ctx.T, N = 14;
  var ink = new T.Color(ctx.tokens.accent);
  var dim = new T.Color(ctx.tokens.line);

  var scene = new T.Scene();
  var camera = new T.PerspectiveCamera(34, ctx.view.w / ctx.view.h, 0.1, 50);
  camera.position.set(0, 0, 4.4);
  camera.lookAt(0, 0, 0);
  ctx.onResize(function (w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); });

  var glass = new T.MeshBasicMaterial({ color: dim, transparent: true, opacity: 0.55 });
  var top = new T.Mesh(new T.ConeGeometry(0.72, 0.8, 4), glass);
  top.position.y = 0.42; top.rotation.y = Math.PI / 4;
  var bottom = new T.Mesh(new T.ConeGeometry(0.72, 0.8, 4), glass);
  bottom.position.y = -0.42; bottom.rotation.x = Math.PI; bottom.rotation.y = Math.PI / 4;
  scene.add(top); scene.add(bottom);

  var grainGeo = new T.BoxGeometry(0.045, 0.045, 0.045);
  var grainMat = new T.MeshBasicMaterial({ color: ink });
  var grains = [];
  for (var i = 0; i < N; i++) {
    var g = new T.Mesh(grainGeo, grainMat);
    g.userData.off = i / N;
    scene.add(g);
    grains.push(g);
  }

  function update(dt, t, energy) {
    var speed = 0.25 + energy * 0.9;
    for (var i = 0; i < grains.length; i++) {
      var g = grains[i];
      var p = (g.userData.off + t * speed * 0.4) % 1;   // 0 top -> 1 pile
      g.position.y = 0.72 - p * 1.35;
      var spread = p < 0.5 ? 0.02 + p * 0.1 : 0.12 - (p - 0.5) * 0.2;
      g.position.x = Math.sin((t * 2 + i * 2.4)) * spread;
    }
    top.rotation.y += dt * 0.1;
    bottom.rotation.y -= dt * 0.1;
  }

  return { scene: scene, camera: camera, update: update };
});
