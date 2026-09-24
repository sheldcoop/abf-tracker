/**
 * tests/preview.js - dev only.
 *
 * Opens the real app (index.html's scripts) on the real backup fixture,
 * without a folder picker and without writing anything. It stubs the
 * store's folder functions before app.js boots; no production code knows
 * about this page.
 *
 *   tests/preview.html                     dashboard
 *   tests/preview.html#/pairs              any route
 *   tests/preview.html?theme=light         dark | light | hc
 *   tests/preview.html?motion=reduce       final frames, for screenshots
 *   tests/preview.html?demo=1              adds slots and ages some pairs into
 *                                          Warning / Critical / Expired / low length
 *   tests/preview.html?fakechart=1         a stand-in Chart.js that runs every chart
 *                                          config (gradients, tooltip, click) and
 *                                          reports problems in the console
 *   tests/preview.html?click=<css>         clicks that element after load (open a
 *                                          dialog for a screenshot), URL-encoded
 *   tests/preview.html?audit=1             runs tests/a11y-audit.js after load
 *                                          (and after the click, if any)
 *   tests/preview.html?scale=1000          adds N cloned pairs (rolls, periods,
 *                                          runs, measurements) for load testing
 *   tests/preview.html?perf=1              times summaries, each page render and
 *                                          the 1 s tick; prints "PERF ..." lines
 */
