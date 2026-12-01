/* COPY of the legacy js/exporter.js, unchanged (the React app calls exportTables/exportAll; its buttons are not used). */
/**
 * ABF Tracker v2 - exporter.js
 *
 * Export any list to a spreadsheet (spec §13).
 *
 * If vendor/xlsx.full.min.js is present, a real .xlsx workbook is written
 * with one sheet per table. Without it the same data is written as CSV, which
 * Excel opens directly - so the button never simply fails.
 */
window.ABF = window.ABF || {};
window.ABF.exporter = (function () {
  'use strict';

  var store = window.ABF.store;
  var ui = window.ABF.ui;
  var domain = window.ABF.domain;

  function hasXlsx() { return typeof window.XLSX !== 'undefined'; }

  /* ------------------------------------------------------------------ *
   * Table builders - each returns {name, rows: [[header...], [cells...]]}
   * ------------------------------------------------------------------ */

  function tablePairs() {
    var data = store.data();
    var settings = store.settingsObject();
    var now = Date.now();
    var rows = [['Pair ID', 'Grade', 'ABF um', 'PET um', 'Film width mm', 'Status',
                 'Floor life %', 'Condition', 'Time left h', 'Room-equivalent h',
                 'Remaining length m', 'Archived', 'Created']];

    data.roll_pairs.forEach(function (pair) {
      var profile = store.profileForGrade(pair.grade_id);
      var t = store.thicknessesForPair(pair);
      store.rollsOfPair(pair.id).forEach(function (roll) {
        var periods = store.periodsOfRoll(roll.id);
        var pct = profile ? domain.floorLifePct(periods, profile, now) : null;
        var cond = domain.currentCondition(periods);
        var len = domain.remainingLengthM({
          initial_length_m: roll.initial_length_m,
          measurements: data.length_measurements.filter(function (m) { return m.roll_id === roll.id; }),
          runs: data.usage_runs.filter(function (r) { return r.pair_id === pair.id; }),
          position: roll.position, settings: settings
        });
        var st = domain.statusFor({ floor_life_pct: pct === null ? 100 : pct,
                                    remaining_length_m: len.remaining_m, settings: settings });
        rows.push([
          roll.id, gradeName(pair), t.abf_um, t.pet_um, pair.film_width_mm,
          ui.STATUS_LABEL[st.status], round(pct, 1),
          cond ? ui.CONDITION_LABEL[cond] : '',
          (profile && cond) ? round(domain.timeLeftAtConditionH(periods, profile, cond, now), 1) : '',
          profile ? round(domain.roomEquivalentHLeft(periods, profile, now), 1) : '',
          round(len.remaining_m, 2), pair.archived ? 'yes' : 'no',
          ui.formatTs(pair.created_ts)
        ]);
      });
    });
    return { name: 'Pairs', rows: rows };
  }

  function tableHistory() {
    var data = store.data();
    var rows = [['Roll', 'Condition', 'Start', 'End', 'Real hours', 'Thaw penalties',
                 'Kind', 'Voided', 'Void reason', 'Note']];
    data.condition_periods.forEach(function (p) {
      rows.push([
        p.roll_id, ui.CONDITION_LABEL[p.condition] || p.condition,
        ui.formatTs(p.start_ts), p.end_ts ? ui.formatTs(p.end_ts) : 'open',
        round(domain.hoursBetween(p.start_ts, p.end_ts || new Date().toISOString()), 2),
        p.thaw_penalty || 0, p.kind || 'normal', p.voided ? 'yes' : 'no',
        p.void_reason || '', p.note || ''
      ]);
    });
    return { name: 'History', rows: rows };
  }

  function tableLots() {
    var data = store.data();
    var rows = [['Lot', 'Project', 'Build-up', 'Description', 'Panels planned',
                 'Setups planned', 'ABF used m', 'Panel size', 'Panel material',
                 'Customer / DOE', 'Edge Offset tolerance mm', 'Legacy name', 'Created']];
    data.substrate_lots.forEach(function (lot) {
      var used = data.usage_runs.filter(function (r) { return !r.voided && r.lot_id === lot.id; })
        .reduce(function (sum, r) { return sum + (r.length_used_m || 0); }, 0);
      rows.push([
        lot.name, codeOf('projects', lot.project_id), codeOf('buildups', lot.buildup_id),
        lot.description || '', lot.panels_planned, lot.setups_planned, round(used, 2),
        lot.panel_size || '', lot.panel_material || '', lot.customer_doe_id || '',
        lot.pet_tolerance_mm, lot.legacy_name ? 'yes' : 'no', ui.formatTs(lot.created_ts)
      ]);
    });
    return { name: 'Lots', rows: rows };
  }

  function tableUsage() {
    var data = store.data();
    var rows = [['When', 'Pair', 'Lot', 'Rolls', 'Panels', 'Setups',
                 'm per panel', 'm per setup', 'Used m', 'Kind', 'Voided', 'Note']];
    data.usage_runs.forEach(function (run) {
      var lot = store.byId('substrate_lots', run.lot_id);
      rows.push([
        ui.formatTs(run.run_ts), run.pair_id, lot ? lot.name : run.lot_id,
        run.rolls_affected, run.panels, run.setups, run.m_per_panel, run.m_per_setup,
        round(run.length_used_m, 2), run.kind || 'normal',
        run.voided ? 'yes' : 'no', run.note || ''
      ]);
    });
    return { name: 'Usage', rows: rows };
  }

  function tablePet2Edge() {
    var data = store.data();
    var rows = [['Lot', 'Stage', 'Side', 'Corner', 'Edge', 'Value mm', 'When', 'Kind', 'Voided']];
    data.pet2edge_values.forEach(function (v) {
      var lot = store.byId('substrate_lots', v.lot_id);
      rows.push([
        lot ? lot.name : v.lot_id, v.stage, v.side, v.corner,
        v.edge === 'tb' ? 'T/B' : 'L/R', v.value_mm, ui.formatTs(v.ts),
        v.kind || 'normal', v.voided ? 'yes' : 'no'
      ]);
    });
    return { name: 'Edge Offset', rows: rows };
  }

  function tableMeasurements() {
    var rows = [['When', 'Roll', 'Radial mm', 'Core ID mm', 'ABF um', 'PET um',
                 'Measured m', 'Expected m', 'Difference m', 'Kind', 'Voided', 'Note']];
    store.data().length_measurements.forEach(function (m) {
      var diff = (m.expected_length_m === null || m.expected_length_m === undefined)
        ? '' : round(m.measured_length_m - m.expected_length_m, 2);
      rows.push([
        ui.formatTs(m.ts), m.roll_id, m.radial_thickness_mm, m.core_id_mm, m.abf_um, m.pet_um,
        round(m.measured_length_m, 2), m.expected_length_m === null ? '' : round(m.expected_length_m, 2),
        diff, m.kind || 'normal', m.voided ? 'yes' : 'no', m.note || ''
      ]);
    });
    return { name: 'Measurements', rows: rows };
  }

  function tableAudit() {
    var rows = [['When', 'User', 'Entity', 'ID', 'Action', 'Field', 'Old', 'New', 'Reason']];
    store.data().audit_log.forEach(function (e) {
      rows.push([
        ui.formatTs(e.ts), store.userDisplayName(e.user_id),
        e.entity, e.entity_id, e.action, e.field || '',
        plain(e.old_value), plain(e.new_value), e.reason || ''
      ]);
    });
    return { name: 'Audit', rows: rows };
  }

  var TABLES = {
    pairs: tablePairs, history: tableHistory, lots: tableLots, usage: tableUsage,
    pet2edge: tablePet2Edge, measurements: tableMeasurements, audit: tableAudit
  };

  /* ------------------------------------------------------------------ *
   * Writing
   * ------------------------------------------------------------------ */

  /** Export one table, or several sheets when SheetJS is available. */
  function exportTables(keys, filename) {
    var list = (Array.isArray(keys) ? keys : [keys]).filter(function (k) { return TABLES[k]; });
    if (!list.length) throw new Error('Nothing to export.');
    var tables = list.map(function (k) { return TABLES[k](); });
    var base = filename || ('abf_' + list.join('_') + '_' + store._pure.viennaDate());

    if (hasXlsx()) {
      var wb = window.XLSX.utils.book_new();
      tables.forEach(function (t) {
        window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(t.rows), t.name);
      });
      window.XLSX.writeFile(wb, base + '.xlsx');
      return { format: 'xlsx', sheets: tables.length };
    }

    // No SheetJS: one CSV per table, Excel-readable (BOM + CRLF).
    tables.forEach(function (t) {
      download(csvOf(t.rows), tables.length > 1 ? base + '_' + t.name + '.csv' : base + '.csv',
               'text/csv;charset=utf-8;');
    });
    return { format: 'csv', sheets: tables.length };
  }

  function exportAll() {
    return exportTables(Object.keys(TABLES), 'abf_export_' + store._pure.viennaDate());
  }

  function csvOf(rows) {
    return '﻿' + rows.map(function (row) {
      return row.map(function (cell) {
        if (cell === null || cell === undefined) return '';
        var s = String(cell);
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }

  function download(content, filename, type) {
    var blob = new Blob([content], { type: type || 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  }

  /**
   * Export any rows: name = sheet / file name, rows = [[header...], [cells...]].
   * Same rule as the lists: .xlsx with SheetJS, else CSV Excel opens directly.
   */
  function exportRows(name, rows, filename) {
    if (!rows || rows.length < 2) throw new Error('Nothing to export.');
    var base = filename || ('abf_' + String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + store._pure.viennaDate());
    if (hasXlsx()) {
      var wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(rows), String(name).slice(0, 31));
      window.XLSX.writeFile(wb, base + '.xlsx');
      return { format: 'xlsx', rows: rows.length - 1 };
    }
    download(csvOf(rows), base + '.csv', 'text/csv;charset=utf-8;');
    return { format: 'csv', rows: rows.length - 1 };
  }

  /** A small "Export" button for one chart's table; getRows() builds it on click. */
  function rowsButton(name, getRows) {
    return ui.el('button', {
      class: 'btn btn-sm', type: 'button',
      title: (hasXlsx() ? 'Download this table as Excel' : 'Download this table as CSV (Excel opens it)'),
      onclick: function () {
        try {
          var out = exportRows(name, getRows());
          ui.toast({ kind: 'success', message: out.rows + ' rows downloaded as ' + out.format.toUpperCase() + '.' });
        } catch (err) {
          ui.toastError('Export failed: ' + err.message, err);
        }
      }
    }, [ui.icon('download', 14), hasXlsx() ? 'Export xlsx' : 'Export']);
  }

  /** A "Download" button for a list page. */
  function button(keys, label) {
    return ui.el('button', {
      class: 'btn', type: 'button',
      title: hasXlsx() ? 'Download as Excel workbook' : 'Download as CSV (Excel opens it directly)',
      onclick: function () {
        try {
          var out = exportTables(keys);
          ui.toast({ kind: 'success', message: 'Downloaded as ' + out.format.toUpperCase() + '.' });
        } catch (e) {
          ui.toastError('Export failed: ' + e.message, e);
        }
      }
    }, [ui.icon('download', 15), label || 'Export']);
  }

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */

  function gradeName(pair) {
    var g = store.byId('abf_grades', pair.grade_id);
    return g ? g.name : '';
  }

  function codeOf(collection, id) {
    if (!id) return '';
    var row = store.byId(collection, id);
    return row ? row.code : '';
  }

  function round(v, d) {
    if (v === null || v === undefined || !isFinite(v)) return '';
    var f = Math.pow(10, d);
    return Math.round(v * f) / f;
  }

  function plain(v) {
    if (v === null || v === undefined) return '';
    return typeof v === 'string' ? v : JSON.stringify(v);
  }

  return {
    TABLES: Object.keys(TABLES),
    hasXlsx: hasXlsx,
    exportTables: exportTables,
    exportAll: exportAll,
    exportRows: exportRows,
    rowsButton: rowsButton,
    button: button,
    csvOf: csvOf,
    download: download
  };
})();
