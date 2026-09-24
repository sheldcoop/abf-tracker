/**
 * ABF Tracker v2 - ui/hourglass.js
 *
 * The hourglass, the life readout next to it, and the legacy countdown.
 * Adds to ABF.ui (see ui/core.js for the load order).
 *
 * Rule: user text never reaches innerHTML. Use el()/text() or esc().
 */
(function (ui) {
  'use strict';

  var CONDITION_LABEL = ui.CONDITION_LABEL;
  var append = ui.append;
  var clear = ui.clear;
  var countdownParts = ui.countdownParts;
  var displayStatus = ui.displayStatus;
  var el = ui.el;
  var formatNumber = ui.formatNumber;
  var groupDigits = ui.groupDigits;
  var pad2 = ui.pad2;
  var reducedMotion = ui.reducedMotion;
  var uid = ui.uid;
  var watchOffscreen = ui.watchOffscreen;

  /**
   * A live countdown: days, hours, minutes, seconds in separate cells so the
   * numbers do not jump as they change width. Call update(hours) each second.
   */
  function countdown(hours) {
    var cells = {};
    function cell(key, label) {
      cells[key] = el('span', { class: 'cd-value tnum', text: '00' });
      return el('span', { class: 'cd-unit' }, [
        cells[key], el('span', { class: 'cd-label', text: label })
      ]);
    }
    var node = el('div', { class: 'countdown', role: 'timer', 'aria-live': 'off' }, [
      cell('days', 'days'), el('span', { class: 'cd-sep', text: ':' }),
      cell('hours', 'hrs'), el('span', { class: 'cd-sep', text: ':' }),
      cell('minutes', 'min'), el('span', { class: 'cd-sep', text: ':' }),
      cell('seconds', 'sec')
    ]);

    function update(nextHours) {
      var p = countdownParts(nextHours);
      cells.days.textContent = String(p.days);
      cells.hours.textContent = pad2(p.hours);
      cells.minutes.textContent = pad2(p.minutes);
      cells.seconds.textContent = pad2(p.seconds);
      node.classList.toggle('spent', p.total_seconds === 0);
      node.setAttribute('aria-label', p.days + ' days ' + p.hours + ' hours ' +
                        p.minutes + ' minutes ' + p.seconds + ' seconds left');
    }
    update(hours);
    return { node: node, update: update };
  }

  /* ------------------------------------------------------------------ *
   * Hourglass
   *
   * Sand in the top bulb = floor life left, bottom bulb = spent. The sand
   * heights come from the real bulb outline, so half the sand looks like
   * half. Colour = status. The stream speed shows the condition: room runs,
   * fridge trickles, freezer stops and frosts over. Expired tints purple,
   * blocked turns grey with a lock.
   * ------------------------------------------------------------------ */

  var HG_GLASS = 'M24 12 C24 42 45 55 47 67 L47 73 C45 85 24 98 24 128 L76 128 C76 98 55 85 53 73 L53 67 C55 55 76 42 76 12 Z';
  var HG_TOP = 'M24 12 C24 42 45 55 47 67 L53 67 C55 55 76 42 76 12 Z';
  var HG_BOT = 'M47 73 C45 85 24 98 24 128 L76 128 C76 98 55 85 53 73 Z';
  var HG_NECK_TOP = 67, HG_NECK_BOT = 73, HG_BASE = 128, HG_H = 55;

  // Half-width of the top bulb at each row y = 12 .. 67, sampled from the
  // bezier. The bottom bulb is its mirror image.
  var HG_PROFILE = (function () {
    var w = [];
    for (var i = 0; i <= HG_H; i++) w.push(0);
    for (var t = 0; t <= 1.0001; t += 0.002) {
      var u = 1 - t;
      var x = u * u * u * 24 + 3 * u * u * t * 24 + 3 * u * t * t * 45 + t * t * t * 47;
      var y = u * u * u * 12 + 3 * u * u * t * 42 + 3 * u * t * t * 55 + t * t * t * 67;
      var row = Math.round(y - 12);
      if (row >= 0 && row <= HG_H) w[row] = Math.max(w[row], 50 - x);
    }
    for (var j = 1; j <= HG_H; j++) if (!w[j]) w[j] = w[j - 1];
    // cumulative area from the narrow end (top bulb fills up from the neck)
    // and from the wide end (bottom bulb piles up from the base)
    var fromNeck = [0], fromWide = [0];
    for (var k = 1; k <= HG_H; k++) {
      fromNeck.push(fromNeck[k - 1] + w[HG_H - k + 1]);
      fromWide.push(fromWide[k - 1] + w[k - 1]);
    }
    return { fromNeck: fromNeck, fromWide: fromWide };
  })();

  function hgHeight(fraction, cum) {
    var target = Math.max(0, Math.min(1, fraction)) * cum[HG_H];
    for (var k = 1; k <= HG_H; k++) {
      if (cum[k] >= target) {
        var prev = cum[k - 1];
        return (k - 1) + (cum[k] > prev ? (target - prev) / (cum[k] - prev) : 0);
      }
    }
    return HG_H;
  }

  function crystalPath(cx, cy, r) {
    var d = '';
    for (var a = 0; a < 3; a++) {
      var ang = a * Math.PI / 3;
      var dx = Math.cos(ang) * r, dy = Math.sin(ang) * r;
      d += 'M' + (cx - dx).toFixed(1) + ' ' + (cy - dy).toFixed(1) + 'L' + (cx + dx).toFixed(1) + ' ' + (cy + dy).toFixed(1);
    }
    return d;
  }

  /**
   * hourglass(pct, status, {condition, size: 'hero'|'card'|'mini'})
   * Returns {node, update(pct), set({pct, status, condition}), flip(), thaw()}.
   * Moving a roll out of the freezer (via set) flips the glass and melts the
   * frost on its own.
   */
  function hourglass(pct, status, opts) {
    var o = opts || {};
    var NS = 'http://www.w3.org/2000/svg';
    var id = uid('hg');
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 140');
    svg.setAttribute('role', 'img');

    function add(tag, attrs, parent) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      (parent || svg).appendChild(n);
      return n;
    }

    var defs = add('defs', {});
    add('path', { d: HG_TOP }, add('clipPath', { id: id + 't' }, defs));
    add('path', { d: HG_BOT }, add('clipPath', { id: id + 'b' }, defs));
    var grad = add('radialGradient', { id: id + 'g' }, defs);
    add('stop', { offset: '0', 'stop-color': 'currentColor', 'stop-opacity': '1' }, grad);
    add('stop', { offset: '1', 'stop-color': 'currentColor', 'stop-opacity': '0' }, grad);

    add('circle', { cx: 50, cy: 70, r: 64, class: 'hg-halo', fill: 'url(#' + id + 'g)' });

    var body = add('g', { class: 'hg-body' });
    add('rect', { x: 17, y: 12, width: 3, height: 116, class: 'hg-post' }, body);
    add('rect', { x: 80, y: 12, width: 3, height: 116, class: 'hg-post' }, body);
    add('path', { d: HG_GLASS, class: 'hg-glass' }, body);
    var sandTop = add('rect', { x: 20, y: HG_NECK_TOP, width: 60, height: 0,
                                class: 'hg-sand hg-sand-top', 'clip-path': 'url(#' + id + 't)' }, body);
    var sandBot = add('path', { d: '', class: 'hg-sand hg-sand-bot', 'clip-path': 'url(#' + id + 'b)' }, body);

    var stream = add('g', { class: 'hg-stream' }, body);
    var thread = add('rect', { x: 49.4, y: HG_NECK_TOP, width: 1.2, height: 0, class: 'hg-thread' }, stream);
    for (var g = 0; g < 4; g++) add('circle', { cx: 50, cy: HG_NECK_TOP - 1, r: 1.3, class: 'hg-grain' }, stream);

    var frost = add('g', { class: 'hg-frost' }, body);
    add('path', { d: HG_GLASS, class: 'hg-frost-veil' }, frost);
    add('path', {
      class: 'hg-crystal',
      d: crystalPath(31, 21, 5) + crystalPath(69, 27, 4) + crystalPath(58, 50, 2.8) +
         crystalPath(33, 116, 5) + crystalPath(66, 112, 4) + crystalPath(40, 96, 3)
    }, frost);

    add('path', { d: 'M29 18 C30 34 37 46 43 56', class: 'hg-shine' }, body);
    add('path', { d: 'M29 122 C30 108 35 98 41 89', class: 'hg-shine' }, body);
    add('path', { d: HG_GLASS, class: 'hg-edge' }, body);
    add('rect', { x: 13, y: 3, width: 74, height: 9, rx: 3, class: 'hg-cap' }, body);
    add('rect', { x: 13, y: 128, width: 74, height: 9, rx: 3, class: 'hg-cap' }, body);

    var lock = add('g', { class: 'hg-lock' }, body);
    add('path', { d: 'M44 67 v-5 a6 6 0 0 1 12 0 v5', class: 'hg-lock-shackle' }, lock);
    add('rect', { x: 40.5, y: 66, width: 19, height: 15, rx: 3, class: 'hg-lock-body' }, lock);

    var state = { pct: null, status: null, condition: null };
    var drawnPct = null;

    function draw(p) {
      var frac = p / 100;
      var hTop = hgHeight(frac, HG_PROFILE.fromNeck);
      sandTop.setAttribute('y', (HG_NECK_TOP - hTop).toFixed(2));
      sandTop.setAttribute('height', hTop.toFixed(2));

      var hBot = hgHeight(1 - frac, HG_PROFILE.fromWide);
      var pile = HG_BASE - hBot;
      var mound = (p > 0 && p < 100) ? Math.min(4, hBot * 0.4) : 0;
      sandBot.setAttribute('d', hBot <= 0.01 ? '' :
        'M20 ' + HG_BASE + ' V' + pile.toFixed(2) + ' H34 Q50 ' + (pile - 2 * mound).toFixed(2) +
        ' 66 ' + pile.toFixed(2) + ' H80 V' + HG_BASE + ' Z');

      var fall = Math.max(0, pile - mound - HG_NECK_TOP);
      thread.setAttribute('height', fall.toFixed(2));
      svg.style.setProperty('--hg-fall', fall.toFixed(1) + 'px');
    }

    function paint() {
      var s = displayStatus(state.status);
      var p = state.pct;
      // keep the transient classes (off-screen pause, flip in progress)
      var keep = ['offscreen', 'flip'].filter(function (k) { return svg.classList.contains(k); });
      svg.setAttribute('class', 'hg ' + s + ' cond-' + (state.condition || 'none') +
        ' size-' + (o.size || 'std') + (p <= 0 ? ' is-empty' : '') + (p >= 100 ? ' is-full' : '') +
        (keep.length ? ' ' + keep.join(' ') : ''));
      // redraw geometry only when the sand has visibly moved
      if (drawnPct === null || Math.abs(drawnPct - p) >= 0.05) { draw(p); drawnPct = p; }
      svg.setAttribute('aria-label', formatNumber(p, 0) + ' % of floor life left' +
        (state.condition ? ', ' + (CONDITION_LABEL[state.condition] || state.condition) : '') +
        (s === 'expired' ? ', expired' : s === 'blocked' ? ', blocked' : ''));
    }

    function set(next) {
      var prevCond = state.condition;
      if (next.pct !== undefined) state.pct = Math.max(0, Math.min(100, isFinite(next.pct) ? next.pct : 0));
      if (next.status !== undefined) state.status = next.status;
      if (next.condition !== undefined) state.condition = next.condition;
      paint();
      if (prevCond === 'freezer' && state.condition && state.condition !== 'freezer') flip();
    }

    function update(nextPct) { set({ pct: nextPct }); }

    function flip() {
      if (reducedMotion()) return;
      svg.classList.remove('flip');
      void svg.getBoundingClientRect();
      svg.classList.add('flip');
      setTimeout(function () { svg.classList.remove('flip'); }, 950);
    }

    /** Thaw penalty: a small burst of sand drops to the bottom. */
    function thaw() {
      if (reducedMotion()) return;
      var burst = add('g', { class: 'hg-burst' }, body);
      var pileTop = HG_BASE - hgHeight(1 - state.pct / 100, HG_PROFILE.fromWide);
      for (var i = 0; i < 9; i++) {
        var c = add('circle', { cx: 50 + (i % 3 - 1) * 1.5, cy: HG_NECK_TOP + 2, r: 1.5 }, burst);
        c.style.setProperty('--bx', ((i % 5) - 2) * 5 + 'px');
        c.style.setProperty('--by', Math.max(4, pileTop - HG_NECK_TOP - 4 - (i % 3) * 2) + 'px');
        c.style.animationDelay = (i * 45) + 'ms';
      }
      setTimeout(function () { if (burst.parentNode) burst.parentNode.removeChild(burst); }, 1200);
    }

    set({ pct: pct, status: status || 'ok', condition: o.condition || null });
    if (o.size !== 'mini') watchOffscreen(svg);
    return { node: svg, update: update, set: set, flip: flip, thaw: thaw };
  }

  /* ------------------------------------------------------------------ *
   * Life readout: "1 254 h :12:05 / left in FRIDGE / 63.2 % / room-eq"
   * update() changes text only - safe to call every second.
   * ------------------------------------------------------------------ */

  function lifeReadout(o) {
    o = o || {};
    var hoursEl = el('span', { class: 'readout-hours' });
    var secEl = el('span', { class: 'readout-sec', 'aria-hidden': 'true' });
    var whereEl = el('div', { class: 'readout-where' });
    var pctNum = el('span');
    var eqEl = el('b');
    var node = el('div', { class: 'readout' + (o.size === 'sm' ? ' sm' : ''), role: 'group' }, [
      el('div', { class: 'readout-main' }, [hoursEl, el('span', { class: 'readout-unit', text: 'h' }), secEl]),
      whereEl,
      el('div', { class: 'readout-stats' }, [
        el('span', { class: 'readout-pct' }, [pctNum, el('small', { text: '%' })]),
        o.roomEqH !== undefined ? el('span', { class: 'readout-eq' }, ['room-equivalent ', eqEl, ' h']) : null
      ])
    ]);
    var last = {};

    function update(n) {
      Object.keys(n || {}).forEach(function (k) { o[k] = n[k]; });
      var s = displayStatus(o.status || 'ok');
      var total = Math.max(0, Math.floor((isFinite(o.hours) ? o.hours : 0) * 3600));
      var h = Math.floor(total / 3600);
      hoursEl.textContent = groupDigits(h);
      secEl.textContent = ':' + pad2(Math.floor((total % 3600) / 60)) + ':' + pad2(total % 60);
      pctNum.textContent = formatNumber(isFinite(o.pct) ? o.pct : 0, 1);
      if (o.roomEqH !== undefined) eqEl.textContent = isFinite(o.roomEqH) ? groupDigits(o.roomEqH) : '-';

      var whereKey = s + '|' + o.condition;
      if (last.where !== whereKey) {
        last.where = whereKey;
        clear(whereEl);
        if (s === 'expired') append(whereEl, ['floor life ', el('b', { class: 'expired', text: 'SPENT' })]);
        else append(whereEl, ['left in ', el('b', { class: o.condition || '',
          text: (CONDITION_LABEL[o.condition] || '-').toUpperCase() })]);
        node.className = 'readout ' + s + (o.size === 'sm' ? ' sm' : '');
      }
      node.setAttribute('aria-label', h + ' hours left in ' + (CONDITION_LABEL[o.condition] || 'unknown') +
        ', ' + formatNumber(o.pct, 1) + ' percent of floor life');
    }
    update();
    return { node: node, update: update };
  }

  ui.countdown = countdown;
  ui.hourglass = hourglass;
  ui.lifeReadout = lifeReadout;
})(window.ABF.ui);