(function () {
  'use strict';

  var store = window.ABF.store;
  var importer = window.ABF.importer;
  var q = location.search;

  function buildData() {
    var file = store._pure.seedData();
    var parsed = importer.parse(window.ABF_FIXTURE_BACKUP_CSV);
    var built = importer.buildPlan(parsed, file, importer.gradeMapping(parsed), { user_id: 'usr_prince' });
    store._test_inject(file, 'usr_prince', null);   // in memory; save is a no-op
    store.applyImport(built.plan, built.report);
    if (/[?&]demo=1/.test(q)) demo(store.data());
    var n = +((q.match(/[?&]scale=(\d+)/) || [])[1] || 0);
    if (n) scale(store.data(), n);
    return store.data();
  }

  /**
   * Demo scenario, in memory only: every active pair gets a fridge slot, and
   * the first pairs are moved to the room long enough ago to land on the
   * target floor life. Uses domain maths so the targets are exact.
   */
  function demo(data) {
    var D = window.ABF.domain;
    var now = Date.now();
    var loc = data.locations[0];
    var active = data.roll_pairs.filter(function (pr) { return !pr.archived; });
    var slots = [1, 2, 3, 6, 7, 10, 11, 14, 16];
    var targets = [-5, 6, 18, 9];                 // % left: expired, critical, warning, critical
    active.forEach(function (pair, i) {
      if (loc) { pair.location_id = loc.id; pair.slot_no = slots[i % slots.length]; }
      var t = targets[i];
      if (t === undefined) return;
      var profile = store.profileForGrade(pair.grade_id);
      data.rolls.filter(function (r) { return r.pair_id === pair.id; }).forEach(function (roll) {
        var periods = data.condition_periods.filter(function (pp) { return pp.roll_id === roll.id; });
        var open = D.openPeriod(periods);
        var f0 = D.consumedFraction(periods, profile, now).fraction;
        var roomH = Math.max(0.5, (1 - t / 100 - f0) * profile.room_max_h);
        var start = new Date(now - roomH * 3600000).toISOString();
        if (open) open.end_ts = start;
        data.condition_periods.push({ id: 'demo-' + roll.id, roll_id: roll.id, condition: 'room',
          start_ts: start, end_ts: null, thaw_penalty: 0, note: 'demo', kind: 'normal',
          voided: false, version: 1 });
      });
    });
    // one roll short on length
    var lowRoll = active[4] && data.rolls.filter(function (r) { return r.pair_id === active[4].id; })[0];
    if (lowRoll) lowRoll.initial_length_m = 3.2;
  }

  if (/[?&]fakechart=1/.test(q) && !window.Chart) {
    window.Chart = function FakeChart(canvas, cfg) {
      var area = { left: 0, right: 300, top: 0, bottom: 200 };
      var ctx2d = { createLinearGradient: function () { return { addColorStop: function () {} }; } };
      var chart = { chartArea: area, ctx: ctx2d, canvas: canvas,
        scales: { y: { getPixelForValue: function () { return 100; } } },
        getDatasetMeta: function () { return { data: [{ getProps: function () { return { y: 50 }; } }] }; } };
      cfg.data.datasets.forEach(function (d) {
        ['backgroundColor', 'hoverBackgroundColor', 'borderColor'].forEach(function (k) {
          if (typeof d[k] === 'function') d[k]({ chart: chart });
        });
        if (!Array.isArray(d.data) || !d.data.length) console.error('FakeChart: empty dataset', d.label);
      });
      var dp = { dataset: cfg.data.datasets[0], dataIndex: 0, raw: cfg.data.datasets[0].data[0],
                 formattedValue: '1', label: cfg.data.labels ? cfg.data.labels[0] : '' };
      cfg.options.plugins.tooltip.external({ chart: chart, tooltip: { opacity: 1, caretX: 10, caretY: 10,
        title: ['t'], dataPoints: [dp] } });
      cfg.options.plugins.tooltip.external({ chart: chart, tooltip: { opacity: 0 } });
      window.__fakeCharts = (window.__fakeCharts || 0) + 1;
      this.destroy = function () {};
    };
  }

  var clickSel = (q.match(/[?&]click=([^&#]+)/) || [])[1];
  if (clickSel) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        var n = document.querySelector(decodeURIComponent(clickSel));
        if (n) n.click(); else console.error('preview: nothing matches ' + decodeURIComponent(clickSel));
      }, 600);
    });
  }

  if (/[?&]audit=1/.test(q)) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        var s = document.createElement('script');
        s.src = 'a11y-audit.js';
        document.body.appendChild(s);
      }, 1500);
    });
  }

  /** Clone the active pairs until there are `n` more, with all their rows. */
  function scale(data, n) {
    var base = data.roll_pairs.filter(function (pr) { return !pr.archived; });
    var add = { roll_pairs: [], rolls: [], condition_periods: [], usage_runs: [], length_measurements: [] };
    for (var i = 0; i < n; i++) {
      var src = base[i % base.length];
      var id = 'ABF-S' + ('0000' + i).slice(-5);
      var shift = (i % 97) * 3600000;           // spread the clocks a little
      function ts(v) { return v ? new Date(Date.parse(v) - shift).toISOString() : v; }
      add.roll_pairs.push(Object.assign({}, src, { id: id, slot_no: null, location_id: null }));
      data.rolls.filter(function (r) { return r.pair_id === src.id; }).forEach(function (r) {
        var rid = id + '-' + r.position;
        add.rolls.push(Object.assign({}, r, { id: rid, pair_id: id }));
        data.condition_periods.filter(function (pp) { return pp.roll_id === r.id; }).forEach(function (pp, k) {
          add.condition_periods.push(Object.assign({}, pp, { id: rid + '-p' + k, roll_id: rid,
            start_ts: ts(pp.start_ts), end_ts: ts(pp.end_ts) }));
        });
        data.length_measurements.filter(function (m) { return m.roll_id === r.id; }).forEach(function (m, k) {
          add.length_measurements.push(Object.assign({}, m, { id: rid + '-m' + k, roll_id: rid }));
        });
      });
      data.usage_runs.filter(function (u) { return u.pair_id === src.id; }).forEach(function (u, k) {
        add.usage_runs.push(Object.assign({}, u, { id: id + '-u' + k, pair_id: id, run_ts: ts(u.run_ts) }));
      });
    }
    Object.keys(add).forEach(function (k) { data[k] = data[k].concat(add[k]); });
  }

  if (/[?&]perf=1/.test(q)) {
    // runs inside the load event (no timer), so a plain headless --dump-dom
    // measures in real time; --virtual-time-budget would freeze the clock
    window.addEventListener('load', function () {
      (function () {
        var app = window.ABF.app, S = window.ABF.summaries;
        function time(label, fn, reps) {
          reps = reps || 1;
          var t = performance.now();
          for (var r = 0; r < reps; r++) fn();
          var ms = (performance.now() - t) / reps;
          console.log('PERF ' + label + ' ' + ms.toFixed(1) + ' ms');
          return ms;
        }
        console.log('PERF pairs ' + store.data().roll_pairs.length + ', periods ' + store.data().condition_periods.length);
        time('summaries build', function () { S.invalidate(); S.all(); });
        time('summaries cached read', function () { S.all(); }, 50);
        var first = S.active()[0];
        ['#/dashboard', '#/pairs', first ? '#/pairs/' + first.pair.id : '#/pairs', '#/lots', '#/pet2edge',
         '#/analytics/floor', '#/analytics/material', '#/analytics/logistics', '#/pet2edge/trend'].forEach(function (h) {
          history.replaceState(null, '', h);
          time('render ' + h.replace(/ABF-[\w-]+/, '<id>'), function () { app.route(); });
          time('tick   ' + h.replace(/ABF-[\w-]+/, '<id>'), function () {
            if (app.state.currentView && app.state.currentView.tick) app.state.currentView.tick();
          }, 20);
          console.log('PERF nodes ' + h.replace(/ABF-[\w-]+/, '<id>') + ' ' + document.getElementsByTagName('*').length);
        });
        console.log('PERF DONE');
      })();
    });
  }

  store.isSupported = function () { return true; };
  store.hasSavedHandle = function () { return Promise.resolve(true); };
  store.reconnect = function () { return Promise.resolve(buildData()); };
  store.rememberedUserId = function () { return 'usr_prince'; };
  store.checkForExternalChange = function () { return Promise.resolve(null); };

  var theme = (q.match(/[?&]theme=(\w+)/) || [])[1];
  try {
    if (theme) localStorage.setItem('abf.theme.usr_prince', theme);
    localStorage.setItem('abf.motion.usr_prince', /[?&]motion=reduce/.test(q) ? 'reduce' : 'full');
  } catch (e) { /* private mode */ }
})();
