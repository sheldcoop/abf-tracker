/* COPY of the legacy js/ui/scenes/welcome.js, unchanged. window.THREE is set by legacy/scenes.ts. */
/**
 * ABF Tracker - scenes/welcome.js (first-visit card)
 *
 * A copper substrate: from the chip in its middle, traces grow out to
 * the edge vias once, on arrival; then signals race along the traces
 * while the card is open, each via flashing as a signal lands.
 */
window.ABF = window.ABF || {};
window.ABF.scene3d.register('welcome', function create(ctx) {
  'use strict';
  var T = ctx.T, NTR = 8, PTS = 20, BUILD = 2.2;
  var ink = new T.Color(ctx.tokens.accent);

  var scene = new T.Scene();
  var camera = new T.PerspectiveCamera(34, ctx.view.w / ctx.view.h, 0.1, 50);
  camera.position.set(0, 0.1, 4.6);
  camera.lookAt(0, 0, 0);
  ctx.onResize(function (w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); });

  var board = new T.Group();
  board.position.set(0.85, 0, 0);
  scene.add(board);
  board.add(new T.Mesh(new T.BoxGeometry(2.0, 1.35, 0.05),
    new T.MeshBasicMaterial({ color: new T.Color('#8A5A3C'), transparent: true, opacity: 0.85 })));
  var chip = new T.Mesh(new T.BoxGeometry(0.4, 0.4, 0.09),
    new T.MeshBasicMaterial({ color: new T.Color('#1B1714') }));
  chip.position.z = 0.05;
  board.add(chip);

  var traceMat = new T.LineBasicMaterial({ color: ink });
  var viaGeo = new T.TorusGeometry(0.035, 0.012, 6, 14);
  var sigGeo = new T.SphereGeometry(0.03, 10, 8);
  var sigMat = new T.MeshBasicMaterial({ color: ink });
  var traces = [];
  for (var k = 0; k < NTR; k++) {
    var side = k % 4, o = (Math.floor(k / 4) - 0.5) * 0.24, bend = (k % 3 - 1) * 0.25;
    var a, c;
    if (side === 0) { a = [0.2, o]; c = [0.88, o + bend]; }
    else if (side === 1) { a = [-0.2, o]; c = [-0.88, o - bend]; }
    else if (side === 2) { a = [o, 0.2]; c = [o + bend * 1.5, 0.57]; }
    else { a = [o, -0.2]; c = [o - bend * 1.5, -0.57]; }
    var pos = new Float32Array(PTS * 3), geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    var line = new T.Line(geo, traceMat);
    line.frustumCulled = false;
    board.add(line);
    var via = new T.Mesh(viaGeo, new T.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.5 }));
    via.position.set(c[0], c[1], 0.03);
    board.add(via);
    var sig = new T.Mesh(sigGeo, sigMat);
    board.add(sig);
    traces.push({ a: a, c: c, pos: pos, geo: geo, via: via, sig: sig, off: (k * 0.37) % 1 });
  }

  function point(tr, p, out) {
    // two legs: chip edge -> bend -> via, filled progressively
    var bx = (tr.a[0] + tr.c[0]) / 2, by = (tr.a[1] + tr.c[1]) / 2;
    var half = p < 0.5 ? [tr.a, [bx, by], p * 2] : [[bx, by], tr.c, (p - 0.5) * 2];
    out[0] = half[0][0] + (half[1][0] - half[0][0]) * half[2];
    out[1] = half[0][1] + (half[1][1] - half[0][1]) * half[2];
  }

  var tmp = [0, 0];
  function update(dt, t, energy) {
    board.rotation.y = Math.sin(t * 0.25) * 0.14;
    for (var i = 0; i < traces.length; i++) {
      var tr = traces[i];
      var grown = Math.min(1, t / BUILD + tr.off * 0.2);
      for (var j = 0; j < PTS; j++) {
        point(tr, grown * j / (PTS - 1), tmp);
        tr.pos[j * 3] = tmp[0]; tr.pos[j * 3 + 1] = tmp[1]; tr.pos[j * 3 + 2] = 0.03;
      }
      tr.geo.attributes.position.needsUpdate = true;
      // signal races the full trace once grown
      var sp = (t * (0.25 + energy * 0.5) + tr.off) % 1;
      point(tr, sp, tmp);
      tr.sig.position.set(tmp[0], tmp[1], 0.05);
      tr.sig.visible = grown >= 1;
      var landed = Math.abs(sp - 1) < 0.06;
      tr.via.material.opacity = landed ? 1 : 0.5;
      tr.via.scale.setScalar(landed ? 1.5 : 1);
    }
  }

  return { scene: scene, camera: camera, update: update };
});
