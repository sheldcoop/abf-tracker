/*
 * COPY of the legacy js/store.js (the HTML app's write rules), used by the React app.
 * Changes, all marked "REACT:":
 *  - the `_react_attach` seam at the end, which lets React run every write function
 *    against data it loaded and save through its repository layer;
 *  - users carry an optional `email` (matches the Microsoft sign-in).
 * Keep the rest identical to js/store.js so both apps write the same records.
 */
/**
 * ABF Tracker v2 - store.js
 *
 * The ONLY module that writes data. Views never touch the collections.
 * Every write validates its input, appends to audit_log and saves the file.
 *
 * Data lives in a folder the user picks (File System Access API, Edge/Chrome).
 * The folder handle is kept in IndexedDB so later visits need one click.
 *
 * Save rule (spec §15): re-read the file first; if its revision is higher than
 * the one we loaded, STOP and offer a reload. Never overwrite a newer file.
 */
window.ABF = window.ABF || {};
window.ABF.store = (function () {
  'use strict';

  var SCHEMA_VERSION = 2;
  var DATA_FILE = 'abf_data.json';
  var PREV_FILE = 'abf_data.prev.json';
  var BACKUP_DIR = 'backups';
  var BACKUP_KEEP = 30;
  var IDB_NAME = 'abf-tracker';
  var IDB_STORE = 'handles';
  var IDB_KEY = 'data-folder';
  var USER_KEY = 'abf.current_user_id';
  var SYSTEM_ACTOR_ID = 'actor_system';
  var SYSTEM_ACTOR = { id: SYSTEM_ACTOR_ID, name: 'System Operator', active: true, is_admin: false };

  function runtimeConfig() {
    return (window.ABF.config && window.ABF.config.get && window.ABF.config.get()) || {};
  }

  function backendMode() {
    var cfg = runtimeConfig();
    return cfg.data_backend || 'local';
  }

  var COLLECTIONS = [
    'users', 'settings', 'lifetime_profiles', 'abf_grades', 'projects', 'buildups',
    'lot_fields',
    'locations', 'roll_pairs', 'rolls', 'condition_periods', 'substrate_lots',
    'usage_runs', 'length_measurements', 'pet2edge_values', 'audit_log', 'legacy_id_map'
  ];

  /** The extra-fields module (js/extra-fields.js), looked up late so script order never matters. */
  function XF() { return window.ABF.extraFields; }

  /** In-memory state. `data` is the loaded file; never mutate it from a view. */
  var state = {
    dirHandle: null,
    data: null,
    loadedRevision: 0,
    currentUserId: null,
    pendingSave: false,   // true when a save failed and the change is unsaved
    lastError: null
  };

  /* ------------------------------------------------------------------ *
   * Errors and validation
   * ------------------------------------------------------------------ */

  function StoreError(message, code, detail) {
    var e = new Error(message);
    e.name = 'StoreError';
    e.code = code || 'store_error';
    e.detail = detail || null;
    return e;
  }

  function assert(condition, message, code) {
    if (!condition) throw StoreError(message, code || 'validation');
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isStr(v) { return typeof v === 'string' && v.trim() !== ''; }

  /* ------------------------------------------------------------------ *
   * Time and IDs
   * ------------------------------------------------------------------ */

  /** Stored timestamps are always UTC ISO strings (spec §"Domain"). */
  function nowIso() { return new Date().toISOString(); }

  function toIso(ts) {
    if (ts === null || ts === undefined || ts === '') return null;
    var d = (ts instanceof Date) ? ts : new Date(typeof ts === 'number' ? ts : String(ts));
    assert(!isNaN(d.getTime()), 'Invalid timestamp: ' + ts);
    return d.toISOString();
  }

  /** Europe/Vienna local date as YYYY-MM-DD - pair IDs use the local date. */
  function viennaDate(ts) {
    var d = ts ? new Date(ts) : new Date();
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(d);
  }

  /** Generic ID, e.g. lot_m2f3k1_8a2c. Readable and unique enough for one PC. */
  function newId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' +
           Math.floor(Math.random() * 0x10000).toString(16);
  }

  /**
   * Next pair ID: ABF-YYMMDD-NN, NN running per Vienna day.
   * Exposed for tests; `pairs` is the roll_pairs collection.
   */
  function nextPairId(pairs, ts) {
    var ymd = viennaDate(ts).slice(2).replace(/-/g, ''); // YYMMDD
    var prefix = 'ABF-' + ymd + '-';
    var max = 0;
    (pairs || []).forEach(function (p) {
      if (p.id && p.id.indexOf(prefix) === 0) {
        var n = parseInt(p.id.slice(prefix.length), 10);
        if (!isNaN(n) && n > max) max = n;
      }
    });
    return prefix + String(max + 1).padStart(2, '0');
  }

  function rollId(pairId, position) { return pairId + '-' + position; }

  /* ------------------------------------------------------------------ *
   * Seed data (spec §14 defaults)
   * ------------------------------------------------------------------ */

  var SEED_SETTINGS = {
    status_warning_pct: 25,
    status_critical_pct: 10,
    low_length_warning_m: 5,
    min_usable_length_m: 0,
    m_per_panel: 0.5,
    m_per_setup: 1.0,
    pet_target_tb_mm: 13,
    pet_target_lr_mm: 11,
    pet_default_tol_mm: 2,
    pet_derive_lr_from_width: false,
    pet_panel_width_mm: 510,
    pet_panel_height_mm: 515,
    pet_back_mirrored: false,
    calc_core_id_mm: 83.8,
    calc_abf_um: 20,
    calc_pet_um: 52.33,
    slots_enabled: true,
    max_room_h_per_thaw: 24,         // Analytics: a thaw cycle longer than this in the room is flagged
    browser_notifications: false,
    film_widths_mm: [488, 484],
    admin_pin_hash: null,
    last_backup_date: null,
    office_theme: null           // Settings > Look; null = the app default
  };

  /** Profile values come from the old tool. Never change them silently. */
  function seedProfiles() {
    var ts = '2026-09-23T00:00:00.000Z';
    return [
      { id: 'prof_standard', name: 'Standard (Arrhenius)',
        room_max_h: 168, fridge_max_h: 2362.8, freezer_max_h: 21900,
        thaw_penalty_room_h: 4,
        source: 'Engineering Arrhenius model, Ea = 70.6 kJ/mol. Values carried over from the old ABF Live Tracker.',
        effective_from_ts: ts, is_official: true, superseded_by: null },
      { id: 'prof_supplier', name: 'Supplier',
        room_max_h: 24, fridge_max_h: 337.5, freezer_max_h: 4320,
        thaw_penalty_room_h: 4,
        source: 'Supplier datasheet, to be verified. Shown as an engineering estimate only.',
        effective_from_ts: ts, is_official: false, superseded_by: null }
    ];
  }

  /** Starting projects. The code goes into every lot name, so keep it short. */
  function seedProjects() {
    return [
      { id: 'prj_c4f', code: 'C4F', name: 'Chiplet4Future', active: true },
      { id: 'prj_shift', code: 'SHIFT', name: 'Shift', active: true },
      { id: 'prj_horus', code: 'HORUS', name: 'Horus', active: true }
    ];
  }

  /** Starting build-ups: the five numbered ones plus the three work types. */
  function seedBuildups() {
    var rows = ['BU-01', 'BU-02', 'BU-03', 'BU-04', 'BU-05', 'TEST', 'DOE', 'OPT'];
    return rows.map(function (code) {
      return { id: 'bld_' + code.toLowerCase().replace(/-/g, ''), code: code, active: true };
    });
  }

  function seedData() {
    var data = {
      schema_version: SCHEMA_VERSION,
      revision: 0,
      saved_ts: nowIso(),
      saved_by: null
    };
    COLLECTIONS.forEach(function (c) { data[c] = []; });

    data.users = [{ id: 'usr_prince', name: 'Prince Khurana', active: true, is_admin: true }];
    data.lifetime_profiles = seedProfiles();
    data.locations = [{ id: 'loc_fridge1', name: 'Fridge 1', condition: 'fridge',
                        rows: 4, cols: 4, active: true }];
    data.projects = seedProjects();
    data.buildups = seedBuildups();

    var settings = [];
    Object.keys(SEED_SETTINGS).forEach(function (k) {
      settings.push({ key: k, value_json: JSON.stringify(SEED_SETTINGS[k]), version: 1 });
    });
    settings.push({ key: 'default_profile_id', value_json: JSON.stringify('prof_standard'), version: 1 });
    data.settings = settings;
    return data;
  }

  /* ------------------------------------------------------------------ *
   * Settings access
   * ------------------------------------------------------------------ */

  function getSetting(key) {
    var row = (state.data.settings || []).filter(function (s) { return s.key === key; })[0];
    if (!row) return (key in SEED_SETTINGS) ? SEED_SETTINGS[key] : undefined;
    try { return JSON.parse(row.value_json); }
    catch (e) { throw StoreError('Setting "' + key + '" holds invalid JSON', 'bad_setting'); }
  }

  /** All settings as a plain object, for domain.js calls. */
  function settingsObject() {
    var o = {};
    Object.keys(SEED_SETTINGS).forEach(function (k) { o[k] = getSetting(k); });
    o.default_profile_id = getSetting('default_profile_id');
    return o;
  }

  /* ------------------------------------------------------------------ *
   * Browser support, IndexedDB handle storage
   * ------------------------------------------------------------------ */

  function isSupported() {
    return typeof window.showDirectoryPicker === 'function';
  }

  function unsupportedMessage() {
    return 'This app needs the File System Access API. Please use Microsoft Edge or Google Chrome.';
  }

  function idb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(IDB_STORE); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbPut(value) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, IDB_KEY);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function idbGet() {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(IDB_KEY);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * Connect / load / save
   * ------------------------------------------------------------------ */

  /** First use: ask the user to pick the data folder. */
  function connect() {
    assert(isSupported(), unsupportedMessage(), 'unsupported_browser');
    return window.showDirectoryPicker({ id: 'abf-data', mode: 'readwrite' })
      .then(function (handle) {
        state.dirHandle = handle;
        return idbPut(handle).catch(function () { /* handle still usable this session */ });
      })
      .then(function () { return load(); });
  }

  /** Later visits: reuse the stored handle, asking for permission again. */
  function reconnect() {
    assert(isSupported(), unsupportedMessage(), 'unsupported_browser');
    return idbGet().then(function (handle) {
      if (!handle) return null;
      return handle.requestPermission({ mode: 'readwrite' }).then(function (perm) {
        if (perm !== 'granted') return null;
        state.dirHandle = handle;
        return load();
      });
    });
  }

  function hasSavedHandle() {
    return idbGet().then(function (h) { return !!h; });
  }

  /** Raw text of a file in the data folder, or null when it is missing. */
  function readTextFile(name) {
    return state.dirHandle.getFileHandle(name)
      .then(function (fh) { return fh.getFile(); })
      .then(function (file) { return file.text(); })
      .catch(function (e) {
        if (e && e.name === 'NotFoundError') return null; // first run
        throw e;
      });
  }

  function parseDataText(text, name) {
    try { return JSON.parse(text); }
    catch (e) {
      throw StoreError((name || DATA_FILE) + ' is not valid JSON. It may be damaged - restore a file from ' +
        BACKUP_DIR + '/.', 'bad_json');
    }
  }

  function readDataFile() {
    return readTextFile(DATA_FILE).then(function (text) {
      return text === null ? null : parseDataText(text, DATA_FILE);
    });
  }

  /**
   * Torn live file? Fall back to the previous copy (pure core, so tests
   * can drive it without a folder). Returns {raw, recovered}.
   */
  function pickRecovery(liveText, prevText) {
    try { return { raw: parseDataText(liveText, DATA_FILE), recovered: false }; }
    catch (live) {
      if (prevText === null || prevText === undefined) throw live;
      try { return { raw: parseDataText(prevText, PREV_FILE), recovered: true }; }
      catch (e) { throw live; }   // both torn: report the live file
    }
  }

  /**
   * Check every collection is present and the file looks like ours.
   * Missing collections are added empty rather than failing the load.
   */
  function validateAndFill(data) {
    assert(data && typeof data === 'object', 'The data file is empty or not an object', 'bad_file');
    assert(isNum(data.schema_version), 'The data file has no schema_version', 'bad_file');
    assert(isNum(data.revision), 'The data file has no revision', 'bad_file');
    COLLECTIONS.forEach(function (c) {
      if (!Array.isArray(data[c])) data[c] = [];
    });
    return data;
  }

  /**
   * Migrate an older file forward. Each step is one schema_version.
   * There is only version 1 today; the ladder is here so M9+ can add steps.
   */
  /**
   * Split a legacy grade name into family and ABF thickness.
   *   "ABF-GL102_37.5um" -> {family: "GL102", abf_um: 37.5}
   *   "GXT62-27.5"       -> {family: "GXT62", abf_um: 27.5}
   *   "GL114_20um"       -> {family: "GL114", abf_um: 20}
   * The number is the ABF resin layer; PET is separate.
   */
  function parseGradeName(name) {
    var text = String(name || '').replace(/^ABF[-_\s]*/i, '').trim();
    // A trailing number counts as a thickness only when it carries the unit
    // or is separated from the family. "GL999" is a family, not 999 um.
    var m = /^(.+?)[-_\s]*([0-9]+(?:\.[0-9]+)?)\s*(?:um|µm)$/i.exec(text) ||
            /^(.+?)[-_\s]+([0-9]+(?:\.[0-9]+)?)$/.exec(text);
    if (!m || !m[1]) return { family: text || 'Unknown', abf_um: null };
    return { family: m[1].replace(/[-_\s]+$/, ''), abf_um: parseFloat(m[2]) };
  }

  function familyId(family) {
    return 'grade_' + String(family).toLowerCase().replace(/[^a-z0-9]+/g, '_');
  }

  /**
   * Schema 1 -> 2: an ABF grade is now just the family (GL102, GXT62...).
   * The film thicknesses move onto the roll pair, so one family can run any
   * thickness without an admin adding a new grade row for each one.
   */
  function migrate_1_to_2(data) {
    var families = {};   // familyId -> grade row
    var remap = {};      // old grade id -> {family_id, abf_um, pet_um}

    // A hand-made or partial file may be missing collections; migrating must
    // never be what breaks it.
    ['abf_grades', 'roll_pairs', 'audit_log'].forEach(function (c) {
      if (!Array.isArray(data[c])) data[c] = [];
    });

    (data.abf_grades || []).forEach(function (g) {
      var parsed = parseGradeName(g.name);
      var fid = familyId(parsed.family);
      if (!families[fid]) {
        families[fid] = {
          id: fid, name: parsed.family, profile_id: g.profile_id || null,
          abf_thickness_um: isNum(g.abf_thickness_um) ? g.abf_thickness_um : 20,
          pet_thickness_um: isNum(g.pet_thickness_um) ? g.pet_thickness_um : 52.33,
          active: g.active !== false
        };
      }
      remap[g.id] = {
        family_id: fid,
        abf_um: isNum(parsed.abf_um) ? parsed.abf_um
              : (isNum(g.abf_thickness_um) ? g.abf_thickness_um : 20),
        pet_um: isNum(g.pet_thickness_um) ? g.pet_thickness_um : 52.33
      };
    });

    (data.roll_pairs || []).forEach(function (pair) {
      var r = remap[pair.grade_id];
      if (!r) {
        // A pair whose grade row is gone: keep the id, fill sane defaults.
        if (!isNum(pair.abf_thickness_um)) pair.abf_thickness_um = 20;
        if (!isNum(pair.pet_thickness_um)) pair.pet_thickness_um = 52.33;
        return;
      }
      pair.grade_id = r.family_id;
      if (!isNum(pair.abf_thickness_um)) pair.abf_thickness_um = r.abf_um;
      if (!isNum(pair.pet_thickness_um)) pair.pet_thickness_um = r.pet_um;
    });

    data.abf_grades = Object.keys(families).map(function (k) { return families[k]; });
    data.audit_log.push({
      id: newId('aud'), ts: nowIso(), user_id: null,
      entity: 'schema', entity_id: 'abf_data.json', action: 'migrate',
      field: 'schema_version', old_value: 1, new_value: 2,
      reason: 'ABF grades split into family plus film thickness on the pair'
    });
    data.schema_version = 2;
    return data;
  }

  /**
   * Migrate an older file forward, one schema_version per step.
   */
  function migrate(data) {
    assert(data.schema_version <= SCHEMA_VERSION,
      'This file was written by a newer version of ABF Tracker (schema ' +
      data.schema_version + '). Please update the app.', 'newer_schema');
    if (data.schema_version === 1) migrate_1_to_2(data);
    return data;
  }

  function load() {
    state.recoveredFromPrev = false;
    return readTextFile(DATA_FILE).then(function (text) {
      if (text === null) {
        // First run in an empty folder: write the seed file.
        state.data = seedData();
        state.loadedRevision = 0;
        resetUndo();
        return writeFile(state.data).then(function () { return state.data; });
      }
      var raw;
      try {
        raw = parseDataText(text, DATA_FILE);
      } catch (live) {
        // The live file is torn: fall back to the previous copy, else the error.
        return readTextFile(PREV_FILE).then(function (prevText) {
          var pick = pickRecovery(text, prevText);
          state.data = migrate(validateAndFill(pick.raw));
          state.loadedRevision = state.data.revision;
          state.recoveredFromPrev = true;
          resetUndo();
          return state.data;
        });
      }
      state.data = migrate(validateAndFill(raw));
      state.loadedRevision = state.data.revision;
      resetUndo();
      return state.data;
    });
  }

  function writeFile(data) {
    return state.dirHandle.getFileHandle(DATA_FILE, { create: true })
      .then(function (fh) { return fh.createWritable(); })
      .then(function (w) {
        return w.write(JSON.stringify(data, null, 2)).then(function () { return w.close(); });
      });
  }

  /** Write raw text to a named file in the data folder (the previous-copy park). */
  function writeTextFile(name, text) {
    return state.dirHandle.getFileHandle(name, { create: true })
      .then(function (fh) { return fh.createWritable(); })
      .then(function (w) {
        return w.write(text).then(function () { return w.close(); });
      });
  }

  /** Copy the current file into backups/ once per day, keeping the last 30. */
  function dailyBackup() {
    var today = viennaDate();
    if (getSetting('last_backup_date') === today) return Promise.resolve(false);
    var name = 'abf_data_' + today + '.json';
    var text = JSON.stringify(state.data, null, 2);
    return state.dirHandle.getDirectoryHandle(BACKUP_DIR, { create: true })
      .then(function (dir) {
        return dir.getFileHandle(name, { create: true })
          .then(function (fh) { return fh.createWritable(); })
          .then(function (w) { return w.write(text).then(function () { return w.close(); }); })
          .then(function () { return pruneBackups(dir); });
      })
      .then(function () { setSettingValue('last_backup_date', today); return true; })
      .catch(function (e) {
        // A failed backup must not block the save; report it, keep going.
        console.error('ABF: daily backup failed', e);
        return false;
      });
  }

  function pruneBackups(dir) {
    var names = [];
    return (async function () {
      for await (var entry of dir.values()) {
        if (entry.kind === 'file' && /^abf_data_\d{4}-\d{2}-\d{2}\.json$/.test(entry.name)) {
          names.push(entry.name);
        }
      }
      names.sort();
      var extra = names.slice(0, Math.max(0, names.length - BACKUP_KEEP));
      for (var i = 0; i < extra.length; i++) await dir.removeEntry(extra[i]);
    })();
  }

  /** The daily backups, newest first: [{name, date, size_kb}]. */
  function listBackups() {
    if (!state.dirHandle || !state.dirHandle.getDirectoryHandle) {
      return Promise.reject(StoreError('No data folder is connected', 'no_folder'));
    }
    return state.dirHandle.getDirectoryHandle(BACKUP_DIR, { create: true }).then(function (dir) {
      return (async function () {
        var out = [];
        for await (var entry of dir.values()) {
          var m = entry.kind === 'file' && entry.name.match(/^abf_data_(\d{4}-\d{2}-\d{2})\.json$/);
          if (!m) continue;
          var file = await entry.getFile();
          out.push({ name: entry.name, date: m[1], size_kb: Math.round(file.size / 1024) });
        }
        return out.sort(function (a, b) { return a.name < b.name ? 1 : -1; });
      })();
    });
  }

  /**
   * Put a daily backup back as the live data (admin, audited).
   * 1. The current file is copied to backups/abf_data_before-restore_<time>.json
   *    first (never pruned), so a restore can itself be reversed.
   * 2. The backup is checked like any loaded file and migrated if older.
   * 3. The audit log is NOT rolled back: it keeps every entry and gains a
   *    "restore" entry. The revision continues, so other PCs see the change.
   */
  function restoreBackup(name, reason) {
    requireUser();
    assert(isStr(reason), 'A reason is required to restore a backup');
    assert(/^abf_data_\d{4}-\d{2}-\d{2}\.json$/.test(name), 'Not a backup file: ' + name);
    var dirP = state.dirHandle.getDirectoryHandle(BACKUP_DIR, { create: true });
    return dirP.then(function (dir) {
      return dir.getFileHandle(name).then(function (fh) { return fh.getFile(); })
        .then(function (file) { return file.text(); })
        .then(function (text) {
          var raw;
          try { raw = JSON.parse(text); }
          catch (e) { throw StoreError(name + ' is not valid JSON, so it cannot be restored.', 'bad_json'); }
          var restored = migrate(validateAndFill(raw));
          var stamp = new Date().toISOString().replace(/[:.]/g, '-');
          var safety = 'abf_data_before-restore_' + stamp + '.json';
          var current = JSON.stringify(state.data, null, 2);
          return dir.getFileHandle(safety, { create: true })
            .then(function (fh) { return fh.createWritable(); })
            .then(function (w) { return w.write(current).then(function () { return w.close(); }); })
            .then(function () {
              restored.audit_log = state.data.audit_log;
              restored.revision = state.data.revision;
              restored.saved_ts = state.data.saved_ts;
              restored.saved_by = state.data.saved_by;
              state.data = restored;
              audit('file', DATA_FILE, 'restore', 'backup', safety, name, reason.trim());
              return commit();
            })
            .then(function () { return { restored: name, safety_copy: BACKUP_DIR + '/' + safety }; });
        });
    });
  }

  /** Write a setting straight into the in-memory data (no audit, internal use). */
  function setSettingValue(key, value) {
    var row = (state.data.settings || []).filter(function (s) { return s.key === key; })[0];
    if (row) { row.value_json = JSON.stringify(value); row.version = (row.version || 1) + 1; }
    else state.data.settings.push({ key: key, value_json: JSON.stringify(value), version: 1 });
  }

  /**
   * Save the whole file.
   * 1. Re-read it. A higher revision means someone else saved - stop.
   * 2. Park the replaced text as the previous copy (crash-mid-save recovery).
   * 3. Daily backup.
   * 4. Write with revision + 1.
   *
   * Right after a torn-file recovery the live file is still the torn one,
   * so there is nothing to check or park: the previous copy already holds
   * what was loaded. The flag clears on the first successful save.
   */
  var save = function () {
    assert(state.dirHandle, 'No data folder is connected', 'not_connected');
    assert(state.data, 'No data is loaded', 'not_loaded');

    if (state.recoveredFromPrev) {
      return dailyBackup().then(function () {
        return writeNewRevision();
      }).then(function (rev) {
        state.recoveredFromPrev = false;
        return rev;
      });
    }

    return readTextFile(DATA_FILE).then(function (diskText) {
      var onDisk = diskText === null ? null : parseDataText(diskText, DATA_FILE);
      if (onDisk && isNum(onDisk.revision) && onDisk.revision > state.loadedRevision) {
        state.pendingSave = true;
        throw StoreError(
          'Data was changed by ' + (onDisk.saved_by || 'someone else') +
          ' at ' + (onDisk.saved_ts || 'an unknown time') + '. Reload?',
          'revision_conflict',
          { saved_by: onDisk.saved_by, saved_ts: onDisk.saved_ts, revision: onDisk.revision }
        );
      }
      // Park the file being replaced first: a crash between the two writes
      // then still leaves a complete copy. A failed park fails the save.
      var park = diskText === null
        ? Promise.resolve()
        : writeTextFile(PREV_FILE, diskText);
      return park.then(function () { return dailyBackup(); });
    }).then(function () {
      return writeNewRevision();
    }).catch(function (e) {
      // The change stays in memory so the UI can offer Retry / Download.
      state.pendingSave = true;
      state.lastError = e;
      throw e;
    });
  };

  /** Stamp revision/saved-by and write the file; resolves the new revision. */
  function writeNewRevision() {
    state.data.revision = state.loadedRevision + 1;
    state.data.saved_ts = nowIso();
    state.data.saved_by = state.currentUserId;
    state.data.schema_version = SCHEMA_VERSION;
    return writeFile(state.data).then(function () {
      state.loadedRevision = state.data.revision;
      state.pendingSave = false;
      state.lastError = null;
      return state.data.revision;
    });
  }

  /** Retry a save that failed. The change is still in memory. */
  function retrySave() { return save(); }

  /** Escape hatch for a failed save: hand the user the file to keep by hand. */
  function downloadAsFile() {
    assert(state.data, 'No data is loaded', 'not_loaded');
    var blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'abf_data_recovered_' + viennaDate() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  }

  /** Has someone else written the file since we loaded it? (30 s poll, §10) */
  function checkForExternalChange() {
    if (!state.dirHandle || !state.data) return Promise.resolve(null);
    return readDataFile().then(function (onDisk) {
      if (onDisk && isNum(onDisk.revision) && onDisk.revision > state.loadedRevision) {
        return { saved_by: onDisk.saved_by, saved_ts: onDisk.saved_ts, revision: onDisk.revision };
      }
      return null;
    }).catch(function () { return null; });
  }

  /* ------------------------------------------------------------------ *
   * Users and audit
   * ------------------------------------------------------------------ */

  function setCurrentUser(userId) {
    if (userId === SYSTEM_ACTOR_ID) {
      state.currentUserId = SYSTEM_ACTOR_ID;
      try { localStorage.setItem(USER_KEY, SYSTEM_ACTOR_ID); } catch (e0) { /* private mode */ }
      return;
    }
    var u = findUser(userId);
    assert(u, 'Unknown user: ' + userId, 'unknown_user');
    assert(u.active, 'User ' + u.name + ' is deactivated', 'inactive_user');
    state.currentUserId = userId;
    try { localStorage.setItem(USER_KEY, userId); } catch (e) { /* private mode */ }
  }

  function rememberedUserId() {
    try { return localStorage.getItem(USER_KEY); } catch (e) { return null; }
  }

  /** Sign out: clear the session and forget the remembered user on this PC. */
  function signOut() {
    state.currentUserId = null;
    try { localStorage.removeItem(USER_KEY); } catch (e) { /* private mode */ }
  }

  function currentUser() {
    if (state.currentUserId === SYSTEM_ACTOR_ID) return SYSTEM_ACTOR;
    return findUser(state.currentUserId);
  }

  function findUser(id) {
    return (state.data && state.data.users || []).filter(function (u) { return u.id === id; })[0] || null;
  }

  function userDisplayName(userId) {
    if (!userId) return 'system';
    if (userId === SYSTEM_ACTOR_ID) return SYSTEM_ACTOR.name;
    var user = findUser(userId);
    return user ? user.name : userId;
  }

  function requireUser() {
    if (!state.currentUserId) state.currentUserId = SYSTEM_ACTOR_ID;
    return state.currentUserId;
  }

  /**
   * Append one audit entry. Called by every mutation - never by a view.
   * A correction must pass a reason (spec §12).
   */
  function audit(entity, entity_id, action, field, old_value, new_value, reason) {
    state.data.audit_log.push({
      id: newId('aud'),
      ts: nowIso(),
      user_id: state.currentUserId,
      entity: entity,
      entity_id: entity_id,
      action: action,
      field: field || null,
      old_value: (old_value === undefined) ? null : old_value,
      new_value: (new_value === undefined) ? null : new_value,
      reason: reason || null
    });
  }

  /* ------------------------------------------------------------------ *
   * Collection helpers
   * ------------------------------------------------------------------ */

  function byId(collection, id) {
    return (state.data[collection] || []).filter(function (r) { return r.id === id; })[0] || null;
  }

  function need(collection, id, label) {
    var row = byId(collection, id);
    assert(row, (label || collection) + ' not found: ' + id, 'not_found');
    return row;
  }

  function rollsOfPair(pairId) {
    return state.data.rolls.filter(function (r) { return r.pair_id === pairId; });
  }

  function periodsOfRoll(rollId) {
    return state.data.condition_periods.filter(function (p) { return p.roll_id === rollId; });
  }

  function openPeriodOfRoll(rollId) {
    return periodsOfRoll(rollId).filter(function (p) { return !p.voided && p.end_ts === null; })[0] || null;
  }

  /** Optimistic locking: the caller must send the version it read. */
  function checkVersion(row, expected, label) {
    if (expected === undefined || expected === null) return;
    assert(row.version === expected,
      label + ' was changed by someone else in the meantime. Reload and try again.', 'stale_version');
  }

  /* ------------------------------------------------------------------ *
   * Mutations (spec §15). Each one validates, audits, then saves.
   * ------------------------------------------------------------------ */

  /**
   * Register a roll pair: one pair, two rolls, one open period per roll.
   * @param {Object} o grade_id, film_width_mm, top_lot, bottom_lot,
   *                   initial_length_m, condition, start_ts, note,
   *                   location_id, slot_no, legacy_single
   */
  function createPair(o) {
    requireUser();
    assert(isStr(o.grade_id), 'Pick an ABF grade');
    need('abf_grades', o.grade_id, 'ABF grade');
    assert(isNum(o.film_width_mm) && o.film_width_mm > 0, 'Film width must be a positive number');
    var grade = byId('abf_grades', o.grade_id);
    var abf_um = isNum(o.abf_thickness_um) ? o.abf_thickness_um
               : (grade && grade.abf_thickness_um) || getSetting('calc_abf_um');
    var pet_um = isNum(o.pet_thickness_um) ? o.pet_thickness_um
               : (grade && grade.pet_thickness_um) || getSetting('calc_pet_um');
    assert(isNum(abf_um) && abf_um > 0, 'ABF thickness must be a positive number of um');
    assert(isNum(pet_um) && pet_um > 0, 'PET thickness must be a positive number of um');
    assert(isStr(o.top_lot), 'Enter the Top supplier lot');
    assert(o.legacy_single || isStr(o.bottom_lot), 'Enter the Bottom supplier lot');
    assert(isNum(o.initial_length_m) && o.initial_length_m > 0, 'Nominal length must be a positive number');
    assert(window.ABF.domain.CONDITIONS.indexOf(o.condition) !== -1, 'Pick a start condition');
    var start_ts = toIso(o.start_ts || nowIso());
    assert(new Date(start_ts) <= new Date(), 'The start time cannot be in the future');
    if (o.slot_no !== undefined && o.slot_no !== null) assertSlotFree(o.location_id, o.slot_no, null);

    var pairId = nextPairId(state.data.roll_pairs, start_ts);
    var pair = {
      id: pairId, grade_id: o.grade_id, film_width_mm: o.film_width_mm,
      abf_thickness_um: abf_um, pet_thickness_um: pet_um,
      location_id: o.location_id || null, slot_no: (o.slot_no === undefined ? null : o.slot_no),
      legacy_single: !!o.legacy_single, note: o.note || '',
      archived: false, archive_reason: null, archived_ts: null,
      created_ts: nowIso(), created_by: state.currentUserId, version: 1
    };
    state.data.roll_pairs.push(pair);
    audit('roll_pair', pairId, 'create', null, null, pair.id, o.reason || null);

    var positions = o.legacy_single ? ['S'] : ['T', 'B'];
    positions.forEach(function (pos) {
      var id = rollId(pairId, pos);
      state.data.rolls.push({
        id: id, pair_id: pairId, position: pos,
        supplier_lot_no: (pos === 'B') ? o.bottom_lot : o.top_lot,
        initial_length_m: o.initial_length_m, archived: false, version: 1
      });
      audit('roll', id, 'create', null, null, id, null);
      addPeriod(id, o.condition, start_ts, 0, o.note || '', 'normal');
    });

    return commit().then(function () { return pair; });
  }

  /** Internal: append a condition period and audit it. */
  function addPeriod(roll_id, condition, start_ts, thaw_penalty, note, kind) {
    var p = {
      id: newId('per'), roll_id: roll_id, condition: condition,
      start_ts: start_ts, end_ts: null, thaw_penalty: thaw_penalty || 0,
      note: note || '', kind: kind || 'normal',
      voided: false, void_reason: null,
      created_by: state.currentUserId, version: 1
    };
    state.data.condition_periods.push(p);
    audit('condition_period', p.id, 'create', 'condition', null, condition, null);
    return p;
  }

  function assertSlotFree(location_id, slot_no, ignorePairId) {
    if (!location_id || slot_no === null || slot_no === undefined) return;
    var loc = need('locations', location_id, 'Location');
    assert(slot_no >= 1 && slot_no <= loc.rows * loc.cols,
      'Slot ' + slot_no + ' does not exist in ' + loc.name);
    var taken = state.data.roll_pairs.filter(function (p) {
      return !p.archived && p.location_id === location_id && p.slot_no === slot_no && p.id !== ignorePairId;
    })[0];
    assert(!taken, 'Slot ' + slot_no + ' in ' + loc.name + ' is already used by ' + (taken && taken.id));
  }

  /**
   * Move a pair (or one roll) to another condition.
   * Closes the open period at `ts` and opens a new one.
   * The thaw penalty is only allowed when leaving the Freezer (spec §4).
   */
  function movePair(o) {
    requireUser();
    var pair = need('roll_pairs', o.pair_id, 'Roll pair');
    assert(!pair.archived, 'This pair is archived. Restore it first.');
    assert(window.ABF.domain.CONDITIONS.indexOf(o.condition) !== -1, 'Pick a target condition');
    var ts = toIso(o.ts || nowIso());
    assert(new Date(ts) <= new Date(), 'The move time cannot be in the future');

    var rolls = rollsOfPair(pair.id);
    if (o.roll_id) rolls = rolls.filter(function (r) { return r.id === o.roll_id; });
    assert(rolls.length, 'No roll to move');

    var penalty = o.thaw_penalty ? 1 : 0;

    rolls.forEach(function (roll) {
      var open = openPeriodOfRoll(roll.id);
      assert(open, 'Roll ' + roll.id + ' has no open condition period');
      assert(new Date(ts) >= new Date(open.start_ts),
        'The move time is before the current period started (' + open.start_ts + ')');
      assert(open.condition !== o.condition || rolls.length === 1,
        'Roll ' + roll.id + ' is already in the ' + o.condition);
      if (penalty) {
        assert(open.condition === 'freezer',
          'A thaw penalty only applies when a roll leaves the Freezer');
      }
      open.end_ts = ts;
      open.version += 1;
      audit('condition_period', open.id, 'update', 'end_ts', null, ts, o.reason || null);
      addPeriod(roll.id, o.condition, ts, penalty, o.note || '', 'normal');
    });

    // A pair leaving a location's condition frees its slot (spec §6).
    if (pair.location_id && pair.slot_no !== null) {
      var loc = byId('locations', pair.location_id);
      if (loc && loc.condition !== o.condition && rolls.length === rollsOfPair(pair.id).length) {
        audit('roll_pair', pair.id, 'update', 'slot_no', pair.slot_no, null, 'left ' + loc.name);
        pair.slot_no = null;
        pair.location_id = null;
        pair.version += 1;
      }
    }

    return commit().then(function () { return pair; });
  }

  /**
   * Put a pair into a storage slot, move it, or clear it (spec §6).
   * Passing slot_no = null frees the slot.
   */
  function assignSlot(o) {
    requireUser();
    var pair = need('roll_pairs', o.pair_id, 'Roll pair');
    assert(!pair.archived, 'This pair is archived.');

    var location_id = o.slot_no === null ? null : o.location_id;
    var slot_no = o.slot_no === null || o.slot_no === undefined ? null : o.slot_no;

    if (slot_no !== null) {
      var loc = need('locations', location_id, 'Location');
      assertSlotFree(location_id, slot_no, pair.id);
      // A slot only makes sense while the rolls are in that location's condition.
      var conditions = rollsOfPair(pair.id).map(function (roll) {
        var open = openPeriodOfRoll(roll.id);
        return open ? open.condition : null;
      });
      assert(conditions.indexOf(loc.condition) !== -1,
        'This pair is not in the ' + loc.condition + ', so it cannot sit in ' + loc.name + '.');
    }

    assert(pair.location_id !== location_id || pair.slot_no !== slot_no, 'Nothing was changed');
    audit('roll_pair', pair.id, 'update', 'slot_no', pair.slot_no, slot_no, o.reason || null);
    if (pair.location_id !== location_id) {
      audit('roll_pair', pair.id, 'update', 'location_id', pair.location_id, location_id, o.reason || null);
    }
    pair.location_id = location_id;
    pair.slot_no = slot_no;
    pair.version += 1;
    return commit().then(function () { return pair; });
  }

  /**
   * Swap which physical roll is Top and which is Bottom (spec §5, admin).
   *
   * The history belongs to the physical roll, so the periods, measurements and
   * single-roll usage runs travel with it. Only the labels change.
   */
  function swapPositions(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required to swap Top and Bottom');
    var pair = need('roll_pairs', o.pair_id, 'Roll pair');
    var rolls = rollsOfPair(pair.id);
    assert(rolls.length === 2, 'Only a pair of two rolls can be swapped');

    var top = rolls.filter(function (r) { return r.position === 'T'; })[0];
    var bottom = rolls.filter(function (r) { return r.position === 'B'; })[0];
    assert(top && bottom, 'This pair has no clear Top and Bottom');

    // Capture the records BEFORE the IDs change, or the remap loses them.
    var topRecords = recordsOfRoll(top.id);
    var bottomRecords = recordsOfRoll(bottom.id);

    top.id = rollId(pair.id, 'B');
    top.position = 'B';
    bottom.id = rollId(pair.id, 'T');
    bottom.position = 'T';

    topRecords.forEach(function (r) { r.roll_id = top.id; });
    bottomRecords.forEach(function (r) { r.roll_id = bottom.id; });
    top.version += 1;
    bottom.version += 1;

    // A run that hit one roll must keep hitting that same physical roll.
    state.data.usage_runs.forEach(function (run) {
      if (run.pair_id !== pair.id) return;
      if (run.rolls_affected === 'T') run.rolls_affected = 'B';
      else if (run.rolls_affected === 'B') run.rolls_affected = 'T';
      else return;
      run.version += 1;
    });

    audit('roll_pair', pair.id, 'update', 'positions',
          top.supplier_lot_no + ' was Top', bottom.supplier_lot_no + ' is Top', o.reason);
    pair.version += 1;
    return commit().then(function () { return pair; });
  }

  /**
   * Split a pair into two single-roll pairs (spec §5, admin).
   *
   * Usage runs that consumed both rolls are mirrored onto the new pair, so
   * neither roll's remaining length changes just because they were separated.
   */
  function unpairPair(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required to unpair');
    var pair = need('roll_pairs', o.pair_id, 'Roll pair');
    assert(!pair.archived, 'This pair is archived. Restore it first.');
    var rolls = rollsOfPair(pair.id);
    assert(rolls.length === 2, 'Only a pair of two rolls can be unpaired');

    var moved = rolls.filter(function (r) { return r.position === 'B'; })[0] || rolls[1];
    var stays = rolls.filter(function (r) { return r.id !== moved.id; })[0];
    var movedPosition = moved.position;

    var newPairId = nextPairId(state.data.roll_pairs);
    var newPair = {
      id: newPairId, grade_id: pair.grade_id, film_width_mm: pair.film_width_mm,
      abf_thickness_um: pair.abf_thickness_um, pet_thickness_um: pair.pet_thickness_um,
      location_id: null, slot_no: null, legacy_single: true,
      note: 'Unpaired from ' + pair.id,
      archived: false, archive_reason: null, archived_ts: null,
      created_ts: nowIso(), created_by: state.currentUserId, version: 1
    };
    state.data.roll_pairs.push(newPair);
    audit('roll_pair', newPairId, 'create', null, null, newPairId, o.reason);

    var movedRecords = recordsOfRoll(moved.id);
    moved.id = rollId(newPairId, 'S');
    moved.pair_id = newPairId;
    moved.position = 'S';
    moved.version += 1;
    movedRecords.forEach(function (r) { r.roll_id = moved.id; });

    // Mirror the usage so both rolls keep the length they had.
    state.data.usage_runs.slice().forEach(function (run) {
      if (run.pair_id !== pair.id || run.voided) return;
      var hitMoved = run.rolls_affected === 'both' || run.rolls_affected === movedPosition;
      if (!hitMoved) return;

      var copy = {};
      Object.keys(run).forEach(function (k) { copy[k] = run[k]; });
      copy.id = newId('run');
      copy.pair_id = newPairId;
      copy.rolls_affected = 'S';
      copy.note = (run.note ? run.note + ' - ' : '') + 'split from ' + pair.id;
      copy.version = 1;
      state.data.usage_runs.push(copy);
      audit('usage_run', copy.id, 'create', 'length_used_m', null, copy.length_used_m, o.reason);

      if (run.rolls_affected === 'both') {
        run.rolls_affected = stays.position;
        run.version += 1;
      }
    });

    pair.legacy_single = true;
    pair.note = (pair.note ? pair.note + ' - ' : '') + 'unpaired from ' + moved.supplier_lot_no;
    pair.version += 1;
    audit('roll_pair', pair.id, 'update', 'legacy_single', false, true, o.reason);

    return commit().then(function () { return { kept: pair, created: newPair }; });
  }

  /**
   * Put two single-roll pairs back together (spec §5, admin).
   * `pair_a` survives and takes the Top position; `pair_b` becomes the Bottom
   * and is archived as an empty shell so its audit trail stays readable.
   */
  function repairPairs(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required to re-pair');
    var a = need('roll_pairs', o.pair_a, 'Roll pair');
    var b = need('roll_pairs', o.pair_b, 'Roll pair');
    assert(a.id !== b.id, 'Pick two different pairs');
    assert(!a.archived && !b.archived, 'Both pairs must be active');

    var rollsA = rollsOfPair(a.id);
    var rollsB = rollsOfPair(b.id);
    assert(rollsA.length === 1 && rollsB.length === 1,
           'Only two single-roll pairs can be joined');
    assert(a.grade_id === b.grade_id,
           'These rolls are different grades. Change the grade first if that is right.');

    var rollA = rollsA[0], rollB = rollsB[0];
    var recordsA = recordsOfRoll(rollA.id);
    var recordsB = recordsOfRoll(rollB.id);

    rollA.id = rollId(a.id, 'T');
    rollA.position = 'T';
    rollA.version += 1;
    recordsA.forEach(function (r) { r.roll_id = rollA.id; });

    rollB.id = rollId(a.id, 'B');
    rollB.position = 'B';
    rollB.pair_id = a.id;
    rollB.version += 1;
    recordsB.forEach(function (r) { r.roll_id = rollB.id; });

    state.data.usage_runs.forEach(function (run) {
      if (run.pair_id !== b.id) return;
      run.pair_id = a.id;
      run.rolls_affected = 'B';
      run.version += 1;
      audit('usage_run', run.id, 'update', 'pair_id', b.id, a.id, o.reason);
    });

    a.legacy_single = false;
    a.note = (a.note ? a.note + ' - ' : '') + 're-paired with ' + rollB.supplier_lot_no;
    a.version += 1;

    b.archived = true;
    b.archive_reason = 'Re-paired into ' + a.id;
    b.archived_ts = nowIso();
    b.slot_no = null;
    b.location_id = null;
    b.version += 1;

    audit('roll_pair', a.id, 'update', 'legacy_single', true, false, o.reason);
    audit('roll_pair', b.id, 'archive', 'archived', false, true, 'Re-paired into ' + a.id);
    return commit().then(function () { return a; });
  }

  /** Every record that hangs off one roll, by reference. */
  function recordsOfRoll(roll_id) {
    return state.data.condition_periods.filter(function (p) { return p.roll_id === roll_id; })
      .concat(state.data.length_measurements.filter(function (m) { return m.roll_id === roll_id; }));
  }

  /** Correct a pair's own fields: grade, width, thicknesses, note. */
  function updatePair(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required to change a pair');
    var pair = need('roll_pairs', o.pair_id, 'Roll pair');
    checkVersion(pair, o.version, 'This pair');

    var changed = 0;
    ['grade_id', 'film_width_mm', 'abf_thickness_um', 'pet_thickness_um', 'note'].forEach(function (f) {
      if (!(f in o.fields)) return;
      var next = o.fields[f];
      if (f === 'grade_id') need('abf_grades', next, 'ABF grade');
      if (f === 'film_width_mm' || f === 'abf_thickness_um' || f === 'pet_thickness_um') {
        assert(isNum(next) && next > 0, f + ' must be a positive number');
      }
      if (pair[f] === next) return;
      audit('roll_pair', pair.id, 'update', f, pair[f], next, o.reason);
      pair[f] = next;
      changed++;
    });
    assert(changed, 'Nothing was changed');
    pair.version += 1;
    return commit().then(function () { return pair; });
  }

  /** Correct one roll: its supplier lot or its initial length. */
  function updateRoll(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required to change a roll');
    var roll = need('rolls', o.roll_id, 'Roll');
    checkVersion(roll, o.version, 'This roll');

    var changed = 0;
    ['supplier_lot_no', 'initial_length_m'].forEach(function (f) {
      if (!(f in o.fields)) return;
      var next = o.fields[f];
      if (f === 'supplier_lot_no') assert(isStr(next), 'Enter the supplier lot');
      if (f === 'initial_length_m') assert(isNum(next) && next > 0, 'The initial length must be positive');
      if (roll[f] === next) return;
      audit('roll', roll.id, 'update', f, roll[f], next, o.reason);
      roll[f] = next;
      changed++;
    });
    assert(changed, 'Nothing was changed');
    roll.version += 1;
    return commit().then(function () { return roll; });
  }

  /** Correct a period's time or note. A reason is mandatory (spec §12). */
  function correctPeriod(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required for every correction');
    var p = need('condition_periods', o.period_id, 'Condition period');
    checkVersion(p, o.version, 'This period');

    var fields = ['start_ts', 'end_ts', 'note', 'thaw_penalty', 'condition'];
    var changed = 0;
    fields.forEach(function (f) {
      if (!(f in o.fields)) return;
      var next = o.fields[f];
      if (f === 'start_ts' || f === 'end_ts') next = (next === null) ? null : toIso(next);
      if (f === 'thaw_penalty') {
        assert(isNum(next) && next >= 0 && next === Math.floor(next),
          'The thaw penalty must be a whole number of ticks');
      }
      if (f === 'condition') {
        assert(window.ABF.domain.CONDITIONS.indexOf(next) !== -1, 'Unknown condition: ' + next);
      }
      if (p[f] === next) return;
      audit('condition_period', p.id, 'update', f, p[f], next, o.reason);
      p[f] = next;
      changed++;
    });
    assert(changed, 'Nothing was changed');
    if (p.start_ts && p.end_ts) {
      assert(new Date(p.end_ts) >= new Date(p.start_ts), 'The end time is before the start time');
    }
    p.version += 1;
    return commit().then(function () { return p; });
  }

  /** Void a record. Records are hidden, never hard-deleted (spec §12). */
  function voidPeriod(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required to void a period');
    var p = need('condition_periods', o.period_id, 'Condition period');
    assert(!p.voided, 'This period is already voided');
    p.voided = true;
    p.void_reason = o.reason;
    p.version += 1;
    audit('condition_period', p.id, 'void', null, false, true, o.reason);
    return commit().then(function () { return p; });
  }

  /** Archive a pair. Open periods are closed at archived_ts (spec §5). */
  function archivePair(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required to archive a pair');
    var pair = need('roll_pairs', o.pair_id, 'Roll pair');
    assert(!pair.archived, 'This pair is already archived');
    var ts = toIso(o.ts || nowIso());

    rollsOfPair(pair.id).forEach(function (roll) {
      var open = openPeriodOfRoll(roll.id);
      if (open) {
        assert(new Date(ts) >= new Date(open.start_ts),
          'The archive time is before the current period started');
        open.end_ts = ts;
        open.version += 1;
        audit('condition_period', open.id, 'update', 'end_ts', null, ts, o.reason);
      }
      roll.archived = true;
      roll.version += 1;
      audit('roll', roll.id, 'archive', 'archived', false, true, o.reason);
    });

    pair.archived = true;
    pair.archive_reason = o.reason;
    pair.archived_ts = ts;
    pair.slot_no = null;
    pair.location_id = null;
    pair.version += 1;
    audit('roll_pair', pair.id, 'archive', 'archived', false, true, o.reason);
    return commit().then(function () { return pair; });
  }

  /** Restore a pair: reopen a period in the given condition from `ts`. */
  function restorePair(o) {
    requireUser();
    assert(isStr(o.reason), 'A reason is required to restore a pair');
    var pair = need('roll_pairs', o.pair_id, 'Roll pair');
    assert(pair.archived, 'This pair is not archived');
    assert(window.ABF.domain.CONDITIONS.indexOf(o.condition) !== -1, 'Pick a condition to restore into');
    var ts = toIso(o.ts || nowIso());

    rollsOfPair(pair.id).forEach(function (roll) {
      roll.archived = false;
      roll.version += 1;
      audit('roll', roll.id, 'restore', 'archived', true, false, o.reason);
      addPeriod(roll.id, o.condition, ts, 0, o.reason, 'normal');
    });

    pair.archived = false;
    pair.archive_reason = null;
    pair.archived_ts = null;
    pair.version += 1;
    audit('roll_pair', pair.id, 'restore', 'archived', true, false, o.reason);
    return commit().then(function () { return pair; });
  }

  /**
   * Create a project or a build-up code. These feed the lot name builder;
   * Settings (M8) manages them properly, this keeps M5 usable.
   * @param {string} collection 'projects' | 'buildups'
   */
  function createListEntry(collection, o) {
    requireUser();
    assert(collection === 'projects' || collection === 'buildups', 'Unknown list: ' + collection);
    assert(isStr(o.code), 'Enter a code');
    var code = o.code.trim().toUpperCase();
    assert(/^[A-Z0-9-]+$/.test(code), 'Use letters, numbers and dashes only - the code becomes part of the lot name');
    var dup = state.data[collection].filter(function (r) { return r.code === code; })[0];
    assert(!dup, code + ' already exists');

    var row = { id: newId(collection === 'projects' ? 'prj' : 'bld'), code: code, active: true };
    if (collection === 'projects') row.name = o.name || '';
    state.data[collection].push(row);
    audit(collection === 'projects' ? 'project' : 'buildup', row.id, 'create', 'code', null, code, null);
    return commit().then(function () { return row; });
  }

  /** Rename or deactivate a project or build-up (spec 11). */
  function updateListEntry(collection, o) {
    requireUser();
    assert(collection === 'projects' || collection === 'buildups', 'Unknown list: ' + collection);
    var row = (state.data[collection] || []).filter(function (r) { return r.id === o.id; })[0];
    assert(row, 'Not found: ' + o.id);

    var pending = [];
    ['code', 'name', 'active'].forEach(function (f) {
      if (!(f in o.fields)) return;
      var next = o.fields[f];
      if (f === 'code') {
        assert(isStr(next), 'Enter a code');
        next = next.trim().toUpperCase();
        assert(/^[A-Z0-9-]+$/.test(next), 'Use letters, numbers and dashes only');
        var dup = state.data[collection].filter(function (r) {
          return r.code === next && r.id !== row.id;
        })[0];
        assert(!dup, next + ' already exists');
      }
      if (row[f] === next) return;
      pending.push({ field: f, from: row[f], to: next });
    });
    assert(pending.length, 'Nothing was changed');

    // Deactivating hides it from the pickers; lots already using it keep it.
    var entity = collection === 'projects' ? 'project' : 'buildup';
    pending.forEach(function (c) {
      audit(entity, row.id, 'update', c.field, c.from, c.to, o.reason || null);
      row[c.field] = c.to;
    });
    return commit().then(function () { return row; });
  }

  /** Void a usage run or a length measurement. A reason is mandatory (spec 12). */
  function voidRecord(collection, id, reason) {
    requireUser();
    assert(isStr(reason), 'A reason is required');
    assert(['usage_runs', 'length_measurements', 'pet2edge_values'].indexOf(collection) !== -1,
           'Unknown collection: ' + collection);
    var row = need(collection, id, 'Record');
    assert(!row.voided, 'This record is already voided');
    row.voided = true;
    row.void_reason = reason;
    row.version += 1;
    audit(collection.replace(/s$/, ''), id, 'void', null, false, true, reason);
    return commit().then(function () { return row; });
  }

  /**
   * Build a substrate-lot name: PROJECT-BUILDUP-YYMMDD-NN (spec 3),
   * e.g. PRJ-5-2-5-260923-01. Pure, so the dialog can preview it live.
   */
  function buildLotName(project_code, buildup_code, lot_date, seq_no) {
    if (!project_code || !buildup_code || !lot_date) return '';
    var ymd = String(lot_date).slice(2).replace(/-/g, '');
    return [project_code, buildup_code, ymd, String(seq_no || 1).padStart(2, '0')].join('-');
  }

  /** Next running number for a lot name on a given date (spec 3). */
  function nextLotSeq(lot_date) {
    var max = 0;
    (state.data.substrate_lots || []).forEach(function (l) {
      if (l.lot_date === lot_date && isNum(l.seq_no) && l.seq_no > max) max = l.seq_no;
    });
    return max + 1;
  }

  /** Create a substrate lot. The name builder lives in the view (M5). */
  function createLot(o) {
    requireUser();
    assert(isStr(o.name), 'The lot needs a name');
    var dup = state.data.substrate_lots.filter(function (l) { return l.name === o.name; })[0];
    assert(!dup, 'A substrate lot called ' + o.name + ' already exists');
    assert(isNum(o.panels_planned) && o.panels_planned >= 0, 'Planned panels must be 0 or more');
    assert(isNum(o.setups_planned) && o.setups_planned >= 0, 'Planned setups must be 0 or more');

    var lot = {
      id: newId('lot'), name: o.name,
      project_id: o.project_id || null, buildup_id: o.buildup_id || null,
      lot_date: o.lot_date || viennaDate(), seq_no: o.seq_no || null,
      panels_planned: o.panels_planned, setups_planned: o.setups_planned,
      panel_size: o.panel_size || '', panel_material: o.panel_material || '',
      customer_doe_id: o.customer_doe_id || '', description: o.description || '',
      pet_tolerance_mm: isNum(o.pet_tolerance_mm) ? o.pet_tolerance_mm : getSetting('pet_default_tol_mm'),
      legacy_name: !!o.legacy_name, archived: false,
      extra: XF().normalizeExtra(listLotFields(true), o.extra || {}),
      created_ts: nowIso(), created_by: state.currentUserId, version: 1
    };
    state.data.substrate_lots.push(lot);
    audit('substrate_lot', lot.id, 'create', null, null, lot.name, null);
    return commit().then(function () { return lot; });
  }

  /**
   * Edit a substrate lot. Used above all to give an imported legacy lot its
   * project and build-up. Changing the name requires a reason (spec 12).
   */
  function updateLot(o) {
    requireUser();
    var lot = need('substrate_lots', o.lot_id, 'Substrate lot');
    checkVersion(lot, o.version, 'This lot');

    var FIELDS = ['project_id', 'buildup_id', 'name', 'panels_planned', 'setups_planned',
                  'panel_size', 'panel_material', 'customer_doe_id', 'description',
                  'pet_tolerance_mm', 'lot_date', 'archived'];
    var changed = 0;
    // Extra (admin-defined) answers are one audited change, compared as JSON.
    if ('extra' in o.fields) {
      var nextExtra = XF().normalizeExtra(listLotFields(true), o.fields.extra || {});
      if (JSON.stringify(lot.extra || {}) !== JSON.stringify(nextExtra)) {
        audit('substrate_lot', lot.id, 'update', 'extra', lot.extra || {}, nextExtra, o.reason || null);
        lot.extra = nextExtra;
        changed++;
      }
    }
    FIELDS.forEach(function (f) {
      if (!(f in o.fields)) return;
      var next = o.fields[f];
      if (f === 'name') {
        assert(isStr(next), 'The lot needs a name');
        assert(isStr(o.reason), 'A reason is required to rename a lot');
        var dup = state.data.substrate_lots.filter(function (l) {
          return l.name === next && l.id !== lot.id;
        })[0];
        assert(!dup, 'A substrate lot called ' + next + ' already exists');
      }
      if (f === 'archived') assert(isStr(o.reason), 'A reason is required to archive or restore a lot');
      if (f === 'project_id' && next) need('projects', next, 'Project');
      if (f === 'buildup_id' && next) need('buildups', next, 'Build-up');
      if (f === 'panels_planned' || f === 'setups_planned') {
        assert(isNum(next) && next >= 0, 'Panels and setups must be 0 or more');
      }
      if (lot[f] === next) return;
      audit('substrate_lot', lot.id, 'update', f, lot[f], next, o.reason || null);
      lot[f] = next;
      changed++;
    });
    assert(changed, 'Nothing was changed');
    lot.version += 1;
    return commit().then(function () { return lot; });
  }

  /**
   * Record a lamination run. Top and Bottom are consumed equally.
   * The length factors in force are stored on the run itself (spec §8).
   */
  function addUsageRun(o) {
    requireUser();
    var pair = need('roll_pairs', o.pair_id, 'Roll pair');
    need('substrate_lots', o.lot_id, 'Substrate lot');
    assert(isNum(o.panels) && o.panels >= 0, 'Panels must be 0 or more');
    assert(isNum(o.setups) && o.setups >= 0, 'Setups must be 0 or more');
    var affected = o.rolls_affected || 'both';
    assert(['both', 'T', 'B', 'S'].indexOf(affected) !== -1, 'Unknown rolls_affected: ' + affected);

    var m_per_panel = isNum(o.m_per_panel) ? o.m_per_panel : getSetting('m_per_panel');
    var m_per_setup = isNum(o.m_per_setup) ? o.m_per_setup : getSetting('m_per_setup');
    var used = window.ABF.domain.lengthUsedForRunM({
      panels: o.panels, setups: o.setups, m_per_panel: m_per_panel, m_per_setup: m_per_setup
    });

    var run = {
      id: newId('run'), pair_id: pair.id, rolls_affected: affected, lot_id: o.lot_id,
      panels: o.panels, setups: o.setups,
      m_per_panel: m_per_panel, m_per_setup: m_per_setup, length_used_m: used,
      run_ts: toIso(o.run_ts || nowIso()), note: o.note || '', kind: o.kind || 'normal',
      voided: false, void_reason: null,
      created_by: state.currentUserId, version: 1
    };
    state.data.usage_runs.push(run);
    audit('usage_run', run.id, 'create', 'length_used_m', null, used, o.reason || null);
    return commit().then(function () { return run; });
  }

  /** Save a calculator result as a length measurement (never a silent overwrite). */
  function addMeasurement(o) {
    requireUser();
    var roll = need('rolls', o.roll_id, 'Roll');
    assert(isNum(o.radial_thickness_mm) && o.radial_thickness_mm > 0, 'Radial thickness must be positive');

    var core = isNum(o.core_id_mm) ? o.core_id_mm : getSetting('calc_core_id_mm');
    var abf = isNum(o.abf_um) ? o.abf_um : getSetting('calc_abf_um');
    var pet = isNum(o.pet_um) ? o.pet_um : getSetting('calc_pet_um');
    var measured = window.ABF.domain.calcRollLengthM({
      radial_thickness_mm: o.radial_thickness_mm, core_id_mm: core, abf_um: abf, pet_um: pet
    });

    var m = {
      id: newId('len'), roll_id: roll.id,
      radial_thickness_mm: o.radial_thickness_mm, core_id_mm: core, abf_um: abf, pet_um: pet,
      measured_length_m: measured,
      expected_length_m: isNum(o.expected_length_m) ? o.expected_length_m : null,
      ts: toIso(o.ts || nowIso()), note: o.note || '', kind: o.kind || 'normal',
      voided: false, void_reason: null,
      created_by: state.currentUserId, version: 1
    };
    state.data.length_measurements.push(m);
    audit('length_measurement', m.id, 'create', 'measured_length_m',
          m.expected_length_m, measured, o.reason || null);
    return commit().then(function () { return m; });
  }

  /**
   * Set one PET2EDGE value. Dummy and Output are separate stages - the old
   * tool shared one set of data between them (spec §20).
   */
  function setPet2Edge(o) {
    requireUser();
    need('substrate_lots', o.lot_id, 'Substrate lot');
    assert(['dummy', 'output'].indexOf(o.stage) !== -1, 'Stage must be dummy or output');
    assert(['front', 'back'].indexOf(o.side) !== -1, 'Side must be front or back');
    assert(['TL', 'TR', 'BL', 'BR'].indexOf(o.corner) !== -1, 'Unknown corner: ' + o.corner);
    assert(['tb', 'lr'].indexOf(o.edge) !== -1, 'Edge must be tb or lr');
    assert(o.value_mm === null || (isNum(o.value_mm) && o.value_mm >= 0), 'The value must be a positive number of mm');

    var existing = state.data.pet2edge_values.filter(function (v) {
      return !v.voided && v.lot_id === o.lot_id && v.stage === o.stage &&
             v.side === o.side && v.corner === o.corner && v.edge === o.edge;
    })[0];

    if (existing) {
      if (existing.value_mm === o.value_mm) return Promise.resolve(existing);
      assert(isStr(o.reason), 'A reason is required to change an existing PET2EDGE value');
      audit('pet2edge_value', existing.id, 'update', 'value_mm', existing.value_mm, o.value_mm, o.reason);
      existing.value_mm = o.value_mm;
      existing.ts = toIso(o.ts || nowIso());
      existing.version += 1;
      return commit().then(function () { return existing; });
    }

    var v = {
      id: newId('p2e'), lot_id: o.lot_id, stage: o.stage, side: o.side,
      corner: o.corner, edge: o.edge, value_mm: o.value_mm,
      ts: toIso(o.ts || nowIso()), kind: o.kind || 'normal',
      voided: false, void_reason: null,
      created_by: state.currentUserId, version: 1
    };
    state.data.pet2edge_values.push(v);
    audit('pet2edge_value', v.id, 'create', 'value_mm', null, o.value_mm, null);
    return commit().then(function () { return v; });
  }

  /** Change settings. Every key is audited separately (spec §12). */
  function updateSettings(changes, reason) {
    requireUser();
    assert(changes && typeof changes === 'object', 'Nothing to change');
    var keys = Object.keys(changes);
    assert(keys.length, 'Nothing to change');

    // Validate everything before writing anything, for the same reason as above.
    keys.forEach(function (key) {
      var next = changes[key];
      if (key === 'status_warning_pct' || key === 'status_critical_pct') {
        assert(isNum(next) && next >= 0 && next <= 100, key + ' must be between 0 and 100');
      }
      if (key === 'default_profile_id') {
        var prof = need('lifetime_profiles', next, 'Lifetime profile');
        assert(prof.is_official, 'Only an official profile can be the default');
      }
      if (key === 'office_theme') {
        assert(next === null || (typeof next === 'string' && next.length <= 32),
          'office_theme must be a theme key or empty');
      }
    });

    var nextWarn = ('status_warning_pct' in changes) ? changes.status_warning_pct
                 : getSetting('status_warning_pct');
    var nextCrit = ('status_critical_pct' in changes) ? changes.status_critical_pct
                 : getSetting('status_critical_pct');
    assert(nextCrit <= nextWarn, 'Critical % must be at or below Warning %');

    keys.forEach(function (key) {
      var old = getSetting(key);
      var next = changes[key];
      if (JSON.stringify(old) === JSON.stringify(next)) return;
      setSettingValue(key, next);
      audit('setting', key, 'update', key, old, next, reason || null);
    });
    return commit().then(function () { return settingsObject(); });
  }

  /** Assign a grade its lifetime profile. Only official profiles are allowed (§4). */
  function setGradeProfile(grade_id, profile_id, reason) {
    requireUser();
    var grade = need('abf_grades', grade_id, 'ABF grade');
    if (profile_id) {
      var prof = need('lifetime_profiles', profile_id, 'Lifetime profile');
      assert(prof.is_official,
        'Only a profile marked official can drive status. "' + prof.name + '" is an engineering estimate.');
    }
    audit('abf_grade', grade_id, 'update', 'profile_id', grade.profile_id, profile_id, reason || null);
    grade.profile_id = profile_id || null;
    return commit().then(function () { return grade; });
  }

  /**
   * Film thicknesses for a pair: the pair's own values win, then its grade's
   * defaults, then the global calculator defaults.
   */
  function thicknessesForPair(pair) {
    var grade = pair ? byId('abf_grades', pair.grade_id) : null;
    return {
      abf_um: isNum(pair && pair.abf_thickness_um) ? pair.abf_thickness_um
            : isNum(grade && grade.abf_thickness_um) ? grade.abf_thickness_um
            : getSetting('calc_abf_um'),
      pet_um: isNum(pair && pair.pet_thickness_um) ? pair.pet_thickness_um
            : isNum(grade && grade.pet_thickness_um) ? grade.pet_thickness_um
            : getSetting('calc_pet_um')
    };
  }

  /**
   * Guess the Bottom supplier lot from the Top one by flipping the A/B letter:
   * "5Y14-707-A02" -> "5Y14-707-B02". Every real pair in the backup follows
   * this, so copying the Top value verbatim was never right.
   * Returns the input unchanged when there is no A/B letter to flip.
   */
  function guessBottomLot(topLot) {
    var top = (topLot || '').trim();
    if (!top) return '';
    return top.replace(/-([AB])(\d*)$/, function (all, letter, digits) {
      return '-' + (letter === 'A' ? 'B' : 'A') + digits;
    });
  }

  /**
   * The two supplier lots of a pair, compressed to what differs.
   *   "5Y14-707-A02" + "5Y14-707-B02" -> "5Y14-707-A02/B02"
   *   "C6524-330-A45" + "C6524-330-A49" -> "C6524-330-A45/A49"
   * With no shared stem both are shown in full. Pure, so it can be tested.
   */
  function compressLots(top, bottom) {
    top = (top || '').trim();
    bottom = (bottom || '').trim();
    if (!top) return bottom;
    if (!bottom || top === bottom) return top;

    var i = 0;
    while (i < top.length && i < bottom.length && top.charAt(i) === bottom.charAt(i)) i++;

    // Only fold at a separator, or the split lands mid-code.
    var cut = Math.max(top.lastIndexOf('-', i - 1),
                       top.lastIndexOf('_', i - 1),
                       top.lastIndexOf(' ', i - 1));
    if (cut < 4) return top + ' \u00b7 ' + bottom;
    return top + '/' + bottom.slice(cut + 1);
  }

  /**
   * How a pair is known at the bench: its supplier lots, Top first.
   * The pair ID is a key for the audit trail, not what anyone reads.
   */
  function pairLotLabel(pair) {
    if (!pair) return '';
    var rolls = rollsOfPair(pair.id);
    var top = rolls.filter(function (r) { return r.position === 'T'; })[0];
    var bottom = rolls.filter(function (r) { return r.position === 'B'; })[0];
    if (!top && !bottom) return rolls.length ? (rolls[0].supplier_lot_no || pair.id) : pair.id;
    if (!top || !bottom) {
      var only = top || bottom;
      return only.supplier_lot_no || pair.id;
    }
    return compressLots(top.supplier_lot_no, bottom.supplier_lot_no) || pair.id;
  }

  /** Grade family name plus the pair's thickness, e.g. "GL102 · 37.5 um". */
  function gradeLabel(pair) {
    var grade = pair ? byId('abf_grades', pair.grade_id) : null;
    var t = thicknessesForPair(pair);
    var name = grade ? grade.name : 'Unknown grade';
    return isNum(t.abf_um) ? name + ' \u00b7 ' + t.abf_um + ' \u00b5m' : name;
  }

  /** The profile that drives a roll's status: the grade's, else the default. */
  function profileForGrade(grade_id) {
    var grade = byId('abf_grades', grade_id);
    var id = (grade && grade.profile_id) || getSetting('default_profile_id');
    return byId('lifetime_profiles', id);
  }

  /* ------------------------------------------------------------------ *
   * Settings / admin writes (spec §11)
   * ------------------------------------------------------------------ */

  /** Add a user. IDs are stable so SSO can be added after a server move. */
  function createUser(o) {
    requireUser();
    assert(isStr(o.name), 'Enter a name');
    var name = o.name.trim();
    var dup = state.data.users.filter(function (u) { return u.name === name; })[0];
    assert(!dup, 'A user called ' + name + ' already exists');
    var user = { id: newId('usr'), name: name, active: true, is_admin: !!o.is_admin };
    if (isStr(o.email)) user.email = o.email.trim().toLowerCase();   // REACT: Microsoft sign-in email
    state.data.users.push(user);
    audit('user', user.id, 'create', 'name', null, name, o.reason || null);
    return commit().then(function () { return user; });
  }

  /** Rename, deactivate or change the admin flag of a user. */
  function updateUser(o) {
    requireUser();
    var user = need('users', o.user_id, 'User');

    // Work out the result FIRST and check the invariant against it. Mutating
    // and then asserting leaves a rejected change sitting in memory, where a
    // later successful save would write it out.
    var pending = [];
    ['name', 'active', 'is_admin', 'email'].forEach(function (f) {   // REACT: + email
      if (!(f in o.fields)) return;
      var next = o.fields[f];
      if (f === 'email') next = isStr(next) ? next.trim().toLowerCase() : null;
      if (f === 'name') assert(isStr(next), 'Enter a name');
      if (user[f] === next) return;
      pending.push({ field: f, from: user[f], to: next });
    });
    assert(pending.length, 'Nothing was changed');

    var wouldBe = {};
    pending.forEach(function (c) { wouldBe[c.field] = c.to; });
    var stillAdmin = ('is_admin' in wouldBe ? wouldBe.is_admin : user.is_admin) &&
                     ('active' in wouldBe ? wouldBe.active : user.active);
    var otherAdmins = state.data.users.filter(function (u) {
      return u.id !== user.id && u.active && u.is_admin;
    });
    assert(stillAdmin || otherAdmins.length, 'At least one active admin must remain');

    pending.forEach(function (c) {
      audit('user', user.id, 'update', c.field, c.from, c.to, o.reason || null);
      user[c.field] = c.to;
    });
    return commit().then(function () { return user; });
  }

  /**
   * Create or update an ABF grade. A grade is a family (GL102, GXT62) with
   * default film thicknesses; the actual thickness lives on each pair.
   */
  function saveGrade(o) {
    requireUser();
    assert(isStr(o.name), 'Enter the grade family, e.g. GL102');
    var name = o.name.trim();
    var abf = isNum(o.abf_thickness_um) ? o.abf_thickness_um : getSetting('calc_abf_um');
    var pet = isNum(o.pet_thickness_um) ? o.pet_thickness_um : getSetting('calc_pet_um');
    assert(abf > 0 && pet > 0, 'Default thicknesses must be positive numbers of um');
    if (o.profile_id) {
      var prof = need('lifetime_profiles', o.profile_id, 'Lifetime profile');
      assert(prof.is_official,
        'Only an official profile can drive status. "' + prof.name + '" is an engineering estimate.');
    }

    if (o.grade_id) {
      var grade = need('abf_grades', o.grade_id, 'ABF grade');
      var changed = 0;
      var next = { name: name, abf_thickness_um: abf, pet_thickness_um: pet,
                   profile_id: o.profile_id || null, active: o.active !== false };
      Object.keys(next).forEach(function (f) {
        if (grade[f] === next[f]) return;
        audit('abf_grade', grade.id, 'update', f, grade[f], next[f], o.reason || null);
        grade[f] = next[f];
        changed++;
      });
      assert(changed, 'Nothing was changed');
      return commit().then(function () { return grade; });
    }

    var dup = state.data.abf_grades.filter(function (g) { return g.name === name; })[0];
    assert(!dup, 'Grade ' + name + ' already exists');
    var row = { id: familyId(name), name: name, profile_id: o.profile_id || null,
                abf_thickness_um: abf, pet_thickness_um: pet, active: true };
    if (byId('abf_grades', row.id)) row.id = newId('grade');
    state.data.abf_grades.push(row);
    audit('abf_grade', row.id, 'create', 'name', null, name, o.reason || null);
    return commit().then(function () { return row; });
  }

  /**
   * Create a lifetime profile, or supersede an existing one.
   * Profiles are versioned, never overwritten (spec §11), because changing
   * one silently would rewrite the status of every roll that uses it.
   */
  function saveProfile(o) {
    requireUser();
    assert(isStr(o.name), 'Enter a profile name');
    assert(isStr(o.source), 'The source or reference text is required');
    ['room_max_h', 'fridge_max_h', 'freezer_max_h'].forEach(function (f) {
      assert(isNum(o[f]) && o[f] > 0, f + ' must be a positive number of hours');
    });
    assert(isNum(o.thaw_penalty_room_h) && o.thaw_penalty_room_h >= 0,
           'The thaw penalty must be 0 or more room-hours');

    var row = {
      id: newId('prof'), name: o.name.trim(),
      room_max_h: o.room_max_h, fridge_max_h: o.fridge_max_h, freezer_max_h: o.freezer_max_h,
      thaw_penalty_room_h: o.thaw_penalty_room_h, source: o.source.trim(),
      effective_from_ts: toIso(o.effective_from_ts || nowIso()),
      is_official: !!o.is_official, superseded_by: null
    };
    state.data.lifetime_profiles.push(row);
    audit('lifetime_profile', row.id, 'create', 'name', null, row.name, o.reason || null);

    if (o.supersedes) {
      var old = need('lifetime_profiles', o.supersedes, 'Lifetime profile');
      assert(isStr(o.reason), 'A reason is required when replacing a profile');
      audit('lifetime_profile', old.id, 'update', 'superseded_by', old.superseded_by, row.id, o.reason);
      old.superseded_by = row.id;
      old.is_official = false;
    }
    return commit().then(function () { return row; });
  }

  /** Mark a profile official, or withdraw that mark. */
  function setProfileOfficial(profile_id, is_official, reason) {
    requireUser();
    assert(isStr(reason), 'A reason is required to change which profile is official');
    var prof = need('lifetime_profiles', profile_id, 'Lifetime profile');
    if (!is_official) {
      assert(getSetting('default_profile_id') !== prof.id,
             'This is the default profile. Pick another default first.');
      var users = state.data.abf_grades.filter(function (g) { return g.profile_id === prof.id; });
      assert(!users.length, 'This profile is assigned to ' + users.length +
             ' grade(s). Change them first.');
    }
    audit('lifetime_profile', prof.id, 'update', 'is_official', prof.is_official, !!is_official, reason);
    prof.is_official = !!is_official;
    return commit().then(function () { return prof; });
  }

  /** Create or update a storage location and its slot grid. */
  function saveLocation(o) {
    requireUser();
    assert(isStr(o.name), 'Enter a location name');
    assert(window.ABF.domain.CONDITIONS.indexOf(o.condition) !== -1, 'Pick a condition for this location');
    assert(isNum(o.rows) && o.rows > 0 && isNum(o.cols) && o.cols > 0,
           'Rows and columns must be positive whole numbers');

    if (o.location_id) {
      var loc = need('locations', o.location_id, 'Location');
      var shrinking = o.rows * o.cols < loc.rows * loc.cols;
      if (shrinking) {
        var lost = state.data.roll_pairs.filter(function (p) {
          return !p.archived && p.location_id === loc.id && p.slot_no > o.rows * o.cols;
        });
        assert(!lost.length, lost.length + ' pair(s) sit in slots that would disappear. Move them first.');
      }
      var changed = 0;
      ['name', 'condition', 'rows', 'cols', 'active'].forEach(function (f) {
        var next = (f === 'active') ? (o.active !== false) : o[f];
        if (loc[f] === next) return;
        audit('location', loc.id, 'update', f, loc[f], next, o.reason || null);
        loc[f] = next;
        changed++;
      });
      assert(changed, 'Nothing was changed');
      return commit().then(function () { return loc; });
    }

    var row = { id: newId('loc'), name: o.name.trim(), condition: o.condition,
                rows: o.rows, cols: o.cols, active: true };
    state.data.locations.push(row);
    audit('location', row.id, 'create', 'name', null, row.name, o.reason || null);
    return commit().then(function () { return row; });
  }

  /** Set or change the admin PIN. Only the SHA-256 hash is stored (spec §2). */
  function setAdminPin(newPin, reason) {
    requireUser();
    assert(isStr(newPin) && /^[0-9]{4,12}$/.test(String(newPin).trim()),
           'The PIN must be 4 to 12 digits');
    return hashPin(String(newPin).trim()).then(function (hash) {
      audit('setting', 'admin_pin_hash', 'update', 'admin_pin_hash',
            getSetting('admin_pin_hash') ? '(set)' : null, '(set)', reason || null);
      setSettingValue('admin_pin_hash', hash);
      return commit();
    });
  }

  /**
   * Hard-delete archived pairs older than `days`. The only delete in the app,
   * and the only place records leave the file (spec §11, §12).
   */
  function purgeArchived(days, reason) {
    requireUser();
    assert(isStr(reason), 'A reason is required to purge archived data');
    assert(isNum(days) && days >= 0, 'Enter a number of days');
    var cutoff = Date.now() - days * 86400000;

    var doomed = state.data.roll_pairs.filter(function (p) {
      return p.archived && p.archived_ts && Date.parse(p.archived_ts) < cutoff;
    });
    assert(doomed.length, 'Nothing is archived older than ' + days + ' days');

    var pairIds = {}, rollIds = {};
    doomed.forEach(function (p) { pairIds[p.id] = true; });
    state.data.rolls.forEach(function (r) { if (pairIds[r.pair_id]) rollIds[r.id] = true; });

    var counts = { pairs: doomed.length, rolls: 0, periods: 0, runs: 0, measurements: 0 };
    counts.rolls = Object.keys(rollIds).length;
    counts.periods = state.data.condition_periods.filter(function (p) { return rollIds[p.roll_id]; }).length;
    counts.runs = state.data.usage_runs.filter(function (r) { return pairIds[r.pair_id]; }).length;
    counts.measurements = state.data.length_measurements.filter(function (m) { return rollIds[m.roll_id]; }).length;

    state.data.condition_periods = state.data.condition_periods.filter(function (p) { return !rollIds[p.roll_id]; });
    state.data.length_measurements = state.data.length_measurements.filter(function (m) { return !rollIds[m.roll_id]; });
    state.data.usage_runs = state.data.usage_runs.filter(function (r) { return !pairIds[r.pair_id]; });
    state.data.rolls = state.data.rolls.filter(function (r) { return !rollIds[r.id]; });
    state.data.roll_pairs = state.data.roll_pairs.filter(function (p) { return !pairIds[p.id]; });

    // The audit entry stays behind as the record that this happened.
    audit('roll_pair', 'purge', 'delete', null, JSON.stringify(counts), null, reason);
    return commit().then(function () { return counts; });
  }

  /**
   * Write a whole import plan in ONE save (spec §13).
   *
   * Records are appended, never merged into existing ones, and every old ID
   * goes into legacy_id_map so running the same file twice cannot duplicate.
   */
  function applyImport(plan, report) {
    requireUser();
    assert(plan && typeof plan === 'object', 'Nothing to import');

    var mapped = {};
    (state.data.legacy_id_map || []).forEach(function (m) { mapped[m.old_id] = true; });
    var fresh = (plan.legacy_id_map || []).filter(function (m) { return !mapped[m.old_id]; });
    assert(fresh.length || (plan.roll_pairs || []).length,
           'Everything in this file has already been imported.');

    var counts = {};
    ['abf_grades', 'roll_pairs', 'rolls', 'condition_periods', 'substrate_lots',
     'usage_runs', 'length_measurements', 'pet2edge_values'].forEach(function (c) {
      var rows = plan[c] || [];
      // Never overwrite an existing record with the same id.
      var existing = {};
      state.data[c].forEach(function (r) { existing[r.id] = true; });
      var added = rows.filter(function (r) { return !existing[r.id]; });
      state.data[c] = state.data[c].concat(added);
      counts[c] = added.length;
    });

    fresh.forEach(function (m) { state.data.legacy_id_map.push(m); });
    counts.legacy_id_map = fresh.length;

    audit('import', 'abf_data.json', 'create', null, null,
          JSON.stringify(counts), 'Imported from HTML tool');

    if (report && report.warnings && report.warnings.length) {
      audit('import', 'abf_data.json', 'create', 'warnings', null,
            String(report.warnings.length), 'Anomalies imported as-is, see the preview report');
    }

    return commit().then(function () { return counts; });
  }

  /** How many records of this backup are already in the file. */
  function importedCount(oldIds) {
    var mapped = {};
    (state.data.legacy_id_map || []).forEach(function (m) { mapped[m.old_id] = true; });
    return (oldIds || []).filter(function (id) { return mapped[id]; }).length;
  }

  /* ------------------------------------------------------------------ *
   * Admin PIN (soft protection, spec §2)
   * ------------------------------------------------------------------ */

  function hashPin(pin) {
    var bytes = new TextEncoder().encode(String(pin));
    return crypto.subtle.digest('SHA-256', bytes).then(function (buf) {
      return Array.from(new Uint8Array(buf)).map(function (b) {
        return b.toString(16).padStart(2, '0');
      }).join('');
    });
  }

  function verifyPin(pin) {
    var stored = getSetting('admin_pin_hash');
    if (!stored) return Promise.resolve(true); // no PIN set yet
    return hashPin(pin).then(function (h) { return h === stored; });
  }

  /* ------------------------------------------------------------------ *
   * Commit
   * ------------------------------------------------------------------ */

  /** Save after a mutation. On failure the change stays in memory. */
  /* ------------------------------------------------------------------ *
   * Deleting admin list entries (admin only, audited)
   * An entry can be deleted only while nothing points at it; otherwise it
   * is hidden instead (active = false), so history never loses its names.
   * ------------------------------------------------------------------ */

  var DELETABLE = {
    projects:  { label: 'project',  uses: [['substrate_lots', 'project_id', 'lot']] },
    buildups:  { label: 'build-up', uses: [['substrate_lots', 'buildup_id', 'lot']] },
    abf_grades: { label: 'grade',   uses: [['roll_pairs', 'grade_id', 'roll pair']] },
    locations: { label: 'location', uses: [['roll_pairs', 'location_id', 'roll pair']] }
  };

  /** What still uses a list entry: {count, text} - text like "3 lots, 1 roll pair". */
  function entryUsage(collection, id) {
    var spec = DELETABLE[collection];
    assert(spec, 'This list cannot be deleted from: ' + collection);
    var count = 0, parts = [];
    spec.uses.forEach(function (u) {
      var n = (state.data[u[0]] || []).filter(function (r) { return r[u[1]] === id; }).length;
      if (n) { count += n; parts.push(n + ' ' + u[2] + (n === 1 ? '' : 's')); }
    });
    return { count: count, text: parts.join(', ') };
  }

  function deleteListEntry(collection, id, reason) {
    requireUser();
    var spec = DELETABLE[collection];
    assert(spec, 'This list cannot be deleted from: ' + collection);
    assert(isStr(reason), 'A reason is required');
    var row = need(collection, id, spec.label.charAt(0).toUpperCase() + spec.label.slice(1));
    var usage = entryUsage(collection, id);
    assert(!usage.count, 'This ' + spec.label + ' is still used by ' + usage.text +
      '. Hide it instead (Edit, then untick Active).', 'in_use');
    state.data[collection] = state.data[collection].filter(function (r) { return r.id !== id; });
    audit(spec.label, id, 'delete', null, row.code || row.name || id, null, reason.trim());
    return commit();
  }

  /* ------------------------------------------------------------------ *
   * Lot fields: admin-defined extra fields on every substrate lot.
   * Answers live by field ID on lot.extra; choices by choice ID, so renames
   * never break history. A field is deleted only while no lot answers it;
   * otherwise it is hidden (active = false) and old answers stay readable.
   * ------------------------------------------------------------------ */

  /** Lot fields in line order; hidden ones too when `all` is set. */
  function listLotFields(all) {
    var rows = (state.data.lot_fields || []).slice();
    rows.sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
    return all ? rows : rows.filter(function (f) { return f.active !== false; });
  }

  function byFieldId(id) {
    return (state.data.lot_fields || []).filter(function (f) { return f.id === id; })[0] || null;
  }

  /** How many lots answer a field: {count} for the delete guard. */
  function lotFieldUsage(id) {
    var n = (state.data.substrate_lots || []).filter(function (l) {
      return !XF().isEmptyAnswer((l.extra || {})[id]);
    }).length;
    return { count: n, text: n + ' lot' + (n === 1 ? '' : 's') };
  }

  /**
   * Add or edit a lot field (admin, audited).
   * o.fields: {label, type, required, help, unit, min, max, choiceLabels, active}.
   * Choice labels are matched to keep their IDs stable; removed ones are kept
   * hidden so old answers still resolve. Changing the type is refused while
   * any lot answers the field - hide it and add a new one instead.
   */
  function saveLotField(o) {
    requireUser();
    var isEdit = !!o.id;
    var row = isEdit ? byFieldId(o.id) : null;
    if (isEdit) assert(row, 'Not found: ' + o.id);
    if (isEdit) checkVersion(row, o.version, 'This field');

    var d = o.fields || {};
    var err = XF().checkFieldDef(d);
    assert(!err, err || 'Invalid field');
    var label = String(d.label).trim();
    var dup = (state.data.lot_fields || []).filter(function (f) {
      return f.label.trim().toLowerCase() === label.toLowerCase() && (!isEdit || f.id !== row.id);
    })[0];
    assert(!dup, 'A lot field called ' + label + ' already exists');

    var type = d.type;
    if (isEdit && row.type !== type && lotFieldUsage(row.id).count) {
      throw StoreError('Lots already answer "' + row.label + '". Hide it and add a new field instead.',
        'in_use');
    }

    function numOrNull(v) {
      if (v === '' || v === null || v === undefined) return null;
      var n = Number(v);
      assert(isFinite(n), 'Min and max must be numbers');
      return n;
    }

    var choices = null;
    if (type === 'choice' || type === 'multichoice') {
      var prev = isEdit ? (row.choices || []) : [];
      var seen = {};
      choices = [];
      (d.choiceLabels || []).forEach(function (entry) {
        var name = String((entry && typeof entry === 'object') ? entry.label : entry || '').trim();
        var wantId = (entry && typeof entry === 'object' && entry.id) ? entry.id : null;
        if (!name || seen[name.toLowerCase()]) return;
        seen[name.toLowerCase()] = true;
        // Match by ID first (a true rename keeps the ID), then by exact label.
        var old = (wantId && prev.filter(function (c) { return c.id === wantId; })[0]) ||
          prev.filter(function (c) { return c.label === name; })[0];
        choices.push(old
          ? { id: old.id, label: name, active: true }
          : { id: newId('ch'), label: name, active: true });
      });
      // Removed labels stay, hidden: old answers keep resolving.
      prev.forEach(function (c) {
        if (!seen[c.label.toLowerCase()]) choices.push({ id: c.id, label: c.label, active: false });
      });
    }

    var isNew = !isEdit;
    if (isNew) {
      var maxSort = 0;
      (state.data.lot_fields || []).forEach(function (f) {
        if (isNum(f.sort) && f.sort > maxSort) maxSort = f.sort;
      });
      row = { id: newId('lfld'), sort: maxSort + 1, version: 1 };
    }
    var before = JSON.stringify(row);
    row.label = label;
    row.type = type;
    row.required = !!d.required;
    row.help = String(d.help || '').trim();
    row.unit = type === 'number' ? String(d.unit || '').trim() : '';
    row.min = type === 'number' ? numOrNull(d.min) : null;
    row.max = type === 'number' ? numOrNull(d.max) : null;
    if (choices) row.choices = choices;
    else delete row.choices;
    if (isEdit) row.active = d.active !== false;
    else row.active = true;
    row.version = (row.version || 0) + (isEdit ? 1 : 0);
    if (before === JSON.stringify(row)) throw StoreError('Nothing was changed', 'no_change');
    if (isNew) state.data.lot_fields.push(row);
    audit('lot_field', row.id, isEdit ? 'update' : 'create', null, null, row.label, o.reason || null);
    return commit().then(function () { return row; });
  }

  /** Delete a lot field (admin, audited) - only while no lot answers it. */
  function deleteLotField(id, reason) {
    requireUser();
    var row = byFieldId(id);
    assert(row, 'Not found: ' + id);
    assert(isStr(reason), 'A reason is required');
    var usage = lotFieldUsage(id);
    assert(!usage.count, '"' + row.label + '" is still answered by ' + usage.text +
      '. Hide it instead (Edit, then untick Active).', 'in_use');
    state.data.lot_fields = (state.data.lot_fields || []).filter(function (f) { return f.id !== id; });
    audit('lot_field', id, 'delete', null, row.label, null, reason.trim());
    return commit();
  }

  /* ------------------------------------------------------------------ *
   * Undo: the last change can be taken back for UNDO_MS.
   * The file as it was before each change is kept (as JSON text), so undo
   * puts every collection back exactly - except the audit log, which only
   * grows: the original entries stay and an "undo" entry is added.
   * ------------------------------------------------------------------ */

  var UNDO_MS = 10000;

  function resetUndo() {
    state.baseline = state.data ? JSON.stringify(state.data) : null;
    state.auditLen = state.data ? state.data.audit_log.length : 0;
    state.undo = null;
  }

  /** Remember what the last user change replaced (called by commit). */
  function recordUndo() {
    var added = state.data.audit_log.slice(state.auditLen || 0);
    if (state.undoing || !state.baseline || !added.length) { state.undo = null; }
    else {
      var e = added[added.length - 1];
      state.undo = { before: state.baseline, ts: Date.now(),
                     label: String(e.action || 'change').replace(/_/g, ' ') + ' ' + String(e.entity || '').replace(/_/g, ' ') +
                            (e.entity_id ? ' ' + e.entity_id : '') };
    }
    state.baseline = JSON.stringify(state.data);
    state.auditLen = state.data.audit_log.length;
  }

  /** {label, ms_left} while the last change can still be undone, else null. */
  function undoInfo() {
    var u = state.undo;
    if (!u) return null;
    var left = UNDO_MS - (Date.now() - u.ts);
    return left > 0 ? { label: u.label, ms_left: left } : null;
  }

  /** Take back the last change. Audited; cannot itself be undone. */
  function undoLast() {
    requireUser();
    var info = undoInfo();
    assert(info, 'There is nothing to undo any more (undo is possible for ' + UNDO_MS / 1000 + ' s after a change).', 'no_undo');
    var before = JSON.parse(state.undo.before);
    before.audit_log = state.data.audit_log;           // history only grows
    before.revision = state.data.revision;              // keep the file bookkeeping current
    before.saved_ts = state.data.saved_ts;
    before.saved_by = state.data.saved_by;
    state.data = before;
    audit('undo', null, 'undo', null, info.label, null, 'Undo of the last change');
    state.undoing = true;
    var p = commit();
    state.undoing = false;
    return p.then(function () { return info.label; });
  }

  function commit() {
    recordUndo();
    state.changeSeq = (state.changeSeq || 0) + 1;   // read caches (summaries.js) key on this
    if (!state.undoing) {
      try { window.dispatchEvent(new CustomEvent('abf:committed')); } catch (ignored) { /* old browsers */ }
    }
    return save().catch(function (e) {
      console.error('ABF: save failed', e);
      // The shell listens for this and offers Retry / Download as a file.
      // The change itself stays in memory, so nothing is lost (spec §15).
      try {
        window.dispatchEvent(new CustomEvent('abf:save-failed', { detail: e }));
      } catch (ignored) { /* very old browsers */ }
      throw e;
    });
  }

  /* ------------------------------------------------------------------ *
   * Read-only access for views
   * ------------------------------------------------------------------ */

  function data() { return state.data; }
  function status() {
    return {
      backend: backendMode(),
      connected: !!state.dirHandle,
      loaded: !!state.data,
      revision: state.loadedRevision,
      changeSeq: state.changeSeq || 0,
      folderName: state.dirHandle && state.dirHandle.name ? state.dirHandle.name : null,
      savedTs: state.data ? state.data.saved_ts || null : null,
      savedBy: state.data ? state.data.saved_by || null : null,
      pendingSave: state.pendingSave,
      currentUserId: state.currentUserId,
      lastError: state.lastError,
      recoveredFromPrev: !!state.recoveredFromPrev
    };
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    UNDO_MS: UNDO_MS,
    entryUsage: entryUsage,
    listBackups: listBackups,
    restoreBackup: restoreBackup,
    deleteListEntry: deleteListEntry,
    undoInfo: undoInfo,
    undoLast: undoLast,
    COLLECTIONS: COLLECTIONS,
    SEED_SETTINGS: SEED_SETTINGS,

    // connection and file
    isSupported: isSupported,
    unsupportedMessage: unsupportedMessage,
    connect: connect,
    reconnect: reconnect,
    hasSavedHandle: hasSavedHandle,
    load: load,
    save: save,
    retrySave: retrySave,
    downloadAsFile: downloadAsFile,
    checkForExternalChange: checkForExternalChange,

    // users
    setCurrentUser: setCurrentUser,
    currentUser: currentUser,
    rememberedUserId: rememberedUserId,
    signOut: signOut,
    userDisplayName: userDisplayName,
    userDisplayName: userDisplayName,

    // mutations
    createPair: createPair,
    movePair: movePair,
    assignSlot: assignSlot,
    swapPositions: swapPositions,
    unpairPair: unpairPair,
    repairPairs: repairPairs,
    updatePair: updatePair,
    updateRoll: updateRoll,
    correctPeriod: correctPeriod,
    voidPeriod: voidPeriod,
    archivePair: archivePair,
    restorePair: restorePair,
    createLot: createLot,
    updateLot: updateLot,
    listLotFields: listLotFields,
    saveLotField: saveLotField,
    deleteLotField: deleteLotField,
    lotFieldUsage: lotFieldUsage,
    createListEntry: createListEntry,
    updateListEntry: updateListEntry,
    voidRecord: voidRecord,
    nextLotSeq: nextLotSeq,
    addUsageRun: addUsageRun,
    addMeasurement: addMeasurement,
    setPet2Edge: setPet2Edge,
    updateSettings: updateSettings,
    setGradeProfile: setGradeProfile,
    createUser: createUser,
    updateUser: updateUser,
    saveGrade: saveGrade,
    saveProfile: saveProfile,
    setProfileOfficial: setProfileOfficial,
    saveLocation: saveLocation,
    setAdminPin: setAdminPin,
    purgeArchived: purgeArchived,
    applyImport: applyImport,
    importedCount: importedCount,

    // reads
    data: data,
    status: status,
    getSetting: getSetting,
    settingsObject: settingsObject,
    backendMode: backendMode,
    byId: byId,
    rollsOfPair: rollsOfPair,
    periodsOfRoll: periodsOfRoll,
    openPeriodOfRoll: openPeriodOfRoll,
    profileForGrade: profileForGrade,
    thicknessesForPair: thicknessesForPair,
    gradeLabel: gradeLabel,
    pairLotLabel: pairLotLabel,

    // admin
    hashPin: hashPin,
    verifyPin: verifyPin,

    /**
     * Test seam: run the real write functions against an in-memory file.
     * `save` is replaced by `onSave`, so nothing touches a folder. Used only
     * by tests/test.html - the app never calls this.
     */
    _test_inject: function (data, userId, onSave) {
      state.data = data;
      state.currentUserId = userId;
      state.dirHandle = { _fake: true };
      state.loadedRevision = data.revision || 0;
      state.recoveredFromPrev = false;
      resetUndo();
      // null keeps the real save (with a fake folder via _test_handle);
      // anything else (even undefined) stubs it out, as before.
      if (onSave !== null) {
        if (!state.saveOriginal) state.saveOriginal = save;
        save = function () { if (onSave) onSave(); return Promise.resolve(state.loadedRevision); };
      } else if (state.saveOriginal) {
        save = state.saveOriginal;
      }
    },

    /**
     * React seam: run the write functions against `data` and save through `persist`,
     * which resolves the saved document's {revision, saved_ts, saved_by}.
     * A failed save keeps the change in memory (pendingSave), like the file backend.
     */
    _react_attach: function (data, userId, persist) {
      state.data = data;
      state.currentUserId = userId || SYSTEM_ACTOR_ID;
      state.loadedRevision = data.revision || 0;
      state.recoveredFromPrev = false;
      state.pendingSave = false;
      resetUndo();
      save = function () {
        state.data.saved_by = state.currentUserId;
        state.data.schema_version = SCHEMA_VERSION;
        return Promise.resolve(persist(state.data)).then(function (saved) {
          state.data.revision = saved.revision;
          state.data.saved_ts = saved.saved_ts;
          state.loadedRevision = saved.revision;
          state.pendingSave = false;
          state.lastError = null;
          return saved.revision;
        }, function (e) {
          state.pendingSave = true;
          state.lastError = e;
          throw e;
        });
      };
    },

    /** Test seam: point the store at a fake folder; the real save runs. */
    _test_handle: function (handle) {
      state.dirHandle = handle;
    },

    // pure helpers, exposed for tests/test.html
    _pure: {
      nextPairId: nextPairId,
      rollId: rollId,
      viennaDate: viennaDate,
      buildLotName: buildLotName,
      parseGradeName: parseGradeName,
      compressLots: compressLots,
      guessBottomLot: guessBottomLot,
      familyId: familyId,
      migrate_1_to_2: migrate_1_to_2,
      seedData: seedData,
      seedProfiles: seedProfiles,
      seedProjects: seedProjects,
      seedBuildups: seedBuildups,
      migrate: migrate,
      validateAndFill: validateAndFill,
      pickRecovery: pickRecovery,
      toIso: toIso
    }
  };
})();
