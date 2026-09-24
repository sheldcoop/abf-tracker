/**
 * ABF Tracker v2 - analytics.js
 *
 * Feeds the analytics maths (domain.analytics) from the store and remembers
 * the results. Like summaries.js: no maths of its own, no DOM.
 *
 * Computed once per filter change or data change, never on the 1 s ticker.
 * "now" is fixed when a filter result is computed, so a chart and its
 * export always agree.
 */
window.ABF = window.ABF || {};
window.ABF.analytics = (function () {
  'use strict';

  var store = window.ABF.store;
  var domain = window.ABF.domain;
  var AN = domain.analytics;

  var DAY_MS = 86400000;

  /** Default filter: last 90 days, everything, archived in, legacy out. */
  function defaultFilter() {
    return { days: 90, from: null, to: null, grade_id: '', project_id: '',
             include_archived: true, include_legacy: false };
  }

  /** The filter the domain functions take, with now fixed. */
  function domainFilter(ui, now) {
    var from = ui.days ? now - ui.days * DAY_MS : (ui.from ? Date.parse(ui.from) : null);
    var to = ui.days ? now : (ui.to ? Date.parse(ui.to) + DAY_MS - 1 : now);
    var s = store.settingsObject();
    return {
      now_ts: now, from_ts: from, to_ts: to,
      grade_id: ui.grade_id || null, project_id: ui.project_id || null,
      include_archived: ui.include_archived !== false, include_legacy: !!ui.include_legacy,
      warning_pct: s.status_warning_pct, max_room_h_per_thaw: s.max_room_h_per_thaw, settings: s
    };
  }

  /* --- inputs, built once per data change --------------------------- */

  var inputs = { data: null, seq: -1 };
  var lastKey = null, lastNow = null;

  function groupBy(rows, key) {
    var out = {};
    (rows || []).forEach(function (r) { (out[r[key]] = out[r[key]] || []).push(r); });
    return out;
  }

  function freshInputs() {
    var data = store.data();
    var seq = store.status().changeSeq;
    if (inputs.data === data && inputs.seq === seq) return inputs;
    var rollsByPair = groupBy(data.rolls, 'pair_id');
    var periodsByRoll = groupBy(data.condition_periods, 'roll_id');
    var measByRoll = groupBy(data.length_measurements, 'roll_id');
    var runsByPair = groupBy(data.usage_runs, 'pair_id');
    var bundles = [];
    data.roll_pairs.forEach(function (pair) {
      var profile = store.profileForGrade(pair.grade_id);
      (rollsByPair[pair.id] || []).forEach(function (roll) {
        bundles.push({ roll: roll, pair: pair, profile: profile,
                       periods: periodsByRoll[roll.id] || [], runs: runsByPair[pair.id] || [],
                       measurements: measByRoll[roll.id] || [] });
      });
    });
    inputs = { data: data, seq: seq, bundles: bundles, results: {} };
    lastKey = null;                       // new data: results and their "now" start over
    return inputs;
  }

  /** Stock rows for the forecast: one per active roll, from the live summaries. */
  function stockRows() {
    var rows = [];
    window.ABF.summaries.active().forEach(function (s) {
      if (!s.has_profile) return;
      s.rolls.forEach(function (r) {
        rows.push({ grade_id: s.pair.grade_id, pair_id: s.pair.id, roll_id: r.roll_id,
                    remaining_m: r.remaining_m, blocked: r.status.blocked,
                    time_left_h: r.time_left_h === null ? 0 : r.time_left_h });
      });
    });
    return rows;
  }

  /* --- memoised results ---------------------------------------------- */

  var METRICS = {
    lifeLost: function (i, f) { return AN.lifeLostBySource(i.bundles, f); },
    thawCycles: function (i, f) { return AN.thawCycles(i.bundles, f); },
    lifeAtUse: function (i, f) { return AN.lifeAtUse(i.bundles, f); },
    expiredWaste: function (i, f) { return AN.expiredWaste(i.bundles, f); },
    material: function (i, f) {
      var d = i.data;
      return AN.materialUse({ runs: d.usage_runs, lots: d.substrate_lots, pairs: d.roll_pairs }, f);
    },
    forecast: function (i, f) {
      return AN.stockForecast({ stock: stockRows(), runs: i.data.usage_runs, pairs: i.data.roll_pairs }, f);
    },
    bias: function (i, f) { return AN.calculatorBias(i.data.length_measurements, f); },
    thawToUse: function (i, f) { return AN.thawToUse(i.bundles, f); },
    roomPerThaw: function (i, f) { return AN.roomHoursPerThaw(i.bundles, f); },
    slots: function (i, f) {
      return AN.slotOccupancy({ pairs: i.data.roll_pairs, locations: i.data.locations, audit: i.data.audit_log }, f);
    },
    activity: function (i, f) {
      var d = i.data;
      return AN.activityHeatmap({ periods: d.condition_periods, runs: d.usage_runs }, f);
    }
  };

  /**
   * One metric for a UI filter. The result (and its "now") stays the same
   * until the data or the filter changes.
   */
  function metric(name, uiFilter) {
    var i = freshInputs();
    var key = JSON.stringify(uiFilter);
    if (key !== lastKey) { lastKey = key; lastNow = Date.now(); i.results = {}; }
    // (freshInputs() above resets lastKey when the data changed)
    if (!(name in i.results)) i.results[name] = METRICS[name](i, domainFilter(uiFilter, lastNow));
    return i.results[name];
  }

  function readiness() { return AN.dataReadiness(store.data()); }

  /* --- Edge Offset trend: its own filter, same memo rules ------------- */

  function defaultEdgeFilter() {
    return { days: 0, stage: 'output', side: '', project_id: '', buildup_id: '', lot_id: '', include_archived: true };
  }

  var edgeMemo = { data: null, seq: -1, key: null, result: null };

  /** Edge Offset results for a UI filter; recomputed only when it or the data changes. */
  function edgeOffset(uiFilter) {
    var data = store.data();
    var seq = store.status().changeSeq;
    var key = JSON.stringify(uiFilter);
    if (edgeMemo.data === data && edgeMemo.seq === seq && edgeMemo.key === key) return edgeMemo.result;
    var now = Date.now();
    var result = AN.edgeOffset({ lots: data.substrate_lots, values: data.pet2edge_values, runs: data.usage_runs,
                                 pairs: data.roll_pairs, settings: store.settingsObject() }, {
      from_ts: uiFilter.days ? now - uiFilter.days * DAY_MS : null, to_ts: null,
      stage: uiFilter.stage || 'output', side: uiFilter.side || null,
      project_id: uiFilter.project_id || null, buildup_id: uiFilter.buildup_id || null,
      lot_id: uiFilter.lot_id || null, include_archived: uiFilter.include_archived !== false
    });
    edgeMemo = { data: data, seq: seq, key: key, result: result };
    return result;
  }

  return { defaultFilter: defaultFilter, metric: metric, readiness: readiness, METRICS: Object.keys(METRICS),
           defaultEdgeFilter: defaultEdgeFilter, edgeOffset: edgeOffset };
})();
