/**
 * ABF Tracker v2 - views/analytics.js
 *
 * Analytics (M11): Floor life, Material, Logistics.
 *
 * The maths is domain.analytics; ABF.analytics feeds and memoises it. This
 * file only arranges results: a data-readiness strip, a sticky filter bar,
 * three tabs of chart panels. Every panel has a KPI line, an export of its
 * table, click-through to the pair or lot, and an empty state that says how
 * much data it needs. Nothing here runs on the 1 s ticker.
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.analytics = (function () {
  'use strict';
  var ui = window.ABF.ui;
  var store = window.ABF.store;
  var A = window.ABF.analytics;
  var X = window.ABF.exporter;

  var TABS = [
    { key: 'floor', label: 'Floor life', icon: 'hourglass' },
    { key: 'material', label: 'Material', icon: 'ruler' },
    { key: 'logistics', label: 'Logistics', icon: 'clock' }
  ];
  var FILTER_KEY = 'abf.analytics.filter';
  var filter = null;

  function loadFilter() {
    try {
      var saved = JSON.parse(localStorage.getItem(FILTER_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        var f = A.defaultFilter();
        Object.keys(f).forEach(function (k) { if (k in saved) f[k] = saved[k]; });
        return f;
      }
    } catch (e) { /* private mode or bad JSON */ }
    return A.defaultFilter();
  }
  function saveFilter() { try { localStorage.setItem(FILTER_KEY, JSON.stringify(filter)); } catch (e) { /* */ } }

  /* --- names ----------------------------------------------------------- */

  function gradeName(id) { var g = store.byId('abf_grades', id); return g ? g.name : (id || '-'); }
  function projectName(id) {
    if (!id || id === 'none') return 'No project';
    var p = store.byId('projects', id); return p ? p.code : id;
  }
  // lot number plus build-up: two lots can share a number, the build-up tells them apart
  function lotName(id) {
    var l = store.byId('substrate_lots', id);
    if (!l) return id;
    var b = l.buildup_id && store.byId('buildups', l.buildup_id);
    return b ? l.name + ' ' + b.code : l.name;
  }
  function pairHref(id) { return '#/pairs/' + encodeURIComponent(id); }
  function r1(v) { return v === null || v === undefined || !isFinite(v) ? '' : Math.round(v * 10) / 10; }
  function r2(v) { return v === null || v === undefined || !isFinite(v) ? '' : Math.round(v * 100) / 100; }
  function ts(v) { return v ? ui.formatTs(v) : ''; }

  /* ================================================================== *
   * Page
   * ================================================================== */

  function render(main, opts) {
    if (!filter) filter = loadFilter();
    var tab = (opts && opts.subpath && TABS.some(function (t) { return t.key === opts.subpath; })) ? opts.subpath : 'floor';

    main.appendChild(ui.pageHead('Analytics', 'Where floor life goes, how material is used, how the logistics run'));
    main.appendChild(readinessStrip());
    var body = ui.el('div', { class: 'an-body' });
    main.appendChild(filterBar(function () { saveFilter(); draw(); }));

    var bar = ui.tabs(TABS.map(function (t) { return { key: t.key, label: t.label, icon: t.icon }; }), function (k) {
      tab = k;
      history.replaceState(null, '', '#/analytics/' + k);     // the address follows, no re-render
      draw();
    });
    bar.setActive(tab);
    main.appendChild(bar.node);
    main.appendChild(body);

    function draw() {
      var build = { floor: floorTab, material: materialTab, logistics: logisticsTab }[tab];
      ui.fadeSwap(body, ui.stagger(ui.el('div', { class: 'an-grid' }, build())));
      ui.linkLabels(body);
    }
    draw();
  }

  /* --- data readiness ------------------------------------------------ */

  function readinessStrip() {
    var r = A.readiness();
    function item(ok, label, value, hint) {
      return ui.el('span', { class: 'ready-item ' + (ok ? 'ok' : 'low'), title: hint || '' }, [
        ui.led(ok ? 'ok' : 'warning'), ui.el('b', { class: 'num', text: value }), label
      ]);
    }
    return ui.el('div', { class: 'ready-strip', role: 'status', 'aria-label': 'What the charts have to work with' }, [
      ui.el('span', { class: 'fact-k', text: 'Data' }),
      item(r.periods_normal + r.periods_legacy > 0, 'condition moves', String(r.periods_normal + r.periods_legacy),
           'Real moves, imported ones included. They feed Floor life.'),
      item(r.runs_normal > 0, 'usage runs logged in v2', String(r.runs_normal),
           r.runs_legacy + ' imported runs carry the lot creation date, not a real time, so time-based charts leave them out.'),
      item(r.measurements >= 3, 'length measurements', String(r.measurements),
           'Calculator bias needs measurements with an expected length.'),
      item(r.lots_with_project > 0, 'lots with a project', r.lots_with_project + '/' + r.lots,
           'Set the project with Edit lot to see per-project charts.'),
      item(r.slot_changes > 0, 'slot changes', String(r.slot_changes), 'Occupancy over time is rebuilt from these.')
    ]);
  }

  /* --- sticky filter bar -------------------------------------------- */

  function filterBar(onChange) {
    var data = store.data();
    var custom = ui.el('span', { class: 'an-custom', hidden: !!filter.days }, [
      ui.el('input', { type: 'date', class: 'input', 'aria-label': 'From', value: filter.from || '',
                       onchange: function (e) { filter.from = e.target.value || null; onChange(); } }),
      ui.el('span', { class: 'hint', text: 'to' }),
      ui.el('input', { type: 'date', class: 'input', 'aria-label': 'To', value: filter.to || '',
                       onchange: function (e) { filter.to = e.target.value || null; onChange(); } })
    ]);
    var range = ui.segmented({ label: 'Date range', value: filter.days ? String(filter.days) : 'custom', options: [
      { value: '30', label: '30 d' }, { value: '90', label: '90 d' }, { value: '365', label: '1 y' },
      { value: '3650', label: 'All' }, { value: 'custom', label: 'Custom' }],
      onChange: function (v) {
        filter.days = v === 'custom' ? 0 : +v;
        custom.hidden = !!filter.days;
        onChange();
      } });
    var grade = ui.el('select', { class: 'input', 'aria-label': 'Grade',
      onchange: function (e) { filter.grade_id = e.target.value; onChange(); } },
      [ui.el('option', { value: '', text: 'All grades' })].concat(data.abf_grades.map(function (g) {
        return ui.el('option', { value: g.id, text: g.name, selected: g.id === filter.grade_id });
      })));
    var project = ui.el('select', { class: 'input', 'aria-label': 'Project',
      onchange: function (e) { filter.project_id = e.target.value; onChange(); } },
      [ui.el('option', { value: '', text: 'All projects' })].concat(data.projects.map(function (p) {
        return ui.el('option', { value: p.id, text: p.code, selected: p.id === filter.project_id });
      })));
    return ui.el('div', { class: 'an-filters', role: 'group', 'aria-label': 'Filters' }, [
      ui.icon('filter', 16), range.node, custom, grade, project,
      ui.toggle({ kind: 'switch', label: 'Include archived', checked: filter.include_archived,
                  onChange: function (v) { filter.include_archived = v; onChange(); } }).node,
      ui.toggle({ kind: 'switch', label: 'Include legacy data', checked: filter.include_legacy,
                  onChange: function (v) { filter.include_legacy = v; onChange(); } }).node,
      ui.el('span', { class: 'an-tz hint', text: 'Europe/Vienna' })
    ]);
  }

  /* --- one metric panel -------------------------------------------- */

  /**
   * o: {title, icon, kpi, sub, body (nodes), empty: {title, text} | null,
   *     exportName, exportRows (fn -> [[header], ...]), wide}
   */
  function panel(o) {
    var p = ui.panel({ title: o.title, icon: o.icon, cls: 'an-panel' + (o.wide ? ' wide' : ''),
      actions: o.exportRows && !o.empty ? [X.rowsButton(o.exportName || o.title, o.exportRows)] : null });
    if (o.kpi) p.body.appendChild(ui.el('div', { class: 'chart-kpi num', text: o.kpi }));
    if (o.sub) p.body.appendChild(ui.el('p', { class: 'an-sub', text: o.sub }));
    if (o.empty) p.body.appendChild(ui.emptyState({ icon: o.icon, title: o.empty.title, text: o.empty.text }));
    else ui.append(p.body, o.body);
    return p.node;
  }

  function needRuns() {
    var r = A.readiness();
    return { title: 'Needs usage runs logged in v2',
      text: r.runs_normal + ' real runs in this range so far. ' + (r.runs_legacy ? r.runs_legacy +
        ' imported runs are left out because their dates are the lot creation date; switch on "Include legacy data" to see them anyway.' : '') };
  }

  function histLabels(h, unit) {
    return h.map(function (b) {
      if (b.to === null) return '≥ ' + b.from + (unit || '');
      if (b.to - b.from === 1) return String(b.from) + (unit || '');
      return b.from + '–' + (b.to - (unit ? 0 : 1)) + (unit || '');
    });
  }

  /* ================================================================== *
   * Tab 1 - Floor life
   * ================================================================== */

  var SOURCES = [['room_pct', 'Room', 'room'], ['fridge_pct', 'Fridge', 'fridge'],
                 ['freezer_pct', 'Freezer', 'freezer'], ['thaw_pct', 'Thaw penalty', 'warning']];

  function floorTab() {
    return [lifeLostPanel(), thawPanel(), lifeAtUsePanel(), wastePanel()];
  }

  function lifeLostPanel() {
    var m = A.metric('lifeLost', filter);
    var s = m.summary;
    if (!m.rows.length) {
      return panel({ title: 'Life lost by source', icon: 'hourglass', wide: true,
        empty: { title: 'No roll in this range', text: 'Widen the date range: a roll counts when it had a condition period in it.' } });
    }
    var grades = m.by_grade.slice().sort(function (a, b) { return b.total_pct - a.total_pct; });
    var bar = ui.chart(function (t) {
      return { type: 'bar', data: { labels: grades.map(function (g) { return gradeName(g.grade_id); }),
        datasets: SOURCES.map(function (src) {
          return { label: src[1], stack: 's', data: grades.map(function (g) { return g[src[0]]; }),
                   backgroundColor: t.alpha(src[2], 0.85), hoverBackgroundColor: t.color(src[2]), tipColor: t.color(src[2]) };
        }) },
        options: { indexAxis: 'y', scales: { x: { stacked: true, beginAtZero: true, title: { display: true, text: '% of floor life, average per roll' } },
                                             y: { stacked: true, grid: { display: false } } } } };
    }, { expand: true, height: Math.max(180, 70 + grades.length * 38), label: 'Average floor life lost per roll, by grade and source',
         format: function (v) { return ui.formatNumber(v, 1) + ' %'; },
         onPick: function (i) { filter.grade_id = grades[i].grade_id; saveFilter(); window.ABF.app.route(); } });
    var donut = ui.chart(function (t) {
      return { type: 'doughnut', data: { labels: SOURCES.map(function (s2) { return s2[1]; }), datasets: [{
        label: 'Share of all life lost', data: SOURCES.map(function (s2) { return m.totals[s2[0]]; }),
        backgroundColor: SOURCES.map(function (s2) { return t.alpha(s2[2], 0.85); }),
        tipColor: SOURCES.map(function (s2) { return t.color(s2[2]); }) }] },
        options: { plugins: { legend: { position: 'bottom' } } } };
    }, { expand: true, height: 240, label: 'Share of all floor life lost, by source',
         format: function (v) { return ui.formatNumber(v / m.totals.total_pct * 100, 1) + ' % of all'; } });

    var top = m.rows.slice().sort(function (a, b) { return b.total_pct - a.total_pct; }).slice(0, 8);
    var table = ui.el('div', { class: 'table-wrap' }, ui.el('table', { class: 'grid an-table' }, [
      ui.el('thead', {}, ui.el('tr', {}, ['Roll', 'Grade', 'Room', 'Fridge', 'Freezer', 'Thaw', 'Used'].map(function (h, i) {
        return ui.el('th', { class: i > 1 ? 'num' : '', text: h }); }))),
      ui.el('tbody', {}, top.map(function (r) {
        return ui.el('tr', {}, [
          ui.el('td', {}, ui.el('a', { href: pairHref(r.pair_id), class: 'mono', text: r.pair_id + ' ' + r.position })),
          ui.el('td', { text: gradeName(r.grade_id) }),
          ui.el('td', { class: 'num', text: ui.formatNumber(r.room_pct, 1) }),
          ui.el('td', { class: 'num', text: ui.formatNumber(r.fridge_pct, 1) }),
          ui.el('td', { class: 'num', text: ui.formatNumber(r.freezer_pct, 1) }),
          ui.el('td', { class: 'num', text: ui.formatNumber(r.thaw_pct, 1) }),
          ui.el('td', { class: 'num strong', text: ui.formatNumber(r.total_pct, 1) + ' %' })
        ]);
      }))
    ]));
    return panel({
      title: 'Life lost by source', icon: 'hourglass', wide: true,
      kpi: s.rolls + ' rolls  ·  ' + ui.formatNumber(s.avg_consumed_pct, 1) + ' % used on average  ·  biggest: ' +
           s.biggest_source + '  ·  thaw penalties ' + ui.formatNumber(s.thaw_share_pct, 1) + ' % of all',
      sub: 'Same terms as the floor-life formula, so the four parts add up to each roll\'s used %. Click a grade to filter by it.',
      body: [ui.el('div', { class: 'an-split' }, [bar.node, donut.node]),
             ui.el('div', { class: 'an-subhead', text: 'Rolls that used the most (all rolls in the export)' }), table],
      exportName: 'Life lost by source',
      exportRows: function () {
        return [['Pair', 'Roll', 'Grade', 'Room %', 'Fridge %', 'Freezer %', 'Thaw %', 'Used %']].concat(m.rows.map(function (r) {
          return [r.pair_id, r.position, gradeName(r.grade_id), r2(r.room_pct), r2(r.fridge_pct), r2(r.freezer_pct), r2(r.thaw_pct), r2(r.total_pct)];
        }));
      }
    });
  }

  function thawPanel() {
    var m = A.metric('thawCycles', filter);
    var s = m.summary;
    if (!s.exits) {
      return panel({ title: 'Thaw cycles per roll', icon: 'snowflake',
        empty: { title: 'No freezer exits in this range', text: 'A cycle is a move out of the freezer. Widen the range to see older ones.' } });
    }
    var labels = histLabels(m.histogram);
    var hist = ui.chart(function (t) {
      return { type: 'bar', data: { labels: labels, datasets: [{ label: 'Rolls', data: m.histogram.map(function (b) { return b.count; }),
        backgroundColor: ui.chartGradient(t, 'freezer', 0.9, 0.4), tipColor: t.color('freezer') }] },
        options: { plugins: { legend: { display: false } }, scales: {
          x: { grid: { display: false }, title: { display: true, text: 'freezer exits in the range' } },
          y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'rolls' } } } } };
    }, { expand: true, height: 220, label: 'Rolls by number of freezer exits', format: function (v) { return v + ' rolls'; } });
    var max = s.max || 1;
    var list = ui.el('ol', { class: 'an-top' }, m.top.map(function (r) {
      return ui.el('li', {}, ui.el('a', { href: pairHref(r.pair_id) }, [
        ui.el('span', { class: 'mono', text: r.pair_id + ' ' + r.position }),
        ui.el('span', { class: 'an-top-bar' }, ui.el('i', { style: { transform: 'scaleX(' + (r.exits / max) + ')' } })),
        ui.el('b', { class: 'num', text: String(r.exits) }),
        ui.el('span', { class: 'hint', text: r.penalties ? r.penalties + (r.penalties === 1 ? ' penalty' : ' penalties') : '' })
      ]));
    }));
    return panel({
      title: 'Thaw cycles per roll', icon: 'snowflake',
      kpi: s.exits + ' exits  ·  ' + ui.formatNumber(s.mean_per_roll, 2) + ' per roll  ·  most: ' + s.max,
      body: [hist.node, ui.el('div', { class: 'an-subhead', text: 'Top 10' }), list],
      exportName: 'Thaw cycles',
      exportRows: function () {
        return [['Pair', 'Roll', 'Grade', 'Freezer exits', 'Thaw penalties']].concat(m.rows.map(function (r) {
          return [r.pair_id, r.position, gradeName(r.grade_id), r.exits, r.penalties];
        }));
      }
    });
  }

  function lifeAtUsePanel() {
    var m = A.metric('lifeAtUse', filter);
    var s = m.summary;
    if (!s.uses) return panel({ title: 'Floor life left at use', icon: 'gauge', empty: needRuns() });
    var labels = histLabels(m.histogram, '').map(function (l, i) { return m.histogram[i].to === null ? '≥ 90 %' : m.histogram[i].from + '–' + m.histogram[i].to + ' %'; });
    var hist = ui.chart(function (t) {
      return { type: 'bar', data: { labels: labels, datasets: [{ label: 'Rolls used', data: m.histogram.map(function (b) { return b.count; }),
        backgroundColor: m.histogram.map(function (b) { return t.alpha(b.from < s.warning_pct ? 'warning' : 'ok', 0.8); }),
        tipColor: m.histogram.map(function (b) { return t.color(b.from < s.warning_pct ? 'warning' : 'ok'); }) }] },
        options: { plugins: { legend: { display: false } }, scales: {
          x: { grid: { display: false }, title: { display: true, text: 'floor life left when the run started' } },
          y: { beginAtZero: true, ticks: { precision: 0 } } } } };
    }, { expand: true, height: 220, label: 'Floor life left at each use', format: function (v) { return v + ' uses'; } });
    return panel({
      title: 'Floor life left at use', icon: 'gauge',
      kpi: s.uses + ' uses  ·  median ' + ui.formatNumber(s.median_pct, 1) + ' %  ·  ' + s.below_warning +
           ' at or under the warning threshold (' + s.warning_pct + ' %)',
      body: [hist.node],
      exportName: 'Life at use',
      exportRows: function () {
        return [['Run time', 'Pair', 'Roll', 'Lot', 'Floor life %', 'Under warning']].concat(m.rows.map(function (r) {
          return [ts(r.run_ts), r.pair_id, r.roll_id, lotName(r.lot_id), r2(r.pct), r.below_warning ? 'yes' : 'no'];
        }));
      }
    });
  }

  function wastePanel() {
    var m = A.metric('expiredWaste', filter);
    var s = m.summary;
    if (!s.rolls) {
      return panel({ title: 'Metres lost to expiry', icon: 'alert',
        empty: { title: 'Nothing expired unused', text: 'No roll ran out of floor life in this range. Metres lost this way are counted here when it happens.' } });
    }
    var bar = ui.chart(function (t) {
      return { type: 'bar', data: { labels: m.by_month.map(function (x) { return x.month; }),
        datasets: [{ label: 'Metres', data: m.by_month.map(function (x) { return x.wasted_m; }),
                     backgroundColor: ui.chartGradient(t, 'expired', 0.9, 0.4), tipColor: t.color('expired') }] },
        options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, title: { display: true, text: 'm' } } } } };
    }, { expand: true, height: 200, label: 'Metres lost to expiry per month', format: function (v) { return ui.formatMetres(v); } });
    return panel({
      title: 'Metres lost to expiry', icon: 'alert',
      kpi: ui.formatMetres(s.wasted_m) + ' lost  ·  ' + s.rolls + ' rolls ran out of life  ·  worst grade: ' +
           gradeName(m.by_grade.slice().sort(function (a, b) { return b.wasted_m - a.wasted_m; })[0].grade_id),
      body: [bar.node, ui.el('div', { class: 'an-chips' }, m.by_grade.map(function (g) {
        return ui.el('span', { class: 'chip neutral', text: gradeName(g.grade_id) + '  ' + ui.formatMetres(g.wasted_m) });
      }))],
      exportName: 'Metres lost to expiry',
      exportRows: function () {
        return [['Pair', 'Roll', 'Grade', 'Expired at', 'Month', 'Metres left then']].concat(m.rows.map(function (r) {
          return [r.pair_id, r.roll_id, gradeName(r.grade_id), ts(r.expired_ts), r.month, r1(r.wasted_m)];
        }));
      }
    });
  }

  /* ================================================================== *
   * Tab 2 - Material
   * ================================================================== */

  function materialTab() {
    var m = A.metric('material', filter);
    return [weeklyPanel(m), efficiencyPanel(m), forecastPanel(), biasPanel()];
  }

  function weeklyPanel(m) {
    if (!m.summary.runs) return panel({ title: 'Metres per week by project', icon: 'chart', wide: true, empty: needRuns() });
    var projects = [];
    m.weeks.forEach(function (w) { Object.keys(w.by_project).forEach(function (p) { if (projects.indexOf(p) === -1) projects.push(p); }); });
    var chart = ui.chart(function (t) {
      return { type: 'bar', data: { labels: m.weeks.map(function (w) { return w.week.slice(5).split('-').reverse().join('.'); }),
        datasets: projects.map(function (p, i) {
          var c = t.series(i);
          return { label: projectName(p), stack: 'm', data: m.weeks.map(function (w) { return w.by_project[p] || 0; }),
                   backgroundColor: ui.chartGradient(t, c, 0.95, 0.45), hoverBackgroundColor: t.color(c), tipColor: t.color(c) };
        }) },
        options: { scales: { x: { stacked: true, grid: { display: false }, title: { display: true, text: 'week starting (Monday)' } },
                             y: { stacked: true, beginAtZero: true, title: { display: true, text: 'roll-metres' } } } } };
    }, { expand: true, height: 250, label: 'Roll-metres used per week by project', format: function (v) { return ui.formatMetres(v); },
         onPick: function () { location.hash = '#/lots'; } });
    var table = ui.el('div', { class: 'table-wrap' }, ui.el('table', { class: 'grid an-table' }, [
      ui.el('thead', {}, ui.el('tr', {}, ['Lot', 'Project', 'Runs', 'Panels', 'Roll-m', 'Panels / m', 'Setup overhead'].map(function (h, i) {
        return ui.el('th', { class: i > 1 ? 'num' : '', text: h }); }))),
      ui.el('tbody', {}, m.by_lot.slice(0, 10).map(function (l) {
        return ui.el('tr', {}, [
          ui.el('td', {}, ui.el('a', { class: 'lot-name', href: '#/lots/' + encodeURIComponent(l.lot_id) },
                                [ui.panelGlyph(), ui.el('span', { class: 'mono', text: lotName(l.lot_id) })])),
          ui.el('td', { text: projectName(l.project_id) }),
          ui.el('td', { class: 'num', text: String(l.runs) }),
          ui.el('td', { class: 'num', text: String(l.panels) }),
          ui.el('td', { class: 'num', text: ui.formatNumber(l.roll_m, 1) }),
          ui.el('td', { class: 'num', text: l.panels_per_m === null ? '-' : ui.formatNumber(l.panels_per_m, 2) }),
          ui.el('td', { class: 'num', text: l.setup_overhead_pct === null ? '-' : ui.formatNumber(l.setup_overhead_pct, 1) + ' %' })
        ]);
      }))
    ]));
    return panel({
      title: 'Metres per week by project', icon: 'chart', wide: true,
      kpi: ui.formatNumber(m.summary.roll_m, 1) + ' roll-m  ·  ' + m.summary.runs + ' runs  ·  ' + m.by_lot.length + ' lots',
      sub: 'Roll-metres: a run on both rolls uses its length on each, so it counts twice.',
      body: [chart.node, ui.el('div', { class: 'an-subhead', text: 'Per lot (top 10; all in the export)' }), table],
      exportName: 'Material per lot',
      exportRows: function () {
        return [['Lot', 'Project', 'Runs', 'Panels', 'Setups', 'Film m', 'Roll-m', 'Panels per m', 'Setup overhead %']].concat(m.by_lot.map(function (l) {
          return [lotName(l.lot_id), projectName(l.project_id), l.runs, l.panels, l.setups, r2(l.length_m), r2(l.roll_m), r2(l.panels_per_m), r1(l.setup_overhead_pct)];
        }));
      }
    });
  }

  function efficiencyPanel(m) {
    if (!m.summary.runs) return panel({ title: 'Panels per metre and setup overhead', icon: 'gauge', empty: needRuns() });
    var weeks = m.weeks.filter(function (w) { return w.length_m > 0; });
    var trend = ui.chart(function (t) {
      return { type: 'line', data: { labels: weeks.map(function (w) { return w.week.slice(5).split('-').reverse().join('.'); }), datasets: [
        { label: 'Setup overhead %', data: weeks.map(function (w) { return w.setup_overhead_pct; }), borderColor: t.color('warning'),
          pointBackgroundColor: t.color('warning'), tipColor: t.color('warning'), yAxisID: 'y' },
        { label: 'Panels per metre', data: weeks.map(function (w) { return w.panels_per_m; }), borderColor: t.color('accent'),
          pointBackgroundColor: t.color('accent'), tipColor: t.color('accent'), yAxisID: 'y2' }] },
        options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true, title: { display: true, text: '%' } },
                             y2: { position: 'right', beginAtZero: true, grid: { display: false }, title: { display: true, text: 'panels / m' } } } } };
    }, { expand: true, height: 230, label: 'Weekly setup overhead and panels per metre' });
    return panel({
      title: 'Panels per metre and setup overhead', icon: 'gauge',
      kpi: ui.formatNumber(m.summary.panels_per_m, 2) + ' panels / m  ·  setup overhead ' + ui.formatNumber(m.summary.setup_overhead_pct, 1) + ' %',
      body: [trend.node, ui.el('div', { class: 'an-chips' }, m.by_project.map(function (p) {
        return ui.el('span', { class: 'chip neutral', text: projectName(p.project_id) + '  ' +
          (p.panels_per_m === null ? '-' : ui.formatNumber(p.panels_per_m, 2)) + ' panels/m' });
      }))],
      exportName: 'Efficiency per project',
      exportRows: function () {
        return [['Project', 'Runs', 'Panels', 'Film m', 'Panels per m', 'Setup overhead %']].concat(m.by_project.map(function (p) {
          return [projectName(p.project_id), p.runs, p.panels, r2(p.length_m), r2(p.panels_per_m), r1(p.setup_overhead_pct)];
        }));
      }
    });
  }

  function forecastPanel() {
    var m = A.metric('forecast', filter);
    if (!m.rows.length) {
      return panel({ title: 'Stock run-out forecast', icon: 'lots', empty: { title: 'No stock', text: 'No active roll with a lifetime profile.' } });
    }
    var rows = m.rows.slice().sort(function (a, b) { return (a.weeks_left === null) - (b.weeks_left === null) || a.weeks_left - b.weeks_left; });
    var table = ui.el('div', { class: 'table-wrap' }, ui.el('table', { class: 'grid an-table' }, [
      ui.el('thead', {}, ui.el('tr', {}, ['Grade', 'Usable m', 'Use / week', 'Weeks left', 'At risk'].map(function (h, i) {
        return ui.el('th', { class: i ? 'num' : '', text: h }); }))),
      ui.el('tbody', {}, rows.map(function (r) {
        return ui.el('tr', {}, [
          ui.el('td', { text: gradeName(r.grade_id) }),
          ui.el('td', { class: 'num', text: ui.formatNumber(r.usable_m, 1) }),
          ui.el('td', { class: 'num', text: r.weekly_m ? ui.formatNumber(r.weekly_m, 1) + ' m' : 'no use' }),
          ui.el('td', { class: 'num strong', text: r.weeks_left === null ? '-' : ui.formatNumber(r.weeks_left, 1) }),
          ui.el('td', { class: 'num' + (r.at_risk_m > 0 ? ' an-risk' : ''), text: r.at_risk_m === null ? '-' : ui.formatMetres(r.at_risk_m) })
        ]);
      }))
    ]));
    return panel({
      title: 'Stock run-out forecast', icon: 'lots',
      kpi: ui.formatMetres(m.summary.usable_m) + ' usable  ·  ' + (m.summary.has_usage
        ? ui.formatMetres(m.summary.at_risk_m) + ' at risk of expiring before use'
        : 'no usage in the last 8 weeks, so no forecast'),
      sub: 'Use = roll-metres per week over the last 8 weeks. At risk: rolls used first-expiring-first at that rate; what is left when a roll\'s life runs out.',
      body: [table],
      exportName: 'Stock forecast',
      exportRows: function () {
        return [['Grade', 'Rolls', 'Usable m', 'Use per week m', 'Weeks left', 'At risk m']].concat(m.rows.map(function (r) {
          return [gradeName(r.grade_id), r.rolls, r1(r.usable_m), r1(r.weekly_m), r1(r.weeks_left), r1(r.at_risk_m)];
        }));
      }
    });
  }

  function biasPanel() {
    var m = A.metric('bias', filter);
    var s = m.summary;
    if (s.n < 3) {
      return panel({ title: 'Calculator vs expected length', icon: 'ruler',
        empty: { title: 'Needs 3 or more measurements', text: s.n + ' measurement' + (s.n === 1 ? '' : 's') +
          ' with an expected length in this range. Each roll-length calculation adds one.' } });
    }
    var chart = ui.chart(function (t) {
      return { type: 'scatter', data: { datasets: [
        { label: 'Measured − expected', data: m.rows.map(function (r) { return { x: Date.parse(r.ts), y: r.delta_m }; }),
          backgroundColor: t.alpha('accent', 0.8), tipColor: t.color('accent'), pointRadius: 4 },
        { label: 'Mean', type: 'line', data: [{ x: Date.parse(m.rows[0].ts), y: s.mean_m }, { x: Date.parse(m.rows[m.rows.length - 1].ts), y: s.mean_m }],
          borderColor: t.alpha('warning', 0.8), borderDash: [6, 4], pointRadius: 0, tipColor: t.color('warning') }] },
        options: { scales: { x: { type: 'linear', ticks: { callback: function (v) { return ui.formatDate(v).slice(0, 5); } } },
                             y: { title: { display: true, text: 'm' } } } } };
    }, { expand: true, height: 230, label: 'Measured minus expected length over time', format: function (v) { return (v.y >= 0 ? '+' : '') + ui.formatNumber(v.y, 2) + ' m'; } });
    return panel({
      title: 'Calculator vs expected length', icon: 'ruler',
      kpi: 'bias ' + (s.mean_m >= 0 ? '+' : '') + ui.formatNumber(s.mean_m, 2) + ' m  ·  σ ' + ui.formatNumber(s.sd_m, 2) + ' m  ·  n = ' + s.n,
      body: [chart.node],
      exportName: 'Calculator bias',
      exportRows: function () {
        return [['Time', 'Roll', 'Measured m', 'Expected m', 'Difference m']].concat(m.rows.map(function (r) {
          return [ts(r.ts), r.roll_id, r2(r.measured_m), r2(r.expected_m), r2(r.delta_m)];
        }));
      }
    });
  }

  /* ================================================================== *
   * Tab 3 - Logistics
   * ================================================================== */

  function logisticsTab() {
    return [thawToUsePanel(), roomPerThawPanel(), slotsPanel(), activityPanel()];
  }

  function thawToUsePanel() {
    var m = A.metric('thawToUse', filter);
    var s = m.summary;
    if (!s.exits_used) return panel({ title: 'Thaw to use', icon: 'clock', empty: needRuns() });
    var hist = ui.chart(function (t) {
      return { type: 'bar', data: { labels: histLabels(m.histogram, ' h'), datasets: [{ label: 'Exits', data: m.histogram.map(function (b) { return b.count; }),
        backgroundColor: ui.chartGradient(t, 'accent', 0.9, 0.4), tipColor: t.color('accent') }] },
        options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, title: { display: true, text: 'hours from freezer exit to first run' } },
                                                                    y: { beginAtZero: true, ticks: { precision: 0 } } } } };
    }, { expand: true, height: 220, label: 'Hours from freezer exit to first use', format: function (v) { return v + ' exits'; } });
    return panel({
      title: 'Thaw to use', icon: 'clock',
      kpi: 'median ' + ui.formatDurationH(s.median_h) + '  ·  ' + s.exits_used + ' exits used  ·  ' + s.exits_not_used_yet + ' not used yet',
      body: [hist.node],
      exportName: 'Thaw to use',
      exportRows: function () {
        return [['Pair', 'Grade', 'Freezer exit', 'First run', 'Hours']].concat(m.rows.map(function (r) {
          return [r.pair_id, gradeName(r.grade_id), ts(r.exit_ts), ts(r.run_ts), r1(r.hours)];
        }));
      }
    });
  }

  function roomPerThawPanel() {
    var m = A.metric('roomPerThaw', filter);
    var s = m.summary;
    if (!s.cycles) {
      return panel({ title: 'Room hours per thaw', icon: 'thermometer',
        empty: { title: 'No thaw cycles in this range', text: 'A cycle runs from a freezer exit to the next freezer entry.' } });
    }
    // both rolls of a pair move together: one line per pair and thaw cycle
    var seen = {};
    var over = m.rows.filter(function (r) { return r.over; }).sort(function (a, b) { return b.room_h - a.room_h; })
      .filter(function (r) { var k = r.pair_id + '|' + r.exit_ts; if (seen[k]) return false; seen[k] = true; return true; });
    var hist = ui.chart(function (t) {
      return { type: 'bar', data: { labels: histLabels(m.histogram, ' h'), datasets: [{ label: 'Cycles', data: m.histogram.map(function (b) { return b.count; }),
        backgroundColor: m.histogram.map(function (b) { return t.alpha(b.from >= s.max_h ? 'danger' : 'room', 0.8); }),
        tipColor: m.histogram.map(function (b) { return t.color(b.from >= s.max_h ? 'danger' : 'room'); }) }] },
        options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, title: { display: true, text: 'hours in the room per thaw cycle' } },
                                                                    y: { beginAtZero: true, ticks: { precision: 0 } } } } };
    }, { expand: true, height: 220, label: 'Room hours per thaw cycle', format: function (v) { return v + ' cycles'; } });
    return panel({
      title: 'Room hours per thaw', icon: 'thermometer',
      kpi: 'median ' + ui.formatNumber(s.median_h, 1) + ' h  ·  ' + s.over + ' of ' + s.cycles + ' cycles over ' + s.max_h + ' h',
      sub: 'The limit is "max room hours per thaw" in Settings > Thresholds.',
      body: [hist.node, over.length ? ui.el('ul', { class: 'an-over' }, over.slice(0, 6).map(function (r) {
        return ui.el('li', {}, ui.el('a', { href: pairHref(r.pair_id) }, [
          ui.led('critical'), ui.el('span', { class: 'mono', text: r.pair_id }),
          ui.el('span', { class: 'hint', text: 'from ' + ts(r.exit_ts) }), ui.el('b', { class: 'num', text: ui.formatNumber(r.room_h, 1) + ' h' })]));
      })) : null],
      exportName: 'Room hours per thaw',
      exportRows: function () {
        return [['Pair', 'Roll', 'Grade', 'Freezer exit', 'Room h', 'Over the limit']].concat(m.rows.map(function (r) {
          return [r.pair_id, r.roll_id, gradeName(r.grade_id), ts(r.exit_ts), r1(r.room_h), r.over ? 'yes' : 'no'];
        }));
      }
    });
  }

  function slotsPanel() {
    var m = A.metric('slots', filter);
    var locs = store.data().locations.filter(function (l) { return l.active !== false; });
    if (!locs.length) return panel({ title: 'Slot occupancy', icon: 'grid', empty: { title: 'No storage location', text: 'Add one in Settings > Locations.' } });
    var body = [];
    var nowLine = m.current.map(function (c) {
      var l = store.byId('locations', c.location_id);
      return (l ? l.name : c.location_id) + ' ' + c.used + '/' + c.total + ' (' + ui.formatNumber(c.pct, 0) + ' %)';
    }).join('  ·  ');
    if (m.summary.slot_changes) {
      body.push(ui.chart(function (t) {
        return { type: 'line', data: { labels: m.daily.map(function (d) { return d.date.slice(5).split('-').reverse().join('.'); }),
          datasets: locs.map(function (l, i) {
            var c = t.series(i);
            return { label: l.name, data: m.daily.map(function (d) { return d[l.id]; }), borderColor: t.color(c),
                     backgroundColor: ui.chartGradient(t, c, 0.25, 0), fill: 'origin', pointRadius: 0, tipColor: t.color(c) };
          }) },
          options: { scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 10 } }, y: { beginAtZero: true, max: 100, title: { display: true, text: '% of slots' } } } } };
      }, { expand: true, height: 200, label: 'Slot occupancy per day', drawIn: false, format: function (v) { return ui.formatNumber(v, 0) + ' %'; } }).node);
    }
    // days occupied per slot, drawn as the storage map it is
    locs.forEach(function (l) {
      var slots = m.slots.filter(function (s) { return s.location_id === l.id; });
      var max = Math.max.apply(null, slots.map(function (s) { return s.days_occupied; }).concat([1]));
      body.push(ui.el('div', { class: 'an-subhead', text: l.name + ': days occupied per slot (of ' + m.days + ')' }));
      var grid = ui.el('div', { class: 'map-grid an-slots', style: { gridTemplateColumns: 'repeat(' + l.cols + ', minmax(0, 1fr))' } },
        slots.map(function (s) {
          var cell = ui.el('span', { class: 'map-slot an-slot' + (s.days_occupied ? '' : ' empty'),
            'aria-label': 'Slot ' + s.slot_no + ': occupied on ' + s.days_occupied + ' days' }, [
            ui.el('span', { class: 'map-no', text: String(s.slot_no) }),
            ui.el('b', { class: 'num', text: String(s.days_occupied) })]);
          if (s.days_occupied) cell.style.setProperty('--heat', (0.15 + 0.85 * s.days_occupied / max).toFixed(3));
          return cell;
        }));
      body.push(grid);
    });
    if (!m.summary.slot_changes) {
      body.push(ui.el('p', { class: 'an-sub', text: 'Occupancy over time is rebuilt from slot changes in the audit log, and none are recorded yet. Assign slots on the pair page and this fills in.' }));
    }
    return panel({
      title: 'Slot occupancy', icon: 'grid',
      kpi: 'now: ' + nowLine,
      body: body,
      exportName: 'Slot occupancy',
      exportRows: function () {
        return [['Location', 'Slot', 'Days occupied']].concat(m.slots.map(function (s) {
          var l = store.byId('locations', s.location_id);
          return [l ? l.name : s.location_id, s.slot_no, s.days_occupied];
        }));
      }
    });
  }

  var activityMode = 'total';

  function activityPanel() {
    var m = A.metric('activity', filter);
    var s = m.summary;
    if (!s.moves && !s.runs) {
      return panel({ title: 'Activity by hour and weekday', icon: 'activity',
        empty: { title: 'No activity logged in v2 in this range', text: 'Moves and usage runs recorded in this app appear here (imported history is left out: its times are not real).' } });
    }
    var host = ui.el('div');
    var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    var HOURS = []; for (var h = 0; h < 24; h++) HOURS.push((h < 10 ? '0' : '') + h);
    function draw() {
      ui.mount(host, ui.heatmap({ rows: DAYS, cols: HOURS, values: m[activityMode], colLabelEvery: 3,
        colour: activityMode === 'runs' ? 'fridge' : 'accent', unit: activityMode === 'moves' ? 'Moves' : activityMode === 'runs' ? 'Runs' : 'Events',
        label: 'Activity by weekday and hour (Vienna time)' }));
    }
    draw();
    var seg = ui.segmented({ label: 'Show', value: activityMode, options: [
      { value: 'total', label: 'All' }, { value: 'moves', label: 'Moves' }, { value: 'runs', label: 'Runs' }],
      onChange: function (v) { activityMode = v; draw(); } });
    return panel({
      title: 'Activity by hour and weekday', icon: 'activity', wide: true,
      kpi: s.moves + ' condition moves  ·  ' + s.runs + ' usage runs  ·  Vienna time',
      body: [seg.node, host],
      exportName: 'Activity',
      exportRows: function () {
        var rows = [['Weekday', 'Hour', 'Moves', 'Runs']];
        DAYS.forEach(function (d, i) { HOURS.forEach(function (hh, j) { rows.push([d, hh, m.moves[i][j], m.runs[i][j]]); }); });
        return rows;
      }
    });
  }

  return { render: render, title: 'Analytics', icon: 'chart' };
})();
