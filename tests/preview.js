/**
 * tests/preview.js - dev only.
 *
 * Opens the real app (index.html's scripts) on the real backup fixture,
 * without a folder picker and without writing anything. It stubs the
 * store's folder functions before app.js boots; no production code knows
 * about this page.
 *
 *   tests/preview.html                     dashboard
 *   tests/preview.html#/pairs              any route
 *   tests/preview.html?theme=light         dark | light | hc
 *   tests/preview.html?motion=reduce       final frames, for screenshots
 */
(function () {
  'use strict';

  var store = window.ABF.store;
  var importer = window.ABF.importer;
  var q = location.search;

  function buildData() {
    var file = store._pure.seedData();
    var parsed = importer.parse(window.ABF_FIXTURE_BACKUP_CSV);
    var built = importer.buildPlan(parsed, file, importer.gradeMapping(parsed), { user_id: 'usr_prince' });
    store._test_inject(file, 'usr_prince', null);   // in memory; save is a no-op
    store.applyImport(built.plan, built.report);
    return store.data();
  }

  store.isSupported = function () { return true; };
  store.hasSavedHandle = function () { return Promise.resolve(true); };
  store.reconnect = function () { return Promise.resolve(buildData()); };
  store.rememberedUserId = function () { return 'usr_prince'; };
  store.checkForExternalChange = function () { return Promise.resolve(null); };

  var theme = (q.match(/[?&]theme=(\w+)/) || [])[1];
  try {
    if (theme) localStorage.setItem('abf.theme.usr_prince', theme);
    localStorage.setItem('abf.motion.usr_prince', /[?&]motion=reduce/.test(q) ? 'reduce' : 'full');
  } catch (e) { /* private mode */ }
})();
