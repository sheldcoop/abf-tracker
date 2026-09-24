/**
 * ABF Tracker v2 - views/dashboard.js
 *
 * Dashboard (spec §10), "Mission Control" layout:
 *   KPI tiles  ·  urgent list + storage map  ·  stock, usage, PET2EDGE charts
 *
 * Pair figures come from ABF.summaries (cached domain.pairSummary); this
 * file only arranges them. The 1 s ticker changes text and bar widths
 * only. When a pair's status changes (the summaries rebuild at most once a
 * minute), the page is redrawn once, in place.
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.dashboard = (function () {
  'use strict';
  var ui = window.ABF.ui;
  var store = window.ABF.store;
  var domain = window.ABF.domain;
  var summaries = window.ABF.summaries;

  var URGENT_MAX = 8;
  var live = null;   // {main, signature, rows: [{summary, timeEl, bar}]}

  function pairHref(pair) { return '#/pairs/' + encodeURIComponent(pair.id); }

  /** One string that changes whenever any active pair changes status. */
  function signature(list) {
    return list.map(function (s) {
      return s.pair.id + ':' + s.status + (s.expired ? 'x' : '') + (s.low_length ? 'l' : '');
    }).join('|');
  }

  function render(main) {
    live = null;
    var data = store.data();

    if (!data.roll_pairs.length) {
      main.appendChild(ui.pageHead('Dashboard', 'Floor life, stock and centering at a glance'));
      main.appendChild(ui.panel({ title: 'Getting started', icon: 'dashboard', body: ui.emptyState({
        icon: 'pairs', title: 'Nothing to show yet',
        text: 'Register a roll pair, and its floor life, stock and alerts appear here.',
        actionLabel: 'Go to Roll Pairs', onAction: function () { location.hash = '#/pairs'; }
      }) }).node);
      return;
    }

    var list = summaries.active();
    live = { main: main, signature: signature(list), rows: [] };

    main.appendChild(ui.pageHead('Dashboard',
      list.length + ' active pair' + (list.length === 1 ? '' : 's') + '  ·  live'));

    var body = ui.el('div', { class: 'dash' }, [
      buildKpis(list),
      ui.el('div', { class: 'dash-row dash-row-main' }, [buildUrgent(list), buildMap(data, list)]),
      ui.el('div', { class: 'dash-row dash-row-charts' }, [
        buildStockChart(list), buildUsageChart(data), buildTrendChart(data)
      ])
    ]);
    main.appendChild(ui.stagger(body));
  }

  /* ================================================================== *
   * KPI tiles
   * ================================================================== */

  function buildKpis(list) {
    var c = summaries.counts();
    var blockedOnly = c.blocked - c.expired;
    var tiles = [
      { label: 'Active pairs', value: c.active, icon: 'pairs', href: '#/pairs',
        sub: c.ok + ' OK' },
      { label: 'Warning', value: c.warning, status: 'warning', icon: 'alert', href: '#/pairs?status=warning',
        sub: 'at or under ' + store.getSetting('status_warning_pct') + ' %' },
      { label: 'Critical', value: c.critical, status: 'critical', icon: 'alert', href: '#/pairs?status=critical',
        sub: 'at or under ' + store.getSetting('status_critical_pct') + ' %' },
      { label: 'Expired', value: c.expired, status: 'expired', icon: 'clock', href: '#/pairs?status=blocked',
        sub: 'floor life used up' },
      { label: 'Blocked', value: blockedOnly, status: 'blocked', icon: 'lock', href: '#/pairs?status=blocked',
        sub: 'too short to use' },
      { label: 'Low length', value: c.low_length, status: 'warning', icon: 'ruler', href: '#/pairs',
        sub: 'under ' + store.getSetting('low_length_warning_m') + ' m' }
    ];
    return ui.el('div', { class: 'dash-kpis' }, tiles.map(function (t) {
      // a zero is calm: the tile greys itself (is-zero), whatever its status
      return ui.kpiTile(t).node;
    }));
  }

  /* ================================================================== *
   * Urgent list - sorted by time left
   * ================================================================== */

  function whyText(s) {
    var why = [];
    if (s.expired) why.push('floor life used up');
    else if (s.status === 'warning' || s.status === 'critical') why.push(ui.formatPct(s.pct) + ' floor life');
    if (s.blocked_by_length) why.push('too short to use');
    if (s.negative) why.push('negative length');
    else if (s.low_length) why.push(ui.formatMetres(s.length_m) + ' left');
    return why.join(' · ');
  }

  function buildUrgent(list) {
    var urgent = list.filter(function (s) { return s.has_profile && (s.status !== 'ok' || s.low_length); })
      .sort(function (a, b) {
        // expired first, then least time left
        if (a.expired !== b.expired) return a.expired ? -1 : 1;
        return a.time_left_h - b.time_left_h;
      });

    var p = ui.panel({
      title: 'Needs attention', icon: 'clock', cls: 'dash-urgent',
      status: urgent.length ? worstOf(urgent) : null, glow: false,
      actions: [ui.el('a', { class: 'btn btn-sm', href: '#/pairs', text: 'All pairs' })]
    });

    if (!urgent.length) {
      p.body.appendChild(ui.emptyState({ icon: 'check', title: 'Everything is fine',
        text: 'No pair is in warning, critical, expired, blocked or low on length.' }));
      return p.node;
    }

    var ol = ui.el('div', { class: 'urgent-list', role: 'list' });
    urgent.slice(0, URGENT_MAX).forEach(function (s) {
      var st = ui.displayStatus(s);
      var timeEl = ui.el('span', { class: 'urgent-time num', text: ui.formatDurationH(s.time_left_h) });
      var bar = ui.lifeBar(s.pct, s, { label: 'Floor life of ' + store.pairLotLabel(s.pair) });
      live.rows.push({ summary: s, timeEl: timeEl, bar: bar });

      ol.appendChild(ui.el('a', { class: 'urgent-row ' + st, href: pairHref(s.pair), role: 'listitem' }, [
        ui.hourglass(s.pct, s, { condition: s.condition, size: 'mini' }).node,
        ui.el('div', { class: 'urgent-who' }, [
          ui.el('div', { class: 'urgent-lot', text: store.pairLotLabel(s.pair) }),
          ui.el('div', { class: 'urgent-sub', text: store.gradeLabel(s.pair) + '  ·  ' + s.pair.id })
        ]),
        ui.el('div', { class: 'urgent-life' }, [bar.node, ui.el('div', { class: 'urgent-why', text: whyText(s) })]),
        ui.el('div', { class: 'urgent-right' }, [
          timeEl,
          s.condition ? ui.el('span', { class: 'urgent-cond ' + s.condition,
            text: 'in ' + (ui.CONDITION_LABEL[s.condition] || '').toLowerCase() }) : null
        ]),
        ui.statusChip(s)
      ]));
    });
    p.body.appendChild(ol);

    if (urgent.length > URGENT_MAX) {
      p.body.appendChild(ui.el('a', { class: 'urgent-more', href: '#/pairs',
        text: 'and ' + (urgent.length - URGENT_MAX) + ' more on Roll Pairs' }));
    }
    return p.node;
  }

  function worstOf(list) {
    if (list.some(function (s) { return s.expired; })) return 'expired';
    var order = domain.STATUS_ORDER;
    var worst = 'ok';
    list.forEach(function (s) { if (order.indexOf(s.status) > order.indexOf(worst)) worst = s.status; });
    return worst;
  }

  /* ================================================================== *
   * Storage map (spec §6)
   * ================================================================== */

  function buildMap(data, list) {
    var p = ui.panel({ title: 'Storage map', icon: 'grid', cls: 'dash-map' });

    if (!store.getSetting('slots_enabled')) {
      p.body.appendChild(ui.emptyState({ icon: 'grid', title: 'Slots are switched off',
        text: 'Turn storage locations back on in Settings to see the map.' }));
      return p.node;
    }
    var locations = data.locations.filter(function (l) { return l.active !== false; });
    if (!locations.length) {
      p.body.appendChild(ui.emptyState({ icon: 'grid', title: 'No storage location yet',
        text: 'Add a location with its slot grid in Settings.' }));
      return p.node;
    }

    var bySlot = {};
    list.forEach(function (s) {
      if (s.pair.location_id && s.pair.slot_no) bySlot[s.pair.location_id + '#' + s.pair.slot_no] = s;
    });

    locations.forEach(function (loc) {
      var total = loc.rows * loc.cols;
      var used = 0;
      var grid = ui.el('div', { class: 'map-grid', role: 'grid', 'aria-label': loc.name,
                                style: { gridTemplateColumns: 'repeat(' + loc.cols + ', minmax(0, 1fr))' } });
      for (var n = 1; n <= total; n++) {
        var s = bySlot[loc.id + '#' + n];
        if (!s) {
          grid.appendChild(ui.el('div', { class: 'map-slot empty', dataset: { slot: String(n) },
            'aria-label': 'Slot ' + n + ', empty' }, ui.el('span', { class: 'map-no', text: String(n) })));
          continue;
        }
        used++;
        var st = ui.displayStatus(s);
        grid.appendChild(ui.el('a', {
          class: 'map-slot ' + st, href: pairHref(s.pair),
          dataset: { slot: String(n), pair: s.pair.id },
          'aria-label': 'Slot ' + n + ', ' + store.pairLotLabel(s.pair) + ', ' + ui.STATUS_LABEL[st]
        }, [
          ui.el('span', { class: 'map-no', text: String(n) }),
          ui.el('span', { class: 'map-pair', text: s.pair.id.replace(/^ABF-/, '') }),
          ui.el('span', { class: 'map-pct num', text: Math.round(s.pct) + '%' })
        ]));
      }

      p.body.appendChild(ui.el('div', { class: 'map-loc' }, [
        ui.el('div', { class: 'map-head' }, [
          ui.el('b', { text: loc.name }),
          ui.conditionBadge(loc.condition),
          ui.el('span', { class: 'map-occ num', text: used + ' / ' + total + ' used' })
        ]),
        grid
      ]));
    });

    ui.bindTips(p.body, '.map-slot', function (t) {
      var s = t.dataset.pair ? summaries.forPair(t.dataset.pair) : null;
      if (!s) return [ui.el('div', { class: 'tip-title', text: 'Slot ' + t.dataset.slot }),
                      ui.el('div', { class: 'tip-row', text: 'Empty' })];
      return [
        ui.el('div', { class: 'tip-title' }, [ui.led(s), store.pairLotLabel(s.pair)]),
        ui.tipRow('Pair', s.pair.id),
        ui.tipRow('Grade', store.gradeLabel(s.pair)),
        ui.tipRow('Time left', ui.formatDurationH(summaries.liveTimeLeftH(s)) +
          (s.condition ? ' in ' + ui.CONDITION_LABEL[s.condition].toLowerCase() : '')),
        ui.tipRow('Floor life', ui.formatPct(summaries.livePct(s))),
        ui.tipRow('Length', ui.formatMetres(s.length_m)),
        ui.el('div', { class: 'tip-hint', text: 'Click to open' })
      ];
    });

    if (!Object.keys(bySlot).length) {
      p.body.appendChild(ui.el('p', { class: 'map-note', text:
        'No pair is assigned to a slot yet. Slots are set on the pair page.' }));
    }
    return p.node;
  }

  /* ================================================================== *
   * Charts
   * ================================================================== */

  var STOCK_STATUSES = ['ok', 'warning', 'critical', 'expired', 'blocked'];

  /** Remaining metres per grade, stacked by the pair's status. */
  function buildStockChart(list) {
    var byGrade = {};
    list.forEach(function (s) {
      var grade = store.byId('abf_grades', s.pair.grade_id);
      var name = grade ? grade.name : 'Unknown';
      var g = byGrade[name] = byGrade[name] || { total: 0, grade_id: s.pair.grade_id };
      var st = ui.displayStatus(s);
      g[st] = (g[st] || 0) + s.length_m;
      g.total += s.length_m;
    });
    var names = Object.keys(byGrade).sort(function (a, b) { return byGrade[b].total - byGrade[a].total; });
    var total = names.reduce(function (t, n) { return t + byGrade[n].total; }, 0);

    var p = chartPanel('Stock by grade', 'lots', ui.formatNumber(total, 1) + ' m in ' + list.length + ' pairs');
    if (!names.length || total <= 0) {
      p.body.appendChild(ui.emptyState({ icon: 'lots', title: 'No stock to show' }));
      return p.node;
    }
    p.body.appendChild(ui.chart(function (t) {
      return {
        type: 'bar',
        data: { labels: names, datasets: STOCK_STATUSES.map(function (st) {
          return {
            label: ui.STATUS_LABEL[st], stack: 'm',
            data: names.map(function (n) { return byGrade[n][st] || 0; }),
            backgroundColor: ui.chartGradient(t, st, 0.9, 0.55, true),
            hoverBackgroundColor: t.color(st), tipColor: t.color(st)
          };
        }).filter(function (d) { return d.data.some(function (v) { return v > 0; }); }) },
        options: { indexAxis: 'y', scales: {
          x: { stacked: true, beginAtZero: true, title: { display: true, text: 'metres remaining' } },
          y: { stacked: true, grid: { display: false } } } }
      };
    }, { height: Math.max(180, 56 + names.length * 34), label: 'Remaining metres by grade and status',
         expand: { title: 'Stock by grade', icon: 'lots' },
         format: function (v) { return ui.formatMetres(v); },
         onPick: function () { location.hash = '#/pairs'; } }).node);
    return p.node;
  }

  /** Monday 00:00 (local, i.e. Vienna on the lab PCs) of the week holding `d`. */
  function startOfWeek(d) {
    var day = (d.getDay() + 6) % 7;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
  }

  /** Metres used per week by project, last 12 weeks (spec §10). */
  function buildUsageChart(data) {
    var weeks = [];
    var monday = startOfWeek(new Date());
    for (var i = 11; i >= 0; i--) {
      var from = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - i * 7);
      weeks.push({ from: from.getTime(), to: from.getTime() + 7 * 86400000, label: ui.formatDate(from).slice(0, 5) });
    }
    var projects = {};
    var total = 0;
    data.usage_runs.forEach(function (run) {
      if (run.voided || !run.run_ts) return;
      var ts = Date.parse(run.run_ts);
      var w = -1;
      for (var k = 0; k < weeks.length; k++) if (ts >= weeks[k].from && ts < weeks[k].to) { w = k; break; }
      if (w === -1) return;
      var lot = store.byId('substrate_lots', run.lot_id);
      var project = lot && lot.project_id ? store.byId('projects', lot.project_id) : null;
      var key = project ? project.code : 'No project';
      projects[key] = projects[key] || weeks.map(function () { return 0; });
      projects[key][w] += run.length_used_m || 0;
      total += run.length_used_m || 0;
    });
    var keys = Object.keys(projects).sort();

    var p = chartPanel('Usage, last 12 weeks', 'chart', ui.formatNumber(total, 1) + ' m used');
    if (!keys.length) {
      p.body.appendChild(ui.emptyState({ icon: 'chart', title: 'No usage in the last 12 weeks',
        text: 'Usage runs are added from a lot or from a pair.' }));
      return p.node;
    }
    p.body.appendChild(ui.chart(function (t) {
      return {
        type: 'bar',
        data: { labels: weeks.map(function (w) { return w.label; }), datasets: keys.map(function (k, i) {
          var c = t.series(i);
          return { label: k, data: projects[k], stack: 'm',
                   backgroundColor: ui.chartGradient(t, c, 0.95, 0.45),
                   hoverBackgroundColor: t.color(c), tipColor: t.color(c) };
        }) },
        options: { scales: { x: { stacked: true, grid: { display: false },
                                  ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 10 } },
                             y: { stacked: true, beginAtZero: true, title: { display: true, text: 'm per week' } } } }
      };
    }, { height: 240, label: 'Metres used per week by project',
         expand: { title: 'Usage, last 12 weeks', icon: 'chart' },
         format: function (v) { return ui.formatMetres(v); },
         onPick: function () { location.hash = '#/lots'; } }).node);
    return p.node;
  }

  /** X / Y shift of the latest measured lots (front, lot output). */
  function buildTrendChart(data) {
    var settings = store.settingsObject();
    var points = data.substrate_lots.slice().sort(function (a, b) {
      return String(a.created_ts || '').localeCompare(String(b.created_ts || ''));
    }).map(function (lot) {
      var tol = isNum(lot.pet_tolerance_mm) ? lot.pet_tolerance_mm : settings.pet_default_tol_mm;
      var values = { TL: {}, TR: {}, BL: {}, BR: {} };
      data.pet2edge_values.forEach(function (v) {
        if (v.voided || v.lot_id !== lot.id || v.stage !== 'output' || v.side !== 'front') return;
        if (values[v.corner]) values[v.corner][v.edge] = v.value_mm;
      });
      var m = domain.pet2edgeMetrics({ values: values, side: 'front', settings: settings, tolerance_mm: tol });
      return m.complete ? { lot: lot, x: m.x_shift_mm, y: m.y_shift_mm, pass: m.pass } : null;
    }).filter(Boolean).slice(-12);

    var fails = points.filter(function (pt) { return !pt.pass; }).length;
    var p = chartPanel('Edge Offset trend', 'pet2edge', points.length
      ? points.length + ' lots  ·  ' + (fails ? fails + ' failed' : 'all passed') : 'no data');
    p.head.appendChild(ui.el('a', { class: 'btn btn-sm', href: '#/pet2edge/trend', text: 'Open trend' }));

    if (points.length < 2) {
      p.body.appendChild(ui.emptyState({ icon: 'pet2edge', title: 'Not enough centering data',
        text: 'The trend needs at least 2 measured lots (front, lot output). ' +
              (points.length ? '1 so far.' : 'None yet.') }));
      return p.node;
    }
    var short = ui.shortLotLabels(data.substrate_lots, function (id) {
      var b = store.byId('buildups', id); return b ? b.code : '';
    });
    p.body.appendChild(ui.chart(function (t) {
      function dots(key, ok) {
        return points.map(function (pt) { return pt.pass ? t.color(ok) : t.color('danger'); });
      }
      return {
        type: 'line',
        data: { labels: points.map(function (pt) { return short[pt.lot.id]; }), datasets: [
          { label: 'X shift', data: points.map(function (pt) { return pt.x; }),
            borderColor: t.color('accent'), backgroundColor: ui.chartGradient(t, 'accent', 0.25, 0),
            fill: 'origin', pointBackgroundColor: dots('x', 'accent'), pointBorderColor: dots('x', 'accent'),
            tipColor: t.color('accent') },
          { label: 'Y shift', data: points.map(function (pt) { return pt.y; }),
            borderColor: t.color('fridge'), pointBackgroundColor: dots('y', 'fridge'),
            pointBorderColor: dots('y', 'fridge'), tipColor: t.color('fridge') }
        ] },
        options: { scales: {
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 10 } },
          y: { title: { display: true, text: 'mm' } } } }
      };
    }, { height: 240, label: 'Edge Offset X and Y shift of the latest lots',
         expand: { title: 'Edge Offset trend (Lot Output, Front)', icon: 'pet2edge' },
         format: function (v) { return signed(v) + ' mm'; },
         onPick: function (i) { location.hash = '#/pet2edge/' + encodeURIComponent(points[i].lot.id); } }).node);
    return p.node;
  }

  /** A chart panel with a KPI summary line under the title. */
  function chartPanel(title, iconName, summary) {
    var p = ui.panel({ title: title, icon: iconName, cls: 'dash-chart' });
    p.head = p.node.querySelector('.panel-head');
    p.body.appendChild(ui.el('div', { class: 'chart-kpi num', text: summary }));
    return p;
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function signed(v) { return (v >= 0 ? '+' : '') + ui.formatNumber(v, 2); }

  /* ================================================================== *
   * 1 s ticker: text and bar widths only
   * ================================================================== */

  function tick() {
    if (!live || !live.main.isConnected) return;
    // a status change (summaries rebuild at most once a minute) redraws once
    var list = summaries.active();
    if (signature(list) !== live.signature) {
      var main = live.main;
      ui.clear(main);
      render(main);
      return;
    }
    var now = Date.now();
    live.rows.forEach(function (r) {
      r.timeEl.textContent = ui.formatDurationH(summaries.liveTimeLeftH(r.summary, now));
      r.bar.update(summaries.livePct(r.summary, now));
    });
  }

  return { render: render, tick: tick, title: 'Dashboard', icon: 'dashboard' };
})();
