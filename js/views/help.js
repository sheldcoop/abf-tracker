/**
 * ABF Tracker v2 - views/help.js
 *
 * The user manual, inside the app (#/help, the ? button in the top bar).
 * Short step-by-step guides in the words the screens use. Searchable,
 * printable (Print / PDF), and every guide links to the page it explains.
 * Text only - it reads nothing from the data file.
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.help = (function () {
  'use strict';
  var ui = window.ABF.ui;

  /* Each guide: id, title, icon, intro, steps (in order), tips, link [label, hash], extra() for a picture. */
  var GUIDES = [
    { id: 'start', title: 'Getting started', icon: 'folder',
      intro: 'ABF Tracker keeps everything in one file, abf_data.json, in a folder you choose (your PC or a network drive).',
      steps: [
        'Open the app in Chrome or Edge and click Choose data folder. Pick the shared ABF folder.',
        'Pick your name. Everything you change is recorded under it.',
        'Next time the browser remembers the folder; it only asks for one click to allow access. That is a browser security rule.'
      ],
      tips: [
        'Every change is saved at once - there is no Save button. The lamp next to the logo shows it: green = saved, red = not saved (click it to retry or download).',
        'Made a mistake? Click Undo next to the lamp, or press Ctrl+Z, within 10 seconds.'
      ] },

    { id: 'status', title: 'Reading the status', icon: 'hourglass',
      intro: 'Every roll has a floor life: how long it may still be used. The colour tells you how much is left.',
      extra: function () {
        return ui.el('div', { class: 'help-legend' }, [
          ['ok', 'OK', 'plenty of floor life'],
          ['warning', 'Warning', 'at or under the warning % (Settings > Thresholds)'],
          ['critical', 'Critical', 'at or under the critical % - use it now or freeze it'],
          ['expired', 'Expired', 'floor life used up - do not use'],
          ['blocked', 'Blocked', 'too short to use (under the minimum length)']
        ].map(function (r) {
          return ui.el('div', { class: 'help-legend-row' }, [ui.led(r[0]), ui.el('b', { text: r[1] }), ui.el('span', { text: r[2] })]);
        }).concat([ui.el('div', { class: 'help-legend-row' }, [
          ui.conditionBadge('freezer'), ui.conditionBadge('fridge'), ui.conditionBadge('room'),
          ui.el('span', { text: 'where the pair is now; the clock runs fastest in the room' })])]));
      },
      steps: [
        'The big number on a pair is the real time left at its current condition.',
        'The hourglass empties as floor life is used; it frosts over in the freezer.',
        'The strip under the top bar counts pairs per status. Click a count to see those pairs.'
      ],
      link: ['Open the Dashboard', '#/dashboard'] },

    { id: 'register', title: 'Register a roll pair', icon: 'pairs',
      steps: [
        'Go to Roll Pairs and click Register pair.',
        'Enter the supplier lot numbers of the Top and Bottom roll, the grade, thickness, film width and length.',
        'Choose where it is now (usually Freezer) and the time it went there.',
        'Click Register. The pair gets an ID like ABF-260924-01.'
      ],
      tips: ['Entered Top and Bottom the wrong way round? Use Swap Top and Bottom on the pair page.'],
      link: ['Open Roll Pairs', '#/pairs'] },

    { id: 'move', title: 'Move a pair (freezer, fridge, room)', icon: 'refresh',
      steps: [
        'Open the pair and click Move (or press m).',
        'Pick the new condition. Move both rolls, or only one.',
        'Leaving the freezer? Tick Thaw penalty if your procedure counts one.',
        'Check the move time (it can be earlier, never in the future) and confirm.'
      ],
      tips: [
        'Wrong time or condition? Open Condition History on the pair and use Correct period - a reason is required.',
        'A slot in the fridge is chosen on the pair page; the storage map on the Dashboard shows it.'
      ],
      link: ['Open Roll Pairs', '#/pairs'] },

    { id: 'link', title: 'Link a lot and an ABF pair', icon: 'lots',
      intro: 'A link says: this pair laminated this lot. It records the metres used, so the remaining length stays right.',
      steps: [
        'From the pair page: click Link lot. From a lot: click Link ABF pair.',
        'Pick the other side, enter panels and setups. The metres are calculated for you.',
        'Save. Both rolls lose the metres; the lot shows the pair.'
      ],
      tips: ['Linked the wrong one? Click the x on the link (Void) - the metres come back and it is recorded.'],
      link: ['Open Substrate Lots', '#/lots'] },

    { id: 'length', title: 'Measure the remaining length', icon: 'ruler',
      steps: [
        'On the pair page, click Measure with calculator.',
        'Enter the roll outer diameter; the core and film thickness are filled in.',
        'Save measurement. The measured length replaces the calculated one from then on.'
      ],
      link: ['Open Roll Pairs', '#/pairs'] },

    { id: 'edge', title: 'Edge Offset (film centering)', icon: 'pet2edge',
      intro: 'Formerly PET2EDGE: how far the film edge sits from the panel edge at each corner.',
      steps: [
        'Measure tab: pick the lot and the stage (Dummy Panel or Lot Output).',
        'Type the 8 values per side (T/B and L/R at each corner). Pass or fail shows at once.',
        'Trend tab: all lots together. Filter by project, build-up, lot, stage and side.',
        'Offset per edge tells you if the error is a steady offset (adjust the set-up) or random.'
      ],
      link: ['Open Edge Offset', '#/pet2edge'] },

    { id: 'analytics', title: 'Analytics', icon: 'analytics',
      steps: [
        'Pick a tab: Floor life, Material or Logistics.',
        'Set the date range and filters at the top; they stay while you scroll.',
        'Click a bar or point to open that pair or lot. Export gives the table behind a chart.',
        'The Data strip on top says how much data the charts have; an empty chart says what it needs.'
      ],
      tips: ['Any chart can go full screen with the button at its top right.'],
      link: ['Open Analytics', '#/analytics'] },

    { id: 'mistakes', title: 'Fixing mistakes', icon: 'alert',
      steps: [
        'Within 10 seconds: Undo next to the save lamp, or Ctrl+Z.',
        'Later: correct or void the entry itself (Correct period, Void on a run). A reason is required.',
        'Every change, correction and undo is in Settings > Audit log: who, when, what and why.'
      ] },

    { id: 'backup', title: 'Backups and restore', icon: 'download',
      steps: [
        'A copy of the data is written every day into the backups folder and kept for 30 days.',
        'To go back: Settings > Admin > Restore from backup, pick the day, give a reason.',
        'The data as it was just before the restore is kept too (abf_data_before-restore_...json).'
      ],
      tips: ['For Excel: Settings > Import / export > Export.'],
      link: ['Open Settings', '#/settings'] },

    { id: 'admin', title: 'Admin: lists, thresholds, users', icon: 'settings',
      intro: 'Settings is protected by the admin PIN.',
      steps: [
        'Lists: grades, film widths, projects, build-ups. Edit to rename or hide (untick Active).',
        'Delete works only when nothing uses the entry; otherwise hide it.',
        'Thresholds: warning and critical %, lengths, Edge Offset targets, max room hours per thaw.',
        'Users, locations and slots, lifetime profiles, and Health (anything that looks wrong in the file).'
      ],
      link: ['Open Settings', '#/settings'] },

    { id: 'keys', title: 'Keyboard shortcuts', icon: 'keyboard',
      steps: [
        '/ search pairs, lots and Edge Offset.  ? the list of shortcuts.',
        'g then d, p, l, e, a, s, h: go to Dashboard, Roll Pairs, Lots, Edge Offset, Analytics, Settings, Help.',
        'm on a pair: Move.  [ collapse the side menu.  Ctrl+Z undo.  Esc close a dialog.'
      ] }
  ];

  function render(main, opts) {
    var search = ui.el('input', { type: 'search', class: 'input help-search', placeholder: 'Search the help…',
                                  'aria-label': 'Search the help' });
    main.appendChild(ui.pageHead('Help', 'How to use ABF Tracker, step by step',
      ui.el('div', { class: 'head-actions' }, [
        search,
        ui.el('button', { class: 'btn', type: 'button', onclick: function () { window.print(); } },
              [ui.icon('download', 15), 'Print / PDF'])
      ])));

    var toc = ui.el('nav', { class: 'help-toc', 'aria-label': 'Help topics' }, GUIDES.map(function (g) {
      return ui.el('a', { href: '#/help/' + g.id, dataset: { id: g.id } }, [ui.icon(g.icon, 15), ui.el('span', { text: g.title })]);
    }));
    var sections = GUIDES.map(guide);
    var none = ui.el('p', { class: 'hint', hidden: true, text: 'Nothing found. Try another word.' });
    main.appendChild(ui.el('div', { class: 'help-layout' }, [toc, ui.el('div', { class: 'help-body' }, sections.concat([none]))]));

    search.addEventListener('input', function () {
      var q = search.value.trim().toLowerCase();
      var shown = 0;
      sections.forEach(function (sec, i) {
        var hit = !q || sec.textContent.toLowerCase().indexOf(q) !== -1;
        sec.hidden = !hit;
        toc.children[i].hidden = !hit;
        if (hit) shown++;
      });
      none.hidden = shown > 0;
    });

    if (opts && opts.subpath) {
      var target = main.querySelector('#help-' + opts.subpath);
      if (target) requestAnimationFrame(function () { target.scrollIntoView({ block: 'start' }); });
    }
  }

  function guide(g) {
    return ui.el('section', { class: 'panel help-guide', id: 'help-' + g.id, 'aria-labelledby': 'help-h-' + g.id }, [
      ui.el('div', { class: 'panel-head' }, [
        ui.el('span', { class: 'panel-icon' }, ui.icon(g.icon, 16)),
        ui.el('h2', { class: 'panel-title', id: 'help-h-' + g.id, text: g.title })
      ]),
      ui.el('div', { class: 'panel-body' }, [
        g.intro ? ui.el('p', { class: 'help-intro', text: g.intro }) : null,
        g.extra ? g.extra() : null,
        ui.el('ol', { class: 'help-steps' }, g.steps.map(function (t) { return ui.el('li', { text: t }); })),
        g.tips && g.tips.length ? ui.el('ul', { class: 'help-tips' }, g.tips.map(function (t) {
          return ui.el('li', {}, [ui.icon('info', 14), ui.el('span', { text: t })]);
        })) : null,
        g.link ? ui.el('a', { class: 'btn btn-sm help-open', href: g.link[1] }, [g.link[0], ui.icon('chevron_right', 14)]) : null
      ])
    ]);
  }

  return { render: render, title: 'Help', icon: 'help' };
})();
