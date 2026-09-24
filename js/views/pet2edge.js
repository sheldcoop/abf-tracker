/**
 * ABF Tracker v2 - views/pet2edge.js
 *
 * Edge Offset (was PET2EDGE): film-centering check (spec §9).
 *
 * Two tabs. Measure: one lot, drawn and typed in. Trend: every measured lot,
 * filtered by project, build-up, lot, stage and side (domain.analytics.edgeOffset).
 *
 * Dummy Panel and Lot Output are SEPARATE stages - the old tool shared one
 * set of values between them. Each stage has a Front and a Back side, each
 * side has 4 corners, each corner a T/B and an L/R distance.
 *
 * All metrics come from domain.pet2edgeMetrics; all writes from store.setPet2Edge.
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.pet2edge = (function () {
  'use strict';
  var ui = window.ABF.ui;
  var store = window.ABF.store;
  var domain = window.ABF.domain;

  var STAGES = [{ key: 'dummy', label: 'Dummy Panel' }, { key: 'output', label: 'Lot Output' }];
  var SIDES = [{ key: 'front', label: 'Front' }, { key: 'back', label: 'Back' }];
  var CORNERS = ['TL', 'TR', 'BL', 'BR'];
  var CORNER_LABEL = { TL: 'Top left', TR: 'Top right', BL: 'Bottom left', BR: 'Bottom right' };

  var state = { stage: 'output' };

  var TABS = [{ key: 'measure', label: 'Measure', icon: 'pet2edge' }, { key: 'trend', label: 'Trend', icon: 'chart' }];
  var lastLotId = null;

  function render(main, opts) {
    var data = store.data();
    var lots = data.substrate_lots.filter(function (l) { return !l.archived; })
      .sort(function (a, b) { return String(b.created_ts || '').localeCompare(String(a.created_ts || '')); });
    var trend = opts && opts.subpath === 'trend';

    if (!lots.length) {
      main.appendChild(ui.pageHead('Edge Offset', 'Film centering per substrate lot'));
      main.appendChild(ui.el('div', { class: 'card' }, ui.emptyState({
        icon: 'pet2edge', title: 'No substrate lots yet',
        text: 'Edge Offset values belong to a lot. Create a lot first, then measure its panels here.',
        actionLabel: 'Go to Substrate Lots', onAction: function () { location.hash = '#/lots'; }
      })));
      return;
    }

    function tabBar(active) {
      var bar = ui.tabs(TABS, function (k) {
        location.hash = k === 'trend' ? '#/pet2edge/trend'
          : '#/pet2edge' + (lastLotId ? '/' + encodeURIComponent(lastLotId) : '');
      });
      bar.setActive(active);
      return bar.node;
    }

    if (trend) {
      main.appendChild(ui.pageHead('Edge Offset', 'Film centering across lots'));
      main.appendChild(tabBar('trend'));
      renderTrend(main);
      return;
    }

    var lotId = (opts && opts.subpath) ? decodeURIComponent(opts.subpath) : lots[0].id;
    var lot = store.byId('substrate_lots', lotId) || lots[0];
    lastLotId = lot.id;

    var lotSel = ui.el('select', { 'aria-label': 'Lot' }, lots.map(function (l) {
      return ui.el('option', { value: l.id, text: l.name, selected: l.id === lot.id });
    }));
    lotSel.addEventListener('change', function () {
      location.hash = '#/pet2edge/' + encodeURIComponent(lotSel.value);
    });

    main.appendChild(ui.pageHead('Edge Offset', 'Film centering on ' + lot.name,
      ui.el('div', { class: 'head-actions' }, [
        ui.toggle({ kind: 'switch', label: 'Quarters', checked: showQuarters(), onChange: function (on) {
          try { localStorage.setItem(quarterKey, on ? '1' : '0'); } catch (e) { /* private mode */ }
          window.ABF.app.route();
        } }).node,
        ui.el('label', { class: 'inline-label', text: 'Lot' }), lotSel,
        ui.el('a', { class: 'btn', href: '#/lots/' + encodeURIComponent(lot.id), text: 'Open lot' })
      ])));
    main.appendChild(tabBar('measure'));

    // Stage switch: the two stages never share data.
    main.appendChild(ui.el('div', { class: 'p2e-stage' }, [
      ui.el('span', { class: 'fact-k', text: 'Stage' }),
      ui.segmented({ label: 'Stage', value: state.stage, options: STAGES.map(function (s) {
        return { value: s.key, label: s.label };
      }), onChange: function (v) { state.stage = v; window.ABF.app.route(); } }).node
    ]));

    var settings = effectiveSettings(lot);
    var tol = isNum(lot.pet_tolerance_mm) ? lot.pet_tolerance_mm : settings.pet_default_tol_mm;

    // One card per side, each with the panel drawing and its 8 inputs.
    var sideResults = {};
    var grid = ui.el('div', { class: 'p2e-sides' });
    SIDES.forEach(function (side) {
      var values = readValues(lot.id, state.stage, side.key);
      var metrics = domain.pet2edgeMetrics({
        values: values, side: side.key, settings: settings, tolerance_mm: tol
      });
      sideResults[side.key] = metrics;
      grid.appendChild(buildSideCard(lot, side, values, metrics, settings, tol));
    });
    main.appendChild(grid);

    main.appendChild(buildMetricsCard(sideResults, settings, tol));
    main.appendChild(buildDeltaCard(lot, sideResults, settings, tol));
  }

  /**
   * Settings for this lot, with the L/R target derived from the film width when
   * pet_derive_lr_from_width is on (spec §9). The old tool always derived it as
   * (510 - film width) / 2; here it is a setting, and the width comes from the
   * pair that actually ran the lot.
   */
  function effectiveSettings(lot) {
    var settings = store.settingsObject();
    if (!settings.pet_derive_lr_from_width) return settings;

    var width = filmWidthOfLot(lot);
    var derived = window.ABF.domain.deriveTargetLrMm(settings.pet_panel_width_mm, width);
    if (!isNum(derived)) return settings;

    var copy = {};
    Object.keys(settings).forEach(function (k) { copy[k] = settings[k]; });
    copy.pet_target_lr_mm = derived;
    copy._derived_from_width_mm = width;
    return copy;
  }

  /** The film width of the first pair that ran this lot. */
  function filmWidthOfLot(lot) {
    var runs = store.data().usage_runs.filter(function (r) {
      return !r.voided && r.lot_id === lot.id;
    });
    for (var i = 0; i < runs.length; i++) {
      var pair = store.byId('roll_pairs', runs[i].pair_id);
      if (pair && isNum(pair.film_width_mm)) return pair.film_width_mm;
    }
    return null;
  }

  /* ================================================================== *
   * One side: drawing + inputs
   * ================================================================== */

  function buildSideCard(lot, side, values, metrics, settings, tol) {
    var status = !metrics.complete ? null : metrics.pass ? 'ok' : 'expired';
    var p = ui.panel({
      title: side.label + ' side', icon: 'pet2edge', cls: 'p2e-side',
      actions: [
        (side.key === 'back' && settings.pet_back_mirrored)
          ? ui.el('span', { class: 'chip neutral', text: 'L/R mirrored' }) : null,
        metrics.complete
          ? ui.el('span', { class: 'chip ' + (metrics.pass ? 'ok' : 'expired'), text: metrics.pass ? 'Pass' : 'Fail' })
          : ui.el('span', { class: 'chip neutral', text: 'Incomplete' })
      ]
    });
    if (status === 'expired') p.node.setAttribute('data-status', 'expired');

    // The fixture: corner clusters sit where the corners are.
    function cluster(corner) {
      return ui.el('div', { class: 'p2e-cluster c-' + corner.toLowerCase() }, [
        ui.el('div', { class: 'p2e-cluster-head' }, [
          ui.el('span', { class: 'p2e-corner-id mono', text: corner }), CORNER_LABEL[corner]
        ]),
        cornerDetail(corner, values[corner], settings, tol),
        edgeField(lot, side, corner, 'tb', values[corner].tb, settings.pet_target_tb_mm, tol),
        edgeField(lot, side, corner, 'lr', values[corner].lr, settings.pet_target_lr_mm, tol)
      ]);
    }
    p.body.appendChild(ui.el('div', { class: 'p2e-fixture' }, [
      cluster('TL'), cluster('TR'),
      ui.el('div', { class: 'p2e-drawing' }, buildPanelSvg(values, metrics, settings, tol)),
      cluster('BL'), cluster('BR')
    ]));
    return p.node;
  }

  /**
   * One measurement as an instrument field. It glows green inside the
   * tolerance and red outside, with the deviation as its message. Saving
   * goes straight through store.setPet2Edge, which asks for a reason when
   * an existing value changes.
   */
  function edgeField(lot, side, corner, edge, value, target, tol) {
    var f = ui.field({
      label: (edge === 'tb' ? 'T/B' : 'L/R') + '  target ' + ui.formatNumber(target, 2),
      type: 'number', unit: 'mm', step: '0.01', min: '0',
      value: isNum(value) ? String(value) : '', placeholder: ui.formatNumber(target, 2),
      cls: 'p2e-if'
    });
    function judge(v) {
      if (!isNum(v)) { f.setState(null); return; }
      var dev = v - target;
      f.setState(Math.abs(dev) <= tol ? 'valid' : 'invalid',
        signed(dev, 2) + ' mm ' + (Math.abs(dev) <= tol ? 'in tolerance' : 'out of ±' + ui.formatNumber(tol, 2)));
    }
    judge(value);
    // live feedback while typing, save on change
    f.input.addEventListener('input', function () {
      var raw = f.input.value.trim();
      judge(raw === '' ? null : parseFloat(raw));
    });
    f.input.addEventListener('change', function () {
      var raw = f.input.value.trim();
      var next = raw === '' ? null : parseFloat(raw);
      if (raw !== '' && !isNum(next)) {
        f.setState('invalid', '"' + raw + '" is not a number');
        return;
      }
      save(lot, side.key, corner, edge, next, f.input);
    });
    return f.node;
  }

  function save(lot, sideKey, corner, edge, value, input) {
    var payload = { lot_id: lot.id, stage: state.stage, side: sideKey,
                    corner: corner, edge: edge, value_mm: value };
    var existing = findValue(lot.id, state.stage, sideKey, corner, edge);

    var ask = (existing && existing.value_mm !== value)
      ? ui.promptReason({
          title: 'Change a measured value',
          message: CORNER_LABEL[corner] + ' ' + (edge === 'tb' ? 'T/B' : 'L/R') +
                   ' changes from ' + existing.value_mm + ' mm to ' + (value === null ? 'empty' : value + ' mm') + '.'
        })
      : Promise.resolve('');

    ask.then(function (reason) {
      if (existing && existing.value_mm !== value && !reason) {
        input.value = isNum(existing.value_mm) ? existing.value_mm : '';
        return;
      }
      if (reason) payload.reason = reason;
      return store.setPet2Edge(payload).then(function () {
        window.ABF.app.route(); // redraw the panel and the metrics
      });
    }).catch(function (e) {
      ui.toastError('Could not save the value: ' + e.message, e);
    });
  }

  /* ================================================================== *
   * Panel drawing, to scale (spec §9)
   * ================================================================== */

  /**
   * The panel as it is on the bench: a copper-clad substrate, to scale, with
   * rounded corners, cut into four quarters by a cross-shaped routing gap
   * (the usual case), fiducials and tooling holes. The film is the
   * quadrilateral through the four measured corners, so a rotation shows
   * instead of being averaged away. Each measurement is an engineering
   * dimension line from the panel edge to the film corner.
   */
  var QUARTER_GAP_MM = 10;
  var PANEL_RADIUS_MM = 14;
  var quarterKey = 'abf.p2e.quarters';

  function showQuarters() {
    try { return localStorage.getItem(quarterKey) !== '0'; } catch (e) { return true; }
  }

  var svgSeq = 0;

  function buildPanelSvg(values, metrics, settings, tol) {
    var W = settings.pet_panel_width_mm || 510;
    var H = settings.pet_panel_height_mm || 515;
    var pad = 44;
    var NS = 'http://www.w3.org/2000/svg';
    var id = 'p2e' + (++svgSeq);

    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', (-pad) + ' ' + (-pad) + ' ' + (W + pad * 2) + ' ' + (H + pad * 2));
    svg.setAttribute('class', 'p2e-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Copper panel ' + W + ' by ' + H + ' mm with the film outline drawn to scale');

    function add(tag, attrs, parent, text) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (text !== undefined) n.textContent = text;
      (parent || svg).appendChild(n);
      return n;
    }

    // --- materials: copper gradient, brushed grain, sheen, arrow head
    var defs = add('defs', {});
    var cu = add('linearGradient', { id: id + 'cu', x1: '0', y1: '0', x2: '1', y2: '1' }, defs);
    [['0', '#E3A06B'], ['.35', '#C97A45'], ['.6', '#B06534'], ['1', '#8E4C24']].forEach(function (s) {
      add('stop', { offset: s[0], 'stop-color': s[1] }, cu);
    });
    var grain = add('pattern', { id: id + 'gr', width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, defs);
    add('path', { d: 'M0 1.5 H6 M0 4.5 H6', stroke: '#fff', 'stroke-opacity': '.07', 'stroke-width': '.8' }, grain);
    var sheen = add('linearGradient', { id: id + 'sh', x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
    add('stop', { offset: '0', 'stop-color': '#fff', 'stop-opacity': '0' }, sheen);
    add('stop', { offset: '.5', 'stop-color': '#fff', 'stop-opacity': '.18' }, sheen);
    add('stop', { offset: '1', 'stop-color': '#fff', 'stop-opacity': '0' }, sheen);
    var head = add('marker', { id: id + 'ah', viewBox: '0 0 10 10', refX: '8', refY: '5',
                               markerWidth: '5', markerHeight: '5', orient: 'auto-start-reverse' }, defs);
    add('path', { d: 'M0 0 L10 5 L0 10 Z', class: 'p2e-dim-head' }, head);
    var clip = add('clipPath', { id: id + 'cp' }, defs);

    // --- the copper: whole panel, or four quarters with a cross gap
    var g = QUARTER_GAP_MM / 2;
    var shapes = showQuarters()
      ? [[0, 0, W / 2 - g, H / 2 - g], [W / 2 + g, 0, W / 2 - g, H / 2 - g],
         [0, H / 2 + g, W / 2 - g, H / 2 - g], [W / 2 + g, H / 2 + g, W / 2 - g, H / 2 - g]]
      : [[0, 0, W, H]];
    add('rect', { x: -6, y: -6, width: W + 12, height: H + 12, rx: PANEL_RADIUS_MM + 4, class: 'p2e-frame' });
    shapes.forEach(function (s) {
      var r = shapes.length > 1 ? 6 : PANEL_RADIUS_MM;
      add('rect', { x: s[0], y: s[1], width: s[2], height: s[3], rx: r }, clip);
      add('rect', { x: s[0], y: s[1], width: s[2], height: s[3], rx: r, class: 'p2e-cu', fill: 'url(#' + id + 'cu)' });
      add('rect', { x: s[0], y: s[1], width: s[2], height: s[3], rx: r, fill: 'url(#' + id + 'gr)' });
      add('rect', { x: s[0], y: s[1], width: s[2], height: s[3], rx: r, class: 'p2e-cu-edge' });
    });
    add('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#' + id + 'sh)', 'clip-path': 'url(#' + id + 'cp)',
                  class: 'p2e-sheen' });
    // fiducials in the corners, tooling holes at the ends of the cross
    [[18, 18], [W - 18, 18], [18, H - 18], [W - 18, H - 18]].forEach(function (f) {
      add('circle', { cx: f[0], cy: f[1], r: 5, class: 'p2e-fid' });
      add('circle', { cx: f[0], cy: f[1], r: 2, class: 'p2e-fid-dot' });
    });
    if (shapes.length > 1) {
      [[W / 2, -1], [W / 2, H + 1], [-1, H / 2], [W + 1, H / 2]].forEach(function (h) {
        add('circle', { cx: h[0], cy: h[1], r: 7, class: 'p2e-hole' });
      });
    }

    // scale bar, 100 mm
    add('line', { x1: 0, y1: H + 30, x2: 100, y2: H + 30, class: 'p2e-scale' });
    add('line', { x1: 0, y1: H + 25, x2: 0, y2: H + 35, class: 'p2e-scale' });
    add('line', { x1: 100, y1: H + 25, x2: 100, y2: H + 35, class: 'p2e-scale' });
    add('text', { x: 108, y: H + 34, class: 'p2e-scale-t' }, undefined, '100 mm');
    add('text', { x: W, y: H + 34, 'text-anchor': 'end', class: 'p2e-scale-t' }, undefined, W + ' × ' + H + ' mm');

    // target film outline, for comparison
    var t_tb = settings.pet_target_tb_mm, t_lr = settings.pet_target_lr_mm;
    add('rect', { x: t_lr, y: t_tb, width: W - 2 * t_lr, height: H - 2 * t_tb, class: 'p2e-target' });

    if (!metrics.complete) {
      add('rect', { x: W / 2 - 150, y: H / 2 - 28, width: 300, height: 56, rx: 8, class: 'p2e-hint-box' });
      add('text', { x: W / 2, y: H / 2 + 8, class: 'p2e-hint', 'text-anchor': 'middle' }, undefined, 'Enter all 8 values');
      return svg;
    }

    // The metrics object already applied the Back-side mirror, if any.
    var v = metrics.values;
    var pts = {
      TL: [v.TL.lr, v.TL.tb], TR: [W - v.TR.lr, v.TR.tb],
      BR: [W - v.BR.lr, H - v.BR.tb], BL: [v.BL.lr, H - v.BL.tb]
    };
    add('polygon', {
      points: [pts.TL, pts.TR, pts.BR, pts.BL].map(function (pt) { return pt.join(','); }).join(' '),
      class: 'p2e-film' + (metrics.pass ? '' : ' bad')
    });

    // corner points; the measurements themselves are in the detail views
    CORNERS.forEach(function (c) {
      var pt = pts[c];
      var ok = Math.abs(v[c].tb - t_tb) <= tol && Math.abs(v[c].lr - t_lr) <= tol;
      add('circle', { cx: pt[0], cy: pt[1], r: 7, class: 'p2e-corner-pt' + (ok ? '' : ' bad') });
      add('text', { x: pt[0] + (c[1] === 'L' ? 14 : -14), y: pt[1] + (c[0] === 'T' ? 30 : -18),
                    'text-anchor': c[1] === 'L' ? 'start' : 'end', class: 'p2e-cid' }, undefined, c);
    });

    // centre crosshair and the shift arrow (x12 so it is visible), drawn in
    var SCALE = 12;
    var cx = W / 2, cy = H / 2;
    add('path', { d: 'M' + (cx - 16) + ' ' + cy + ' H' + (cx + 16) + ' M' + cx + ' ' + (cy - 16) + ' V' + (cy + 16),
                  class: 'p2e-cross' });
    add('circle', { cx: cx, cy: cy, r: 9, class: 'p2e-cross-ring' });
    var ax = metrics.x_shift_mm * SCALE, ay = metrics.y_shift_mm * SCALE;
    var len = Math.sqrt(ax * ax + ay * ay);
    if (len > 1) {
      var arrow = add('line', { x1: cx, y1: cy, x2: cx + ax, y2: cy + ay,
                                class: 'p2e-arrow' + (metrics.pass ? '' : ' bad'),
                                'marker-end': 'url(#' + id + 'ah)' });
      arrow.style.setProperty('--len', len.toFixed(1));
      add('text', { x: cx + ax + (ax >= 0 ? 12 : -12), y: cy + ay + (ay >= 0 ? 22 : -10),
                    'text-anchor': ax >= 0 ? 'start' : 'end', class: 'p2e-arrow-t' }, undefined,
          'Δ ' + signed(metrics.x_shift_mm, 2) + ' / ' + signed(metrics.y_shift_mm, 2) + ' mm  ×' + SCALE);
    }
    return svg;
  }

  /**
   * Detail view of one corner, magnified: the copper edge (with its
   * radius), the film corner, the dashed target corner and the two
   * dimension lines, T/B from the top/bottom edge and L/R from the side.
   * Drawn in corner-local millimetres (corner at 0,0, +x/+y into the
   * panel) and mirrored for the other corners, text kept readable.
   */
  function cornerDetail(corner, val, settings, tol) {
    var NS = 'http://www.w3.org/2000/svg';
    var D = 40;                                        // mm shown from the corner
    var left = corner[1] === 'L', top = corner[0] === 'T';
    function X(x) { return left ? x : D - x; }
    function Y(y) { return top ? y : D - y; }
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-6 -6 ' + (D + 12) + ' ' + (D + 12));
    svg.setAttribute('class', 'p2e-detail');
    svg.setAttribute('role', 'img');
    function add(tag, attrs, text) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (text !== undefined) n.textContent = text;
      svg.appendChild(n);
      return n;
    }
    var r = 6, far = D + 8;
    var sweep = (left === top) ? 1 : 0;
    add('path', { class: 'p2e-d-cu', d: 'M' + X(0) + ' ' + Y(r) + ' A' + r + ' ' + r + ' 0 0 ' + sweep + ' ' + X(r) + ' ' + Y(0) +
      ' L' + X(far) + ' ' + Y(0) + ' L' + X(far) + ' ' + Y(far) + ' L' + X(0) + ' ' + Y(far) + ' Z' });
    var t_tb = settings.pet_target_tb_mm, t_lr = settings.pet_target_lr_mm;
    add('path', { class: 'p2e-d-target', d: 'M' + X(t_lr) + ' ' + Y(far) + ' L' + X(t_lr) + ' ' + Y(t_tb) + ' L' + X(far) + ' ' + Y(t_tb) });

    var hasTb = isNum(val.tb), hasLr = isNum(val.lr);
    var tb = hasTb ? val.tb : t_tb, lr = hasLr ? val.lr : t_lr;
    var tbOk = hasTb && Math.abs(val.tb - t_tb) <= tol, lrOk = hasLr && Math.abs(val.lr - t_lr) <= tol;
    if (hasTb || hasLr) {
      add('path', { class: 'p2e-d-film' + (tbOk && lrOk ? '' : ' bad'),
        d: 'M' + X(lr) + ' ' + Y(tb) + ' L' + X(far) + ' ' + Y(tb) + ' L' + X(far) + ' ' + Y(far) + ' L' + X(lr) + ' ' + Y(far) + ' Z' });
    }
    function dim(x1, y1, x2, y2, ok, known) {
      var cls = 'p2e-d-dim ' + (!known ? 'none' : ok ? 'good' : 'bad');
      add('line', { x1: X(x1), y1: Y(y1), x2: X(x2), y2: Y(y2), class: cls });
      // ticks at both ends, perpendicular
      var vert = x1 === x2;
      [[x1, y1], [x2, y2]].forEach(function (e) {
        add('line', { class: cls, x1: X(e[0] - (vert ? 1.6 : 0)), y1: Y(e[1] - (vert ? 0 : 1.6)),
                      x2: X(e[0] + (vert ? 1.6 : 0)), y2: Y(e[1] + (vert ? 0 : 1.6)) });
      });
    }
    var dx = lr + 8, dy = tb + 12;
    dim(dx, 0, dx, tb, tbOk, hasTb);
    dim(0, dy, lr, dy, lrOk, hasLr);
    add('text', { x: X(dx + 1.8), y: Y(tb / 2) + 1.6, 'text-anchor': left ? 'start' : 'end',
                  class: 'p2e-d-val ' + (!hasTb ? 'none' : tbOk ? 'good' : 'bad') }, hasTb ? val.tb.toFixed(2) : 'T/B');
    add('text', { x: X(lr + 1.5), y: Y(dy) + 1.6, 'text-anchor': left ? 'start' : 'end',
                  class: 'p2e-d-val ' + (!hasLr ? 'none' : lrOk ? 'good' : 'bad') }, hasLr ? val.lr.toFixed(2) : 'L/R');
    if (hasTb && hasLr) add('circle', { cx: X(lr), cy: Y(tb), r: 1.3, class: 'p2e-d-pt' + (tbOk && lrOk ? '' : ' bad') });
    svg.setAttribute('aria-label', CORNER_LABEL[corner] + ' detail: T/B ' + (hasTb ? val.tb + ' mm' : 'not measured') +
                     ', L/R ' + (hasLr ? val.lr + ' mm' : 'not measured'));
    return svg;
  }

  /* ================================================================== *
   * Metrics, deltas, trend
   * ================================================================== */

  function buildMetricsCard(sideResults, settings, tol) {
    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('gauge', 16), ui.el('h2', { text: 'Metrics' }),
      ui.el('div', { class: 'spacer' }),
      ui.el('span', { class: 'hint', text: 'targets T/B ' + ui.formatNumber(settings.pet_target_tb_mm, 1) +
        ' mm, L/R ' + ui.formatNumber(settings.pet_target_lr_mm, 1) + ' mm' +
        (settings._derived_from_width_mm
          ? ' (derived from ' + settings._derived_from_width_mm + ' mm film)' : '') +
        '  ·  tolerance ' + ui.formatNumber(tol, 2) + ' mm' })
    ]));

    card.appendChild(ui.el('table', { class: 'grid' }, [
      ui.el('thead', {}, ui.el('tr', {}, [
        ui.el('th', { text: 'Side' }),
        ui.el('th', { text: 'X-shift (+ right)' }),
        ui.el('th', { text: 'Y-shift (+ down)' }),
        ui.el('th', { text: 'Skew (+ clockwise)' }),
        ui.el('th', { text: 'Result' })
      ])),
      ui.el('tbody', {}, SIDES.map(function (side) {
        var m = sideResults[side.key];
        if (!m.complete) {
          return ui.el('tr', {}, [
            ui.el('td', { text: side.label }),
            ui.el('td', { text: '-' }), ui.el('td', { text: '-' }), ui.el('td', { text: '-' }),
            ui.el('td', {}, ui.el('span', { class: 'chip neutral', text: 'Incomplete' }))
          ]);
        }
        return ui.el('tr', {}, [
          ui.el('td', { text: side.label }),
          ui.el('td', { class: 'num', text: mm(m.x_shift_mm) }),
          ui.el('td', { class: 'num', text: mm(m.y_shift_mm) }),
          ui.el('td', { class: 'num', text: signed(m.skew_mrad, 2) + ' mrad' }),
          ui.el('td', {}, ui.el('span', { class: 'chip ' + (m.pass ? 'ok' : 'expired'),
                                          text: m.pass ? 'Pass' : 'Fail' }))
        ]);
      }))
    ]));

    var bad = [];
    SIDES.forEach(function (side) {
      var m = sideResults[side.key];
      if (!m.complete) return;
      m.checks.filter(function (c) { return !c.pass; }).forEach(function (c) {
        bad.push(side.label + ' ' + c.corner + ' ' + (c.edge === 'tb' ? 'T/B' : 'L/R') + ': ' +
                 ui.formatNumber(c.value_mm, 2) + ' mm (' + signed(c.deviation_mm, 2) + ' off target)');
      });
    });
    if (bad.length) {
      card.appendChild(ui.el('div', { class: 'p2e-fails' }, bad.map(function (t) {
        return ui.el('div', { class: 'p2e-fail', text: t });
      })));
    }
    return card;
  }

  /** Front vs Back on this stage, and this stage vs the other one. */
  function buildDeltaCard(lot, sideResults, settings, tol) {
    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('refresh', 16), ui.el('h2', { text: 'Comparisons' })
    ]));

    var rows = [];
    var fb = domain.pet2edgeDelta(sideResults.front, sideResults.back);
    rows.push(deltaRow('Front vs Back (this stage)', fb));

    var otherStage = state.stage === 'output' ? 'dummy' : 'output';
    var otherLabel = otherStage === 'output' ? 'Lot Output' : 'Dummy Panel';
    var thisLabel = state.stage === 'output' ? 'Lot Output' : 'Dummy Panel';
    SIDES.forEach(function (side) {
      var other = domain.pet2edgeMetrics({
        values: readValues(lot.id, otherStage, side.key), side: side.key,
        settings: settings, tolerance_mm: tol
      });
      rows.push(deltaRow(thisLabel + ' vs ' + otherLabel + ' (' + side.label + ')',
                         domain.pet2edgeDelta(sideResults[side.key], other)));
    });

    card.appendChild(ui.el('table', { class: 'grid' }, [
      ui.el('thead', {}, ui.el('tr', {}, [
        ui.el('th', { text: 'Comparison' }), ui.el('th', { text: 'ΔX' }),
        ui.el('th', { text: 'ΔY' }), ui.el('th', { text: 'ΔSkew' })
      ])),
      ui.el('tbody', {}, rows)
    ]));
    return card;
  }

  function deltaRow(label, d) {
    if (!d) {
      return ui.el('tr', {}, [ui.el('td', { text: label }),
        ui.el('td', { text: '-' }), ui.el('td', { text: '-' }), ui.el('td', { text: '-' })]);
    }
    return ui.el('tr', {}, [
      ui.el('td', { text: label }),
      ui.el('td', { class: 'num', text: mm(d.x_shift_mm) }),
      ui.el('td', { class: 'num', text: mm(d.y_shift_mm) }),
      ui.el('td', { class: 'num', text: signed(d.skew_mrad, 2) + ' mrad' })
    ]);
  }

  /* ================================================================== *
   * Trend tab: every measured lot, filtered
   * ================================================================== */

  var FILTER_KEY = 'abf.edge.filter';
  var tFilter = null;
  var EDGES = [{ key: 'T', label: 'Top' }, { key: 'B', label: 'Bottom' }, { key: 'L', label: 'Left' }, { key: 'R', label: 'Right' }];

  function loadTrendFilter() {
    var f = window.ABF.analytics.defaultEdgeFilter();
    try {
      var saved = JSON.parse(localStorage.getItem(FILTER_KEY) || 'null');
      if (saved && typeof saved === 'object') Object.keys(f).forEach(function (k) { if (k in saved) f[k] = saved[k]; });
    } catch (e) { /* private mode or bad JSON */ }
    return f;
  }

  function renderTrend(main) {
    if (!tFilter) tFilter = loadTrendFilter();
    var body = ui.el('div', { class: 'an-body' });
    main.appendChild(trendFilterBar(function () {
      try { localStorage.setItem(FILTER_KEY, JSON.stringify(tFilter)); } catch (e) { /* */ }
      draw();
    }));
    main.appendChild(body);
    function draw() {
      var r = window.ABF.analytics.edgeOffset(tFilter);
      var labels = lotLabels();
      var panels = r.rows.length
        ? [shiftPanel(r, labels), passPanel(r), edgesPanel(r), skewPanel(r, labels), dummyPanel(r, labels), worstPanel(r, labels)]
        : [ui.el('div', { class: 'an-panel wide' }, ui.emptyState({ icon: 'pet2edge', title: 'No measured lot matches',
            text: 'A lot counts when all 8 values of a side are in for the chosen stage. Widen the filter, or measure a lot on the Measure tab.' }))];
      ui.fadeSwap(body, ui.stagger(ui.el('div', { class: 'an-grid' }, panels)));
      ui.linkLabels(body);
    }
    draw();
  }

  function lotLabels() {
    return ui.shortLotLabels(store.data().substrate_lots, function (id) {
      var b = store.byId('buildups', id); return b ? b.code : '';
    });
  }

  function trendFilterBar(onChange) {
    var data = store.data();
    function select(label, key, first, items) {
      return ui.el('select', { class: 'input', 'aria-label': label,
        onchange: function (e) { tFilter[key] = e.target.value; onChange(); } },
        first.concat(items).map(function (o) {
          return ui.el('option', { value: o[0], text: o[1], selected: o[0] === tFilter[key] });
        }));
    }
    var names = lotLabels();
    return ui.el('div', { class: 'an-filters', role: 'group', 'aria-label': 'Filters' }, [
      ui.icon('filter', 16),
      ui.segmented({ label: 'Stage', value: tFilter.stage, options: STAGES.map(function (s) { return { value: s.key, label: s.label }; }),
        onChange: function (v) { tFilter.stage = v; onChange(); } }).node,
      ui.segmented({ label: 'Side', value: tFilter.side || 'both', options: [{ value: 'both', label: 'Both sides' }]
        .concat(SIDES.map(function (s) { return { value: s.key, label: s.label }; })),
        onChange: function (v) { tFilter.side = v === 'both' ? '' : v; onChange(); } }).node,
      ui.segmented({ label: 'Date range', value: String(tFilter.days), options: [
        { value: '0', label: 'All' }, { value: '365', label: '1 y' }, { value: '90', label: '90 d' }],
        onChange: function (v) { tFilter.days = +v; onChange(); } }).node,
      select('Project', 'project_id', [['', 'All projects'], ['none', 'No project']],
             data.projects.map(function (p) { return [p.id, p.code]; })),
      select('Build-up', 'buildup_id', [['', 'All build-ups'], ['none', 'No build-up']],
             data.buildups.map(function (b) { return [b.id, b.code]; })),
      select('Lot', 'lot_id', [['', 'All lots']],
             data.substrate_lots.slice().sort(function (a, b) { return String(b.created_ts || '').localeCompare(String(a.created_ts || '')); })
               .map(function (l) { return [l.id, names[l.id]]; })),
      ui.toggle({ kind: 'switch', label: 'Include archived', checked: tFilter.include_archived,
                  onChange: function (v) { tFilter.include_archived = v; onChange(); } }).node
    ]);
  }

  function trendPanel(o) {
    var X = window.ABF.exporter;
    var p = ui.panel({ title: o.title, icon: o.icon, cls: 'an-panel' + (o.wide ? ' wide' : ''),
      actions: o.exportRows && !o.empty ? [X.rowsButton(o.exportName || o.title, o.exportRows)] : null });
    if (o.kpi) p.body.appendChild(ui.el('div', { class: 'chart-kpi num', text: o.kpi }));
    if (o.sub) p.body.appendChild(ui.el('p', { class: 'an-sub', text: o.sub }));
    if (o.empty) p.body.appendChild(ui.emptyState({ icon: o.icon, title: o.empty.title, text: o.empty.text }));
    else ui.append(p.body, o.body);
    return p.node;
  }

  function lotName(id) { var l = store.byId('substrate_lots', id); return l ? l.name : id; }
  function codeName(coll, id) {
    if (!id || id === 'none') return coll === 'projects' ? 'No project' : 'No build-up';
    var row = store.byId(coll, id); return row ? row.code : id;
  }
  function sideLetter(side) { return side === 'back' ? 'B' : 'F'; }
  function stageLabel(k) { return k === 'dummy' ? 'Dummy Panel' : 'Lot Output'; }
  function openLot(id) { location.hash = '#/pet2edge/' + encodeURIComponent(id); }
  function pmStat(mu, sd) { return mu === null ? '-' : signed(mu, 2) + (sd === null ? '' : ' ± ' + ui.formatNumber(sd, 2)) + ' mm'; }

  function rowCells(r) {
    return [ts(r.ts), lotName(r.lot_id), codeName('projects', r.project_id), codeName('buildups', r.buildup_id),
            stageLabel(r.stage), r.side, round(r.x_mm), round(r.y_mm), round(r.skew_mrad), round(r.worst_dev_mm), r.pass ? 'pass' : 'fail'];
  }
  var ROW_HEAD = ['Measured', 'Lot', 'Project', 'Build-up', 'Stage', 'Side', 'X mm', 'Y mm', 'Skew mrad', 'Worst deviation mm', 'Result'];
  function ts(v) { return v ? ui.formatTs(v) : ''; }
  function round(v) { return isNum(v) ? Math.round(v * 1000) / 1000 : ''; }

  /* --- X and Y shift per lot, with the tolerance band ---------------- */
  function shiftPanel(r, labels) {
    var rows = r.rows;
    var both = !tFilter.side;
    var s = r.summary;
    var tol = Math.max.apply(null, rows.map(function (x) { return x.tol_mm; }));
    var chart = ui.chart(function (t) {
      function dots(c) { return rows.map(function (x) { return x.pass ? t.color(c) : t.color('danger'); }); }
      function band(v) { return rows.map(function () { return v; }); }
      return { type: 'line', data: {
        labels: rows.map(function (x) { return labels[x.lot_id] + (both ? ' ' + sideLetter(x.side) : ''); }),
        datasets: [
          { label: '+ tolerance', data: band(tol), borderColor: t.alpha('ok', 0.5), borderDash: [5, 5], borderWidth: 1,
            pointRadius: 0, pointHoverRadius: 0, tension: 0, tipColor: t.color('ok') },
          { label: '- tolerance', data: band(-tol), borderColor: t.alpha('ok', 0.5), borderDash: [5, 5], borderWidth: 1,
            pointRadius: 0, pointHoverRadius: 0, tension: 0, fill: '-1', backgroundColor: t.alpha('ok', 0.07), tipColor: t.color('ok') },
          { label: 'X shift (+ right)', data: rows.map(function (x) { return x.x_mm; }), borderColor: t.color('accent'),
            pointBackgroundColor: dots('accent'), pointBorderColor: dots('accent'), tipColor: t.color('accent'), pointRadius: 4 },
          { label: 'Y shift (+ down)', data: rows.map(function (x) { return x.y_mm; }), borderColor: t.color('fridge'),
            pointBackgroundColor: dots('fridge'), pointBorderColor: dots('fridge'), tipColor: t.color('fridge'), pointRadius: 4 }
        ] },
        options: { plugins: { legend: { labels: { filter: function (it) { return it.text.indexOf('tolerance') === -1; } } } },
                   scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } },
                             y: { title: { display: true, text: 'mm' } } } } };
    }, { expand: true, height: 280, label: 'X and Y shift per lot with the tolerance band',
         format: function (v) { return signed(v, 2) + ' mm'; },
         onPick: function (i) { openLot(rows[i].lot_id); } });
    return trendPanel({
      title: 'Shift per lot', icon: 'chart', wide: true,
      kpi: s.lots + ' lots  ·  ' + s.n + ' sides  ·  pass ' + ui.formatNumber(s.pass_pct, 0) + ' %  ·  X ' +
           pmStat(s.mean_x_mm, s.sd_x_mm) + '  ·  Y ' + pmStat(s.mean_y_mm, s.sd_y_mm),
      sub: stageLabel(tFilter.stage) + ', oldest to newest. Red dots failed. Band: ±' + ui.formatNumber(tol, 1) +
           ' mm tolerance. Click a point to open that lot.' + (both ? ' F = Front, B = Back.' : ''),
      body: [chart.node],
      exportName: 'Edge Offset per lot',
      exportRows: function () { return [ROW_HEAD].concat(rows.map(rowCells)); }
    });
  }

  /* --- pass rate by build-up and by project ------------------------- */
  function passPanel(r) {
    function bars(list, coll, label) {
      return ui.chart(function (t) {
        function tone(b) { return b.pass_pct >= 90 ? 'ok' : b.pass_pct >= 70 ? 'warning' : 'critical'; }
        return { type: 'bar', data: { labels: list.map(function (b) { return codeName(coll, b.id); }), datasets: [{
          label: 'Pass rate', data: list.map(function (b) { return b.pass_pct; }),
          backgroundColor: list.map(function (b) { return t.alpha(tone(b), 0.8); }),
          tipColor: list.map(function (b) { return t.color(tone(b)); }) }] },
          options: { plugins: { legend: { display: false } },
                     scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: false } },
                               y: { beginAtZero: true, max: 100, title: { display: true, text: '% passed' } } } } };
      }, { expand: true, height: 200, label: label, format: function (v, i) { return ui.formatNumber(v, 0) + ' %'; } }).node;
    }
    var worst = r.by_buildup[0];
    return trendPanel({
      title: 'Pass rate by build-up and project', icon: 'gauge',
      kpi: 'pass ' + ui.formatNumber(r.summary.pass_pct, 0) + ' %  ·  lowest build-up: ' + codeName('buildups', worst.id) +
           ' (' + ui.formatNumber(worst.pass_pct, 0) + ' %, ' + worst.n + ' sides)',
      body: [ui.el('div', { class: 'an-subhead', text: 'By build-up' }), bars(r.by_buildup, 'buildups', 'Pass rate by build-up'),
             ui.el('div', { class: 'an-subhead', text: 'By project' }), bars(r.by_project, 'projects', 'Pass rate by project')],
      exportName: 'Edge Offset pass rate',
      exportRows: function () {
        return [['Group', 'Name', 'Sides', 'Passed', 'Pass %']]
          .concat(r.by_buildup.map(function (b) { return ['Build-up', codeName('buildups', b.id), b.n, b.passed, round(b.pass_pct)]; }))
          .concat(r.by_project.map(function (b) { return ['Project', codeName('projects', b.id), b.n, b.passed, round(b.pass_pct)]; }));
      }
    });
  }

  /* --- per edge: steady offset or random? --------------------------- */
  function edgesPanel(r) {
    var e = r.edges;
    var tol = Math.max.apply(null, r.rows.map(function (x) { return x.tol_mm; }));
    var chart = ui.chart(function (t) {
      return { type: 'bar', data: { labels: EDGES.map(function (x) { return x.label; }), datasets: [
        { label: 'Spread (mean ± σ)', data: EDGES.map(function (x) {
            var s = e[x.key]; return s.mean_mm === null ? null : [s.mean_mm - (s.sd_mm || 0), s.mean_mm + (s.sd_mm || 0)]; }),
          backgroundColor: EDGES.map(function (x) { return t.alpha(e[x.key].offset ? 'warning' : 'accent', 0.35); }),
          borderColor: EDGES.map(function (x) { return t.color(e[x.key].offset ? 'warning' : 'accent'); }), borderWidth: 1,
          barPercentage: 0.5, tipColor: t.color('accent') },
        { type: 'line', label: 'Mean', data: EDGES.map(function (x) { return e[x.key].mean_mm; }), showLine: false,
          pointStyle: 'rectRot', pointRadius: 6, pointBackgroundColor: t.color('fg'), borderColor: t.color('fg'), tipColor: t.color('fg') }
      ] },
      options: { scales: { x: { grid: { display: false } },
                           y: { suggestedMin: -tol, suggestedMax: tol, title: { display: true, text: 'mm off target' } } } } };
    }, { expand: true, height: 220, label: 'Deviation from target per edge: mean and spread',
         format: function (v) { return Array.isArray(v) ? signed(v[0], 2) + ' to ' + signed(v[1], 2) + ' mm' : signed(v, 2) + ' mm'; } });
    var steady = EDGES.filter(function (x) { return e[x.key].offset; });
    var table = ui.el('div', { class: 'table-wrap' }, ui.el('table', { class: 'grid an-table' }, [
      ui.el('thead', {}, ui.el('tr', {}, ['Edge', 'Mean', 'σ', 'Max |dev|', 'Reads as'].map(function (h, i) {
        return ui.el('th', { class: i && i < 4 ? 'num' : '', text: h }); }))),
      ui.el('tbody', {}, EDGES.map(function (x) {
        var s = e[x.key];
        return ui.el('tr', {}, [
          ui.el('td', { text: x.label }),
          ui.el('td', { class: 'num', text: s.mean_mm === null ? '-' : signed(s.mean_mm, 2) }),
          ui.el('td', { class: 'num', text: s.sd_mm === null ? '-' : ui.formatNumber(s.sd_mm, 2) }),
          ui.el('td', { class: 'num', text: ui.formatNumber(s.max_abs_mm, 2) }),
          ui.el('td', {}, ui.el('span', { class: 'chip ' + (s.offset ? 'warning' : 'neutral'), text: s.offset ? 'Steady offset' : 'Random' }))
        ]);
      }))
    ]));
    return trendPanel({
      title: 'Offset per edge', icon: 'ruler',
      kpi: steady.length ? 'steady offset on ' + steady.map(function (x) { return x.label.toLowerCase() + ' ' + signed(e[x.key].mean_mm, 2) + ' mm'; }).join(', ')
                         : 'no steady offset: the deviations scatter around the target',
      sub: 'Value minus target at each corner. A mean larger than its σ is a steady offset (adjust the set-up); a wide σ is random placement.',
      body: [chart.node, table],
      exportName: 'Edge Offset per edge',
      exportRows: function () {
        return [['Edge', 'Values', 'Mean mm', 'SD mm', 'Max abs mm', 'Steady offset']].concat(EDGES.map(function (x) {
          var s = e[x.key]; return [x.label, s.n, round(s.mean_mm), round(s.sd_mm), round(s.max_abs_mm), s.offset ? 'yes' : 'no'];
        }));
      }
    });
  }

  /* --- skew per lot --------------------------------------------------- */
  function skewPanel(r, labels) {
    var rows = r.rows, both = !tFilter.side;
    var chart = ui.chart(function (t) {
      return { type: 'bar', data: { labels: rows.map(function (x) { return labels[x.lot_id] + (both ? ' ' + sideLetter(x.side) : ''); }),
        datasets: [{ label: 'Skew', data: rows.map(function (x) { return x.skew_mrad; }),
          backgroundColor: rows.map(function (x) { return t.alpha(x.pass ? 'accent' : 'danger', 0.75); }),
          tipColor: rows.map(function (x) { return t.color(x.pass ? 'accent' : 'danger'); }) }] },
        options: { plugins: { legend: { display: false } },
                   scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } },
                             y: { title: { display: true, text: 'mrad (+ clockwise)' } } } } };
    }, { expand: true, height: 220, label: 'Skew per lot', format: function (v) { return signed(v, 2) + ' mrad'; },
         onPick: function (i) { openLot(rows[i].lot_id); } });
    return trendPanel({
      title: 'Skew per lot', icon: 'refresh',
      kpi: 'mean |skew| ' + ui.formatNumber(r.summary.mean_abs_skew_mrad, 2) + ' mrad',
      body: [chart.node],
      exportName: 'Edge Offset skew',
      exportRows: function () { return [ROW_HEAD].concat(rows.map(rowCells)); }
    });
  }

  /* --- does the dummy panel predict the lot? ------------------------ */
  function dummyPanel(r, labels) {
    var d = r.dummy_vs_output, s = r.summary;
    if (d.length < 2) {
      return trendPanel({ title: 'Dummy Panel vs Lot Output', icon: 'split',
        empty: { title: 'Needs lots with both stages measured', text: d.length + ' lot side' + (d.length === 1 ? '' : 's') +
          ' so far with both Dummy Panel and Lot Output. Measure both stages on the Measure tab.' } });
    }
    var lim = Math.max(0.5, Math.max.apply(null, d.map(function (p) {
      return Math.max(Math.abs(p.dummy_x_mm), Math.abs(p.output_x_mm), Math.abs(p.dummy_y_mm), Math.abs(p.output_y_mm)); })) * 1.15);
    var chart = ui.chart(function (t) {
      return { type: 'scatter', data: { datasets: [
        { label: 'X', data: d.map(function (p) { return { x: p.dummy_x_mm, y: p.output_x_mm }; }),
          backgroundColor: t.alpha('accent', 0.85), tipColor: t.color('accent'), pointRadius: 5 },
        { label: 'Y', data: d.map(function (p) { return { x: p.dummy_y_mm, y: p.output_y_mm }; }),
          backgroundColor: t.alpha('fridge', 0.85), tipColor: t.color('fridge'), pointRadius: 5, pointStyle: 'rect' },
        { label: 'Same result', type: 'line', data: [{ x: -lim, y: -lim }, { x: lim, y: lim }], borderColor: t.alpha('fg-muted', 0.6),
          borderDash: [6, 4], borderWidth: 1, pointRadius: 0, tipColor: t.color('fg-muted') }] },
        options: { scales: { x: { type: 'linear', min: -lim, max: lim, title: { display: true, text: 'Dummy Panel shift, mm' } },
                             y: { min: -lim, max: lim, title: { display: true, text: 'Lot Output shift, mm' } } } } };
    }, { expand: true, height: 260, label: 'Dummy Panel shift against Lot Output shift',
         format: function (v) { return 'dummy ' + signed(v.x, 2) + ' → output ' + signed(v.y, 2) + ' mm'; },
         onPick: function (i) { openLot(d[i].lot_id); } });
    return trendPanel({
      title: 'Dummy Panel vs Lot Output', icon: 'split',
      kpi: 'same pass/fail on ' + ui.formatNumber(s.agree_pct, 0) + ' %  ·  mean |ΔX| ' + ui.formatNumber(s.mean_abs_dx_mm, 2) +
           ' mm  ·  |ΔY| ' + ui.formatNumber(s.mean_abs_dy_mm, 2) + ' mm  ·  n = ' + s.pairs,
      sub: 'On the dashed line the dummy panel predicted the lot exactly. Ignores the stage filter.',
      body: [chart.node],
      exportName: 'Dummy vs Output',
      exportRows: function () {
        return [['Lot', 'Side', 'Dummy X', 'Output X', 'Dummy Y', 'Output Y', 'Dummy', 'Output']].concat(d.map(function (p) {
          return [lotName(p.lot_id), p.side, round(p.dummy_x_mm), round(p.output_x_mm), round(p.dummy_y_mm), round(p.output_y_mm),
                  p.dummy_pass ? 'pass' : 'fail', p.output_pass ? 'pass' : 'fail'];
        }));
      }
    });
  }

  /* --- worst lots ------------------------------------------------------ */
  function worstPanel(r, labels) {
    var table = ui.el('div', { class: 'table-wrap' }, ui.el('table', { class: 'grid an-table' }, [
      ui.el('thead', {}, ui.el('tr', {}, ['Lot', 'Build-up', 'Side', 'Worst', 'X', 'Y', 'Skew', 'Result'].map(function (h, i) {
        return ui.el('th', { class: i > 2 && i < 7 ? 'num' : '', text: h }); }))),
      ui.el('tbody', {}, r.worst.map(function (x) {
        return ui.el('tr', {}, [
          ui.el('td', {}, ui.el('a', { class: 'lot-name', href: '#/pet2edge/' + encodeURIComponent(x.lot_id) },
                                [ui.panelGlyph(), ui.el('span', { class: 'mono', text: labels[x.lot_id] })])),
          ui.el('td', { text: codeName('buildups', x.buildup_id) }),
          ui.el('td', { text: x.side === 'back' ? 'Back' : 'Front' }),
          ui.el('td', { class: 'num strong', text: signed(x.worst_dev_mm, 2) }),
          ui.el('td', { class: 'num', text: signed(x.x_mm, 2) }),
          ui.el('td', { class: 'num', text: signed(x.y_mm, 2) }),
          ui.el('td', { class: 'num', text: signed(x.skew_mrad, 2) }),
          ui.el('td', {}, ui.el('span', { class: 'chip ' + (x.pass ? 'ok' : 'expired'), text: x.pass ? 'Pass' : 'Fail' }))
        ]);
      }))
    ]));
    return trendPanel({
      title: 'Worst lots', icon: 'alert', wide: true,
      kpi: r.summary.n - r.summary.passed + ' of ' + r.summary.n + ' sides failed',
      sub: 'Largest single corner deviation from target, worst first. Click a lot to open it.',
      body: [table],
      exportName: 'Edge Offset worst lots',
      exportRows: function () {
        return [ROW_HEAD].concat(r.rows.slice().sort(function (a, b) { return Math.abs(b.worst_dev_mm) - Math.abs(a.worst_dev_mm); }).map(rowCells));
      }
    });
  }

  /* ================================================================== *
   * Helpers
   * ================================================================== */

  /** The 4 corners of one stage/side as {TL:{tb,lr}, ...}. */
  function readValues(lot_id, stage, side) {
    var out = {};
    CORNERS.forEach(function (c) { out[c] = { tb: undefined, lr: undefined }; });
    store.data().pet2edge_values.forEach(function (v) {
      if (v.voided || v.lot_id !== lot_id || v.stage !== stage || v.side !== side) return;
      if (!out[v.corner]) return;
      out[v.corner][v.edge] = isNum(v.value_mm) ? v.value_mm : undefined;
    });
    return out;
  }

  function findValue(lot_id, stage, side, corner, edge) {
    return store.data().pet2edge_values.filter(function (v) {
      return !v.voided && v.lot_id === lot_id && v.stage === stage &&
             v.side === side && v.corner === corner && v.edge === edge;
    })[0] || null;
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function signed(v, d) {
    return (v >= 0 ? '+' : '') + ui.formatNumber(v, d === undefined ? 2 : d);
  }

  function mm(v) { return signed(v, 2) + ' mm'; }


  return { render: render, title: 'Edge Offset', icon: 'pet2edge' };
})();
