/**
 * ABF Tracker v2 - views/pet2edge.js
 *
 * PET2EDGE film-centering check (spec §9).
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

  function render(main, opts) {
    var data = store.data();
    var lots = data.substrate_lots.filter(function (l) { return !l.archived; })
      .sort(function (a, b) { return String(b.created_ts || '').localeCompare(String(a.created_ts || '')); });

    if (!lots.length) {
      main.appendChild(ui.pageHead('PET2EDGE', 'Film-centering check per substrate lot'));
      main.appendChild(ui.el('div', { class: 'card' }, ui.emptyState({
        icon: 'pet2edge', title: 'No substrate lots yet',
        text: 'PET2EDGE values belong to a lot. Create a lot first, then measure its panels here.',
        actionLabel: 'Go to Substrate Lots', onAction: function () { location.hash = '#/lots'; }
      })));
      return;
    }

    var lotId = (opts && opts.subpath) ? decodeURIComponent(opts.subpath) : lots[0].id;
    var lot = store.byId('substrate_lots', lotId) || lots[0];

    var lotSel = ui.el('select', {}, lots.map(function (l) {
      return ui.el('option', { value: l.id, text: l.name, selected: l.id === lot.id });
    }));
    lotSel.addEventListener('change', function () {
      location.hash = '#/pet2edge/' + encodeURIComponent(lotSel.value);
    });

    main.appendChild(ui.pageHead('PET2EDGE', 'Film centering on ' + lot.name,
      ui.el('div', { class: 'head-actions' }, [
        ui.el('label', { class: 'inline-label', text: 'Lot' }), lotSel,
        ui.el('a', { class: 'btn', href: '#/lots/' + encodeURIComponent(lot.id), text: 'Open lot' })
      ])));

    // Stage tabs: the two stages never share data.
    var stageBar = ui.el('div', { class: 'tab-bar' }, STAGES.map(function (s) {
      return ui.el('button', {
        class: 'tab-btn' + (s.key === state.stage ? ' active' : ''), type: 'button',
        onclick: function () { state.stage = s.key; window.ABF.app.route(); }
      }, [ui.icon('pet2edge', 15), s.label]);
    }));
    main.appendChild(stageBar);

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
    main.appendChild(buildTrendCard(data, lot, settings));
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
    var card = ui.el('div', { class: 'card' });
    card.appendChild(ui.el('div', { class: 'card-head' }, [
      ui.icon('pet2edge', 16),
      ui.el('h2', { text: side.label }),
      ui.el('div', { class: 'spacer' }),
      metrics.complete
        ? ui.el('span', { class: 'chip ' + (metrics.pass ? 'ok' : 'expired'),
                          text: metrics.pass ? 'Pass' : 'Fail' })
        : ui.el('span', { class: 'chip neutral', text: 'Incomplete' }),
      (side.key === 'back' && settings.pet_back_mirrored)
        ? ui.el('span', { class: 'chip neutral', text: 'L/R mirrored' }) : null
    ]));

    card.appendChild(buildPanelSvg(values, metrics, settings, tol));

    // Eight inputs, grouped per corner.
    var inputs = ui.el('div', { class: 'p2e-inputs' }, CORNERS.map(function (corner) {
      return ui.el('div', { class: 'p2e-corner' }, [
        ui.el('div', { class: 'fact-label', text: CORNER_LABEL[corner] }),
        edgeField(lot, side, corner, 'tb', values[corner].tb, settings.pet_target_tb_mm, tol),
        edgeField(lot, side, corner, 'lr', values[corner].lr, settings.pet_target_lr_mm, tol)
      ]);
    }));
    card.appendChild(inputs);
    return card;
  }

  /**
   * One measurement input. Saving goes straight through store.setPet2Edge,
   * which asks for a reason when an existing value changes.
   */
  function edgeField(lot, side, corner, edge, value, target, tol) {
    var label = edge === 'tb' ? 'T/B' : 'L/R';
    var input = ui.el('input', {
      type: 'number', step: '0.01', min: '0', class: 'p2e-input',
      value: isNum(value) ? String(value) : '',
      placeholder: 'target ' + target
    });
    if (isNum(value)) {
      input.classList.add(Math.abs(value - target) <= tol ? 'good' : 'bad');
    }

    input.addEventListener('change', function () {
      var raw = input.value.trim();
      var next = raw === '' ? null : parseFloat(raw);
      if (raw !== '' && !isNum(next)) {
        ui.toastError('"' + raw + '" is not a number.');
        return;
      }
      save(lot, side.key, corner, edge, next, input);
    });

    return ui.el('label', { class: 'p2e-field' }, [
      ui.el('span', { class: 'p2e-edge', text: label }),
      input,
      ui.el('span', { class: 'p2e-unit', text: 'mm' })
    ]);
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
   * The panel is drawn at its real proportions; the film outline is the
   * quadrilateral through the four measured corners, so a rotation is visible
   * rather than averaged away.
   */
  function buildPanelSvg(values, metrics, settings, tol) {
    var W = settings.pet_panel_width_mm || 510;
    var H = settings.pet_panel_height_mm || 515;
    var pad = 26;

    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', (-pad) + ' ' + (-pad) + ' ' + (W + pad * 2) + ' ' + (H + pad * 2));
    svg.setAttribute('class', 'p2e-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Panel with the film outline drawn to scale');

    function add(tag, attrs) {
      var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      svg.appendChild(n);
      return n;
    }

    // Panel outline.
    add('rect', { x: 0, y: 0, width: W, height: H, class: 'p2e-panel' });

    if (!metrics.complete) {
      add('text', { x: W / 2, y: H / 2, class: 'p2e-hint', 'text-anchor': 'middle' })
        .textContent = 'Enter all 8 values';
      return svg;
    }

    // The metrics object already applied the Back-side mirror, if any.
    var v = metrics.values;
    var pts = {
      TL: [v.TL.lr, v.TL.tb],
      TR: [W - v.TR.lr, v.TR.tb],
      BR: [W - v.BR.lr, H - v.BR.tb],
      BL: [v.BL.lr, H - v.BL.tb]
    };

    // Target film outline, for comparison.
    var t_tb = settings.pet_target_tb_mm, t_lr = settings.pet_target_lr_mm;
    add('rect', { x: t_lr, y: t_tb, width: W - 2 * t_lr, height: H - 2 * t_tb, class: 'p2e-target' });

    add('polygon', {
      points: [pts.TL, pts.TR, pts.BR, pts.BL].map(function (p) { return p.join(','); }).join(' '),
      class: 'p2e-film' + (metrics.pass ? '' : ' bad')
    });

    // Shift arrow from the panel centre, exaggerated so it is visible.
    var SCALE = 12;
    var cx = W / 2, cy = H / 2;
    var dx = metrics.x_shift_mm * SCALE, dy = metrics.y_shift_mm * SCALE;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      add('line', { x1: cx, y1: cy, x2: cx + dx, y2: cy + dy, class: 'p2e-arrow' });
      add('circle', { cx: cx + dx, cy: cy + dy, r: 7, class: 'p2e-arrow-head' });
    }
    add('circle', { cx: cx, cy: cy, r: 3, class: 'p2e-centre' });

    // Corner values, coloured against their targets.
    CORNERS.forEach(function (c) {
      var p = pts[c];
      var isTop = c[0] === 'T';
      var isLeft = c[1] === 'L';
      var tbOk = Math.abs(v[c].tb - t_tb) <= tol;
      var lrOk = Math.abs(v[c].lr - t_lr) <= tol;
      var tx = p[0] + (isLeft ? 8 : -8);
      var ty = p[1] + (isTop ? 26 : -12);
      var anchor = isLeft ? 'start' : 'end';

      add('text', { x: tx, y: ty, 'text-anchor': anchor, class: 'p2e-val ' + (tbOk ? 'good' : 'bad') })
        .textContent = 'T/B ' + v[c].tb.toFixed(2);
      add('text', { x: tx, y: ty + 20, 'text-anchor': anchor, class: 'p2e-val ' + (lrOk ? 'good' : 'bad') })
        .textContent = 'L/R ' + v[c].lr.toFixed(2);
    });

    return svg;
  }

  /* ================================================================== *
   * Metrics, deltas, trend
   * ================================================================== */

  function buildMetricsCard(sideResults, settings, tol) {
    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('pet2edge', 16), ui.el('h2', { text: 'Metrics' }),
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

  /**
   * Drift trend: X and Y shift per lot over time with the tolerance band.
   * Drawn as inline SVG - vendor/chart.umd.min.js is not in the project yet.
   */
  function buildTrendCard(data, currentLot, settings) {
    var points = data.substrate_lots.slice().sort(function (a, b) {
      return String(a.created_ts || '').localeCompare(String(b.created_ts || ''));
    }).map(function (lot) {
      var lotSettings = effectiveSettings(lot);
      var tol = isNum(lot.pet_tolerance_mm) ? lot.pet_tolerance_mm : lotSettings.pet_default_tol_mm;
      var m = domain.pet2edgeMetrics({
        values: readValues(lot.id, 'output', 'front'), side: 'front',
        settings: lotSettings, tolerance_mm: tol
      });
      return m.complete ? { lot: lot, x: m.x_shift_mm, y: m.y_shift_mm } : null;
    }).filter(Boolean).slice(-12);

    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('pet2edge', 16), ui.el('h2', { text: 'Centering trend' }),
      ui.el('div', { class: 'spacer' }),
      ui.el('span', { class: 'hint', text: 'Lot Output, Front side' })
    ]));

    if (points.length < 2) {
      card.appendChild(ui.emptyState({
        icon: 'pet2edge', title: 'Not enough lots yet',
        text: 'Two or more measured lots are needed before drift can be shown.'
      }));
      return card;
    }

    var tol = settings.pet_default_tol_mm || 2;
    var W = 720, H = 240, padL = 40, padB = 64, padT = 12, padR = 12;
    var max = Math.max(tol * 1.3, Math.max.apply(null, points.map(function (p) {
      return Math.max(Math.abs(p.x), Math.abs(p.y));
    })) * 1.15);
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var stepX = points.length > 1 ? plotW / (points.length - 1) : plotW;

    function px(i) { return padL + i * stepX; }
    function py(v) { return padT + plotH / 2 - (v / max) * (plotH / 2); }

    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('class', 'p2e-trend');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'X and Y shift per lot over time');

    function add(tag, attrs, text) {
      var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (text !== undefined) n.textContent = text;
      svg.appendChild(n);
      return n;
    }

    // Tolerance band and zero line.
    add('rect', { x: padL, y: py(tol), width: plotW, height: py(-tol) - py(tol), class: 'trend-band' });
    add('line', { x1: padL, y1: py(0), x2: W - padR, y2: py(0), class: 'trend-zero' });
    add('text', { x: 4, y: py(tol) + 4, class: 'trend-axis' }, '+' + ui.formatNumber(tol, 1));
    add('text', { x: 4, y: py(0) + 4, class: 'trend-axis' }, '0');
    add('text', { x: 4, y: py(-tol) + 4, class: 'trend-axis' }, '-' + ui.formatNumber(tol, 1));

    ['x', 'y'].forEach(function (key) {
      add('polyline', {
        class: 'trend-line trend-' + key,
        points: points.map(function (p, i) { return px(i) + ',' + py(p[key]); }).join(' ')
      });
      points.forEach(function (p, i) {
        var dot = add('circle', { cx: px(i), cy: py(p[key]), r: 4,
                                  class: 'trend-dot trend-' + key +
                                         (Math.abs(p[key]) > tol ? ' out' : '') });
        var title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = p.lot.name + '  ' + key.toUpperCase() + '-shift ' +
                            signed(p[key], 2) + ' mm';
        dot.appendChild(title);
      });
    });

    // Lot labels, rotated so long names still fit.
    points.forEach(function (p, i) {
      add('text', {
        x: px(i), y: H - padB + 16, class: 'trend-axis' + (p.lot.id === currentLot.id ? ' current' : ''),
        transform: 'rotate(35 ' + px(i) + ' ' + (H - padB + 16) + ')'
      }, shorten(p.lot.name, 14));
    });

    card.appendChild(svg);
    card.appendChild(ui.el('div', { class: 'trend-legend' }, [
      ui.el('span', { class: 'trend-key trend-x', text: 'X-shift (right +)' }),
      ui.el('span', { class: 'trend-key trend-y', text: 'Y-shift (down +)' }),
      ui.el('span', { class: 'hint', text: 'Band = tolerance ±' + ui.formatNumber(tol, 1) + ' mm' })
    ]));
    return card;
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

  /** Lot names share a long prefix, so keep the END, which tells them apart. */
  function shorten(text, max) {
    return text.length > max ? '…' + text.slice(-(max - 1)) : text;
  }

  return { render: render, title: 'PET2EDGE', icon: 'pet2edge' };
})();
