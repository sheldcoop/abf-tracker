/* COPY of the legacy js/importer.js, unchanged. */
/**
 * ABF Tracker v2 - importer.js
 *
 * One-time import of the old tool's "Backup All" CSV (spec §13).
 *
 * Pure functions: parse the file, then build a plan of records plus a report.
 * Nothing is written here - store.applyImport() does that in one save.
 *
 * The old format has two sections, and each material row repeats once per
 * history record:
 *   ===SECTION:MATERIALS===   24 columns
 *   ===SECTION:LOTS===        16 columns
 * Timestamps in it are epoch milliseconds, except createdAt, which is ISO.
 */
window.ABF = window.ABF || {};
window.ABF.importer = (function () {
  'use strict';

  var CORNERS = ['TL', 'TR', 'BL', 'BR'];

  /* ------------------------------------------------------------------ *
   * CSV parsing
   * ------------------------------------------------------------------ */

  /** Split CSV text into rows of fields. Handles quotes, "" and CRLF. */
  function parseCsv(text) {
    var rows = [], row = [], field = '', inQuotes = false;
    var clean = String(text).replace(/^﻿/, '');

    for (var i = 0; i < clean.length; i++) {
      var c = clean[i];
      if (inQuotes) {
        if (c === '"') {
          if (clean[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
        continue;
      }
      if (c === '"') { inQuotes = true; continue; }
      if (c === ',') { row.push(field); field = ''; continue; }
      if (c === '\r') continue;
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
      field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.length > 1 || (r[0] || '').trim() !== ''; });
  }

  /**
   * Read the backup into {materials, lots}.
   * A material is one roll with its records in file order.
   */
  function parse(text) {
    var rows = parseCsv(text);
    var matStart = -1, lotStart = -1;
    rows.forEach(function (r, i) {
      if ((r[0] || '').indexOf('===SECTION:MATERIALS===') === 0) matStart = i;
      if ((r[0] || '').indexOf('===SECTION:LOTS===') === 0) lotStart = i;
    });
    if (matStart === -1) {
      throw new Error('This is not a "Backup All" file: the ===SECTION:MATERIALS=== marker is missing.');
    }

    var matHeader = rows[matStart + 1] || [];
    var matRows = rows.slice(matStart + 2, lotStart === -1 ? rows.length : lotStart);
    var lotHeader = lotStart === -1 ? [] : (rows[lotStart + 1] || []);
    var lotRows = lotStart === -1 ? [] : rows.slice(lotStart + 2);

    function objOf(header, row) {
      var o = {};
      header.forEach(function (h, i) { o[h] = row[i] === undefined ? '' : row[i]; });
      return o;
    }

    var materials = {};   // old id -> {meta, records}
    var order = [];
    matRows.forEach(function (r) {
      if (!r.length || !(r[0] || '').trim()) return;
      var o = objOf(matHeader, r);
      var id = (o['ID'] || '').trim();
      if (!id) return;
      if (!materials[id]) { materials[id] = { id: id, meta: o, records: [] }; order.push(id); }
      if ((o['Record Env Label'] || '') !== '' || o['Record Is Penalty'] === 'true') {
        materials[id].records.push(o);
      }
    });
    order.forEach(function (id) {
      materials[id].records.sort(function (a, b) {
        return (parseInt(a['Record Index'], 10) || 0) - (parseInt(b['Record Index'], 10) || 0);
      });
    });

    var lots = lotRows.filter(function (r) { return (r[0] || '').trim(); })
      .map(function (r) { return objOf(lotHeader, r); });

    return { materials: order.map(function (id) { return materials[id]; }), lots: lots };
  }

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function num(v) {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    var n = parseFloat(v);
    return isFinite(n) ? n : null;
  }

  /** Epoch milliseconds -> UTC ISO string, the format we store. */
  function iso(ms) {
    var n = num(ms);
    return n === null ? null : new Date(n).toISOString();
  }

  /** The old tool appended " (synced)" to notes it copied to the partner roll. */
  function cleanNote(note) {
    return String(note || '').replace(/\s*\(synced\)\s*$/i, '').trim();
  }

  /** "6123-316-A38" -> "A". Used to re-pair rolls the old importer lost. */
  function abLetter(lot) {
    var m = /-([AB])\d+$/.exec(String(lot || ''));
    return m ? m[1] : null;
  }

  function condOf(envKey) {
    var k = String(envKey || '').toLowerCase();
    return (k === 'freezer' || k === 'fridge' || k === 'room') ? k : null;
  }

  /* ------------------------------------------------------------------ *
   * Grade mapping
   * ------------------------------------------------------------------ */

  /**
   * Legacy material type -> {family, abf_um}, one entry per distinct spelling.
   * The preview shows this so it can be corrected before anything is written.
   */
  function gradeMapping(parsed) {
    var store = window.ABF.store;
    var out = [];
    var seen = {};
    parsed.materials.forEach(function (m) {
      var legacy = (m.meta['Material Type'] || '').trim();
      if (!legacy || seen[legacy]) return;
      seen[legacy] = true;
      var g = store._pure.parseGradeName(legacy);
      out.push({
        legacy: legacy,
        family: g.family,
        abf_um: isNum(g.abf_um) ? g.abf_um : 20,
        rolls: 0
      });
    });
    parsed.materials.forEach(function (m) {
      var legacy = (m.meta['Material Type'] || '').trim();
      out.forEach(function (e) { if (e.legacy === legacy) e.rolls++; });
    });
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Plan
   * ------------------------------------------------------------------ */

  /**
   * Turn a parsed backup into records ready to write, plus a report.
   *
   * @param {Object} parsed  from parse()
   * @param {Object} data    the current abf_data.json contents
   * @param {Array}  mapping gradeMapping(), possibly corrected by the user
   * @param {Object} opts    {user_id, now_ts}
   */
  function buildPlan(parsed, data, mapping, opts) {
    var store = window.ABF.store;
    var o = opts || {};
    var user = o.user_id || null;
    var nowIso = new Date(o.now_ts || Date.now()).toISOString();

    var plan = {
      abf_grades: [], roll_pairs: [], rolls: [], condition_periods: [],
      substrate_lots: [], usage_runs: [], length_measurements: [],
      pet2edge_values: [], legacy_id_map: []
    };
    var report = {
      pairs: 0, repaired: 0, legacy_singles: 0, rolls: 0, periods: 0,
      thaw_penalties: 0, penalty_fallback: [], penalty_orphan: [],
      lots: 0, runs: 0, merged_links: 0, corrections: 0, pet2edge_values: 0,
      grades_new: [], skipped_existing: [], warnings: []
    };

    // Already imported? The legacy ID map is what makes a second run safe.
    var alreadyMapped = {};
    (data.legacy_id_map || []).forEach(function (m) { alreadyMapped[m.old_id] = m; });

    /* ---- grades ---- */
    var familyByLegacy = {}, thicknessByLegacy = {};
    var gradeIdByFamily = {};
    (data.abf_grades || []).forEach(function (g) { gradeIdByFamily[g.name] = g.id; });

    (mapping || []).forEach(function (m) {
      familyByLegacy[m.legacy] = m.family;
      thicknessByLegacy[m.legacy] = m.abf_um;
      if (gradeIdByFamily[m.family]) return;
      var id = store._pure.familyId(m.family);
      gradeIdByFamily[m.family] = id;
      plan.abf_grades.push({
        id: id, name: m.family, profile_id: null,
        abf_thickness_um: 20, pet_thickness_um: 52.33, active: true
      });
      report.grades_new.push(m.family);
    });

    /* ---- pairing ---- */
    var byOldId = {};
    parsed.materials.forEach(function (m) { byOldId[m.id] = m; });

    var groups = [];     // [{rolls: [material, ...], kind}]
    var assigned = {};

    parsed.materials.forEach(function (m) {
      if (assigned[m.id]) return;
      var partnerId = (m.meta['Paired Batch ID'] || '').trim();
      if (partnerId && byOldId[partnerId] && !assigned[partnerId]) {
        assigned[m.id] = assigned[partnerId] = true;
        groups.push({ rolls: [m, byOldId[partnerId]], kind: 'explicit' });
      } else if (partnerId && !byOldId[partnerId]) {
        assigned[m.id] = true;
        groups.push({ rolls: [m], kind: 'broken_link' });
        report.warnings.push('Roll ' + m.meta['LOT No'] + ' points at a partner that is not in the file.');
      }
    });

    // Re-pair the pairs the old importer lost: same material type and
    // createdAt, one A-lot and one B-lot (spec §13, v1.4).
    var buckets = {};
    parsed.materials.forEach(function (m) {
      if (assigned[m.id]) return;
      var key = (m.meta['Material Type'] || '') + '|' + (m.meta['Created At'] || '');
      (buckets[key] = buckets[key] || []).push(m);
    });
    Object.keys(buckets).forEach(function (key) {
      var list = buckets[key];
      var tops = list.filter(function (m) { return abLetter(m.meta['LOT No']) === 'A'; });
      var bots = list.filter(function (m) { return abLetter(m.meta['LOT No']) === 'B'; });
      while (tops.length && bots.length) {
        var t = tops.shift(), b = bots.shift();
        assigned[t.id] = assigned[b.id] = true;
        groups.push({ rolls: [t, b], kind: 'repaired' });
        report.repaired++;
      }
    });
    parsed.materials.forEach(function (m) {
      if (assigned[m.id]) return;
      assigned[m.id] = true;
      groups.push({ rolls: [m], kind: 'legacy_single' });
      report.legacy_singles++;
    });

    /* ---- pairs, rolls, periods ---- */
    var seqByDate = {};
    var pairIdByOldId = {};
    var rollIdByOldId = {};

    groups.forEach(function (group) {
      // Order Top first, then Bottom, using the old rollPosition or the lot letter.
      group.rolls.sort(function (a, b) {
        return positionOf(a) === 'T' ? -1 : positionOf(b) === 'T' ? 1 : 0;
      });
      var lead = group.rolls[0];

      if (group.rolls.every(function (m) { return alreadyMapped[m.id]; })) {
        report.skipped_existing.push(lead.meta['LOT No']);
        return;
      }

      var legacy = (lead.meta['Material Type'] || '').trim();
      var family = familyByLegacy[legacy] || 'Unknown';
      var createdMs = Date.parse(lead.meta['Created At']) || firstStart(lead) || Date.now();
      var ymd = viennaYmd(createdMs);
      seqByDate[ymd] = (seqByDate[ymd] || startSeq(data, ymd)) + 1;
      var pairId = 'ABF-' + ymd + '-' + String(seqByDate[ymd]).padStart(2, '0');

      var archived = String(lead.meta['Archived']).toLowerCase() === 'true';
      var pair = {
        id: pairId,
        grade_id: gradeIdByFamily[family] || store._pure.familyId(family),
        film_width_mm: num(lead.meta['Film Width']) || 488,
        abf_thickness_um: thicknessByLegacy[legacy] || 20,
        pet_thickness_um: 52.33,
        location_id: null, slot_no: null,
        legacy_single: group.rolls.length < 2,
        note: group.kind === 'repaired' ? 'Re-paired on import' : '',
        archived: archived, archive_reason: archived ? 'Imported as archived' : null,
        archived_ts: null,
        created_ts: new Date(createdMs).toISOString(), created_by: user, version: 1
      };
      plan.roll_pairs.push(pair);
      report.pairs++;

      group.rolls.forEach(function (m) {
        var position = group.rolls.length < 2 ? 'S' : positionOf(m);
        var rollId = pairId + '-' + position;
        pairIdByOldId[m.id] = pairId;
        rollIdByOldId[m.id] = rollId;

        var initial = num(m.meta['Initial Length']);
        if (initial === null) {
          initial = num(m.meta['Remaining Meters']);
          report.warnings.push('Roll ' + m.meta['LOT No'] +
            ' had no initial length; the remaining ' + initial + ' m was used instead.');
        }
        plan.rolls.push({
          id: rollId, pair_id: pairId, position: position,
          supplier_lot_no: (m.meta['LOT No'] || '').trim(),
          initial_length_m: initial === null ? 0 : initial,
          archived: archived, version: 1
        });
        report.rolls++;
        plan.legacy_id_map.push({ old_id: m.id, new_entity: 'roll', new_id: rollId });

        buildPeriods(m, rollId, archived, pair, plan, report, user);
      });
    });

    /* ---- lots ---- */
    var lotIdByOldId = {};
    parsed.lots.forEach(function (l) {
      var oldId = (l['ID'] || '').trim();
      if (!oldId) return;
      if (alreadyMapped[oldId]) { lotIdByOldId[oldId] = alreadyMapped[oldId].new_id; return; }

      var id = 'lot_' + oldId.replace(/[^a-zA-Z0-9]/g, '').slice(-12);
      lotIdByOldId[oldId] = id;
      var created = l['Created At'] || nowIso;

      // A trailing "BU3" is a build-up, not part of the number. A dot suffix
      // like ".02" IS part of the number and stays.
      var split = splitBuildup(l['Name'] || oldId, data);
      if (split.buildup_code && !split.buildup_id) {
        report.warnings.push('Lot ' + split.name + ' names build-up ' + split.buildup_code +
                             ', which is not in the admin list. Add it in Settings, then set it on the lot.');
      }

      plan.substrate_lots.push({
        id: id, name: split.name,
        project_id: null, buildup_id: split.buildup_id,
        lot_date: String(created).slice(0, 10), seq_no: null,
        panels_planned: num(l['Panels']) || 0, setups_planned: num(l['Setups']) || 0,
        panel_size: '', panel_material: '', customer_doe_id: '',
        description: (l['Description'] || '').trim(),
        pet_tolerance_mm: num(l['Allowed Deviation']) === null ? 2 : num(l['Allowed Deviation']),
        legacy_name: true,
        archived: String(l['Archived']).toLowerCase() === 'true',
        created_ts: created, created_by: user, version: 1
      });
      report.lots++;
      plan.legacy_id_map.push({ old_id: oldId, new_entity: 'substrate_lot', new_id: id });

      buildPet2Edge(l, id, created, plan, report, user);
    });

    // Stripping the build-up out of the name can leave two lots with the same
    // number. That is legitimate - the build-up tells them apart - but it must
    // be said out loud, not discovered later.
    var nameCounts = {};
    plan.substrate_lots.forEach(function (l) {
      nameCounts[l.name] = (nameCounts[l.name] || 0) + 1;
    });
    Object.keys(nameCounts).forEach(function (name) {
      if (nameCounts[name] < 2) return;
      report.warnings.push(nameCounts[name] + ' lots are now called "' + name +
        '". Their build-up is what tells them apart; rename one if that is not what you want.');
    });

    /* ---- usage runs: ONE per (pair, lot), never one per link ---- */
    var runKeys = {};
    parsed.materials.forEach(function (m) {
      var pairId = pairIdByOldId[m.id];
      if (!pairId) return;
      var position = (rollIdByOldId[m.id] || '').slice(-1);
      var links = String(m.meta['Linked Lot IDs'] || '').split(';')
        .map(function (s) { return s.trim(); }).filter(Boolean);

      links.forEach(function (oldLotId) {
        var lotId = lotIdByOldId[oldLotId];
        if (!lotId) {
          report.warnings.push('Roll ' + m.meta['LOT No'] + ' links to lot ' + oldLotId +
                               ', which is not in the file.');
          return;
        }
        var key = pairId + '|' + lotId;
        if (runKeys[key]) {
          runKeys[key].positions[position] = true;
          report.merged_links++;
          return;
        }
        var lot = plan.substrate_lots.filter(function (x) { return x.id === lotId; })[0] || {};
        var run = {
          id: 'run_' + key.replace(/[^a-zA-Z0-9]/g, '').slice(-16),
          pair_id: pairId, rolls_affected: 'both', lot_id: lotId,
          panels: lot.panels_planned || 0, setups: lot.setups_planned || 0,
          m_per_panel: 0.5, m_per_setup: 1.0,
          length_used_m: (lot.panels_planned || 0) * 0.5 + (lot.setups_planned || 0) * 1.0,
          // Old links carry no timestamp, so the lot's createdAt is used.
          run_ts: lot.created_ts || nowIso,
          note: 'Imported link', kind: 'legacy',
          voided: false, void_reason: null, created_by: user, version: 1
        };
        runKeys[key] = { run: run, positions: {} };
        runKeys[key].positions[position] = true;
        plan.usage_runs.push(run);
        report.runs++;
      });
    });

    // A link on only one roll of a pair deducts from that roll alone.
    Object.keys(runKeys).forEach(function (key) {
      var entry = runKeys[key];
      var positions = Object.keys(entry.positions);
      if (positions.length === 1 && positions[0] !== 'S') entry.run.rolls_affected = positions[0];
    });

    /* ---- length corrections ---- */
    parsed.materials.forEach(function (m) {
      var rollId = rollIdByOldId[m.id];
      if (!rollId) return;
      var roll = plan.rolls.filter(function (r) { return r.id === rollId; })[0];
      if (!roll) return;

      var remaining = num(m.meta['Remaining Meters']);
      if (remaining === null) return;

      var used = 0;
      plan.usage_runs.forEach(function (run) {
        if (run.pair_id !== roll.pair_id) return;
        if (run.rolls_affected !== 'both' && run.rolls_affected !== roll.position) return;
        used += run.length_used_m;
      });

      var expected = roll.initial_length_m - used;
      if (Math.abs(expected - remaining) < 0.005) return;

      plan.length_measurements.push({
        id: 'len_' + rollId.replace(/[^a-zA-Z0-9]/g, '').slice(-16),
        roll_id: rollId, radial_thickness_mm: null,
        core_id_mm: null, abf_um: null, pet_um: null,
        measured_length_m: remaining, expected_length_m: expected,
        ts: nowIso, note: 'Legacy correction: the old tool held ' + remaining +
                          ' m where initial minus usage gives ' + expected.toFixed(2) + ' m.',
        kind: 'legacy_correction', voided: false, void_reason: null,
        created_by: user, version: 1
      });
      report.corrections++;
      if (expected < 0) {
        report.warnings.push('Roll ' + roll.supplier_lot_no +
          ' consumes more than its initial length (' + expected.toFixed(2) + ' m).');
      }
    });

    return { plan: plan, report: report };
  }

  /* ------------------------------------------------------------------ *
   * Periods and penalties
   * ------------------------------------------------------------------ */

  function buildPeriods(m, rollId, archived, pair, plan, report, user) {
    var records = m.records;
    var periods = [];

    records.forEach(function (r, index) {
      if (String(r['Record Is Penalty']).toLowerCase() === 'true') return;
      var start = iso(r['Record Start Time']);
      if (!start) return;
      var condition = condOf(r['Record Env Key']);
      if (!condition) {
        report.warnings.push('Roll ' + m.meta['LOT No'] + ' record ' + index +
                             ' has an unknown environment and was skipped.');
        return;
      }
      periods.push({
        id: rollId + '_p' + index,
        roll_id: rollId, condition: condition,
        start_ts: start, end_ts: iso(r['Record End Time']),
        thaw_penalty: 0, note: cleanNote(r['Record Note']),
        kind: 'legacy', voided: false, void_reason: null,
        created_by: user, version: 1,
        _recordIndex: index
      });
    });

    // The open period comes from currentState / stateStartTime. Without it a
    // roll has no current condition and its floor life stops moving.
    if (!archived) {
      var state = condOf(m.meta['Current State']) || 'freezer';
      var startMs = num(m.meta['State Start Time']);
      var startIso = startMs !== null ? new Date(startMs).toISOString()
                   : (periods.length ? periods[periods.length - 1].end_ts : null);
      if (startIso) {
        periods.push({
          id: rollId + '_open', roll_id: rollId, condition: state,
          start_ts: startIso, end_ts: null, thaw_penalty: 0, note: '',
          kind: 'legacy', voided: false, void_reason: null,
          created_by: user, version: 1, _recordIndex: 9999
        });
      } else {
        report.warnings.push('Roll ' + m.meta['LOT No'] + ' has no current state; no open period was made.');
      }
    } else {
      // Archived: close at the last period end time, and that is archived_ts.
      var ends = periods.map(function (p) { return p.end_ts; }).filter(Boolean).sort();
      if (ends.length && !pair.archived_ts) pair.archived_ts = ends[ends.length - 1];
    }

    // Penalties attach to the period that starts where the preceding
    // non-penalty record ends; otherwise the next period; otherwise the
    // period being closed (spec §13, v1.4).
    records.forEach(function (r, index) {
      if (String(r['Record Is Penalty']).toLowerCase() !== 'true') return;
      report.thaw_penalties++;

      var previousEnd = null;
      for (var i = index - 1; i >= 0; i--) {
        if (String(records[i]['Record Is Penalty']).toLowerCase() === 'true') continue;
        previousEnd = iso(records[i]['Record End Time']);
        break;
      }

      var target = previousEnd
        ? periods.filter(function (p) { return p.start_ts === previousEnd; })[0]
        : null;

      if (!target) {
        var next = periods.filter(function (p) { return p._recordIndex > index; })
          .sort(function (a, b) { return a._recordIndex - b._recordIndex; })[0];
        if (next) {
          target = next;
          report.penalty_fallback.push(m.meta['LOT No'] + ' #' + index);
        }
      }
      if (!target) {
        target = periods[periods.length - 1];
        if (target) report.penalty_orphan.push(m.meta['LOT No'] + ' #' + index);
      }
      if (target) target.thaw_penalty += 1;
      else report.warnings.push('Roll ' + m.meta['LOT No'] + ' penalty ' + index + ' could not be attached.');
    });

    periods.forEach(function (p) {
      delete p._recordIndex;
      plan.condition_periods.push(p);
      report.periods++;
    });

    // Gaps and overlaps are imported as they are, and only reported (spec §19.9).
    var sorted = plan.condition_periods.filter(function (p) {
      return p.roll_id === rollId && p.end_ts;
    }).sort(function (a, b) { return a.start_ts < b.start_ts ? -1 : 1; });

    for (var k = 0; k + 1 < sorted.length; k++) {
      var a = sorted[k], b = sorted[k + 1];
      if (b.start_ts > a.end_ts) {
        report.warnings.push('Gap on ' + m.meta['LOT No'] + ': ' + a.end_ts + ' to ' + b.start_ts + '.');
      } else if (b.start_ts < a.end_ts) {
        report.warnings.push('Overlap on ' + m.meta['LOT No'] + ': ' + b.start_ts + ' before ' + a.end_ts + '.');
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * PET2EDGE
   * ------------------------------------------------------------------ */

  /**
   * Legacy PET2EDGE lands in the Output stage, kind = legacy.
   * Top corners are stored [T/B, L/R]; BOTTOM corners are [L/R, T/B] - the old
   * UI put the inputs that way round (spec §13).
   */
  function buildPet2Edge(l, lotId, created, plan, report, user) {
    ['front', 'back'].forEach(function (side) {
      CORNERS.forEach(function (corner) {
        var header = 'PET2EDGE ' + (side === 'front' ? 'Front ' : 'Back ') + corner;
        var raw = l[header];
        if (!raw) return;
        var parts = String(raw).split('|');
        if (parts.length !== 2) return;
        var a = num(parts[0]), b = num(parts[1]);
        if (a === null || b === null) return;

        var tb = corner[0] === 'T' ? a : b;
        var lr = corner[0] === 'T' ? b : a;

        [['tb', tb], ['lr', lr]].forEach(function (pair) {
          plan.pet2edge_values.push({
            id: 'p2e_' + lotId + '_' + side + '_' + corner + '_' + pair[0],
            lot_id: lotId, stage: 'output', side: side, corner: corner,
            edge: pair[0], value_mm: pair[1], ts: created, kind: 'legacy',
            voided: false, void_reason: null, created_by: user, version: 1
          });
          report.pet2edge_values++;
        });
      });
    });
  }

  /**
   * Split a legacy lot name into its number and its build-up.
   *   "607000019448 BU3"   -> {name: "607000019448", buildup_code: "BU-03"}
   *   "607000019501.02"    -> {name: "607000019501.02"}  (the dot stays)
   * The build-up is only linked when that code already exists in the admin list.
   */
  function splitBuildup(rawName, data) {
    var name = String(rawName || '').trim();
    var m = /^(.*?)[\s_-]+BU[\s_-]?0*(\d{1,2})$/i.exec(name);
    if (!m) return { name: name, buildup_code: null, buildup_id: null };

    var code = 'BU-' + String(m[2]).padStart(2, '0');
    var row = (data.buildups || []).filter(function (b) { return b.code === code; })[0];
    return {
      name: m[1].trim(),
      buildup_code: code,
      buildup_id: row ? row.id : null
    };
  }

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */

  function positionOf(m) {
    var p = String(m.meta['Roll Position'] || '').toLowerCase();
    if (p === 'top') return 'T';
    if (p === 'bottom') return 'B';
    var letter = abLetter(m.meta['LOT No']);
    return letter === 'B' ? 'B' : 'T';
  }

  function firstStart(m) {
    for (var i = 0; i < m.records.length; i++) {
      var v = num(m.records[i]['Record Start Time']);
      if (v !== null) return v;
    }
    return null;
  }

  function viennaYmd(ms) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Vienna', year: '2-digit', month: '2-digit', day: '2-digit'
    }).format(new Date(ms)).replace(/-/g, '');
  }

  /** Highest NN already used for that day, so imported IDs never collide. */
  function startSeq(data, ymd) {
    var prefix = 'ABF-' + ymd + '-';
    var max = 0;
    (data.roll_pairs || []).forEach(function (p) {
      if (String(p.id).indexOf(prefix) !== 0) return;
      var n = parseInt(String(p.id).slice(prefix.length), 10);
      if (!isNaN(n) && n > max) max = n;
    });
    return max;
  }

  return {
    parse: parse,
    parseCsv: parseCsv,
    gradeMapping: gradeMapping,
    buildPlan: buildPlan,
    _pure: { cleanNote: cleanNote, abLetter: abLetter, viennaYmd: viennaYmd,
             splitBuildup: splitBuildup }
  };
})();
