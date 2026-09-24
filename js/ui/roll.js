/**
 * ABF Tracker v2 - ui/roll.js
 *
 * The materials, drawn as what they are. ui.panelGlyph: a quartered copper
 * panel for substrate lots. The ABF film roll, drawn as what it is: a roll seen end-on. A plastic
 * core with spokes and the position letter, wound film around it, and the
 * film tail paying out at the bottom. The wound radius is the real
 * remaining length (area-true: a half-used roll has half the film area),
 * the film colour is the roll's status. Freezer rolls frost over, blocked
 * rolls get a lock on the core. Hover spins the roll and pays out film.
 *
 *   ui.filmRoll({position, remaining_m, initial_m, status, condition, size})
 *   ui.lotTag({position, lot, remaining_m, initial_m, status, condition})
 *   ui.pairPlate(summary, {size})   both rolls of a pair as two lot tags
 *
 * Adds to ABF.ui (see ui/core.js for the load order).
 * Rule: user text never reaches innerHTML. Use el()/text() or esc().
 */
(function (ui) {
  'use strict';

  var el = ui.el;
  var displayStatus = ui.displayStatus;
  var NS = 'http://www.w3.org/2000/svg';
  var POS_WORD = { T: 'Top', B: 'Bottom', S: 'Single' };

  var CORE_R = 13;      // plastic core, viewBox units
  var FULL_R = 42;      // a full roll

  function add(parent, tag, attrs) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    parent.appendChild(n);
    return n;
  }

  /** Wound radius for a remaining fraction, area-true. */
  function woundRadius(frac) {
    var f = Math.max(0, Math.min(1, isFinite(frac) ? frac : 0));
    return Math.sqrt(CORE_R * CORE_R + (FULL_R * FULL_R - CORE_R * CORE_R) * f);
  }

  /**
   * The roll glyph. size: 'mini' (rail, 26 px), 'sm' (tags, 40 px),
   * 'card' (roll cards, 112 px). Returns {node, update({remaining_m, status, condition})}.
   */
  function filmRoll(o) {
    o = o || {};
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 120 100');
    svg.setAttribute('role', 'img');

    var mini = o.size === 'mini';                            // lists: fewest nodes, only what shows
    var spin = add(svg, 'g', { class: 'fr-spin' });           // rotates on hover
    var film = add(spin, 'circle', { cx: 50, cy: 50, r: FULL_R, class: 'fr-film' });
    var layers = add(spin, 'g', { class: 'fr-layers' });
    var seam = add(spin, 'line', { x1: 50, y1: 50 - CORE_R, x2: 50, y2: 50 - FULL_R, class: 'fr-seam' });
    add(spin, 'circle', { cx: 50, cy: 50, r: CORE_R, class: 'fr-core' });
    if (!mini) add(spin, 'circle', { cx: 50, cy: 50, r: CORE_R - 4, class: 'fr-core-in' });
    for (var k = 0; !mini && k < 6; k++) {
      var a = k * Math.PI / 3;
      add(spin, 'line', { x1: 50 + Math.cos(a) * 4, y1: 50 + Math.sin(a) * 4,
                          x2: 50 + Math.cos(a) * (CORE_R - 4), y2: 50 + Math.sin(a) * (CORE_R - 4),
                          class: 'fr-spoke' });
    }

    // film tail leaving the roll at the bottom, running right
    var tail = add(svg, 'g', { class: 'fr-tail' });
    var tailPath = add(tail, 'path', { class: 'fr-tail-film' });
    var tailEdge = add(tail, 'path', { class: 'fr-tail-edge' });

    var frost = add(svg, 'g', { class: 'fr-frost' });
    (mini ? [] : [[30, 30, 5], [70, 34, 4], [36, 72, 4], [66, 70, 5]]).forEach(function (c) {
      var d = '';
      for (var j = 0; j < 3; j++) {
        var ang = j * Math.PI / 3, dx = Math.cos(ang) * c[2], dy = Math.sin(ang) * c[2];
        d += 'M' + (c[0] - dx) + ' ' + (c[1] - dy) + 'L' + (c[0] + dx) + ' ' + (c[1] + dy);
      }
      add(frost, 'path', { d: d, class: 'fr-crystal' });
    });

    var hub = mini ? null : add(svg, 'text', { x: 50, y: 50, class: 'fr-pos', 'text-anchor': 'middle',
                                               'dominant-baseline': 'central' });
    if (!mini) {
      var lock = add(svg, 'g', { class: 'fr-lock' });
      add(lock, 'path', { d: 'M46 49 v-3 a4 4 0 0 1 8 0 v3', class: 'fr-lock-shackle' });
      add(lock, 'rect', { x: 44, y: 48, width: 12, height: 9, rx: 2, class: 'fr-lock-body' });
    }

    var state = {};

    function update(n) {
      Object.keys(n || {}).forEach(function (key) { state[key] = n[key]; });
      var initial = state.initial_m > 0 ? state.initial_m : 0;
      var frac = initial ? state.remaining_m / initial : (state.remaining_m > 0 ? 1 : 0);
      var r = woundRadius(frac);
      film.setAttribute('r', r.toFixed(2));
      seam.setAttribute('y2', (50 - r).toFixed(2));

      // a few film layers, evenly between core and outside
      while (layers.firstChild) layers.removeChild(layers.firstChild);
      var count = !mini && r - CORE_R > 6 ? 4 : 0;
      for (var i = 1; i <= count; i++) {
        add(layers, 'circle', { cx: 50, cy: 50, r: (CORE_R + (r - CORE_R) * i / (count + 1)).toFixed(2),
                                class: 'fr-layer' });
      }

      // the tail leaves tangentially from the bottom of the wound film
      var y = 50 + r;
      tailPath.setAttribute('d', 'M50 ' + (y - 5).toFixed(2) + ' H118 V' + y.toFixed(2) + ' H50 Z');
      tailEdge.setAttribute('d', 'M50 ' + y.toFixed(2) + ' H118');
      tail.style.display = frac > 0.001 ? '' : 'none';

      var s = displayStatus(state.status || 'ok');
      if (hub) hub.textContent = state.position || '';
      var keep = svg.classList.contains('offscreen') ? ' offscreen' : '';
      svg.setAttribute('class', 'film-roll ' + s + ' cond-' + (state.condition || 'none') +
        ' size-' + (o.size || 'sm') + (frac <= 0.001 ? ' is-empty' : '') + keep);
      svg.setAttribute('aria-label', (POS_WORD[state.position] || 'Roll') + ' roll, ' +
        (initial ? Math.round(frac * 100) + ' % of its length left' : 'length unknown') +
        (state.condition ? ', ' + ui.CONDITION_LABEL[state.condition] : '') +
        ', ' + ui.STATUS_LABEL[s]);
    }

    update(o);
    return { node: svg, update: update };
  }

  /**
   * A lot tag: the roll glyph next to a label box printed with the supplier
   * lot, like the label on the roll's end cap.
   */
  function lotTag(o) {
    var glyph = filmRoll({ position: o.position, remaining_m: o.remaining_m, initial_m: o.initial_m,
                           status: o.status, condition: o.condition, size: o.size === 'mini' ? 'mini' : 'sm' });
    return el('span', { class: 'lot-tag ' + displayStatus(o.status || 'ok') + (o.size ? ' ' + o.size : '') }, [
      glyph.node,
      el('span', { class: 'lot-tag-box' }, [
        el('span', { class: 'lot-tag-pos', text: POS_WORD[o.position] || o.position || '' }),
        el('span', { class: 'lot-tag-lot', text: o.lot || '-' })
      ])
    ]);
  }

  /**
   * Both rolls of a pair as two lot tags, Top above Bottom, like the pair
   * sits in its bag. `summary` is a summaries.forPair() result.
   */
  function pairPlate(summary, opts) {
    var o = opts || {};
    var records = summary.roll_records || [];
    var byId = {};
    (summary.rolls || []).forEach(function (r) { byId[r.roll_id] = r; });
    var order = { T: 0, S: 1, B: 2 };
    var tags = records.slice().sort(function (a, b) { return (order[a.position] || 0) - (order[b.position] || 0); })
      .map(function (roll) {
        var r = byId[roll.id] || {};
        return lotTag({ position: roll.position, lot: roll.supplier_lot_no,
                        remaining_m: r.remaining_m, initial_m: roll.initial_length_m,
                        status: r.status || 'ok', condition: r.condition, size: o.size });
      });
    return el('span', { class: 'pair-plate' + (o.size ? ' ' + o.size : '') + (summary.split ? ' split' : '') }, tags);
  }

  /**
   * A copper panel, quartered, as a small glyph for substrate lots.
   * status tints the edge (e.g. PET2EDGE pass/fail), or null for plain.
   */
  function panelGlyph(o) {
    o = o || {};
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'panel-glyph' + (o.status ? ' ' + displayStatus(o.status) : '') + (o.size ? ' ' + o.size : ''));
    svg.setAttribute('aria-hidden', 'true');
    [[2, 2], [12.8, 2], [2, 12.8], [12.8, 12.8]].forEach(function (q) {
      add(svg, 'rect', { x: q[0], y: q[1], width: 9.2, height: 9.2, rx: 1.6, class: 'pg-q' });
    });
    add(svg, 'rect', { x: 1, y: 1, width: 22, height: 22, rx: 3, class: 'pg-edge' });
    return svg;
  }

  ui.panelGlyph = panelGlyph;
  ui.filmRoll = filmRoll;
  ui.lotTag = lotTag;
  ui.pairPlate = pairPlate;
})(window.ABF.ui);
