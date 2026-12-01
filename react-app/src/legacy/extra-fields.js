/**
 * ABF Tracker v2 - extra-fields.js
 *
 * Admin-defined fields on a lot (Settings > Lists > Lot fields), after the
 * metrology tracker's lot fields. Pure logic, no DOM, no store: the store
 * calls normalizeExtra() on every lot write, the lots view builds the inputs
 * and shows answerText().
 *
 * A field: {id, label, type, required, help, unit, min, max,
 *           choices: [{id, label, active}], active, sort, version}
 * An answer is stored by field ID on lot.extra; a choice answer by choice ID,
 * so renames never break history. Types: text, longtext, number, choice,
 * multichoice, yesno, date.
 */
window.ABF = window.ABF || {};
window.ABF.extraFields = (function () {
  'use strict';

  var TYPES = ['text', 'longtext', 'number', 'choice', 'multichoice', 'yesno', 'date'];

  var TYPE_LABEL = {
    text: 'Text', longtext: 'Long text', number: 'Number', choice: 'Choice',
    multichoice: 'Several choices', yesno: 'Yes / No', date: 'Date'
  };

  function FieldError(message) {
    var e = new Error(message);
    e.name = 'FieldError';
    e.code = 'validation';
    return e;
  }

  function fail(message) { throw FieldError(message); }

  function isEmptyAnswer(v) {
    return v === undefined || v === null || v === '' ||
      (Array.isArray(v) && v.length === 0);
  }

  function choiceLabel(f, id) {
    var c = (f.choices || []).filter(function (x) { return x.id === id; })[0];
    return c ? c.label : '?';
  }

  /** An answer as display text: choice labels, Yes/No, value (+ unit) otherwise. */
  function answerText(f, v) {
    if (isEmptyAnswer(v)) return '';
    if (f.type === 'choice') return choiceLabel(f, v);
    if (f.type === 'multichoice') return v.map(function (id) { return choiceLabel(f, id); }).join(', ');
    if (f.type === 'yesno') return v ? 'Yes' : 'No';
    if (f.type === 'number') return String(v) + (f.unit ? ' ' + f.unit : '');
    return String(v);
  }

  /** The fields to show: active ones, plus hidden ones that already have an answer. */
  function shownFields(fields, extra) {
    var ex = extra || {};
    return (fields || []).filter(function (f) {
      return f.active !== false || !isEmptyAnswer(ex[f.id]);
    });
  }

  function liveChoices(f, current) {
    var cur = current === undefined ? [] : (Array.isArray(current) ? current : [current]);
    return (f.choices || []).filter(function (c) {
      return c.active !== false || cur.indexOf(c.id) !== -1;
    });
  }

  /**
   * One raw form value -> the stored answer. Throws FieldError naming the
   * field label, so the dialog can show it as-is.
   */
  function normalizeAnswer(f, raw) {
    var label = '"' + f.label + '"';
    var empty = isEmptyAnswer(raw) ||
      (f.type === 'number' && (raw === '' || raw === null || raw === undefined));
    if (empty) {
      if (f.required) fail(label + ' is required');
      return f.type === 'multichoice' ? [] : null;
    }
    switch (f.type) {
      case 'text':
      case 'longtext': {
        var s = String(raw);
        return s;
      }
      case 'number': {
        var n = typeof raw === 'number' ? raw : Number(raw);
        if (!isFinite(n)) fail(label + ' must be a number');
        if (f.min !== null && f.min !== undefined && f.min !== '' && n < f.min) {
          fail(label + ' must be ' + f.min + (f.unit ? ' ' + f.unit : '') + ' or more');
        }
        if (f.max !== null && f.max !== undefined && f.max !== '' && n > f.max) {
          fail(label + ' must be ' + f.max + (f.unit ? ' ' + f.unit : '') + ' or less');
        }
        return n;
      }
      case 'choice': {
        var ok = liveChoices(f, raw).filter(function (c) { return c.id === raw; })[0];
        if (!ok) fail(label + ' has an unknown choice');
        return raw;
      }
      case 'multichoice': {
        var arr = Array.isArray(raw) ? raw : [raw];
        var live = liveChoices(f, arr);
        arr.forEach(function (id) {
          if (!live.filter(function (c) { return c.id === id; })[0]) {
            fail(label + ' has an unknown choice');
          }
        });
        return arr;
      }
      case 'yesno': {
        if (raw === true || raw === 'yes') return true;
        if (raw === false || raw === 'no') return false;
        fail(label + ' must be Yes or No');
        return null;
      }
      case 'date': {
        var d = String(raw);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(label + ' must be a date');
        return d;
      }
      default:
        fail('Unknown field type for ' + label);
        return null;
    }
  }

  /**
   * Raw answers {field id: value} -> stored answers. Only fields on the form
   * (shownFields) are read; anything else on the lot is kept by the caller.
   * Empty answers are dropped, except multichoice [] which stays [].
   */
  function normalizeExtra(fields, raw) {
    var out = {};
    shownFields(fields, raw).forEach(function (f) {
      var v = normalizeAnswer(f, (raw || {})[f.id]);
      if (f.type === 'multichoice' || !isEmptyAnswer(v)) out[f.id] = v;
    });
    return out;
  }

  /**
   * Check an admin's field definition (from the Settings dialog). Returns an
   * error string, or null when it can be saved.
   */
  function checkFieldDef(d) {
    if (!d || typeof d.label !== 'string' || !d.label.trim()) return 'Enter a label';
    if (TYPES.indexOf(d.type) === -1) return 'Pick a field type';
    if ((d.type === 'choice' || d.type === 'multichoice') &&
        (!Array.isArray(d.choiceLabels) || !d.choiceLabels.filter(function (s) {
          var name = (s && typeof s === 'object') ? s.label : s;
          return String(name == null ? '' : name).trim() !== '';
        }).length)) {
      return 'Enter at least one choice, one per line';
    }
    if (d.type === 'number' && d.min !== '' && d.min !== null && d.min !== undefined &&
        d.max !== '' && d.max !== null && d.max !== undefined && Number(d.min) > Number(d.max)) {
      return 'Min must not be more than max';
    }
    return null;
  }

  return {
    TYPES: TYPES,
    TYPE_LABEL: TYPE_LABEL,
    isEmptyAnswer: isEmptyAnswer,
    answerText: answerText,
    shownFields: shownFields,
    liveChoices: liveChoices,
    normalizeAnswer: normalizeAnswer,
    normalizeExtra: normalizeExtra,
    checkFieldDef: checkFieldDef
  };
})();
