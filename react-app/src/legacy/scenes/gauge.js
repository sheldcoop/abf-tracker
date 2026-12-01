/* COPY of the legacy js/ui/scenes/gauge.js, unchanged. window.THREE is set by legacy/scenes.ts. */
/**
 * ABF Tracker - scenes/gauge.js (Edge Offset door)
 *
 * Film centering: a needle sweeping a semicircular gauge, settling near
 * the middle. Calm: a slow sweep; hovered: wider and quicker.
 */
window.ABF = window.ABF || {};
window.ABF.scene3d.register('gauge', function create(ctx) {
  'use strict';
  var T = ctx.T;
  var ink = new T.Color(ctx.tokens.accent);
  var dim = new T.Color(ctx.tokens.line);

  var scene = new T.Scene();
  var camera = new T.PerspectiveCamera(34, ctx.view.w / ctx.view.h, 0.1, 50);
  camera.position.set(0, 0, 4.4);
  camera.lookAt(0, 0, 0);
  ctx.onResize(function (w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); });

  var arc = new T.Mesh(new T.TorusGeometry(0.85, 0.045, 10, 40, Math.PI),
    new T.MeshBasicMaterial({ color: dim }));
  scene.add(arc);
  var hub = new T.Mesh(new T.SphereGeometry(0.09, 14, 10),
    new T.MeshBasicMaterial({ color: ink }));
  scene.add(hub);
  var needle = new T.Group();
  var arm = new T.Mesh(new T.BoxGeometry(0.07, 0.72, 0.03),
    new T.MeshBasicMaterial({ color: ink }));
  arm.position.y = 0.36;
  needle.add(arm);
  scene.add(needle);
  // centre mark: the target the needle hunts
  var mark = new T.Mesh(new T.BoxGeometry(0.07, 0.2, 0.03),
    new T.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.5 }));
  mark.position.y = 0.85;
  scene.add(mark);

  function update(dt, t, energy) {
    var sweep = 0.5 + energy * 0.55;
    needle.rotation.z = Math.sin(t * (0.8 + energy * 1.6)) * sweep;
    mark.material.opacity = 0.35 + 0.3 * Math.abs(Math.sin(t * 1.7));
  }

  return { scene: scene, camera: camera, update: update };
});
