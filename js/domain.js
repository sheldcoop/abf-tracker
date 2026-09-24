/**
 * ABF Tracker v2 - domain.js
 *
 * ALL business math lives here, as pure functions.
 * No DOM, no storage, no globals other than the ABF.domain namespace.
 *
 * Unit suffixes are part of every name: _h (hours), _m (metres),
 * _mm, _um (micrometres), _ts (timestamp), _pct, _mrad.
 *
 * Timestamps are accepted as UTC ISO strings (how they are stored) or as
 * epoch milliseconds (how the legacy backup stores them). Display formatting
 * is NOT done here - that belongs to ui.js.
 */
window.ABF = window.ABF || {};
window.ABF.domain = (function () {
  'use strict';

  var CONDITIONS = ['room', 'fridge', 'freezer'];
  var MS_PER_H = 3600000;

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */

  /** Accepts an ISO string, a Date, or epoch ms. Returns epoch ms or null. */
  function toMs(ts) {
    if (ts === null || ts === undefined || ts === '') return null;
    if (typeof ts === 'number') return isFinite(ts) ? ts : null;
    if (ts instanceof Date) return isNaN(ts.getTime()) ? null : ts.getTime();
    var parsed = Date.parse(ts);
    return isNaN(parsed) ? null : parsed;
  }

  /** Real hours between two timestamps. Negative spans are clamped to 0. */
  function hoursBetween(start_ts, end_ts) {
    var a = toMs(start_ts), b = toMs(end_ts);
    if (a === null || b === null) return 0;
    return Math.max(0, (b - a) / MS_PER_H);
  }

  function isFiniteNumber(v) {
    return typeof v === 'number' && isFinite(v);
  }

  /** Max storage hours of one condition under a lifetime profile. */
  function maxHoursFor(profile, condition) {
    if (!profile) throw new Error('domain: lifetime profile is required');
    var key = condition + '_max_h';
    var v = profile[key];
    if (!isFiniteNumber(v) || v <= 0) {
      throw new Error('domain: profile is missing a positive ' + key);
    }
    return v;
  }

  /* ------------------------------------------------------------------ *
   * Floor life (spec §4)
   *
   *   f = Σ (real_h in period / max_h of that condition)
   *     + Σ (thaw_penalty_count × thaw_penalty_room_h / room_max_h)
   *
   * Voided periods are skipped. An open period (end_ts == null) runs to now.
   * ------------------------------------------------------------------ */

  /**
   * Consumed fraction of a roll's floor life.
   * @param {Array} periods condition_periods of ONE roll
   * @param {Object} profile lifetime profile
   * @param {*} now_ts evaluation time (defaults to Date.now())
   * @returns {Object} breakdown; .fraction is the f above (may exceed 1)
   */
  function consumedFraction(periods, profile, now_ts) {
    var now = toMs(now_ts);
    if (now === null) now = Date.now();

    var byCondition = { room: 0, fridge: 0, freezer: 0 };
    var storage_fraction = 0;
    var penalty_count = 0;
    var open_period_h = 0;
    var has_open_period = false;

    (periods || []).forEach(function (p) {
      if (!p || p.voided) return; // voided periods never count
      if (CONDITIONS.indexOf(p.condition) === -1) {
        throw new Error('domain: unknown condition "' + p.condition + '"');
      }
      var open = (p.end_ts === null || p.end_ts === undefined || p.end_ts === '');
      var real_h = hoursBetween(p.start_ts, open ? now : p.end_ts);
      if (open) {
        has_open_period = true;
        open_period_h += real_h;
      }
      byCondition[p.condition] += real_h;
      storage_fraction += real_h / maxHoursFor(profile, p.condition);

      // thaw_penalty is an integer count on the period that starts at the move
      var count = p.thaw_penalty || 0;
      if (count) penalty_count += count;
    });

    var penalty_room_h = (profile.thaw_penalty_room_h || 0) * penalty_count;
    var penalty_fraction = penalty_room_h / maxHoursFor(profile, 'room');

    return {
      fraction: storage_fraction + penalty_fraction,
      storage_fraction: storage_fraction,
      penalty_fraction: penalty_fraction,
      penalty_count: penalty_count,
      penalty_room_h: penalty_room_h,
      hours_by_condition: byCondition,
      open_period_h: open_period_h,
      has_open_period: has_open_period
    };
  }

  /** Remaining floor life in %, clamped to [0, 100]. */
  function floorLifePct(periods, profile, now_ts) {
    var f = consumedFraction(periods, profile, now_ts).fraction;
    return Math.max(0, 1 - f) * 100;
  }

  /**
   * Real time left if the roll stays in `condition`.
   * This is the headline figure (spec §4 "Team note"), so a freezer roll
   * legitimately shows thousands of hours.
   */
  function timeLeftAtConditionH(periods, profile, condition, now_ts) {
    var f = consumedFraction(periods, profile, now_ts).fraction;
    return Math.max(0, 1 - f) * maxHoursFor(profile, condition);
  }

  /** Room-equivalent hours left, shown next to the headline for comparison. */
  function roomEquivalentHLeft(periods, profile, now_ts) {
    return timeLeftAtConditionH(periods, profile, 'room', now_ts);
  }

  /**
   * What one period costs, expressed in room-equivalent hours - the old tool's
   * "LPF impact" column. 12.05 h in the fridge under Standard costs 0.86 h of
   * room life, because the fridge is 2362.8 h against room's 168 h.
   *
   * A thaw penalty is already counted in real room-hours, so it adds directly.
   */
  function periodImpactRoomH(period, profile, now_ts) {
    var zero = { real_h: 0, storage_h: 0, penalty_h: 0, total_h: 0 };
    if (!period || period.voided) return zero;
    if (CONDITIONS.indexOf(period.condition) === -1) return zero;

    var now = toMs(now_ts);
    if (now === null) now = Date.now();
    var open = (period.end_ts === null || period.end_ts === undefined || period.end_ts === '');
    var real_h = hoursBetween(period.start_ts, open ? now : period.end_ts);

    var room_max_h = maxHoursFor(profile, 'room');
    var storage_h = (real_h / maxHoursFor(profile, period.condition)) * room_max_h;
    var penalty_h = (period.thaw_penalty || 0) * (profile.thaw_penalty_room_h || 0);

    return {
      real_h: real_h,
      storage_h: storage_h,
      penalty_h: penalty_h,
      total_h: storage_h + penalty_h
    };
  }

  /** The period with no end_ts, or null. Voided periods are ignored. */
  function openPeriod(periods) {
    var found = null;
    (periods || []).forEach(function (p) {
      if (!p || p.voided) return;
      if (p.end_ts === null || p.end_ts === undefined || p.end_ts === '') found = p;
    });
    return found;
  }

  /** Current condition of a roll, from its open period. */
  function currentCondition(periods) {
    var p = openPeriod(periods);
    return p ? p.condition : null;
  }

  /* ------------------------------------------------------------------ *
   * Status (spec §4 thresholds)
   * ------------------------------------------------------------------ */

  var STATUS_ORDER = ['ok', 'warning', 'critical', 'expired', 'blocked'];

  /**
   * Status of one roll.
   *
   * Per spec §4, Blocked = expired OR remaining length < min_usable_length_m.
   * `expired` and `blocked` are returned as separate flags so the UI can label
   * an expired roll "Expired" while still styling it as not usable.
   *
   * @param {Object} o {floor_life_pct, remaining_length_m, settings}
   */
  function statusFor(o) {
    var s = o.settings || {};
    var warn_pct = isFiniteNumber(s.status_warning_pct) ? s.status_warning_pct : 25;
    var crit_pct = isFiniteNumber(s.status_critical_pct) ? s.status_critical_pct : 10;
    var min_m = isFiniteNumber(s.min_usable_length_m) ? s.min_usable_length_m : 0;
    var low_m = isFiniteNumber(s.low_length_warning_m) ? s.low_length_warning_m : 5;

    var pct = o.floor_life_pct;
    var len = o.remaining_length_m;

    var expired = pct <= 0;
    var short = isFiniteNumber(len) && len < min_m;
    var blocked = expired || short;
    var low_length = isFiniteNumber(len) && !short && len < low_m;

    var status;
    if (blocked) status = 'blocked';
    else if (pct <= crit_pct) status = 'critical';
    else if (pct <= warn_pct) status = 'warning';
    else status = 'ok';

    return {
      status: status,
      expired: expired,
      blocked: blocked,
      blocked_by_length: short,
      low_length: low_length
    };
  }

  /** Worst of a list of statuses - a pair takes the worst of its two rolls. */
  function worstStatus(statuses) {
    var worst = 'ok';
    (statuses || []).forEach(function (s) {
      var name = (s && s.status) ? s.status : s;
      if (STATUS_ORDER.indexOf(name) > STATUS_ORDER.indexOf(worst)) worst = name;
    });
    return worst;
  }

  /* ------------------------------------------------------------------ *
   * Pair summary
   *
   * Everything a screen needs about one pair, computed once: per-roll
   * floor life, time left, length and status, and the pair-level worst of
   * them. Every view, the alert banner and the nav badges read this, so the
   * rules live in one place (a pair takes the worst of its rolls, spec §4).
   *
   * The expired and blocked-by-length flags are kept next to the worst
   * status name, because 'blocked' alone cannot tell the two apart.
   * ------------------------------------------------------------------ */

  /**
   * @param {Object} o
   *   rolls:   [{roll, periods, measurements, runs}] - runs of the pair,
   *            measurements of that roll
   *   profile: lifetime profile, or null (grade without a profile)
   *   settings, now_ts
   * @returns {Object} {has_profile, status, expired, blocked_by_length,
   *   low_length, negative, pct, time_left_h, room_eq_h, worst_roll_id,
   *   condition, conditions, split, length_m, rolls: [...]}
   *
   * Without a profile, floor life reads 100 % and time left 0 h, so only
   * the length can raise the status (the screens show "no profile").
   */
  function pairSummary(o) {
    var profile = o.profile || null;
    var settings = o.settings || {};
    var now = o.now_ts;

    var rolls = (o.rolls || []).map(function (r) {
      var roll = r.roll;
      var periods = r.periods || [];
      var condition = currentCondition(periods);
      var pct = profile ? floorLifePct(periods, profile, now) : 100;
      var time_left_h = (profile && condition) ? timeLeftAtConditionH(periods, profile, condition, now) : null;
      var room_eq_h = profile ? roomEquivalentHLeft(periods, profile, now) : null;
      var len = remainingLengthM({
        initial_length_m: roll.initial_length_m,
        measurements: r.measurements || [],
        runs: r.runs || [],
        position: roll.position,
        settings: settings
      });
      var status = statusFor({ floor_life_pct: pct, remaining_length_m: len.remaining_m, settings: settings });
      return {
        roll_id: roll.id, position: roll.position, condition: condition,
        pct: pct, time_left_h: time_left_h, room_eq_h: room_eq_h,
        remaining_m: len.remaining_m, is_negative: !!len.is_negative,
        status: status
      };
    });

    var worst = null;
    rolls.forEach(function (r) { if (!worst || r.pct < worst.pct) worst = r; });

    var times = rolls.filter(function (r) { return r.time_left_h !== null; })
                     .map(function (r) { return r.time_left_h; });
    var conditions = rolls.map(function (r) { return r.condition; }).filter(Boolean);

    return {
      has_profile: !!profile,
      status: rolls.length ? worstStatus(rolls.map(function (r) { return r.status; })) : 'ok',
      expired: rolls.some(function (r) { return r.status.expired; }),
      blocked_by_length: rolls.some(function (r) { return r.status.blocked_by_length; }),
      low_length: rolls.some(function (r) { return r.status.low_length; }),
      negative: rolls.some(function (r) { return r.is_negative; }),
      pct: worst ? worst.pct : 100,
      time_left_h: times.length ? Math.min.apply(null, times) : 0,
      room_eq_h: worst && worst.room_eq_h !== null ? worst.room_eq_h : 0,
      worst_roll_id: worst ? worst.roll_id : null,
      condition: conditions[0] || null,
      conditions: conditions,
      split: conditions.length === 2 && conditions[0] !== conditions[1],
      length_m: rolls.reduce(function (s, r) { return s + r.remaining_m; }, 0),
      rolls: rolls
    };
  }

  /* ------------------------------------------------------------------ *
   * Length (spec §8)
   * ------------------------------------------------------------------ */

  /**
   * Metres consumed by one usage run.
   * The factors are stored on the run itself, so historical runs keep the
   * factors that were in force when they happened.
   */
  function lengthUsedForRunM(o) {
    var panels = o.panels || 0;
    var setups = o.setups || 0;
    var per_panel = isFiniteNumber(o.m_per_panel) ? o.m_per_panel : 0.5;
    var per_setup = isFiniteNumber(o.m_per_setup) ? o.m_per_setup : 1.0;
    return panels * per_panel + setups * per_setup;
  }

  /** True when a run deducts from the given roll position ('T' | 'B' | 'S'). */
  function runAffectsRoll(run, position) {
    var affected = run.rolls_affected;
    if (!affected || affected === 'both') return true;
    return affected === position;
  }

  /**
   * Remaining length of one roll.
   *
   * Base = the newest non-voided length measurement, else the initial length.
   * Then every non-voided usage run AFTER that base is deducted.
   * A negative result is displayed as 0 m but kept raw for the flag (spec §8).
   *
   * @param {Object} o {initial_length_m, measurements, runs, position, settings}
   */
  function remainingLengthM(o) {
    var s = o.settings || {};
    var low_m = isFiniteNumber(s.low_length_warning_m) ? s.low_length_warning_m : 5;
    var min_m = isFiniteNumber(s.min_usable_length_m) ? s.min_usable_length_m : 0;

    var base_m = isFiniteNumber(o.initial_length_m) ? o.initial_length_m : 0;
    var base_ts = null;
    var newest = null;

    (o.measurements || []).forEach(function (m) {
      if (!m || m.voided) return;
      var ts = toMs(m.ts);
      if (ts === null) return;
      if (newest === null || ts > newest) { newest = ts; base_m = m.measured_length_m; base_ts = ts; }
    });

    var used_m = 0;
    (o.runs || []).forEach(function (r) {
      if (!r || r.voided) return;
      if (!runAffectsRoll(r, o.position)) return;
      var ts = toMs(r.run_ts);
      // Runs at or before the measurement are already reflected in it.
      if (base_ts !== null && ts !== null && ts <= base_ts) return;
      used_m += isFiniteNumber(r.length_used_m) ? r.length_used_m : lengthUsedForRunM(r);
    });

    var raw_m = base_m - used_m;
    var remaining_m = Math.max(0, raw_m);

    return {
      remaining_m: remaining_m,
      raw_m: raw_m,
      used_since_base_m: used_m,
      base_m: base_m,
      base_ts: base_ts,
      is_negative: raw_m < 0,
      is_low: remaining_m < low_m,
      is_blocked: remaining_m < min_m
    };
  }

  /**
   * Roll-length calculator (spec §8).
   *
   *   R_core = core_id_mm / 2
   *   R_out  = R_core + radial_thickness_mm
   *   L_m    = π (R_out² − R_core²) / (t_abf_um + t_pet_um)
   *
   * mm and µm in, metres out: the area is mm², the wrap thickness is converted
   * from µm to mm, and the resulting mm are divided by 1000.
   */
  function calcRollLengthM(o) {
    var core_id_mm = o.core_id_mm;
    var radial_mm = o.radial_thickness_mm;
    var abf_um = o.abf_um;
    var pet_um = o.pet_um;

    if (!isFiniteNumber(core_id_mm) || core_id_mm <= 0) throw new Error('domain: core_id_mm must be > 0');
    if (!isFiniteNumber(radial_mm) || radial_mm <= 0) throw new Error('domain: radial_thickness_mm must be > 0');
    if (!isFiniteNumber(abf_um) || abf_um <= 0) throw new Error('domain: abf_um must be > 0');
    if (!isFiniteNumber(pet_um) || pet_um <= 0) throw new Error('domain: pet_um must be > 0');

    var r_core_mm = core_id_mm / 2;
    var r_out_mm = r_core_mm + radial_mm;
    var area_mm2 = Math.PI * (r_out_mm * r_out_mm - r_core_mm * r_core_mm);
    var wrap_mm = (abf_um + pet_um) / 1000;
    return (area_mm2 / wrap_mm) / 1000;
  }

  /* ------------------------------------------------------------------ *
   * PET2EDGE film centering (spec §9)
   * ------------------------------------------------------------------ */

  var CORNERS = ['TL', 'TR', 'BL', 'BR'];

  /**
   * Metrics for ONE stage + side.
   *
   * @param {Object} o
   *   values:   {TL:{tb,lr}, TR:{...}, BL:{...}, BR:{...}} in mm
   *   side:     'front' | 'back'
   *   settings: {pet_target_tb_mm, pet_target_lr_mm, pet_panel_height_mm,
   *              pet_back_mirrored}
   *   tolerance_mm: the lot's allowed deviation
   *
   * X-shift = (mean Left − mean Right) / 2, positive = film shifted right.
   * Y-shift = (mean Top − mean Bottom) / 2, positive = film shifted down.
   * Skew uses Δleft and Δright with OPPOSITE signs - they must not be
   * averaged, or a pure rotation cancels itself out.
   */
  function pet2edgeMetrics(o) {
    var s = o.settings || {};
    var target_tb = isFiniteNumber(s.pet_target_tb_mm) ? s.pet_target_tb_mm : 13;
    var target_lr = isFiniteNumber(s.pet_target_lr_mm) ? s.pet_target_lr_mm : 11;
    var panel_h_mm = isFiniteNumber(s.pet_panel_height_mm) ? s.pet_panel_height_mm : 515;
    var tol = isFiniteNumber(o.tolerance_mm) ? o.tolerance_mm : (isFiniteNumber(s.pet_default_tol_mm) ? s.pet_default_tol_mm : 2);

    var v = {};
    CORNERS.forEach(function (c) {
      var src = (o.values || {})[c] || {};
      v[c] = { tb: src.tb, lr: src.lr };
    });

    // Back side: when pet_back_mirrored is on, Left and Right swap before
    // any metric is computed (spec §9).
    var mirrored = !!s.pet_back_mirrored && o.side === 'back';
    if (mirrored) {
      var tl = v.TL.lr, bl = v.BL.lr;
      v.TL.lr = v.TR.lr; v.TR.lr = tl;
      v.BL.lr = v.BR.lr; v.BR.lr = bl;
    }

    var complete = CORNERS.every(function (c) {
      return isFiniteNumber(v[c].tb) && isFiniteNumber(v[c].lr);
    });
    if (!complete) {
      return { complete: false, mirrored: mirrored, values: v, checks: [], pass: null,
               x_shift_mm: null, y_shift_mm: null, skew_mrad: null };
    }

    var mean_left = (v.TL.lr + v.BL.lr) / 2;
    var mean_right = (v.TR.lr + v.BR.lr) / 2;
    var mean_top = (v.TL.tb + v.TR.tb) / 2;
    var mean_bottom = (v.BL.tb + v.BR.tb) / 2;

    var x_shift_mm = (mean_left - mean_right) / 2;
    var y_shift_mm = (mean_top - mean_bottom) / 2;

    // Vertical distance between the top and bottom measurement points.
    var v_distance_mm = panel_h_mm - 2 * target_tb;
    var d_left = v.TL.lr - v.BL.lr;
    var d_right = v.TR.lr - v.BR.lr;
    var skew_mrad = (((d_left - d_right) / 2) / v_distance_mm) * 1000;

    var checks = [];
    CORNERS.forEach(function (c) {
      checks.push({ corner: c, edge: 'tb', value_mm: v[c].tb, target_mm: target_tb,
                    deviation_mm: v[c].tb - target_tb, pass: Math.abs(v[c].tb - target_tb) <= tol });
      checks.push({ corner: c, edge: 'lr', value_mm: v[c].lr, target_mm: target_lr,
                    deviation_mm: v[c].lr - target_lr, pass: Math.abs(v[c].lr - target_lr) <= tol });
    });

    return {
      complete: true,
      mirrored: mirrored,
      values: v,
      x_shift_mm: x_shift_mm,
      y_shift_mm: y_shift_mm,
      skew_mrad: skew_mrad,
      v_distance_mm: v_distance_mm,
      mean_left_mm: mean_left,
      mean_right_mm: mean_right,
      mean_top_mm: mean_top,
      mean_bottom_mm: mean_bottom,
      tolerance_mm: tol,
      checks: checks,
      pass: checks.every(function (c) { return c.pass; })
    };
  }

  /** Difference between two metric results, e.g. Front vs Back, Dummy vs Output. */
  function pet2edgeDelta(a, b) {
    if (!a || !b || !a.complete || !b.complete) return null;
    return {
      x_shift_mm: a.x_shift_mm - b.x_shift_mm,
      y_shift_mm: a.y_shift_mm - b.y_shift_mm,
      skew_mrad: a.skew_mrad - b.skew_mrad
    };
  }

  /** The L/R target derived from the film width, when that setting is on. */
  function deriveTargetLrMm(panel_width_mm, film_width_mm) {
    if (!isFiniteNumber(panel_width_mm) || !isFiniteNumber(film_width_mm)) return null;
    return (panel_width_mm - film_width_mm) / 2;
  }

  /* ------------------------------------------------------------------ *
   * Analytics (M11)
   *
   * Pure functions over plain data, no store, no DOM, no clock: "now" is
   * always passed in. Most work on roll bundles:
   *
   *   { roll, pair, profile, periods, runs, measurements }
   *     periods      - this roll's condition periods
   *     runs         - usage runs of this roll's PAIR
   *     measurements - this roll's length measurements
   *
   * and a filter:
   *
   *   { now_ts, from_ts, to_ts, grade_id, project_id,
   *     include_archived (default true), include_legacy (default false),
   *     warning_pct, max_room_h_per_thaw, settings }
   *
   * include_legacy applies to USAGE RUNS: imported runs carry the lot's
   * creation date, not a real time, so time-based metrics skip them by
   * default. Imported condition periods are real moves and always count.
   * All calendar buckets (hour, weekday, day, week, month) are Europe/Vienna.
   * ------------------------------------------------------------------ */

  var HOUR_MS = 3600000;
  var viennaFmt = null;

  /** Calendar parts of a timestamp in Europe/Vienna. weekday: 0 = Monday. */
  function viennaParts(ts) {
    var ms = toMs(ts);
    if (ms === null) return null;
    if (!viennaFmt) {
      viennaFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', hourCycle: 'h23', weekday: 'short'
      });
    }
    var o = {};
    viennaFmt.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    return {
      year: +o.year, month: +o.month, day: +o.day, hour: (+o.hour) % 24,
      weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(o.weekday),
      date: o.year + '-' + o.month + '-' + o.day
    };
  }

  /** 'YYYY-MM-DD' of the Monday (Vienna) of the week holding ts. */
  function viennaWeekKey(ts) {
    var p = viennaParts(ts);
    if (!p) return null;
    return new Date(Date.UTC(p.year, p.month - 1, p.day - p.weekday)).toISOString().slice(0, 10);
  }

  /** 'YYYY-MM' (Vienna). */
  function viennaMonthKey(ts) {
    var p = viennaParts(ts);
    return p ? p.date.slice(0, 7) : null;
  }

  /** Every 'YYYY-MM-DD' from a to b inclusive (calendar dates). */
  function dateKeysBetween(a, b) {
    var out = [];
    var d = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
    var end = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
    for (var guard = 0; d <= end && guard < 4000; guard++, d += 86400000) {
      out.push(new Date(d).toISOString().slice(0, 10));
    }
    return out;
  }

  /* --- small statistics -------------------------------------------- */

  function median(xs) {
    if (!xs.length) return null;
    var s = xs.slice().sort(function (a, b) { return a - b; });
    var m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function mean(xs) {
    return xs.length ? xs.reduce(function (a, b) { return a + b; }, 0) / xs.length : null;
  }
  /** Sample standard deviation (n - 1). */
  function stdev(xs) {
    if (xs.length < 2) return null;
    var m = mean(xs);
    return Math.sqrt(xs.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (xs.length - 1));
  }
  /**
   * Histogram over ascending edges: bins [e0, e1), [e1, e2) ... and a last
   * open bin [eN, +inf). Values below e0 go into the first bin.
   */
  function histogram(values, edges) {
    var bins = edges.map(function (e, i) {
      return { from: e, to: i + 1 < edges.length ? edges[i + 1] : null, count: 0 };
    });
    values.forEach(function (v) {
      if (!isFiniteNumber(v)) return;
      var i = bins.length - 1;
      while (i > 0 && v < bins[i].from) i--;
      bins[i].count++;
    });
    return bins;
  }

  /* --- shared selection -------------------------------------------- */

  function cleanPeriods(periods) {
    return (periods || []).filter(function (p) { return p && !p.voided; })
      .slice().sort(function (a, b) { return toMs(a.start_ts) - toMs(b.start_ts); });
  }

  function inRange(ts, f) {
    var t = toMs(ts);
    if (t === null) return false;
    if (f.from_ts !== undefined && f.from_ts !== null && t < toMs(f.from_ts)) return false;
    if (f.to_ts !== undefined && f.to_ts !== null && t > toMs(f.to_ts)) return false;
    return true;
  }

  function includeArchived(f) { return f.include_archived !== false; }

  /** Bundles that pass the pair filters and have a profile to measure with. */
  function selectBundles(bundles, f) {
    return (bundles || []).filter(function (b) {
      if (!b || !b.roll || !b.pair || !b.profile) return false;
      if (b.pair.archived && !includeArchived(f)) return false;
      if (f.grade_id && b.pair.grade_id !== f.grade_id) return false;
      return true;
    });
  }

  function runCounts(run, f) {
    if (!run || run.voided) return false;
    if (run.kind === 'legacy' && !f.include_legacy) return false;
    return true;
  }

  /** A roll takes part in a period-based metric when any period overlaps the range. */
  function activeInRange(periods, f) {
    var from = f.from_ts ? toMs(f.from_ts) : -Infinity;
    var to = f.to_ts ? toMs(f.to_ts) : Infinity;
    var now = toMs(f.now_ts);
    return cleanPeriods(periods).some(function (p) {
      var s = toMs(p.start_ts), e = p.end_ts ? toMs(p.end_ts) : now;
      return s <= to && e >= from;
    });
  }

  /** Roll-metres of a run: a run on both rolls uses its length on each. */
  function runRollMetres(run) {
    var m = isFiniteNumber(run.length_used_m) ? run.length_used_m : lengthUsedForRunM(run);
    return (!run.rolls_affected || run.rolls_affected === 'both') ? 2 * m : m;
  }

  /* --- floor life at a past moment --------------------------------- */

  /**
   * The periods as they stood at ts: later periods dropped, the one running
   * at ts cut there. consumedFraction() alone would count a closed period in
   * full even when asked about a moment inside it.
   */
  function periodsAt(periods, ts) {
    var t = toMs(ts);
    return cleanPeriods(periods).filter(function (p) { return toMs(p.start_ts) <= t; })
      .map(function (p) {
        var end = p.end_ts ? toMs(p.end_ts) : null;
        if (end !== null && end <= t) return p;
        var c = {};
        Object.keys(p).forEach(function (k) { c[k] = p[k]; });
        c.end_ts = new Date(t).toISOString();
        return c;
      });
  }

  /** Floor life in % at any past moment. At now it equals floorLifePct(). */
  function floorLifeAt(periods, profile, ts) {
    var f = consumedFraction(periodsAt(periods, ts), profile, ts).fraction;
    return Math.max(0, 1 - f) * 100;
  }

  /**
   * The moment the consumed fraction reached 1, found inside the period in
   * which it happened (storage adds linearly, a thaw penalty adds at the move).
   * null when the roll has not expired by now_ts.
   */
  function expiryTs(periods, profile, now_ts) {
    var now = toMs(now_ts);
    var f = 0;
    var list = cleanPeriods(periods);
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var start = toMs(p.start_ts);
      if (start > now) break;
      if (p.thaw_penalty) {
        f += p.thaw_penalty * (profile.thaw_penalty_room_h || 0) / maxHoursFor(profile, 'room');
        if (f >= 1) return new Date(start).toISOString();
      }
      var end = Math.min(p.end_ts ? toMs(p.end_ts) : now, now);
      var rate = 1 / maxHoursFor(profile, p.condition);           // fraction per hour
      var hours = Math.max(0, (end - start) / HOUR_MS);
      if (f + hours * rate >= 1) {
        return new Date(start + ((1 - f) / rate) * HOUR_MS).toISOString();
      }
      f += hours * rate;
    }
    return null;
  }

  /** Every exit from the freezer: a freezer period followed by a non-freezer one. */
  function freezerExits(periods) {
    var list = cleanPeriods(periods);
    var out = [];
    for (var i = 1; i < list.length; i++) {
      if (list[i - 1].condition === 'freezer' && list[i].condition !== 'freezer') {
        out.push({ ts: list[i].start_ts, period: list[i], index: i });
      }
    }
    return out;
  }

  /* ================================================================== *
   * Tab 1 - Floor life
   * ================================================================== */

  /**
   * 1. Where each roll's floor life went: room / fridge / freezer / thaw,
   *    as % of the full life (the same terms as the floor-life formula, so
   *    the parts add up to the roll's consumed %).
   */
  function lifeLostBySource(bundles, f) {
    var rows = [];
    selectBundles(bundles, f).forEach(function (b) {
      if (!activeInRange(b.periods, f)) return;
      var p = b.profile;
      var c = consumedFraction(b.periods, p, f.now_ts);
      rows.push({
        roll_id: b.roll.id, pair_id: b.pair.id, grade_id: b.pair.grade_id, position: b.roll.position,
        room_pct: c.hours_by_condition.room / p.room_max_h * 100,
        fridge_pct: c.hours_by_condition.fridge / p.fridge_max_h * 100,
        freezer_pct: c.hours_by_condition.freezer / p.freezer_max_h * 100,
        thaw_pct: c.penalty_fraction * 100,
        total_pct: c.fraction * 100
      });
    });
    var parts = ['room_pct', 'fridge_pct', 'freezer_pct', 'thaw_pct', 'total_pct'];
    var byGrade = {};
    rows.forEach(function (r) {
      var g = byGrade[r.grade_id] = byGrade[r.grade_id] || { grade_id: r.grade_id, rolls: 0 };
      g.rolls++;
      parts.forEach(function (k) { g[k] = (g[k] || 0) + r[k]; });
    });
    var grades = Object.keys(byGrade).map(function (k) {
      var g = byGrade[k];
      parts.forEach(function (p) { g[p] = g[p] / g.rolls; });   // average per roll
      return g;
    });
    var totals = {};
    parts.forEach(function (k) { totals[k] = rows.reduce(function (s, r) { return s + r[k]; }, 0); });
    var sources = ['room_pct', 'fridge_pct', 'freezer_pct', 'thaw_pct'];
    var biggest = sources.slice().sort(function (a, b) { return totals[b] - totals[a]; })[0];
    return {
      rows: rows, by_grade: grades, totals: totals,
      summary: { rolls: rows.length, avg_consumed_pct: rows.length ? totals.total_pct / rows.length : null,
                 biggest_source: rows.length ? biggest.replace('_pct', '') : null,
                 thaw_share_pct: totals.total_pct ? totals.thaw_pct / totals.total_pct * 100 : null }
    };
  }

  /** 2. Freezer exits per roll (in the date range). */
  function thawCycles(bundles, f) {
    var rows = [];
    selectBundles(bundles, f).forEach(function (b) {
      var exits = freezerExits(b.periods).filter(function (e) { return inRange(e.ts, f); });
      rows.push({ roll_id: b.roll.id, pair_id: b.pair.id, grade_id: b.pair.grade_id,
                  position: b.roll.position, exits: exits.length,
                  penalties: exits.reduce(function (s, e) { return s + (e.period.thaw_penalty || 0); }, 0) });
    });
    var counts = rows.map(function (r) { return r.exits; });
    return {
      rows: rows,
      histogram: histogram(counts, [0, 1, 2, 3, 5, 10]),
      top: rows.slice().sort(function (a, b) { return b.exits - a.exits; }).filter(function (r) { return r.exits > 0; }).slice(0, 10),
      summary: { rolls: rows.length, exits: counts.reduce(function (s, n) { return s + n; }, 0),
                 mean_per_roll: mean(counts), max: counts.length ? Math.max.apply(null, counts) : null }
    };
  }

  /** 3. Floor life % of every affected roll at the moment of each usage run. */
  function lifeAtUse(bundles, f) {
    var warn = isFiniteNumber(f.warning_pct) ? f.warning_pct : 25;
    var rows = [];
    selectBundles(bundles, f).forEach(function (b) {
      (b.runs || []).forEach(function (run) {
        if (!runCounts(run, f) || !inRange(run.run_ts, f)) return;
        if (!runAffectsRoll(run, b.roll.position)) return;
        var pct = floorLifeAt(b.periods, b.profile, run.run_ts);
        rows.push({ run_id: run.id, roll_id: b.roll.id, pair_id: b.pair.id, lot_id: run.lot_id,
                    grade_id: b.pair.grade_id, run_ts: run.run_ts, pct: pct, below_warning: pct <= warn });
      });
    });
    var pcts = rows.map(function (r) { return r.pct; });
    return {
      rows: rows,
      histogram: histogram(pcts, [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]),
      summary: { uses: rows.length, median_pct: median(pcts),
                 below_warning: rows.filter(function (r) { return r.below_warning; }).length, warning_pct: warn }
    };
  }

  /**
   * 4. Metres that expired unused: for each roll whose floor life reached 0,
   *    its remaining length at that moment. Length counts every non-voided
   *    run up to then, legacy ones included (the length must add up).
   */
  function expiredWaste(bundles, f) {
    var rows = [];
    selectBundles(bundles, f).forEach(function (b) {
      var ts = expiryTs(b.periods, b.profile, f.now_ts);
      if (!ts || !inRange(ts, f)) return;
      var t = toMs(ts);
      var len = remainingLengthM({
        initial_length_m: b.roll.initial_length_m,
        measurements: (b.measurements || []).filter(function (m) { return toMs(m.ts) <= t; }),
        runs: (b.runs || []).filter(function (r) { return !r.voided && toMs(r.run_ts) <= t; }),
        position: b.roll.position, settings: f.settings || {}
      });
      rows.push({ roll_id: b.roll.id, pair_id: b.pair.id, grade_id: b.pair.grade_id,
                  expired_ts: ts, month: viennaMonthKey(ts), wasted_m: len.remaining_m });
    });
    function sumBy(key) {
      var o = {};
      rows.forEach(function (r) { o[r[key]] = (o[r[key]] || 0) + r.wasted_m; });
      return Object.keys(o).sort().map(function (k) { var x = { wasted_m: o[k] }; x[key] = k; return x; });
    }
    return {
      rows: rows, by_grade: sumBy('grade_id'), by_month: sumBy('month'),
      summary: { rolls: rows.length, wasted_m: rows.reduce(function (s, r) { return s + r.wasted_m; }, 0) }
    };
  }

  /* ================================================================== *
   * Tab 2 - Material
   * ================================================================== */

  /**
   * 1-3. Metres per project / lot / week, panels per metre and setup
   *      overhead. Roll-metres count a run on both rolls twice.
   *   data: {runs, lots, pairs}
   */
  function materialUse(data, f) {
    var lotById = {}, pairById = {};
    (data.lots || []).forEach(function (l) { lotById[l.id] = l; });
    (data.pairs || []).forEach(function (p) { pairById[p.id] = p; });

    var runs = (data.runs || []).filter(function (r) {
      if (!runCounts(r, f) || !inRange(r.run_ts, f)) return false;
      var pair = pairById[r.pair_id];
      if (pair && pair.archived && !includeArchived(f)) return false;
      if (f.grade_id && (!pair || pair.grade_id !== f.grade_id)) return false;
      var lot = lotById[r.lot_id];
      if (f.project_id && (!lot || lot.project_id !== f.project_id)) return false;
      return true;
    });

    function blank(extra) {
      var o = { runs: 0, panels: 0, setups: 0, length_m: 0, roll_m: 0, setup_m: 0 };
      Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
      return o;
    }
    function add(acc, r) {
      var len = isFiniteNumber(r.length_used_m) ? r.length_used_m : lengthUsedForRunM(r);
      acc.runs++;
      acc.panels += r.panels || 0;
      acc.setups += r.setups || 0;
      acc.length_m += len;
      acc.roll_m += runRollMetres(r);
      acc.setup_m += (r.setups || 0) * (isFiniteNumber(r.m_per_setup) ? r.m_per_setup : 1.0);
    }
    function finish(acc) {
      acc.panels_per_m = acc.length_m > 0 ? acc.panels / acc.length_m : null;
      acc.setup_overhead_pct = acc.length_m > 0 ? acc.setup_m / acc.length_m * 100 : null;
      return acc;
    }

    var byLot = {}, byProject = {}, byWeek = {};
    runs.forEach(function (r) {
      var lot = lotById[r.lot_id];
      var project = (lot && lot.project_id) || 'none';
      add(byLot[r.lot_id] = byLot[r.lot_id] || blank({ lot_id: r.lot_id, project_id: project }), r);
      add(byProject[project] = byProject[project] || blank({ project_id: project }), r);
      var wk = viennaWeekKey(r.run_ts);
      var w = byWeek[wk] = byWeek[wk] || blank({ week: wk, by_project: {} });
      add(w, r);
      w.by_project[project] = (w.by_project[project] || 0) + runRollMetres(r);
    });

    // the 12 weeks ending with the week of to_ts (or now)
    var last = viennaWeekKey(f.to_ts || f.now_ts);
    var weeks = [];
    for (var i = 11; i >= 0; i--) {
      var d = new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7) - 1, +last.slice(8, 10) - 7 * i));
      var key = d.toISOString().slice(0, 10);
      weeks.push(finish(byWeek[key] || blank({ week: key, by_project: {} })));
    }
    var total = blank({});
    runs.forEach(function (r) { add(total, r); });
    return {
      by_lot: Object.keys(byLot).map(function (k) { return finish(byLot[k]); })
        .sort(function (a, b) { return b.roll_m - a.roll_m; }),
      by_project: Object.keys(byProject).map(function (k) { return finish(byProject[k]); }),
      weeks: weeks,
      summary: finish(total)
    };
  }

  /**
   * 4. Stock run-out per grade, and metres at risk.
   *   stock: [{grade_id, remaining_m, blocked, time_left_h}] - one per active roll
   *   runs + pairs give the average weekly use over the 8 weeks before now.
   * At risk: rolls are used first-expiring-first at that rate; when a roll
   * runs out of life, use moves to the next. What is left on a roll when its
   * life runs out is at risk.
   */
  function stockForecast(data, f) {
    var now = toMs(f.now_ts);
    var from = now - 8 * 7 * 24 * HOUR_MS;
    var pairById = {};
    (data.pairs || []).forEach(function (p) { pairById[p.id] = p; });
    var weekly = {};
    (data.runs || []).forEach(function (r) {
      if (!runCounts(r, f)) return;
      var t = toMs(r.run_ts);
      if (t === null || t < from || t > now) return;
      var pair = pairById[r.pair_id];
      if (!pair) return;
      weekly[pair.grade_id] = (weekly[pair.grade_id] || 0) + runRollMetres(r) / 8;
    });
    var grades = {};
    (data.stock || []).forEach(function (s) {
      if (f.grade_id && s.grade_id !== f.grade_id) return;
      (grades[s.grade_id] = grades[s.grade_id] || []).push(s);
    });
    var rows = Object.keys(grades).map(function (g) {
      var usable = grades[g].filter(function (s) { return !s.blocked && s.remaining_m > 0; });
      var usable_m = usable.reduce(function (sum, s) { return sum + s.remaining_m; }, 0);
      var rate = weekly[g] || 0;                                        // roll-metres per week
      var at_risk = null;
      if (rate > 0) {
        at_risk = 0;
        var t = 0;                                                      // weeks from now
        usable.slice().sort(function (a, b) { return a.time_left_h - b.time_left_h; }).forEach(function (s) {
          var expiry = s.time_left_h / 168;
          var used = expiry <= t ? 0 : Math.min(s.remaining_m, (expiry - t) * rate);
          t += used / rate;
          at_risk += s.remaining_m - used;
        });
      }
      return { grade_id: g, rolls: usable.length, usable_m: usable_m, weekly_m: rate,
               weeks_left: rate > 0 ? usable_m / rate : null, at_risk_m: at_risk };
    });
    return {
      rows: rows,
      summary: { usable_m: rows.reduce(function (s, r) { return s + r.usable_m; }, 0),
                 at_risk_m: rows.some(function (r) { return r.at_risk_m !== null; })
                   ? rows.reduce(function (s, r) { return s + (r.at_risk_m || 0); }, 0) : null,
                 has_usage: rows.some(function (r) { return r.weekly_m > 0; }) }
    };
  }

  /** 5. Roll-length calculator vs the expected length, per measurement. */
  function calculatorBias(measurements, f) {
    var rows = (measurements || []).filter(function (m) {
      return m && !m.voided && m.kind !== 'legacy_correction' &&
             isFiniteNumber(m.measured_length_m) && isFiniteNumber(m.expected_length_m) && inRange(m.ts, f);
    }).map(function (m) {
      return { id: m.id, roll_id: m.roll_id, ts: m.ts, measured_m: m.measured_length_m,
               expected_m: m.expected_length_m, delta_m: m.measured_length_m - m.expected_length_m };
    });
    var d = rows.map(function (r) { return r.delta_m; });
    return { rows: rows, summary: { n: rows.length, mean_m: mean(d), sd_m: stdev(d) } };
  }

  /* ================================================================== *
   * Tab 3 - Logistics
   * ================================================================== */

  /**
   * 1. Hours from each freezer exit of a pair to the first usage run on that
   *    pair after it. Both rolls leaving together count as one exit.
   */
  function thawToUse(bundles, f) {
    var byPair = {};
    selectBundles(bundles, f).forEach(function (b) {
      var e = byPair[b.pair.id] = byPair[b.pair.id] || { pair: b.pair, exits: {}, runs: b.runs || [] };
      freezerExits(b.periods).forEach(function (x) {
        if (!inRange(x.ts, f)) return;
        e.exits[Math.round(toMs(x.ts) / 60000)] = x.ts;                  // same minute = same exit
      });
    });
    var rows = [], unused = 0;
    Object.keys(byPair).forEach(function (id) {
      var e = byPair[id];
      var runs = e.runs.filter(function (r) { return runCounts(r, f); })
        .sort(function (a, b) { return toMs(a.run_ts) - toMs(b.run_ts); });
      Object.keys(e.exits).forEach(function (k) {
        var t = toMs(e.exits[k]);
        var next = runs.filter(function (r) { return toMs(r.run_ts) > t; })[0];
        if (!next) { unused++; return; }
        rows.push({ pair_id: id, grade_id: e.pair.grade_id, exit_ts: e.exits[k], run_ts: next.run_ts,
                    hours: (toMs(next.run_ts) - t) / HOUR_MS });
      });
    });
    var hs = rows.map(function (r) { return r.hours; });
    return { rows: rows, histogram: histogram(hs, [0, 4, 8, 24, 48, 168]),
             summary: { exits_used: rows.length, exits_not_used_yet: unused, median_h: median(hs) } };
  }

  /**
   * 2. Room hours between a freezer exit and the next freezer entry (or now),
   *    per roll and exit, against the "max room hours per thaw" setting.
   */
  function roomHoursPerThaw(bundles, f) {
    var max = isFiniteNumber(f.max_room_h_per_thaw) ? f.max_room_h_per_thaw : 24;
    var now = toMs(f.now_ts);
    var rows = [];
    selectBundles(bundles, f).forEach(function (b) {
      var list = cleanPeriods(b.periods);
      freezerExits(b.periods).forEach(function (x) {
        if (!inRange(x.ts, f)) return;
        var room = 0;
        for (var i = x.index; i < list.length && list[i].condition !== 'freezer'; i++) {
          if (list[i].condition !== 'room') continue;
          var s = toMs(list[i].start_ts), e = list[i].end_ts ? toMs(list[i].end_ts) : now;
          room += Math.max(0, (Math.min(e, now) - s) / HOUR_MS);
        }
        rows.push({ roll_id: b.roll.id, pair_id: b.pair.id, grade_id: b.pair.grade_id,
                    exit_ts: x.ts, room_h: room, over: room > max });
      });
    });
    var hs = rows.map(function (r) { return r.room_h; });
    return { rows: rows, histogram: histogram(hs, [0, 4, 8, 12, 24, 48, 72]),
             summary: { cycles: rows.length, median_h: median(hs), max_h: max,
                        over: rows.filter(function (r) { return r.over; }).length } };
  }

  /**
   * 3. Slot occupancy: now per location, and over time, rebuilt from the
   *    audit log's slot_no / location_id changes on roll_pair (replayed
   *    backwards from today's state). A slot counts as occupied on a
   *    (Vienna) day when a pair sat in it at any time that day.
   *   data: {pairs, locations, audit}
   */
  function slotOccupancy(data, f) {
    var now = toMs(f.now_ts);
    var locations = (data.locations || []).filter(function (l) { return l.active !== false; });
    var current = locations.map(function (l) {
      var total = (l.rows || 0) * (l.cols || 0);
      var used = (data.pairs || []).filter(function (p) {
        return !p.archived && p.location_id === l.id && p.slot_no;
      }).length;
      return { location_id: l.id, total: total, used: used, pct: total ? used / total * 100 : null };
    });

    // changes per pair, newest first
    var changes = {};
    (data.audit || []).forEach(function (a) {
      if (a.entity !== 'roll_pair' || (a.field !== 'slot_no' && a.field !== 'location_id')) return;
      (changes[a.entity_id] = changes[a.entity_id] || []).push(a);
    });
    var intervals = [];
    (data.pairs || []).forEach(function (p) {
      var state = { location_id: p.location_id || null, slot_no: p.slot_no || null };
      var end = now;
      var list = (changes[p.id] || []).slice().sort(function (a, b) { return toMs(b.ts) - toMs(a.ts); });
      var i = 0;
      while (i < list.length) {
        var t = toMs(list[i].ts);
        if (state.slot_no && state.location_id) intervals.push({ pair_id: p.id, location_id: state.location_id,
                                                                  slot_no: state.slot_no, from: t, to: end });
        // undo every change at this moment
        while (i < list.length && toMs(list[i].ts) === t) {
          state[list[i].field] = list[i].old_value === undefined ? null : list[i].old_value;
          i++;
        }
        end = t;
      }
      var born = toMs(p.created_ts);
      if (state.slot_no && state.location_id && born !== null && born < end) {
        intervals.push({ pair_id: p.id, location_id: state.location_id, slot_no: state.slot_no, from: born, to: end });
      }
    });

    var fromKey = viennaParts(f.from_ts || now - 90 * 24 * HOUR_MS).date;
    var toKey = viennaParts(f.to_ts || now).date;
    var days = dateKeysBetween(fromKey, toKey);
    var occupied = {};                                                  // "loc#slot" -> {date: true}
    intervals.forEach(function (iv) {
      var a = viennaParts(iv.from).date, b = viennaParts(iv.to).date;
      if (b < fromKey || a > toKey) return;
      var k = iv.location_id + '#' + iv.slot_no;
      occupied[k] = occupied[k] || {};
      dateKeysBetween(a < fromKey ? fromKey : a, b > toKey ? toKey : b).forEach(function (d) { occupied[k][d] = true; });
    });
    var slots = [];
    locations.forEach(function (l) {
      for (var n = 1; n <= (l.rows || 0) * (l.cols || 0); n++) {
        var set = occupied[l.id + '#' + n] || {};
        slots.push({ location_id: l.id, slot_no: n, days_occupied: Object.keys(set).length, days: set });
      }
    });
    var daily = days.map(function (d) {
      var o = { date: d };
      locations.forEach(function (l) {
        var used = slots.filter(function (s) { return s.location_id === l.id && s.days[d]; }).length;
        var total = (l.rows || 0) * (l.cols || 0);
        o[l.id] = total ? used / total * 100 : null;
      });
      return o;
    });
    return { current: current, slots: slots, daily: daily, days: days.length,
             summary: { slot_changes: Object.keys(changes).reduce(function (s, k) { return s + changes[k].length; }, 0) } };
  }

  /**
   * 4. Activity by weekday x hour (Vienna): condition moves (a period that
   *    follows another one of the same roll) and usage runs; normal kind only.
   *   data: {periods, runs}
   */
  function activityHeatmap(data, f) {
    function grid() { var g = []; for (var d = 0; d < 7; d++) { g.push(new Array(24).fill(0)); } return g; }
    var moves = grid(), runs = grid();
    var byRoll = {};
    (data.periods || []).forEach(function (p) {
      if (!p || p.voided) return;
      (byRoll[p.roll_id] = byRoll[p.roll_id] || []).push(p);
    });
    var nMoves = 0, nRuns = 0;
    Object.keys(byRoll).forEach(function (id) {
      cleanPeriods(byRoll[id]).forEach(function (p, i) {
        if (i === 0 || p.kind === 'legacy' || !inRange(p.start_ts, f)) return;
        var v = viennaParts(p.start_ts);
        moves[v.weekday][v.hour]++;
        nMoves++;
      });
    });
    (data.runs || []).forEach(function (r) {
      if (!r || r.voided || r.kind === 'legacy' || !inRange(r.run_ts, f)) return;
      var v = viennaParts(r.run_ts);
      runs[v.weekday][v.hour]++;
      nRuns++;
    });
    var total = grid();
    for (var d = 0; d < 7; d++) for (var h = 0; h < 24; h++) total[d][h] = moves[d][h] + runs[d][h];
    return { moves: moves, runs: runs, total: total, summary: { moves: nMoves, runs: nRuns } };
  }

  /* ================================================================== *
   * Edge Offset trend (film centering across lots)
   * ================================================================== */

  var EDGE_OF = { TL: { tb: 'T', lr: 'L' }, TR: { tb: 'T', lr: 'R' },
                  BL: { tb: 'B', lr: 'L' }, BR: { tb: 'B', lr: 'R' } };

  /**
   * Edge Offset results per lot, stage and side, and what they add up to.
   *
   * input: { lots, values (pet2edge_values), runs, pairs, settings }
   * f:     { from_ts, to_ts, project_id, buildup_id, lot_id,
   *          stage: 'output'|'dummy', side: 'front'|'back'|null (both), include_archived }
   *
   * A row is one complete side of one stage of one lot, dated by its latest
   * value. Targets and tolerance are the lot's own (the L/R target follows the
   * film width when pet_derive_lr_from_width is on), exactly as on the
   * measuring page. Edge deviations are value minus target per corner, so a
   * mean far from 0 is a steady offset and a large spread is random error.
   */
  function edgeOffset(input, f) {
    f = f || {};
    var settings = input.settings || {};
    var pairsById = {};
    (input.pairs || []).forEach(function (p) { pairsById[p.id] = p; });
    var widthByLot = {};
    (input.runs || []).forEach(function (r) {
      if (r.voided || widthByLot[r.lot_id] !== undefined) return;
      var pair = pairsById[r.pair_id];
      if (pair && isFiniteNumber(pair.film_width_mm)) widthByLot[r.lot_id] = pair.film_width_mm;
    });

    // values grouped per lot|stage|side, latest value wins per corner/edge
    var groups = {};
    (input.values || []).forEach(function (v) {
      if (v.voided || !EDGE_OF[v.corner] || (v.edge !== 'tb' && v.edge !== 'lr')) return;
      var k = v.lot_id + '|' + v.stage + '|' + v.side;
      var g = groups[k] || (groups[k] = { values: {}, ts: null, seen: {} });
      var ck = v.corner + v.edge;
      var t = toMs(v.ts);
      if (g.seen[ck] !== undefined && t !== null && t < g.seen[ck]) return;
      g.seen[ck] = t === null ? -Infinity : t;
      g.values[v.corner] = g.values[v.corner] || {};
      g.values[v.corner][v.edge] = isFiniteNumber(v.value_mm) ? v.value_mm : undefined;
      if (t !== null && (g.ts === null || t > toMs(g.ts))) g.ts = v.ts;
    });

    function lotSettings(lot) {
      if (!settings.pet_derive_lr_from_width || widthByLot[lot.id] === undefined) return settings;
      var d = deriveTargetLrMm(settings.pet_panel_width_mm, widthByLot[lot.id]);
      if (!isFiniteNumber(d)) return settings;
      var copy = {};
      Object.keys(settings).forEach(function (k) { copy[k] = settings[k]; });
      copy.pet_target_lr_mm = d;
      return copy;
    }

    function measure(lot, stage, side) {
      var g = groups[lot.id + '|' + stage + '|' + side];
      if (!g) return null;
      var tol = isFiniteNumber(lot.pet_tolerance_mm) ? lot.pet_tolerance_mm : settings.pet_default_tol_mm;
      var m = pet2edgeMetrics({ values: g.values, side: side, settings: lotSettings(lot), tolerance_mm: tol });
      if (!m.complete) return null;
      var dev = { T: [], B: [], L: [], R: [] };
      var worst = 0;
      m.checks.forEach(function (c) {
        dev[EDGE_OF[c.corner][c.edge]].push(c.deviation_mm);
        if (Math.abs(c.deviation_mm) > Math.abs(worst)) worst = c.deviation_mm;
      });
      return {
        lot_id: lot.id, project_id: lot.project_id || null, buildup_id: lot.buildup_id || null,
        stage: stage, side: side, ts: g.ts || lot.created_ts || null,
        x_mm: m.x_shift_mm, y_mm: m.y_shift_mm, skew_mrad: m.skew_mrad, pass: m.pass,
        tol_mm: isFiniteNumber(tol) ? tol : 2, worst_dev_mm: worst,
        fails: m.checks.filter(function (c) { return !c.pass; }).length,
        dev: dev
      };
    }

    var stage = f.stage || 'output';
    var sides = f.side ? [f.side] : ['front', 'back'];
    var lots = (input.lots || []).filter(function (l) {
      if (!f.include_archived && l.archived) return false;
      if (f.lot_id && l.id !== f.lot_id) return false;
      if (f.project_id && (l.project_id || 'none') !== f.project_id) return false;
      if (f.buildup_id && (l.buildup_id || 'none') !== f.buildup_id) return false;
      return true;
    });

    var rows = [], pairs = [];
    lots.forEach(function (lot) {
      sides.forEach(function (side) {
        var r = measure(lot, stage, side);
        if (r && (f.from_ts || f.to_ts ? inRange(r.ts, f) : true)) rows.push(r);
        // dummy panel vs lot output, same lot and side
        var d = measure(lot, 'dummy', side), o = measure(lot, 'output', side);
        if (d && o && (f.from_ts || f.to_ts ? inRange(o.ts, f) : true)) {
          pairs.push({ lot_id: lot.id, side: side, dummy_x_mm: d.x_mm, output_x_mm: o.x_mm,
                       dummy_y_mm: d.y_mm, output_y_mm: o.y_mm, dummy_pass: d.pass, output_pass: o.pass });
        }
      });
    });
    rows.sort(function (a, b) { return (toMs(a.ts) || 0) - (toMs(b.ts) || 0); });

    var edges = {};
    ['T', 'B', 'L', 'R'].forEach(function (e) {
      var xs = [];
      rows.forEach(function (r) { xs = xs.concat(r.dev[e]); });
      var sd = stdev(xs);
      var mu = mean(xs);
      edges[e] = { n: xs.length, mean_mm: mu, sd_mm: sd,
                   max_abs_mm: xs.reduce(function (m, x) { return Math.max(m, Math.abs(x)); }, 0),
                   // steady offset when the mean is larger than the scatter around it
                   offset: mu !== null && sd !== null && Math.abs(mu) > sd };
    });

    function passBy(key) {
      var by = {};
      rows.forEach(function (r) {
        var k = r[key] || 'none';
        var b = by[k] || (by[k] = { id: k, n: 0, passed: 0 });
        b.n++; if (r.pass) b.passed++;
      });
      return Object.keys(by).map(function (k) {
        by[k].pass_pct = by[k].passed / by[k].n * 100; return by[k];
      }).sort(function (a, b) { return a.pass_pct - b.pass_pct || b.n - a.n; });
    }

    var xs = rows.map(function (r) { return r.x_mm; }), ys = rows.map(function (r) { return r.y_mm; });
    var passed = rows.filter(function (r) { return r.pass; }).length;
    var agree = pairs.filter(function (p) { return p.dummy_pass === p.output_pass; }).length;
    var lotSet = {};
    rows.forEach(function (r) { lotSet[r.lot_id] = true; });
    return {
      rows: rows,
      edges: edges,
      by_buildup: passBy('buildup_id'),
      by_project: passBy('project_id'),
      dummy_vs_output: pairs,
      worst: rows.slice().sort(function (a, b) { return Math.abs(b.worst_dev_mm) - Math.abs(a.worst_dev_mm); }).slice(0, 10),
      summary: {
        n: rows.length, lots: Object.keys(lotSet).length, passed: passed,
        pass_pct: rows.length ? passed / rows.length * 100 : null,
        mean_x_mm: mean(xs), mean_y_mm: mean(ys), sd_x_mm: stdev(xs), sd_y_mm: stdev(ys),
        mean_abs_skew_mrad: mean(rows.map(function (r) { return Math.abs(r.skew_mrad); })),
        pairs: pairs.length,
        agree_pct: pairs.length ? agree / pairs.length * 100 : null,
        mean_abs_dx_mm: mean(pairs.map(function (p) { return Math.abs(p.output_x_mm - p.dummy_x_mm); })),
        mean_abs_dy_mm: mean(pairs.map(function (p) { return Math.abs(p.output_y_mm - p.dummy_y_mm); }))
      }
    };
  }

  /* ================================================================== *
   * Data readiness - what the charts have to work with
   * ================================================================== */

  function dataReadiness(data) {
    var runs = (data.usage_runs || []).filter(function (r) { return !r.voided; });
    var lots = (data.substrate_lots || []).filter(function (l) { return !l.archived; });
    return {
      runs_normal: runs.filter(function (r) { return r.kind !== 'legacy'; }).length,
      runs_legacy: runs.filter(function (r) { return r.kind === 'legacy'; }).length,
      measurements: (data.length_measurements || []).filter(function (m) {
        return !m.voided && m.kind !== 'legacy_correction' &&
               isFiniteNumber(m.measured_length_m) && isFiniteNumber(m.expected_length_m);
      }).length,
      lots: lots.length,
      lots_with_project: lots.filter(function (l) { return l.project_id; }).length,
      periods_normal: (data.condition_periods || []).filter(function (p) { return !p.voided && p.kind !== 'legacy'; }).length,
      periods_legacy: (data.condition_periods || []).filter(function (p) { return !p.voided && p.kind === 'legacy'; }).length,
      slot_changes: (data.audit_log || []).filter(function (a) {
        return a.entity === 'roll_pair' && a.field === 'slot_no';
      }).length
    };
  }

  var analytics = {
    viennaParts: viennaParts, viennaWeekKey: viennaWeekKey, viennaMonthKey: viennaMonthKey,
    median: median, mean: mean, stdev: stdev, histogram: histogram,
    periodsAt: periodsAt, floorLifeAt: floorLifeAt, expiryTs: expiryTs, freezerExits: freezerExits,
    lifeLostBySource: lifeLostBySource, thawCycles: thawCycles, lifeAtUse: lifeAtUse, expiredWaste: expiredWaste,
    materialUse: materialUse, stockForecast: stockForecast, calculatorBias: calculatorBias,
    thawToUse: thawToUse, roomHoursPerThaw: roomHoursPerThaw, slotOccupancy: slotOccupancy,
    activityHeatmap: activityHeatmap, dataReadiness: dataReadiness, edgeOffset: edgeOffset
  };

  return {
    CONDITIONS: CONDITIONS,
    STATUS_ORDER: STATUS_ORDER,
    toMs: toMs,
    hoursBetween: hoursBetween,
    maxHoursFor: maxHoursFor,
    consumedFraction: consumedFraction,
    floorLifePct: floorLifePct,
    timeLeftAtConditionH: timeLeftAtConditionH,
    roomEquivalentHLeft: roomEquivalentHLeft,
    periodImpactRoomH: periodImpactRoomH,
    openPeriod: openPeriod,
    currentCondition: currentCondition,
    statusFor: statusFor,
    worstStatus: worstStatus,
    pairSummary: pairSummary,
    lengthUsedForRunM: lengthUsedForRunM,
    runAffectsRoll: runAffectsRoll,
    remainingLengthM: remainingLengthM,
    calcRollLengthM: calcRollLengthM,
    pet2edgeMetrics: pet2edgeMetrics,
    pet2edgeDelta: pet2edgeDelta,
    deriveTargetLrMm: deriveTargetLrMm,
    floorLifeAt: floorLifeAt,
    analytics: analytics
  };
})();
