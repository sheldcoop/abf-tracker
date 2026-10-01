/**
 * ABF Tracker v2 - themes.js
 *
 * THE one place that names the themes (after the metrology tracker's
 * themes.js): key, display name, mood and the swatches the pickers show.
 * The colour tokens themselves live in css/app.css under
 * [data-theme="<key>"], which tests/contrast.js reads directly.
 *
 * Four themes: Dark (the default), Light, Copper (PCB laminate room,
 * copper accents) and High contrast. Old saved keys keep working through
 * ALIASES. Everyone starts on the office default (Settings > Look);
 * a personal pick in the user menu wins and is kept on this PC.
 *
 * Add a theme: add an entry below, add its token block to css/app.css,
 * extend tests/contrast.js (it parses every data-theme block itself) and
 * run node tests/contrast.js (WCAG AA for every text colour).
 */
window.ABF = window.ABF || {};
window.ABF.themes = (function () {
  'use strict';

  var DEFAULT = 'dark';

  /** Retired keys -> today's, so a saved choice keeps working. None yet. */
  var ALIASES = {};

  var THEMES = [
    { key: 'dark', name: 'Dark', scheme: 'dark', group: 'Main',
      mood: 'Mission Control: near-black room, glowing sky actions. The default.',
      swatches: ['#0A0E14', '#111822', '#38BDF8', '#E6EDF3'] },
    { key: 'light', name: 'Light', scheme: 'light', group: 'Main',
      mood: 'Bright room, hairlines, deep blue ink.',
      swatches: ['#EDF1F6', '#FFFFFF', '#0369A1', '#0F1B2A'] },
    { key: 'copper', name: 'Copper', scheme: 'dark', group: 'Main',
      mood: 'The PCB panel: dark laminate room, copper accents.',
      swatches: ['#171008', '#211710', '#E0915A', '#F7EDE3'] },
    { key: 'hc', name: 'High contrast', scheme: 'dark', group: 'Access',
      mood: 'Pure black, white lines, no glows. Maximum legibility.',
      swatches: ['#000000', '#000000', '#FFDD00', '#FFFFFF'] }
  ];

  function byKey(key) {
    key = ALIASES[key] || key;
    return THEMES.filter(function (t) { return t.key === key; })[0] || null;
  }

  /** Put a theme on the page. Unknown keys fall back to the default. */
  function apply(key) {
    var t = byKey(key) || byKey(DEFAULT);
    document.documentElement.setAttribute('data-theme', t.key);
    return t.key;
  }

  return { list: THEMES, DEFAULT: DEFAULT, byKey: byKey, apply: apply };
})();
