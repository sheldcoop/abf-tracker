/**
 * ABF Tracker v2 - summaries.js
 *
 * One cached summary per roll pair, shared by every screen, the alert
 * banner and the nav badges. The maths is domain.pairSummary(); this file
 * only feeds it from the store and remembers the result.
 *
 * The cache is rebuilt when the data changes (store.status().changeSeq or
 * a new data object after a load) and at most once a minute otherwise, so
 * status changes caused by time passing show within a minute.
 *
 * Between rebuilds the 1 s ticker must not recompute anything: use
 * liveTimeLeftH() / livePct(), which move the cached figures forward by the
 * real time elapsed. That is exact while the condition does not change,
 * because time left at a condition falls by one real hour per hour.
 *
 * Reads only. No DOM.
 */
window.ABF = window.ABF || {};
window.ABF.summaries = (function () {
  'use strict';

  var store = window.ABF.store;
  var domain = window.ABF.domain;

  var MAX_AGE_MS = 60000;
  var MS_PER_H = 3600000;

  var cache = { data: null, seq: -1, at: 0, list: [], byId: {} };

  function groupBy(rows, key) {
    var out = {};
    (rows || []).forEach(function (r) { (out[r[key]] = out[r[key]] || []).push(r); });
    return out;
  }

  /** Build every summary in one pass: O(rows), not O(pairs × rows). */
  function build(data, now) {
    var settings = store.settingsObject();
    var rollsByPair = groupBy(data.rolls, 'pair_id');
    var periodsByRoll = groupBy(data.condition_periods, 'roll_id');
    var measByRoll = groupBy(data.length_measurements, 'roll_id');
    var runsByPair = groupBy(data.usage_runs, 'pair_id');

    var list = data.roll_pairs.map(function (pair) {
      var profile = store.profileForGrade(pair.grade_id);
      var rolls = rollsByPair[pair.id] || [];
      var s = domain.pairSummary({
        rolls: rolls.map(function (roll) {
          return { roll: roll, periods: periodsByRoll[roll.id] || [],
                   measurements: measByRoll[roll.id] || [], runs: runsByPair[pair.id] || [] };
        }),
        profile: profile, settings: settings, now_ts: now
      });
      s.pair = pair;
      s.profile = profile;
      s.roll_records = rolls;
      s.computed_at = now;
      return s;
    });

    var byId = {};
    list.forEach(function (s) { byId[s.pair.id] = s; });
    return { list: list, byId: byId };
  }

  function fresh() {
    var data = store.data();
    if (!data) return cache;
    var seq = store.status().changeSeq;
    var now = Date.now();
    if (cache.data !== data || cache.seq !== seq || now - cache.at > MAX_AGE_MS) {
      var built = build(data, now);
      cache = { data: data, seq: seq, at: now, list: built.list, byId: built.byId };
    }
    return cache;
  }

  /** Every pair's summary (archived included), in data order. */
  function all() { return fresh().list; }

  /** Active pairs only. */
  function active() { return all().filter(function (s) { return !s.pair.archived; }); }

  /** One pair's summary, or null. */
  function forPair(pairId) { return fresh().byId[pairId] || null; }

  /** Force a rebuild on next read (e.g. after a settings change the store did not count). */
  function invalidate() { cache.at = 0; }

  function elapsedH(summary, now) {
    return Math.max(0, ((now || Date.now()) - summary.computed_at) / MS_PER_H);
  }

  /** Time left at the current condition, moved forward to `now`. */
  function liveTimeLeftH(summary, now) {
    return Math.max(0, summary.time_left_h - elapsedH(summary, now));
  }

  /** Floor-life % of the worst roll, moved forward to `now`. */
  function livePct(summary, now) {
    var p = summary.profile;
    var roll = summary.rolls.filter(function (r) { return r.roll_id === summary.worst_roll_id; })[0];
    if (!p || !roll || !roll.condition) return summary.pct;
    var max = p[roll.condition + '_max_h'];
    if (!(max > 0)) return summary.pct;
    return Math.max(0, summary.pct - elapsedH(summary, now) / max * 100);
  }

  /**
   * One roll's figures moved forward to `now`: {time_left_h, pct, room_eq_h}.
   * Floor life drops by elapsed / max_h of the roll's condition; room-equivalent
   * hours drop by elapsed × room_max_h / condition max_h.
   */
  function liveRoll(summary, rollId, now) {
    var r = summary.rolls.filter(function (x) { return x.roll_id === rollId; })[0];
    if (!r) return null;
    var p = summary.profile;
    var dt = elapsedH(summary, now);
    var max = p && r.condition ? p[r.condition + '_max_h'] : 0;
    if (!(max > 0)) return { time_left_h: r.time_left_h || 0, pct: r.pct, room_eq_h: r.room_eq_h || 0 };
    return {
      time_left_h: Math.max(0, (r.time_left_h || 0) - dt),
      pct: Math.max(0, r.pct - dt / max * 100),
      room_eq_h: Math.max(0, (r.room_eq_h || 0) - dt * p.room_max_h / max)
    };
  }

  /**
   * Counts for the banner and badges. `blocked` holds every blocked pair;
   * `expired` is the part of it that ran out of floor life.
   */
  function counts() {
    var c = { ok: 0, warning: 0, critical: 0, blocked: 0, expired: 0, low_length: 0, active: 0 };
    active().forEach(function (s) {
      c.active++;
      if (!s.has_profile) return;
      if (c[s.status] !== undefined) c[s.status]++;
      if (s.expired) c.expired++;
      if (s.low_length) c.low_length++;
    });
    return c;
  }

  return {
    all: all, active: active, forPair: forPair, invalidate: invalidate,
    liveTimeLeftH: liveTimeLeftH, livePct: livePct, liveRoll: liveRoll, counts: counts,
    _build: build
  };
})();
