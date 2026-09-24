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
    deriveTargetLrMm: deriveTargetLrMm
  };
})();
