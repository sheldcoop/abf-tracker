/**
 * ABF Tracker v2 - views/dashboard.js
 *
 * Dashboard (spec §10): KPI cards, the urgent list, the fridge map, stock by
 * grade, usage per week by project, and the PET2EDGE trend.
 *
 * Everything is computed from the stored facts on every render; nothing here
 * is saved. The 1 s ticker refreshes the live figures.
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.dashboard = (function () {
  'use strict';
  var ui = window.ABF.ui;
  var store = window.ABF.store;
  var domain = window.ABF.domain;

  var tickNodes = null;

  function render(main) {
    tickNodes = null;
    var data = store.data();

    if (!data.roll_pairs.length) {
      main.appendChild(ui.pageHead('Dashboard', 'Floor life, stock and centering at a glance'));
      main.appendChild(ui.el('div', { class: 'card' }, ui.emptyState({
        icon: 'dashboard', title: 'Nothing to show yet',
        text: 'Register a roll pair, and its floor life, stock and alerts appear here.',
        actionLabel: 'Go to Roll Pairs', onAction: function () { location.hash = '#/pairs'; }
      })));
      return;
    }

    var rows = summarise(data);

    main.appendChild(ui.pageHead('Dashboard',
      rows.length + ' active pair' + (rows.length === 1 ? '' : 's') + '  ·  live'));

    main.appendChild(buildKpis(rows));
    main.appendChild(ui.el('div', { class: 'dash-cols' }, [
      buildUrgentCard(rows),
      buildFridgeMap(data, rows)
    ]));
    main.appendChild(ui.el('div', { class: 'dash-cols' }, [
      buildStockCard(data, rows),
      buildUsageCard(data)
    ]));
    main.appendChild(buildTrendCard(data));
  }

  /* ================================================================== *
   * One row per active pair, with everything the cards need
   * ================================================================== */

  function summarise(data) {
    var settings = store.settingsObject();
    var now = Date.now();

    return data.roll_pairs.filter(function (p) { return !p.archived; }).map(function (pair) {
      var profile = store.profileForGrade(pair.grade_id);
      var grade = store.byId('abf_grades', pair.grade_id);
      var rolls = store.rollsOfPair(pair.id);

      var worstPct = 100, worstTimeH = Infinity, statuses = [];
      var conditions = [], lengthTotal = 0, lowLength = false, negative = false;

      rolls.forEach(function (roll) {
        var periods = store.periodsOfRoll(roll.id);
        var pct = profile ? domain.floorLifePct(periods, profile, now) : 100;
        var cond = domain.currentCondition(periods);
        var timeH = (profile && cond) ? domain.timeLeftAtConditionH(periods, profile, cond, now) : 0;
        var len = domain.remainingLengthM({
          initial_length_m: roll.initial_length_m,
          measurements: data.length_measurements.filter(function (m) { return m.roll_id === roll.id; }),
          runs: data.usage_runs.filter(function (r) { return r.pair_id === pair.id; }),
          position: roll.position, settings: settings
        });
        var st = domain.statusFor({ floor_life_pct: pct, remaining_length_m: len.remaining_m,
                                    settings: settings });
        if (pct < worstPct) worstPct = pct;
        if (timeH < worstTimeH) worstTimeH = timeH;
        if (cond) conditions.push(cond);
        if (st.low_length) lowLength = true;
        if (len.is_negative) negative = true;
        lengthTotal += len.remaining_m;
        statuses.push(st);
      });

      return {
        pair: pair, grade: grade, profile: profile, rolls: rolls,
        pct: worstPct, timeH: isFinite(worstTimeH) ? worstTimeH : 0,
        status: domain.worstStatus(statuses),
        expired: statuses.some(function (s) { return s.expired; }),
        condition: conditions[0] || null,
        split: conditions.length === 2 && conditions[0] !== conditions[1],
        length_m: lengthTotal, low_length: lowLength, negative: negative
      };
    });
  }

  /* ================================================================== *
   * KPI cards
   * ================================================================== */

  function buildKpis(rows) {
    function count(status) {
      return rows.filter(function (r) { return r.status === status; }).length;
    }
    var kpis = [
      { label: 'Active pairs', value: rows.length, kind: 'neutral', filter: '' },
      { label: 'Warning', value: count('warning'), kind: 'warning', filter: 'warning' },
      { label: 'Critical', value: count('critical'), kind: 'critical', filter: 'critical' },
      { label: 'Expired / Blocked', value: count('blocked'), kind: 'blocked', filter: 'blocked' },
      { label: 'Low length', value: rows.filter(function (r) { return r.low_length; }).length,
        kind: 'warning', filter: '' }
    ];

    return ui.el('div', { class: 'kpi-row' }, kpis.map(function (k) {
      // A count of zero must not look like an alert: four coloured bars reading
      // "0" is the same visual weight as four real problems.
      return ui.el('a', { class: 'kpi kpi-' + (k.value ? k.kind : 'zero'), href: '#/pairs' }, [
        ui.el('div', { class: 'kpi-value num', text: String(k.value) }),
        ui.el('div', { class: 'kpi-label', text: k.label })
      ]);
    }));
  }

  /* ================================================================== *
   * Urgent list - sorted by time left
   * ================================================================== */

  function buildUrgentCard(rows) {
    var urgent = rows.filter(function (r) { return r.status !== 'ok' || r.low_length; })
      .sort(function (a, b) { return a.timeH - b.timeH; }).slice(0, 8);

    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('clock', 16), ui.el('h2', { text: 'Needs attention' }),
      ui.el('div', { class: 'spacer' }),
      ui.el('a', { class: 'btn', href: '#/pairs', text: 'All pairs' })
    ]));

    if (!urgent.length) {
      card.appendChild(ui.emptyState({
        icon: 'check', title: 'Everything is fine',
        text: 'No pair is in warning, critical, blocked or low on length.'
      }));
      return card;
    }

    var liveCells = [];
    card.appendChild(ui.el('table', { class: 'grid' }, [
      ui.el('thead', {}, ui.el('tr', {}, [
        ui.el('th', { text: 'Pair' }), ui.el('th', { text: 'Status' }),
        ui.el('th', { text: 'Time left' }), ui.el('th', { text: 'Why' })
      ])),
      ui.el('tbody', {}, urgent.map(function (r) {
        var timeCell = ui.el('td', { class: 'num', text: ui.formatDurationH(r.timeH) });
        liveCells.push({ el: timeCell, row: r });

        var why = [];
        if (r.expired) why.push('floor life used up');
        else if (r.status !== 'ok') why.push(ui.formatPct(r.pct) + ' floor life');
        if (r.negative) why.push('negative length');
        else if (r.low_length) why.push(ui.formatMetres(r.length_m) + ' left');

        return ui.el('tr', { class: 'row-link',
          onclick: function () { location.hash = '#/pairs/' + encodeURIComponent(r.pair.id); } }, [
          ui.el('td', {}, [
            ui.el('div', { class: 'strong', text: store.pairLotLabel(r.pair) }),
            ui.el('div', { class: 'hint', text: store.gradeLabel(r.pair) + '  \u00b7  ' + r.pair.id })
          ]),
          ui.el('td', {}, ui.statusChip({ status: r.status, expired: r.expired })),
          timeCell,
          ui.el('td', { text: why.join(', ') })
        ]);
      }))
    ]));

    tickNodes = { cells: liveCells };
    return card;
  }

  /* ================================================================== *
   * Fridge map (spec §6)
   * ================================================================== */

  function buildFridgeMap(data, rows) {
    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('dashboard', 16), ui.el('h2', { text: 'Storage map' })
    ]));

    if (!store.getSetting('slots_enabled')) {
      card.appendChild(ui.emptyState({ icon: 'dashboard', title: 'Slots are switched off',
        text: 'Turn storage locations back on in Settings to see the map.' }));
      return card;
    }

    var locations = data.locations.filter(function (l) { return l.active !== false; });
    if (!locations.length) {
      card.appendChild(ui.emptyState({ icon: 'dashboard', title: 'No storage location yet',
        text: 'Add a location with its slot grid in Settings.' }));
      return card;
    }

    locations.forEach(function (loc) {
      card.appendChild(ui.el('div', { class: 'map-title' }, [
        ui.el('strong', { text: loc.name }),
        ui.el('span', { class: 'hint', text: ' ' + ui.CONDITION_LABEL[loc.condition] +
                                              '  ·  ' + loc.rows + ' x ' + loc.cols })
      ]));

      var grid = ui.el('div', { class: 'slot-grid',
        style: { gridTemplateColumns: 'repeat(' + loc.cols + ', 1fr)' } });

      for (var n = 1; n <= loc.rows * loc.cols; n++) {
        (function (slotNo) {
          var row = rows.filter(function (r) {
            return r.pair.location_id === loc.id && r.pair.slot_no === slotNo;
          })[0];

          if (!row) {
            grid.appendChild(ui.el('div', { class: 'slot slot-free', title: 'Slot ' + slotNo },
                                   ui.el('span', { class: 'slot-no', text: String(slotNo) })));
            return;
          }
          grid.appendChild(ui.el('button', {
            class: 'slot slot-' + row.status, type: 'button',
            title: row.pair.id + '  ·  ' + store.gradeLabel(row.pair) + '  ·  ' +
                   ui.formatDurationH(row.timeH) + ' left',
            onclick: function () { location.hash = '#/pairs/' + encodeURIComponent(row.pair.id); }
          }, [
            ui.el('span', { class: 'slot-no', text: String(slotNo) }),
            ui.el('span', { class: 'slot-pair', text: row.pair.id.replace(/^ABF-/, '') })
          ]));
        })(n);
      }
      card.appendChild(grid);
    });

    var placed = rows.filter(function (r) { return r.pair.slot_no; }).length;
    if (!placed) {
      card.appendChild(ui.el('div', { class: 'hint map-note', text:
        'No pair is assigned to a slot yet. Slots are set on the pair page.' }));
    }
    return card;
  }

  /* ================================================================== *
   * Stock by grade, usage per week
   * ================================================================== */

  function buildStockCard(data, rows) {
    var byGrade = {};
    rows.forEach(function (r) {
      var name = r.grade ? r.grade.name : 'Unknown';
      byGrade[name] = (byGrade[name] || 0) + r.length_m;
    });
    var items = Object.keys(byGrade).sort(function (a, b) { return byGrade[b] - byGrade[a]; })
      .map(function (k) { return { label: k, value: byGrade[k] }; });

    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('lots', 16), ui.el('h2', { text: 'Stock by ABF grade' }),
      ui.el('div', { class: 'spacer' }),
      ui.el('span', { class: 'hint', text: 'metres remaining' })
    ]));

    if (!items.length) {
      card.appendChild(ui.emptyState({ icon: 'lots', title: 'No stock to show' }));
      return card;
    }
    card.appendChild(barList(items, function (v) { return ui.formatMetres(v); }));
    return card;
  }

  /** Metres consumed per ISO week by project, last 12 weeks (spec §10). */
  function buildUsageCard(data) {
    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('lots', 16), ui.el('h2', { text: 'Usage, last 12 weeks' }),
      ui.el('div', { class: 'spacer' }),
      ui.el('span', { class: 'hint', text: 'metres per week' })
    ]));

    var runs = data.usage_runs.filter(function (r) { return !r.voided && r.run_ts; });
    if (!runs.length) {
      card.appendChild(ui.emptyState({ icon: 'lots', title: 'No usage recorded yet',
        text: 'Usage runs are added from a lot or from a pair.' }));
      return card;
    }

    var weeks = [];
    var cursor = startOfWeek(new Date());
    for (var i = 11; i >= 0; i--) {
      var from = new Date(cursor.getTime() - i * 7 * 86400000);
      weeks.push({ from: from, to: new Date(from.getTime() + 7 * 86400000), total: 0, byProject: {} });
    }

    runs.forEach(function (run) {
      var ts = Date.parse(run.run_ts);
      var week = weeks.filter(function (w) { return ts >= w.from.getTime() && ts < w.to.getTime(); })[0];
      if (!week) return;
      var lot = store.byId('substrate_lots', run.lot_id);
      var project = lot && lot.project_id ? store.byId('projects', lot.project_id) : null;
      var key = project ? project.code : 'No project';
      week.total += run.length_used_m || 0;
      week.byProject[key] = (week.byProject[key] || 0) + (run.length_used_m || 0);
    });

    var max = Math.max.apply(null, weeks.map(function (w) { return w.total; }));
    if (max <= 0) {
      card.appendChild(ui.emptyState({ icon: 'lots', title: 'No usage in the last 12 weeks' }));
      return card;
    }

    card.appendChild(ui.el('div', { class: 'week-chart' }, weeks.map(function (w) {
      var detail = Object.keys(w.byProject).map(function (k) {
        return k + ': ' + ui.formatMetres(w.byProject[k]);
      }).join('\n');
      return ui.el('div', { class: 'week-col', title: ui.formatDate(w.from) +
                            (detail ? '\n' + detail : '\nno usage') }, [
        ui.el('div', { class: 'week-bar-wrap' },
          ui.el('div', { class: 'week-bar' + (w.total ? '' : ' empty'),
                         style: { height: Math.max(2, (w.total / max) * 100) + '%' } })),
        ui.el('div', { class: 'week-label', text: ui.formatDate(w.from).slice(0, 5) })
      ]);
    })));
    return card;
  }

  /* ================================================================== *
   * PET2EDGE trend (latest lots)
   * ================================================================== */

  function buildTrendCard(data) {
    var settings = store.settingsObject();
    var points = data.substrate_lots.slice().sort(function (a, b) {
      return String(a.created_ts || '').localeCompare(String(b.created_ts || ''));
    }).map(function (lot) {
      var tol = isNum(lot.pet_tolerance_mm) ? lot.pet_tolerance_mm : settings.pet_default_tol_mm;
      var values = {};
      ['TL', 'TR', 'BL', 'BR'].forEach(function (c) { values[c] = {}; });
      data.pet2edge_values.forEach(function (v) {
        if (v.voided || v.lot_id !== lot.id || v.stage !== 'output' || v.side !== 'front') return;
        if (values[v.corner]) values[v.corner][v.edge] = v.value_mm;
      });
      var m = domain.pet2edgeMetrics({ values: values, side: 'front',
                                       settings: settings, tolerance_mm: tol });
      return m.complete ? { lot: lot, x: m.x_shift_mm, y: m.y_shift_mm, pass: m.pass } : null;
    }).filter(Boolean).slice(-8);

    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('pet2edge', 16), ui.el('h2', { text: 'PET2EDGE centering, latest lots' }),
      ui.el('div', { class: 'spacer' }),
      ui.el('a', { class: 'btn', href: '#/pet2edge', text: 'Open PET2EDGE' })
    ]));

    if (!points.length) {
      card.appendChild(ui.emptyState({ icon: 'pet2edge', title: 'No centering data yet',
        text: 'Measured lots appear here so laminator drift is visible early.' }));
      return card;
    }

    card.appendChild(ui.el('table', { class: 'grid' }, [
      ui.el('thead', {}, ui.el('tr', {}, [
        ui.el('th', { text: 'Lot' }), ui.el('th', { text: 'X-shift' }),
        ui.el('th', { text: 'Y-shift' }), ui.el('th', { text: 'Result' })
      ])),
      ui.el('tbody', {}, points.slice().reverse().map(function (p) {
        return ui.el('tr', { class: 'row-link',
          onclick: function () { location.hash = '#/pet2edge/' + encodeURIComponent(p.lot.id); } }, [
          ui.el('td', { text: p.lot.name }),
          ui.el('td', { class: 'num', text: signed(p.x) + ' mm' }),
          ui.el('td', { class: 'num', text: signed(p.y) + ' mm' }),
          ui.el('td', {}, ui.el('span', { class: 'chip ' + (p.pass ? 'ok' : 'expired'),
                                          text: p.pass ? 'Pass' : 'Fail' }))
        ]);
      }))
    ]));
    return card;
  }

  /* ================================================================== *
   * Helpers
   * ================================================================== */

  /** Horizontal bars, widest value full width. */
  function barList(items, format) {
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }));
    return ui.el('div', { class: 'bar-list' }, items.map(function (item) {
      return ui.el('div', { class: 'bar-row' }, [
        ui.el('div', { class: 'bar-label', text: item.label }),
        ui.el('div', { class: 'bar-track' },
          ui.el('div', { class: 'bar-fill',
                         style: { width: (max > 0 ? (item.value / max) * 100 : 0) + '%' } })),
        ui.el('div', { class: 'bar-value num', text: format(item.value) })
      ]);
    }));
  }

  /** Monday of the week containing `d`. */
  function startOfWeek(d) {
    var day = (d.getDay() + 6) % 7; // Monday = 0
    var start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
    return start;
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function signed(v) { return (v >= 0 ? '+' : '') + ui.formatNumber(v, 2); }

  /** 1 s ticker: only the live time-left cells change. */
  function tick() {
    if (!tickNodes) return;
    var now = Date.now();
    tickNodes.cells.forEach(function (c) {
      var r = c.row;
      if (!r.profile || !r.condition) return;
      var worst = Infinity;
      r.rolls.forEach(function (roll) {
        var periods = store.periodsOfRoll(roll.id);
        var cond = domain.currentCondition(periods);
        if (!cond) return;
        var h = domain.timeLeftAtConditionH(periods, r.profile, cond, now);
        if (h < worst) worst = h;
      });
      if (isFinite(worst)) c.el.textContent = ui.formatDurationH(worst);
    });
  }

  return { render: render, tick: tick, title: 'Dashboard', icon: 'dashboard' };
})();
