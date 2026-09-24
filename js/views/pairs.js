/**
 * ABF Tracker v2 - views/pairs.js
 *
 * Roll Pairs: list with filters, register dialog, detail with status card,
 * side-by-side rolls, move condition, thaw checkbox, live 1 s ticker,
 * condition-history timeline, corrections, voiding, archive and restore.
 *
 * All writes go through store.js; all math through domain.js.
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.pairs = (function () {
  'use strict';
  var ui = window.ABF.ui;
  var store = window.ABF.store;
  var domain = window.ABF.domain;

  var RAIL_KEY = 'abf.rail_hidden';

  /** The rail is remembered hidden or shown, per browser. */
  function railHidden() {
    try { return localStorage.getItem(RAIL_KEY) === '1'; } catch (e) { return false; }
  }

  /* ---------- state for the live ticker ---------- */
  var tickEls = null; // {pctEl, headlineEl, subEls:[{el, roll_id}], rolls}

  /* ================================================================== *
   * Entry point
   * ================================================================== */

  function render(main, opts) {
    tickEls = null;
    if (opts && opts.subpath) return renderDetail(main, opts.subpath);
    renderList(main, opts);
  }

  /* ================================================================== *
   * LIST VIEW
   * ================================================================== */

  function renderList(main, opts) {
    var data = store.data();
    var settings = store.settingsObject();
    var now = Date.now();

    /* --- page header --- */
    main.appendChild(ui.pageHead(
      'Roll Pairs',
      data.roll_pairs.length + ' pair' + (data.roll_pairs.length === 1 ? '' : 's') + ' registered',
      ui.el('div', { class: 'head-actions' }, [
        window.ABF.exporter.button(['pairs', 'history'], 'Export'),
        ui.el('button', {
          class: 'btn-primary', type: 'button',
          onclick: function () { showRegisterDialog(); }
        }, [ui.icon('plus', 16), 'Register pair'])
      ])
    ));

    /* --- filter bar --- */
    var fStatus = ui.el('select', { id: 'fStatus' }, [
      ui.el('option', { value: '', text: 'All statuses' }),
      ui.el('option', { value: 'ok', text: 'OK' }),
      ui.el('option', { value: 'warning', text: 'Warning' }),
      ui.el('option', { value: 'critical', text: 'Critical' }),
      ui.el('option', { value: 'blocked', text: 'Blocked / Expired' })
    ]);
    var grades = data.abf_grades.filter(function (g) { return g.active !== false; });
    var fGrade = ui.el('select', { id: 'fGrade' }, [
      ui.el('option', { value: '', text: 'All grades' })
    ].concat(grades.map(function (g) {
      return ui.el('option', { value: g.id, text: g.name });
    })));
    var fCond = ui.el('select', { id: 'fCond' }, [
      ui.el('option', { value: '', text: 'All conditions' }),
      ui.el('option', { value: 'freezer', text: 'Freezer' }),
      ui.el('option', { value: 'fridge', text: 'Fridge' }),
      ui.el('option', { value: 'room', text: 'Room' })
    ]);
    var fArchived = ui.el('input', { type: 'checkbox', id: 'fArchived' });
    var countEl = ui.el('span', { class: 'filter-count' });

    var bar = ui.el('div', { class: 'filter-bar' }, [
      ui.icon('filter', 14),
      fStatus, fGrade, fCond,
      ui.el('label', {}, [fArchived, 'Show archived']),
      ui.el('div', { class: 'spacer' }),
      countEl
    ]);
    main.appendChild(bar);

    /* --- table --- */
    var table = ui.el('table', { class: 'grid' });
    var thead = ui.el('thead', {}, ui.el('tr', {}, [
      ui.el('th', { text: 'Supplier lot' }), ui.el('th', { text: 'Status' }),
      ui.el('th', { text: 'Grade' }), ui.el('th', { text: 'Condition' }),
      ui.el('th', { text: 'Time left' }), ui.el('th', { text: 'Substrate lots' })
    ]));
    table.appendChild(thead);
    var tbody = ui.el('tbody');
    table.appendChild(tbody);
    var card = ui.el('div', { class: 'card', style: { padding: '0' } });
    card.appendChild(table);
    main.appendChild(card);

    var emptyEl = ui.el('div', { style: { padding: '20px' } });
    card.appendChild(emptyEl);

    var query = (opts && opts.query) ? opts.query.toLowerCase() : '';

    function rebuild() {
      var sv = fStatus.value, gv = fGrade.value, cv = fCond.value, showArc = fArchived.checked;
      ui.clear(tbody);
      emptyEl.innerHTML = '';

      /* build enriched rows */
      var rows = [];
      data.roll_pairs.forEach(function (pair) {
        if (!showArc && pair.archived) return;
        if (gv && pair.grade_id !== gv) return;

        var profile = store.profileForGrade(pair.grade_id);
        if (!profile) return;
        var grade = store.byId('abf_grades', pair.grade_id);
        var rolls = store.rollsOfPair(pair.id);
        var worstPct = 100, worstTimeH = Infinity, worstStatus = 'ok';
        var conditions = [], lots = [];
        var isSplit = false;

        rolls.forEach(function (roll) {
          var periods = store.periodsOfRoll(roll.id);
          var pct = domain.floorLifePct(periods, profile, now);
          var cond = domain.currentCondition(periods);
          var timeH = cond ? domain.timeLeftAtConditionH(periods, profile, cond, now) : 0;
          var len = domain.remainingLengthM({
            initial_length_m: roll.initial_length_m,
            measurements: data.length_measurements.filter(function (m) { return m.roll_id === roll.id; }),
            runs: data.usage_runs.filter(function (r) { return r.pair_id === pair.id; }),
            position: roll.position, settings: settings
          });
          var st = domain.statusFor({ floor_life_pct: pct, remaining_length_m: len.remaining_m, settings: settings });
          if (pct < worstPct) worstPct = pct;
          if (timeH < worstTimeH) worstTimeH = timeH;
          if (domain.STATUS_ORDER.indexOf(st.status) > domain.STATUS_ORDER.indexOf(worstStatus)) worstStatus = st.status;
          if (cond) conditions.push(cond);
          lots.push(roll.supplier_lot_no);
        });

        if (conditions.length === 2 && conditions[0] !== conditions[1]) isSplit = true;

        /* apply filters */
        if (sv) {
          if (sv === 'blocked' && worstStatus !== 'blocked') return;
          if (sv !== 'blocked' && worstStatus !== sv) return;
        }
        if (cv && conditions.indexOf(cv) === -1) return;

        /* search */
        if (query) {
          var hay = (pair.id + ' ' + lots.join(' ') + ' ' + store.gradeLabel(pair)).toLowerCase();
          if (hay.indexOf(query) === -1) return;
        }

        rows.push({
          pair: pair, grade: grade, worstPct: worstPct, worstTimeH: worstTimeH,
          worstStatus: worstStatus, conditions: conditions, lots: lots, isSplit: isSplit
        });
      });

      /* sort: worst status first, then by time left ascending */
      rows.sort(function (a, b) {
        var sa = domain.STATUS_ORDER.indexOf(a.worstStatus);
        var sb = domain.STATUS_ORDER.indexOf(b.worstStatus);
        if (sb !== sa) return sb - sa;
        return a.worstTimeH - b.worstTimeH;
      });

      countEl.textContent = rows.length + ' shown';

      if (!rows.length) {
        emptyEl.appendChild(ui.emptyState({
          icon: 'pairs', title: 'No pairs found',
          text: data.roll_pairs.length ? 'No pairs match these filters.' : 'Register your first roll pair to get started.',
          actionLabel: data.roll_pairs.length ? null : 'Register pair',
          onAction: function () { showRegisterDialog(); }
        }));
        return;
      }
      emptyEl.innerHTML = '';

      rows.forEach(function (r) {
        var condEl = r.conditions.length ? ui.conditionBadge(r.conditions[0]) : ui.el('span', { text: '-' });
        var tr = ui.el('tr', {
          class: 'pair-row' + (r.pair.archived ? ' archived' : ''),
          onclick: function () { location.hash = '#/pairs/' + encodeURIComponent(r.pair.id); }
        }, [
          // The supplier lot is what identifies a roll at the bench; the pair
          // ID is a key for the audit trail, so it goes underneath.
          ui.el('td', {}, [
            ui.el('div', { class: 'pair-lot-main' }, [
              ui.el('span', { class: 'pair-lot', text: store.pairLotLabel(r.pair) }),
              r.isSplit ? ui.el('span', { class: 'split-badge', text: 'SPLIT' }) : null,
              r.pair.archived ? ui.el('span', { class: 'archived-badge', text: 'ARCHIVED' }) : null
            ]),
            ui.el('span', { class: 'pair-id', text: r.pair.id })
          ]),
          ui.el('td', {}, ui.statusChip(domain.statusFor({
            floor_life_pct: r.worstPct,
            remaining_length_m: Infinity, settings: settings
          }))),
          ui.el('td', { class: 'pair-grade', text: store.gradeLabel(r.pair) }),
          ui.el('td', {}, condEl),
          ui.el('td', { class: 'pair-time', text: ui.formatDurationH(r.worstTimeH) }),
          ui.el('td', {}, linkedLotCell(r.pair, data))
        ]);
        tbody.appendChild(tr);
      });
    }

    rebuild();
    fStatus.onchange = rebuild;
    fGrade.onchange = rebuild;
    fCond.onchange = rebuild;
    fArchived.onchange = rebuild;
  }

  /* ================================================================== *
   * REGISTER PAIR DIALOG (spec §5)
   * ================================================================== */

  function showRegisterDialog() {
    var data = store.data();
    var settings = store.settingsObject();
    var grades = data.abf_grades.filter(function (g) { return g.active !== false; });
    var widths = settings.film_widths_mm || [488, 484];

    var gradeSelect = ui.el('select', { id: 'regGrade' },
      [ui.el('option', { value: '', text: '-- pick grade --' })].concat(
        grades.map(function (g) { return ui.el('option', { value: g.id, text: g.name }); })
      ));
    // Thickness belongs to the pair, not to the grade: the same family runs
    // several thicknesses without an admin adding a grade row for each.
    var abfInput = ui.el('input', { type: 'number', id: 'regAbf', min: '0.1', step: '0.1',
                                     value: settings.calc_abf_um });
    var petInput = ui.el('input', { type: 'number', id: 'regPet', min: '0.1', step: '0.01',
                                     value: settings.calc_pet_um });
    gradeSelect.addEventListener('change', function () {
      var g = store.byId('abf_grades', gradeSelect.value);
      if (!g) return;
      if (isFinite(g.abf_thickness_um)) abfInput.value = g.abf_thickness_um;
      if (isFinite(g.pet_thickness_um)) petInput.value = g.pet_thickness_um;
    });
    var widthSelect = ui.el('select', { id: 'regWidth' },
      widths.map(function (w) { return ui.el('option', { value: w, text: w + ' mm' }); }));
    var topLot = ui.el('input', { type: 'text', id: 'regTopLot', placeholder: 'e.g. 6123-316-A38' });
    var botLot = ui.el('input', { type: 'text', id: 'regBotLot',
                                   placeholder: 'auto-filled from Top, A/B flipped' });
    var lengthSelect = ui.el('select', { id: 'regLength' }, [
      ui.el('option', { value: '25', text: '25 m' }),
      ui.el('option', { value: '50', text: '50 m' }),
      ui.el('option', { value: 'custom', text: 'Custom…' })
    ]);
    var customLength = ui.el('input', { type: 'number', id: 'regCustomLen', min: '0.1', step: '0.1',
                                         placeholder: 'metres', hidden: true });
    var condBtns = buildCondPicker('freezer');
    var startTs = ui.el('input', { type: 'datetime-local', id: 'regStart',
                                    value: toLocalIso(new Date()) });
    var noteInput = ui.el('textarea', { id: 'regNote', rows: 2, placeholder: 'Optional' });
    var errEl = ui.el('div', { class: 'error', hidden: true });

    // Optional: link a substrate lot straight away, so a pair registered for a
    // known job does not need a second trip through the lot page.
    var lotSel = ui.el('select', { id: 'regLot' });
    function fillLots(selectId) {
      var lots = store.data().substrate_lots.filter(function (l) { return !l.archived; })
        .sort(function (a, b) { return String(b.created_ts || '').localeCompare(String(a.created_ts || '')); });
      ui.mount(lotSel, [ui.el('option', { value: '', text: 'None for now' })].concat(
        lots.map(function (l) {
          return ui.el('option', { value: l.id, text: l.name, selected: l.id === selectId });
        })));
    }
    fillLots();

    /* auto-fill the Bottom lot from the Top one until the user edits it.
       The A/B letter is flipped, because a pair is A02/B02, not A02/A02. */
    var botEdited = false;
    topLot.addEventListener('input', function () {
      if (!botEdited) botLot.value = store._pure.guessBottomLot(topLot.value);
    });
    botLot.addEventListener('input', function () { botEdited = true; });
    lengthSelect.addEventListener('change', function () {
      customLength.hidden = lengthSelect.value !== 'custom';
    });

    var body = ui.el('div', {}, [
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'ABF Grade' }), gradeSelect,
          ui.el('div', { class: 'hint', text: 'Family only, e.g. GL102' })]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Film width' }), widthSelect])
      ]),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'ABF thickness (um)' }), abfInput]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'PET thickness (um)' }), petInput])
      ]),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Top supplier lot' }), topLot]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Bottom supplier lot' }), botLot])
      ]),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Nominal length' }), lengthSelect, customLength]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Start time' }), startTs])
      ]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Start condition' }), condBtns.node]),
      ui.el('div', { class: 'field' }, [
        ui.el('label', { text: 'Linked substrate lot (optional)' }),
        ui.el('div', { class: 'input-row' }, [
          lotSel,
          ui.el('button', { class: 'btn', type: 'button', title: 'Create a new substrate lot',
            onclick: function () {
              window.ABF.views.lots.showCreateDialog(function (lot) { fillLots(lot.id); });
            } }, ui.icon('plus', 14))
        ]),
        ui.el('div', { class: 'hint', text:
          'Picking a lot records a usage run for it as soon as the pair is registered.' })
      ]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Note' }), noteInput]),
      errEl
    ]);

    ui.dialog({
      title: 'Register a roll pair',
      body: body,
      actions: [
        { label: 'Cancel', value: null },
        {
          label: 'Register', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (!gradeSelect.value) { showErr(errEl, 'Pick an ABF grade'); return true; }
            if (!topLot.value.trim()) { showErr(errEl, 'Enter the Top supplier lot'); return true; }
            if (!botLot.value.trim()) { showErr(errEl, 'Enter the Bottom supplier lot'); return true; }
            var len = lengthSelect.value === 'custom' ? parseFloat(customLength.value) : parseFloat(lengthSelect.value);
            if (!isFinite(len) || len <= 0) { showErr(errEl, 'Enter a valid length'); return true; }
            if (!(parseFloat(abfInput.value) > 0)) { showErr(errEl, 'Enter the ABF thickness in um'); return true; }
            if (!(parseFloat(petInput.value) > 0)) { showErr(errEl, 'Enter the PET thickness in um'); return true; }
            return false;
          },
          value: function () {
            var len = lengthSelect.value === 'custom' ? parseFloat(customLength.value) : parseFloat(lengthSelect.value);
            return {
              grade_id: gradeSelect.value,
              film_width_mm: parseInt(widthSelect.value, 10),
              abf_thickness_um: parseFloat(abfInput.value),
              pet_thickness_um: parseFloat(petInput.value),
              top_lot: topLot.value.trim(),
              bottom_lot: botLot.value.trim(),
              initial_length_m: len,
              condition: condBtns.selected(),
              start_ts: new Date(startTs.value).toISOString(),
              note: noteInput.value.trim(),
              _lot_id: lotSel.value || null
            };
          }
        }
      ]
    }).then(function (result) {
      if (!result) return;
      var lotId = result._lot_id;
      delete result._lot_id;

      store.createPair(result).then(function (pair) {
        if (!lotId) return pair;
        // The lot's own planned panels and setups are the starting point.
        var lot = store.byId('substrate_lots', lotId);
        return store.addUsageRun({
          pair_id: pair.id, lot_id: lotId, rolls_affected: 'both',
          panels: (lot && lot.panels_planned) || 0,
          setups: (lot && lot.setups_planned) || 0,
          note: 'Linked when the pair was registered'
        }).then(function () { return pair; });
      }).then(function (pair) {
        ui.toast({ message: 'Pair ' + store.pairLotLabel(pair) + ' registered.', kind: 'success' });
        location.hash = '#/pairs/' + encodeURIComponent(pair.id);
      }).catch(function (e) {
        ui.toastError('Could not register pair: ' + e.message, e);
      });
    });
  }

  /** The lots a pair has been used on, short enough for a table cell. */
  function linkedLotCell(pair, data) {
    var names = [];
    data.usage_runs.forEach(function (run) {
      if (run.voided || run.pair_id !== pair.id) return;
      var lot = store.byId('substrate_lots', run.lot_id);
      var name = lot ? lot.name : run.lot_id;
      if (names.indexOf(name) === -1) names.push(name);
    });
    if (!names.length) return ui.el('span', { class: 'hint', text: '-' });

    var shown = names.slice(0, 2);
    var node = ui.el('div', { class: 'linked-lots', title: names.join(', ') },
      shown.map(function (n) { return ui.el('span', { class: 'linked-lot', text: n }); }));
    if (names.length > shown.length) {
      node.appendChild(ui.el('span', { class: 'hint',
                                       text: '+' + (names.length - shown.length) }));
    }
    return node;
  }

  /* ================================================================== *
   * DETAIL VIEW
   * ================================================================== */

  function renderDetail(main, pairId) {
    pairId = decodeURIComponent(pairId);
    var data = store.data();
    var pair = store.byId('roll_pairs', pairId);
    if (!pair) {
      main.appendChild(ui.emptyState({ icon: 'alert', title: 'Pair not found',
        text: 'No roll pair with ID "' + pairId + '". It may have been deleted.',
        actionLabel: 'Back to list', onAction: function () { location.hash = '#/pairs'; } }));
      return;
    }

    var settings = store.settingsObject();
    var profile = store.profileForGrade(pair.grade_id);
    var grade = store.byId('abf_grades', pair.grade_id);
    var rolls = store.rollsOfPair(pair.id);
    var now = Date.now();

    // Master-detail: the rail lists every pair beside the one you are reading,
    // so moving four rolls in a row never means going back to the list.
    // From here on `main` IS the detail column.
    var rail = buildRail(pair, data, settings, now);
    var detail = ui.el('div', { class: 'pair-detail' });
    var layout = ui.el('div', { class: 'pair-layout' + (railHidden() ? ' rail-hidden' : '') },
                       [rail.node, detail]);
    main.appendChild(layout);
    main = detail;

    var railToggle = ui.el('button', { class: 'rail-toggle', type: 'button' });
    function paintToggle() {
      var hidden = layout.classList.contains('rail-hidden');
      ui.mount(railToggle, [ui.icon(hidden ? 'pairs' : 'close', 14),
                            hidden ? 'Show list' : 'Hide list']);
      railToggle.setAttribute('aria-pressed', hidden ? 'false' : 'true');
      railToggle.title = hidden ? 'Show the list of pairs' : 'Hide the list and use the full width';
    }
    railToggle.addEventListener('click', function () {
      var hidden = layout.classList.toggle('rail-hidden');
      try { localStorage.setItem(RAIL_KEY, hidden ? '1' : '0'); } catch (e) { /* private mode */ }
      paintToggle();
    });
    paintToggle();

    /* back link */
    main.appendChild(ui.el('div', { class: 'detail-topbar' }, [
      ui.el('a', { class: 'back-link', href: '#/pairs' }, [
        ui.icon('chevron_left', 14), 'All pairs'
      ]),
      ui.el('div', { class: 'spacer' }),
      railToggle
    ]));

    /* header */
    var headActions = [];
    if (!pair.archived) {
      headActions.push(ui.el('button', {
        class: 'btn', type: 'button',
        onclick: function () { showMoveDialog(pair); }
      }, [ui.icon('move', 14), 'Move']));
      headActions.push(ui.el('button', {
        class: 'btn', type: 'button',
        onclick: function () { showEditPairDialog(pair, rolls); }
      }, [ui.icon('edit', 14), 'Edit pair']));
      headActions.push(ui.el('button', {
        class: 'btn', type: 'button',
        onclick: function () { showSlotDialog(pair); }
      }, [ui.icon('dashboard', 14), pair.slot_no ? 'Slot ' + pair.slot_no : 'Slot']));
      headActions.push(ui.el('button', {
        class: 'btn', type: 'button', title: 'Swap, unpair or re-pair',
        onclick: function () { showPairingMenu(pair, rolls); }
      }, [ui.icon('refresh', 14), 'Pairing']));
      headActions.push(ui.el('button', {
        class: 'btn-danger', type: 'button',
        onclick: function () { doArchive(pair); }
      }, [ui.icon('archive', 14), 'Archive']));
    } else {
      headActions.push(ui.el('button', {
        class: 'btn-primary', type: 'button',
        onclick: function () { doRestore(pair); }
      }, [ui.icon('restore', 14), 'Restore']));
    }

    var head = ui.el('div', { class: 'pair-detail-head' }, [
      ui.el('h1', { text: store.pairLotLabel(pair) }),
      ui.el('span', { class: 'pair-id-chip', text: pair.id,
                      title: 'The pair ID used in the audit trail' }),
      ui.statusChip(pairStatus(pair, rolls, profile, settings, now)),
      pair.archived ? ui.el('span', { class: 'archived-badge', text: 'ARCHIVED' }) : null,
      isSplit(rolls) ? ui.el('span', { class: 'split-badge', text: 'SPLIT' }) : null,
      ui.el('div', { class: 'spacer' })
    ].concat(headActions));
    main.appendChild(head);
    main.appendChild(buildLinkedLots(pair, data));

    /* status card (pair-level, worst roll) */
    var statusCard = buildStatusCard(pair, rolls, profile, settings, now);
    main.appendChild(statusCard.node);

    /* roll columns */
    var rollCols = ui.el('div', { class: 'roll-cols' });
    var rollTickNodes = [];
    rolls.forEach(function (roll) {
      var rc = buildRollCard(roll, pair, profile, settings, data, now);
      rollCols.appendChild(rc.node);
      rollTickNodes.push(rc);
    });
    main.appendChild(rollCols);

    /* tabs */
    var tabBody = ui.el('div');
    var tabBar = ui.tabs([
      { key: 'history', label: 'Condition History', icon: 'clock' },
      { key: 'usage', label: 'Usage & Length', icon: 'lots' },
      { key: 'changes', label: 'Changes', icon: 'edit' }
    ], function (key) { renderTab(tabBody, key, pair, rolls, data); });
    main.appendChild(tabBar.node);
    main.appendChild(tabBody);
    renderTab(tabBody, 'history', pair, rolls, data);

    /* store tick references for the 1 s ticker */
    tickEls = { statusCard: statusCard, rollCards: rollTickNodes, rail: rail,
                pair: pair, rolls: rolls, profile: profile, settings: settings };
  }

  /* --- pair status helper --- */
  /**
   * The lots this pair has been used on, as chips - the old tool's
   * "Linked Substrate LOTs" row. The x voids that usage run (with a reason),
   * which is the old "Break Link", except the metres come back and it is audited.
   */
  function buildLinkedLots(pair, data) {
    var runs = data.usage_runs.filter(function (r) {
      return !r.voided && r.pair_id === pair.id;
    }).sort(function (a, b) { return String(b.run_ts).localeCompare(String(a.run_ts)); });

    var row = ui.el('div', { class: 'lot-chips' }, [
      ui.el('span', { class: 'lot-chips-label', text: 'Linked substrate lots' })
    ]);

    if (!runs.length) {
      row.appendChild(ui.el('span', { class: 'hint', text: 'none yet' }));
    } else {
      runs.forEach(function (run) {
        var lot = store.byId('substrate_lots', run.lot_id);
        var chip = ui.el('span', { class: 'lot-chip' }, [
          ui.el('a', { href: '#/lots/' + encodeURIComponent(run.lot_id),
                       text: lot ? lot.name : run.lot_id }),
          ui.el('span', { class: 'lot-chip-m num',
                          text: ui.formatNumber(run.length_used_m, 1) + ' m' }),
          ui.el('span', { class: 'lot-chip-rolls',
                          text: window.ABF.views.lots.rollsLabel(run.rolls_affected) })
        ]);
        if (!pair.archived) {
          chip.appendChild(ui.el('button', {
            class: 'lot-chip-x', type: 'button',
            title: 'Void this usage run and give the metres back',
            'aria-label': 'Void the usage run on ' + (lot ? lot.name : run.lot_id),
            onclick: function () { window.ABF.views.lots.voidRun(run); }
          }, '\u00d7'));
        }
        row.appendChild(chip);
      });
    }

    if (!pair.archived) {
      row.appendChild(ui.el('button', {
        class: 'btn lot-chips-add', type: 'button',
        onclick: function () { window.ABF.views.lots.showRunDialog(null, pair); }
      }, [ui.icon('plus', 14), 'Add usage run']));
    }
    return row;
  }

  /**
   * The pair rail: every pair grouped by condition with a live count, the way
   * the old tool's sidebar worked. Sorted by time left inside each group, so
   * the roll that needs attention first sits at the top of its shelf.
   */
  function buildRail(currentPair, data, settings, now) {
    var search = ui.el('input', { type: 'search', class: 'rail-search',
                                  placeholder: 'Search pairs...', 'aria-label': 'Search pairs' });
    var showArchived = ui.el('input', { type: 'checkbox' });
    var groupsHost = ui.el('div', { class: 'rail-groups' });
    var tickRows = [];

    var node = ui.el('aside', { class: 'pair-rail', 'aria-label': 'All roll pairs' }, [
      ui.el('div', { class: 'rail-head' }, [
        search,
        ui.el('label', { class: 'rail-archived' }, [showArchived, ' Archived'])
      ]),
      groupsHost
    ]);

    function summarise(pair) {
      var profile = store.profileForGrade(pair.grade_id);
      var rolls = store.rollsOfPair(pair.id);
      var worstTime = Infinity, statuses = [], conditions = [], metres = 0;

      rolls.forEach(function (roll) {
        var periods = store.periodsOfRoll(roll.id);
        var pct = profile ? domain.floorLifePct(periods, profile, now) : 100;
        var cond = domain.currentCondition(periods);
        if (cond) {
          conditions.push(cond);
          // A grade with no profile and no default would throw here and take
          // the whole page down, so the rail degrades instead.
          if (profile) {
            var h = domain.timeLeftAtConditionH(periods, profile, cond, now);
            if (h < worstTime) worstTime = h;
          }
        }
        var len = domain.remainingLengthM({
          initial_length_m: roll.initial_length_m,
          measurements: data.length_measurements.filter(function (m) { return m.roll_id === roll.id; }),
          runs: data.usage_runs.filter(function (r) { return r.pair_id === pair.id; }),
          position: roll.position, settings: settings
        });
        metres += len.remaining_m;
        statuses.push(domain.statusFor({ floor_life_pct: pct,
                                         remaining_length_m: len.remaining_m, settings: settings }));
      });

      return {
        pair: pair, profile: profile, rolls: rolls,
        condition: conditions[0] || null,
        split: conditions.length === 2 && conditions[0] !== conditions[1],
        timeH: isFinite(worstTime) ? worstTime : 0,
        metres: metres,
        status: domain.worstStatus(statuses),
        expired: statuses.some(function (s) { return s.expired; })
      };
    }

    function rebuild() {
      ui.clear(groupsHost);
      tickRows = [];
      var query = search.value.trim().toLowerCase();

      var rows = data.roll_pairs.filter(function (p) {
        if (!showArchived.checked && p.archived && p.id !== currentPair.id) return false;
        if (showArchived.checked && !p.archived && p.id !== currentPair.id) return false;
        if (!query) return true;
        var lots = store.rollsOfPair(p.id).map(function (r) { return r.supplier_lot_no; });
        return (p.id + ' ' + lots.join(' ') + ' ' + store.gradeLabel(p))
          .toLowerCase().indexOf(query) !== -1;
      }).map(summarise);

      var groups = [
        { key: 'room', label: ui.CONDITION_LABEL.room },
        { key: 'fridge', label: ui.CONDITION_LABEL.fridge },
        { key: 'freezer', label: ui.CONDITION_LABEL.freezer },
        { key: null, label: 'No condition' }
      ];

      var shown = 0;
      groups.forEach(function (group) {
        var mine = rows.filter(function (r) { return r.condition === group.key; })
          .sort(function (a, b) { return a.timeH - b.timeH; });
        if (!mine.length) {
          if (group.key === null) return;
          groupsHost.appendChild(ui.el('div', { class: 'rail-group empty' }, [
            ui.el('span', { class: 'rail-group-name', text: group.label }),
            ui.el('span', { class: 'rail-count', text: '0' })
          ]));
          return;
        }
        shown += mine.length;

        groupsHost.appendChild(ui.el('div', { class: 'rail-group cond-' + (group.key || 'none') }, [
          ui.el('span', { class: 'rail-group-name', text: group.label }),
          ui.el('span', { class: 'rail-count', text: String(mine.length) })
        ]));

        mine.forEach(function (r) {
          var timeEl = ui.el('span', { class: 'rail-time num', text: ui.formatDurationH(r.timeH) });
          tickRows.push({ el: timeEl, row: r });

          groupsHost.appendChild(ui.el('a', {
            class: 'rail-row' + (r.pair.id === currentPair.id ? ' active' : ''),
            href: '#/pairs/' + encodeURIComponent(r.pair.id),
            'aria-current': r.pair.id === currentPair.id ? 'true' : null
          }, [
            ui.el('span', { class: 'rail-dot ' + r.status,
                            title: ui.STATUS_LABEL[r.status] }),
            ui.el('span', { class: 'rail-main' }, [
              ui.el('span', { class: 'rail-lot', text: store.pairLotLabel(r.pair) }),
              ui.el('span', { class: 'rail-grade', text: store.gradeLabel(r.pair) }),
              ui.el('span', { class: 'rail-id', text: r.pair.id })
            ]),
            ui.el('span', { class: 'rail-figures' }, [
              timeEl,
              ui.el('span', { class: 'rail-metres num', text: ui.formatNumber(r.metres, 1) + ' m' })
            ]),
            r.split ? ui.el('span', { class: 'rail-split', title: 'Rolls are in different conditions',
                                      text: 'SPLIT' }) : null
          ]));
        });
      });

      if (!shown) {
        groupsHost.appendChild(ui.el('div', { class: 'rail-empty', text:
          query ? 'Nothing matches "' + search.value.trim() + '"' : 'No pairs to show' }));
      }
    }

    search.addEventListener('input', rebuild);
    showArchived.addEventListener('change', rebuild);
    rebuild();

    return {
      node: node,
      /** The rail ticks with the detail, as the old sidebar did. */
      tick: function () {
        // Cheap for a lab-sized list; skip it if the file ever gets huge.
        if (tickRows.length > 200) return;
        tickRows.forEach(function (t) {
          var r = t.row;
          if (!r.profile || !r.condition) return;
          var worst = Infinity;
          r.rolls.forEach(function (roll) {
            var periods = store.periodsOfRoll(roll.id);
            var cond = domain.currentCondition(periods);
            if (!cond) return;
            var h = domain.timeLeftAtConditionH(periods, r.profile, cond, Date.now());
            if (h < worst) worst = h;
          });
          if (isFinite(worst)) t.el.textContent = ui.formatDurationH(worst);
        });
      }
    };
  }

  function pairStatus(pair, rolls, profile, settings, now) {
    if (!profile) return { status: 'neutral' };
    var data = store.data();
    var statuses = rolls.map(function (roll) {
      var periods = store.periodsOfRoll(roll.id);
      var pct = domain.floorLifePct(periods, profile, now);
      var len = domain.remainingLengthM({
        initial_length_m: roll.initial_length_m,
        measurements: data.length_measurements.filter(function (m) { return m.roll_id === roll.id; }),
        runs: data.usage_runs.filter(function (r) { return r.pair_id === pair.id; }),
        position: roll.position, settings: settings
      });
      return domain.statusFor({ floor_life_pct: pct, remaining_length_m: len.remaining_m, settings: settings });
    });
    var worst = domain.worstStatus(statuses);
    return statuses.filter(function (s) { return s.status === worst; })[0] || { status: worst };
  }

  function isSplit(rolls) {
    if (rolls.length < 2) return false;
    var conds = rolls.map(function (r) { return domain.currentCondition(store.periodsOfRoll(r.id)); });
    return conds[0] !== conds[1];
  }

  /* --- status card (SVG ring + headline + meta) --- */
  function buildStatusCard(pair, rolls, profile, settings, now) {
    if (!profile) {
      var noProf = ui.el('div', { class: 'status-card' }, ui.el('div', { text: 'No lifetime profile assigned to this grade.' }));
      return { node: noProf, update: function () {} };
    }

    /* pick the worst roll for the headline */
    var data = store.data();
    var worstRoll = rolls[0];
    var worstPct = 100;
    rolls.forEach(function (roll) {
      var pct = domain.floorLifePct(store.periodsOfRoll(roll.id), profile, now);
      if (pct < worstPct) { worstPct = pct; worstRoll = roll; }
    });

    var periods = store.periodsOfRoll(worstRoll.id);
    var cond = domain.currentCondition(periods);
    var timeH = cond ? domain.timeLeftAtConditionH(periods, profile, cond, now) : 0;
    var roomH = domain.roomEquivalentHLeft(periods, profile, now);
    var openP = domain.openPeriod(periods);

    var statusNow = pairStatus(pair, rolls, profile, settings, now).status;
    var pctText = ui.el('span', { class: 'pct-text', text: Math.round(worstPct) + '%' });

    // The hourglass carries the percentage; the countdown carries the time.
    var glass = ui.hourglass(worstPct, statusNow);
    var ring = ui.el('div', { class: 'status-ring' }, [glass.node, pctText]);

    var clock = ui.countdown(timeH);
    var headlineEl = ui.el('div', { class: 'status-headline' }, [
      clock.node,
      ui.el('div', { class: 'status-headline-note', text:
        cond ? 'left in the ' + (ui.CONDITION_LABEL[cond] || cond) : 'no current condition' })
    ]);
    var subEl = ui.el('div', { class: 'status-sub' }, [
      'Room-equivalent: ', ui.el('span', { class: 'tnum', text: ui.formatDurationH(roomH) })
    ]);
    var condEl = ui.el('div', { class: 'status-condition' }, [
      ui.conditionBadge(cond),
      openP ? ui.el('span', { class: 'tnum', text: 'since ' + ui.formatTs(openP.start_ts) }) : null
    ]);
    var gradeEl = ui.el('div', { class: 'status-sub', text:
      'Grade: ' + store.gradeLabel(pair) + '  ·  Profile: ' + profile.name });

    // Spec §4: any profile that is NOT official is shown small, as an
    // engineering estimate. It never drives the status.
    var estimateEl = buildEstimateLine(rolls, profile, now);

    var node = ui.el('div', { class: 'status-card' },
      [ring, ui.el('div', { class: 'status-meta' }, [headlineEl, subEl, condEl, gradeEl, estimateEl])]);

    function update() {
      var n = Date.now();
      var pct2 = domain.floorLifePct(store.periodsOfRoll(worstRoll.id), profile, n);
      var cond2 = domain.currentCondition(store.periodsOfRoll(worstRoll.id));
      var t2 = cond2 ? domain.timeLeftAtConditionH(store.periodsOfRoll(worstRoll.id), profile, cond2, n) : 0;
      var r2 = domain.roomEquivalentHLeft(store.periodsOfRoll(worstRoll.id), profile, n);
      pctText.textContent = Math.round(pct2) + '%';
      clock.update(t2);
      glass.update(pct2);
      subEl.textContent = '';
      ui.append(subEl, ['Room-equivalent: ', ui.el('span', { class: 'tnum', text: ui.formatDurationH(r2) })]);
    }

    return { node: node, update: update };
  }

  /**
   * The same rolls measured against every non-official profile, shown small.
   * This replaces the old tool's Supplier toggle, which silently rewrote the
   * status of everything (old-tool bug §20).
   */
  function buildEstimateLine(rolls, officialProfile, now) {
    var others = store.data().lifetime_profiles.filter(function (p) {
      return !p.is_official && !p.superseded_by && p.id !== officialProfile.id;
    });
    if (!others.length || !rolls.length) return null;

    var parts = others.map(function (p) {
      var worst = 100, mostUsed = 0;
      rolls.forEach(function (roll) {
        var periods = store.periodsOfRoll(roll.id);
        var pct = domain.floorLifePct(periods, p, now);
        var used = domain.consumedFraction(periods, p, now).fraction * 100;
        if (pct < worst) worst = pct;
        if (used > mostUsed) mostUsed = used;
      });
      // floorLifePct clamps at 0, so "0.0 %" hides how far past the limit this
      // roll is. Under a short profile that is the only interesting part.
      return worst > 0
        ? p.name + ': ' + ui.formatPct(worst) + ' left'
        : p.name + ': past its limit, ' + ui.formatNumber(mostUsed, 0) + ' % used';
    });

    return ui.el('div', { class: 'estimate-line', title:
      'Not official, so it never drives the status shown above.' }, [
      ui.el('span', { class: 'estimate-tag', text: 'Engineering estimate' }),
      ui.el('span', { text: parts.join('   ·   ') })
    ]);
  }

  function buildRingSvg(pct, status) {
    var r = 42, cx = 48, cy = 48, circ = 2 * Math.PI * r;
    var offset = circ * (1 - Math.max(0, Math.min(100, pct)) / 100);
    var colors = { ok: 'var(--ok)', warning: 'var(--warning)', critical: 'var(--critical)',
                   expired: 'var(--expired)', blocked: 'var(--blocked)', neutral: 'var(--fg-faint)' };
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 96 96');
    svg.setAttribute('width', '96');
    svg.setAttribute('height', '96');
    svg.innerHTML =
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--line)" stroke-width="7"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + (colors[status] || colors.neutral) + '" stroke-width="7"' +
      ' stroke-dasharray="' + circ + '" stroke-dashoffset="' + offset + '"' +
      ' stroke-linecap="round" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
    return svg;
  }

  /* --- roll card --- */
  function buildRollCard(roll, pair, profile, settings, data, now) {
    var posLabel = { T: 'Top', B: 'Bottom', S: 'Single' };
    var periods = store.periodsOfRoll(roll.id);
    var pct = profile ? domain.floorLifePct(periods, profile, now) : null;
    var cond = domain.currentCondition(periods);
    var timeH = (profile && cond) ? domain.timeLeftAtConditionH(periods, profile, cond, now) : 0;
    var len = domain.remainingLengthM({
      initial_length_m: roll.initial_length_m,
      measurements: data.length_measurements.filter(function (m) { return m.roll_id === roll.id; }),
      runs: data.usage_runs.filter(function (r) { return r.pair_id === pair.id; }),
      position: roll.position, settings: settings
    });

    var pctEl = ui.el('span', { class: 'roll-stat-value', text: pct !== null ? ui.formatPct(pct) : '-' });
    var timeEl = ui.el('span', { class: 'roll-stat-value', text: ui.formatDurationH(timeH) });

    var moveBtn = !pair.archived ? ui.el('button', {
      class: 'btn', type: 'button', style: { padding: '4px 8px', fontSize: '12px' },
      onclick: function (ev) { ev.stopPropagation(); showMoveDialog(pair, roll.id); }
    }, [ui.icon('move', 12), 'Move']) : null;

    var node = ui.el('div', { class: 'roll-card' }, [
      ui.el('div', { class: 'roll-card-head' }, [
        ui.el('span', { class: 'roll-label', text: posLabel[roll.position] || roll.position }),
        ui.el('div', { class: 'spacer' }),
        cond ? ui.conditionBadge(cond) : null,
        moveBtn
      ]),
      ui.el('div', { class: 'roll-stat' }, [
        ui.el('span', { class: 'roll-stat-label', text: 'Supplier lot' }),
        ui.el('span', { class: 'roll-stat-value', text: roll.supplier_lot_no || '-' })
      ]),
      ui.el('div', { class: 'roll-stat' }, [
        ui.el('span', { class: 'roll-stat-label', text: 'Floor life' }), pctEl
      ]),
      ui.el('div', { class: 'roll-stat' }, [
        ui.el('span', { class: 'roll-stat-label', text: 'Time left' }), timeEl
      ]),
      ui.el('div', { class: 'roll-stat' }, [
        ui.el('span', { class: 'roll-stat-label', text: 'Remaining length' }),
        ui.el('span', {
          class: 'roll-stat-value' + (len.is_negative ? ' negative' : ''),
          text: ui.formatMetres(len.remaining_m) + (len.is_negative ? ' ⚠' : '')
        })
      ]),
      ui.el('div', { class: 'roll-stat' }, [
        ui.el('span', { class: 'roll-stat-label', text: 'Initial length' }),
        ui.el('span', { class: 'roll-stat-value', text: ui.formatMetres(roll.initial_length_m) })
      ])
    ]);

    function update() {
      if (!profile) return;
      var n = Date.now();
      var p2 = store.periodsOfRoll(roll.id);
      var pct2 = domain.floorLifePct(p2, profile, n);
      var c2 = domain.currentCondition(p2);
      var t2 = (c2) ? domain.timeLeftAtConditionH(p2, profile, c2, n) : 0;
      pctEl.textContent = ui.formatPct(pct2);
      timeEl.textContent = ui.formatDurationH(t2);
    }

    return { node: node, update: update, roll_id: roll.id };
  }

  /* ================================================================== *
   * TABS
   * ================================================================== */

  function renderTab(container, key, pair, rolls, data) {
    ui.clear(container);
    if (key === 'history') renderHistoryTab(container, pair, rolls, data);
    else if (key === 'usage') renderUsageTab(container, pair, rolls, data);
    else if (key === 'changes') renderChangesTab(container, pair, rolls, data);
  }

  /* --- condition history tab --- */
  function renderHistoryTab(container, pair, rolls, data) {
    var profile = store.profileForGrade(pair.grade_id);
    rolls.forEach(function (roll) {
      var posLabel = { T: 'Top', B: 'Bottom', S: 'Single' };
      var periods = store.periodsOfRoll(roll.id);
      container.appendChild(ui.el('h3', { text: posLabel[roll.position] + ' roll (' + roll.id + ')', style: { marginBottom: '8px', marginTop: rolls.indexOf(roll) ? '20px' : '0' } }));

      /* timeline bar */
      var now = Date.now();
      var allPeriods = periods.slice().sort(function (a, b) { return new Date(a.start_ts) - new Date(b.start_ts); });
      if (allPeriods.length) {
        var earliest = domain.toMs(allPeriods[0].start_ts);
        var latest = now;
        allPeriods.forEach(function (p) { if (p.end_ts) { var e = domain.toMs(p.end_ts); if (e > latest) latest = e; } });
        var span = Math.max(1, latest - earliest);
        var bar = ui.el('div', { class: 'timeline-bar' });
        allPeriods.forEach(function (p) {
          var s = domain.toMs(p.start_ts) || earliest;
          var e = p.end_ts ? (domain.toMs(p.end_ts) || latest) : now;
          var pct = Math.max(0.5, ((e - s) / span) * 100);
          var cls = 'timeline-seg ' + (p.voided ? 'voided' : (p.condition || ''));
          var title = (p.voided ? '[VOIDED] ' : '') + ui.CONDITION_LABEL[p.condition] + ': ' + ui.formatTs(p.start_ts) + ' → ' + (p.end_ts ? ui.formatTs(p.end_ts) : 'now');
          bar.appendChild(ui.el('div', { class: cls, title: title, style: { width: pct + '%' } }));
        });
        container.appendChild(bar);
      }

      /* period table */
      var table = ui.el('table', { class: 'grid' });
      table.appendChild(ui.el('thead', {}, ui.el('tr', {}, [
        ui.el('th', { text: 'Condition' }), ui.el('th', { text: 'Start' }), ui.el('th', { text: 'End' }),
        ui.el('th', { text: 'Duration' }), ui.el('th', { text: 'Thaw' }),
        ui.el('th', { text: 'Floor life used', title:
          'What this period costs, in room-equivalent hours' }),
        ui.el('th', { text: '' })
      ])));
      var tbody = ui.el('tbody');
      var sorted = periods.slice().sort(function (a, b) { return new Date(b.start_ts) - new Date(a.start_ts); });
      sorted.forEach(function (p) {
        var dur = domain.hoursBetween(p.start_ts, p.end_ts || new Date().toISOString());
        var tr = ui.el('tr', { class: p.voided ? 'period-voided' : '' }, [
          ui.el('td', {}, ui.conditionBadge(p.condition)),
          ui.el('td', { class: 'tnum', text: ui.formatTs(p.start_ts) }),
          ui.el('td', { class: 'tnum', text: p.end_ts ? ui.formatTs(p.end_ts) : 'open' }),
          ui.el('td', { class: 'tnum', text: ui.formatDurationH(dur) }),
          ui.el('td', { text: p.thaw_penalty ? p.thaw_penalty + '×' : '-' }),
          ui.el('td', { class: 'tnum impact' + (p.voided ? ' voided' : '') },
            impactCell(p, profile, p.voided)),
          ui.el('td', {}, p.voided
            ? ui.el('span', { class: 'void-reason', text: p.void_reason || 'voided' })
            : ui.el('div', { style: { display: 'flex', gap: '4px' } }, [
                ui.el('button', { class: 'btn', type: 'button', style: { padding: '2px 6px', fontSize: '12px' },
                  onclick: function (ev) { ev.stopPropagation(); showCorrectDialog(p, pair); }
                }, [ui.icon('edit', 12), 'Correct']),
                ui.el('button', { class: 'btn', type: 'button', style: { padding: '2px 6px', fontSize: '12px' },
                  onclick: function (ev) { ev.stopPropagation(); doVoidPeriod(p, pair); }
                }, [ui.icon('trash', 12), 'Void'])
              ])
          )
        ]);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      var totalRow = impactTotalRow(periods, profile);
      if (totalRow) table.appendChild(ui.el('tfoot', {}, totalRow));
      container.appendChild(ui.el('div', { class: 'card', style: { padding: '0' } }, table));
    });
  }

  /**
   * What a period cost, in room-equivalent hours - the old tool's "LPF impact".
   * Storage and the thaw penalty are shown apart, because a 4 h penalty on a
   * 12 h fridge period is five times the cost of the fridge time itself.
   */
  function impactCell(period, profile, voided) {
    if (!profile) return ui.el('span', { text: '-' });
    if (voided) return ui.el('span', { class: 'hint', text: 'not counted' });

    var impact = domain.periodImpactRoomH(period, profile, Date.now());
    var parts = [ui.el('span', { class: 'impact-total',
                                 text: '-' + ui.formatNumber(impact.total_h, 2) + ' h' })];
    if (impact.penalty_h) {
      parts.push(ui.el('span', { class: 'impact-split', text:
        ui.formatNumber(impact.storage_h, 2) + ' storage + ' +
        ui.formatNumber(impact.penalty_h, 0) + ' thaw' }));
    }
    return ui.el('div', { class: 'impact-cell' }, parts);
  }

  /** The same figure summed over a roll, to close the table. */
  function impactTotalRow(periods, profile) {
    if (!profile) return null;
    var now = Date.now();
    var total = 0, penalties = 0;
    periods.forEach(function (p) {
      if (p.voided) return;
      var i = domain.periodImpactRoomH(p, profile, now);
      total += i.total_h;
      penalties += i.penalty_h;
    });
    return ui.el('tr', { class: 'impact-total-row' }, [
      ui.el('td', { colspan: '5', text: 'Total floor life used' +
        (penalties ? '  (including ' + ui.formatNumber(penalties, 0) + ' h of thaw penalties)' : '') }),
      ui.el('td', { class: 'tnum impact' },
        ui.el('span', { class: 'impact-total',
                        text: '-' + ui.formatNumber(total, 2) + ' h' })),
      ui.el('td', { text: 'of ' + ui.formatNumber(profile.room_max_h, 0) + ' h' })
    ]);
  }

  /* --- Usage & Length (spec §8) --- */
  function renderUsageTab(container, pair, rolls, data) {
    var lots = window.ABF.views.lots;
    var settings = store.settingsObject();
    var runs = lots.activeRuns(data, { pair_id: pair.id });

    // Remaining length per roll, with the low / negative flags.
    var lengthCard = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('lots', 16), ui.el('h2', { text: 'Remaining length' })
    ]));

    lengthCard.appendChild(ui.el('div', { class: 'roll-length-grid' }, rolls.map(function (roll) {
      var len = domain.remainingLengthM({
        initial_length_m: roll.initial_length_m,
        measurements: data.length_measurements.filter(function (m) { return m.roll_id === roll.id; }),
        runs: data.usage_runs.filter(function (r) { return r.pair_id === pair.id; }),
        position: roll.position, settings: settings
      });

      var flags = [];
      if (len.is_negative) {
        flags.push(ui.el('span', { class: 'chip expired',
          text: 'negative (' + ui.formatNumber(len.raw_m, 1) + ' m)' }));
      } else if (len.is_blocked) {
        flags.push(ui.el('span', { class: 'chip blocked', text: 'below minimum' }));
      } else if (len.is_low) {
        flags.push(ui.el('span', { class: 'chip warning', text: 'low length' }));
      }

      return ui.el('div', { class: 'roll-length' }, [
        ui.el('div', { class: 'fact-label', text: positionLabel(roll.position) + '  ·  ' + roll.supplier_lot_no }),
        ui.el('div', { class: 'roll-length-value num', text: ui.formatMetres(len.remaining_m) }),
        ui.el('div', { class: 'hint num', text:
          'base ' + ui.formatMetres(len.base_m) +
          (len.base_ts ? ' (measured ' + ui.formatDate(len.base_ts) + ')' : ' (initial)') +
          '  −  used ' + ui.formatMetres(len.used_since_base_m) }),
        flags.length ? ui.el('div', {}, flags) : null,
        ui.el('button', { class: 'btn', type: 'button',
          onclick: function () { lots.showCalculator(roll, pair, len.remaining_m); } },
          [ui.icon('edit', 15), 'Measure with calculator'])
      ]);
    })));
    container.appendChild(lengthCard);

    // Usage runs on this pair.
    var runCard = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('lots', 16), ui.el('h2', { text: 'Usage runs' }),
      ui.el('div', { class: 'spacer' }),
      ui.el('button', { class: 'btn-primary', type: 'button',
        onclick: function () { lots.showRunDialog(null, pair); } }, [ui.icon('plus', 15), 'Add usage run'])
    ]));

    if (!runs.length) {
      runCard.appendChild(ui.emptyState({
        icon: 'lots', title: 'No usage yet',
        text: 'Add a run to record the panels laminated with this pair. Both rolls are consumed equally.'
      }));
    } else {
      runCard.appendChild(ui.el('table', { class: 'grid' }, [
        ui.el('thead', {}, ui.el('tr', {}, [
          ui.el('th', { text: 'When' }), ui.el('th', { text: 'Substrate lot' }),
          ui.el('th', { text: 'Rolls' }), ui.el('th', { text: 'Panels' }),
          ui.el('th', { text: 'Setups' }), ui.el('th', { text: 'Used' }), ui.el('th', {})
        ])),
        ui.el('tbody', {}, runs.map(function (run) {
          var lot = store.byId('substrate_lots', run.lot_id);
          return ui.el('tr', {}, [
            ui.el('td', { text: ui.formatTs(run.run_ts) }),
            ui.el('td', {}, lot
              ? ui.el('a', { href: '#/lots/' + encodeURIComponent(lot.id), text: lot.name })
              : ui.el('span', { text: '-' })),
            ui.el('td', { text: lots.rollsLabel(run.rolls_affected) }),
            ui.el('td', { class: 'num', text: ui.formatNumber(run.panels) }),
            ui.el('td', { class: 'num', text: ui.formatNumber(run.setups) }),
            ui.el('td', { class: 'num', text: ui.formatMetres(run.length_used_m) }),
            ui.el('td', {}, ui.el('button', { class: 'btn-icon', type: 'button', title: 'Void this run',
              onclick: function () { lots.voidRun(run); } }, ui.icon('trash', 15)))
          ]);
        }))
      ]));
    }
    container.appendChild(runCard);

    // Measurements taken on these rolls.
    var measurements = data.length_measurements.filter(function (m) {
      return !m.voided && rolls.some(function (r) { return r.id === m.roll_id; });
    }).sort(function (a, b) { return String(b.ts).localeCompare(String(a.ts)); });

    if (measurements.length) {
      container.appendChild(ui.el('div', { class: 'card' }, [
        ui.el('div', { class: 'card-head' }, [ui.icon('edit', 16), ui.el('h2', { text: 'Length measurements' })]),
        ui.el('table', { class: 'grid' }, [
          ui.el('thead', {}, ui.el('tr', {}, [
            ui.el('th', { text: 'When' }), ui.el('th', { text: 'Roll' }),
            ui.el('th', { text: 'Radial' }), ui.el('th', { text: 'Measured' }),
            ui.el('th', { text: 'Expected' }), ui.el('th', { text: 'Difference' }), ui.el('th', { text: 'Note' })
          ])),
          ui.el('tbody', {}, measurements.map(function (m) {
            var diff = (m.expected_length_m === null || m.expected_length_m === undefined)
              ? null : m.measured_length_m - m.expected_length_m;
            return ui.el('tr', {}, [
              ui.el('td', { text: ui.formatTs(m.ts) }),
              ui.el('td', { text: m.roll_id }),
              ui.el('td', { class: 'num', text: ui.formatNumber(m.radial_thickness_mm, 1) + ' mm' }),
              ui.el('td', { class: 'num', text: ui.formatNumber(m.measured_length_m, 2) + ' m' }),
              ui.el('td', { class: 'num', text: diff === null ? '-' : ui.formatNumber(m.expected_length_m, 2) + ' m' }),
              ui.el('td', { class: 'num', text: diff === null ? '-' : (diff >= 0 ? '+' : '') + ui.formatNumber(diff, 2) + ' m' }),
              ui.el('td', { text: m.note || (m.kind === 'legacy_correction' ? 'legacy correction' : '-') })
            ]);
          }))
        ])
      ]));
    }
  }

  function positionLabel(position) {
    return { T: 'Top roll', B: 'Bottom roll', S: 'Single roll' }[position] || position;
  }

  /* --- changes (audit log) --- */
  function renderChangesTab(container, pair, rolls, data) {
    var rollIds = rolls.map(function (r) { return r.id; });
    var entries = data.audit_log.filter(function (a) {
      return a.entity_id === pair.id || rollIds.indexOf(a.entity_id) !== -1 ||
        (a.entity === 'condition_period' && store.periodsOfRoll(a.entity_id.split('_')[0]).length);
    });
    /* fallback: also match periods belonging to these rolls */
    var periodIds = [];
    rolls.forEach(function (r) { store.periodsOfRoll(r.id).forEach(function (p) { periodIds.push(p.id); }); });
    entries = data.audit_log.filter(function (a) {
      return a.entity_id === pair.id || rollIds.indexOf(a.entity_id) !== -1 || periodIds.indexOf(a.entity_id) !== -1;
    });

    if (!entries.length) {
      container.appendChild(ui.emptyState({ icon: 'edit', title: 'No changes yet', text: 'Corrections and voids will appear here.' }));
      return;
    }

    entries.sort(function (a, b) { return new Date(b.ts) - new Date(a.ts); });
    var list = ui.el('div', { class: 'card' });
    entries.forEach(function (a) {
      var user = store.byId('users', a.user_id);
      var desc = (user ? user.name : a.user_id) + ' ' + a.action + ' ' + a.entity +
                 (a.field ? '.' + a.field : '') +
                 (a.reason ? ' — ' + a.reason : '');
      list.appendChild(ui.el('div', { class: 'audit-entry' }, [
        ui.el('span', { class: 'audit-ts', text: ui.formatTs(a.ts) }),
        ui.el('span', { class: 'audit-text' }, [
          ui.el('strong', { text: a.action }),
          ' ' + a.entity + (a.field ? '.' + a.field : ''),
          a.old_value !== null ? ' from ' + JSON.stringify(a.old_value) : '',
          a.new_value !== null ? ' → ' + JSON.stringify(a.new_value) : '',
          a.reason ? ui.el('span', { style: { fontStyle: 'italic', color: 'var(--fg-faint)' }, text: ' (' + a.reason + ')' }) : null
        ])
      ]));
    });
    container.appendChild(list);
  }

  /* ================================================================== *
   * MOVE CONDITION DIALOG (spec §5)
   * ================================================================== */

  function showMoveDialog(pair, singleRollId) {
    var rolls = store.rollsOfPair(pair.id);
    var openP = null;
    if (singleRollId) {
      openP = store.openPeriodOfRoll(singleRollId);
    } else if (rolls.length) {
      openP = store.openPeriodOfRoll(rolls[0].id);
    }
    var fromCond = openP ? openP.condition : null;
    var condBtns = buildCondPicker(fromCond === 'freezer' ? 'room' : (fromCond === 'room' ? 'freezer' : 'room'));
    var tsInput = ui.el('input', { type: 'datetime-local', value: toLocalIso(new Date()) });
    var noteInput = ui.el('textarea', { rows: 2, placeholder: 'Optional' });
    // Spec §4: the thaw penalty is a MANUAL tick shown on any exit from the
    // freezer. It must not default to on, or every move silently costs 4 h.
    var showThaw = fromCond === 'freezer';
    var thawCheck = ui.el('input', { type: 'checkbox', id: 'moveThaw' });
    var thawField = ui.el('label', { hidden: !showThaw }, [thawCheck, ' Apply thaw penalty (4 h room)']);
    var errEl = ui.el('div', { class: 'error', hidden: true });

    var body = ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text: singleRollId
        ? 'Moving roll ' + singleRollId + ' only.'
        : 'Moving both rolls of ' + pair.id + '.' }),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Target condition' }), condBtns.node]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Move time' }), tsInput]),
      thawField,
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Note' }), noteInput]),
      errEl
    ]);

    ui.dialog({
      title: 'Move condition',
      body: body,
      actions: [
        { label: 'Cancel', value: null },
        {
          label: 'Move', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (!tsInput.value) { showErr(errEl, 'Enter the move time'); return true; }
            if (new Date(tsInput.value) > new Date()) { showErr(errEl, 'The move time cannot be in the future'); return true; }
            if (openP && new Date(tsInput.value) < new Date(openP.start_ts)) {
              showErr(errEl, 'The move time is before the current period started (' + ui.formatTs(openP.start_ts) + ')');
              return true;
            }
            if (condBtns.selected() === fromCond) { showErr(errEl, 'The rolls are already in the ' + ui.CONDITION_LABEL[fromCond]); return true; }
            return false;
          },
          value: function () {
            return {
              pair_id: pair.id,
              roll_id: singleRollId || null,
              condition: condBtns.selected(),
              ts: new Date(tsInput.value).toISOString(),
              thaw_penalty: showThaw && thawCheck.checked,
              note: noteInput.value.trim()
            };
          }
        }
      ]
    }).then(function (result) {
      if (!result) return;
      store.movePair(result).then(function () {
        ui.toast({ message: 'Condition moved.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) {
        ui.toastError('Move failed: ' + e.message, e);
      });
    });
  }

  /* ================================================================== *
   * CORRECT / VOID / ARCHIVE / RESTORE
   * ================================================================== */

  function showCorrectDialog(period, pair) {
    var startInput = ui.el('input', { type: 'datetime-local', value: toLocalIso(new Date(period.start_ts)) });
    var endInput = ui.el('input', { type: 'datetime-local', value: period.end_ts ? toLocalIso(new Date(period.end_ts)) : '' });
    var thawInput = ui.el('input', { type: 'number', min: '0', step: '1', value: period.thaw_penalty || 0 });
    var noteInput = ui.el('textarea', { rows: 2, value: period.note || '' });
    var condSelect = ui.el('select', {},
      domain.CONDITIONS.map(function (c) {
        return ui.el('option', { value: c, text: ui.CONDITION_LABEL[c], selected: c === period.condition });
      }));
    var errEl = ui.el('div', { class: 'error', hidden: true });

    // The reason lives in this same dialog: the fields and the reason must be
    // filled in together, or the correction is submitted blind.
    var reasonInput = ui.el('textarea', { rows: 2, placeholder: 'Why is this change needed?' });

    var body = ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text:
        'Period ' + ui.CONDITION_LABEL[period.condition] + ' starting ' + ui.formatTs(period.start_ts) }),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Condition' }), condSelect]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Thaw penalty count' }), thawInput])
      ]),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Start time' }), startInput]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'End time (blank = open)' }), endInput])
      ]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Note' }), noteInput]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Reason (required)' }), reasonInput]),
      errEl
    ]);

    ui.dialog({
      title: 'Correct period',
      body: body,
      actions: [
        { label: 'Cancel', value: null },
        {
          label: 'Save correction', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (!startInput.value) { showErr(errEl, 'Enter a start time'); return true; }
            if (endInput.value && new Date(endInput.value) < new Date(startInput.value)) {
              showErr(errEl, 'The end time is before the start time'); return true;
            }
            if (!reasonInput.value.trim()) { showErr(errEl, 'A reason is required for every correction'); return true; }
            return false;
          },
          value: function () {
            return {
              reason: reasonInput.value.trim(),
              fields: {
                condition: condSelect.value,
                start_ts: new Date(startInput.value).toISOString(),
                end_ts: endInput.value ? new Date(endInput.value).toISOString() : null,
                thaw_penalty: parseInt(thawInput.value, 10) || 0,
                note: noteInput.value.trim()
              }
            };
          }
        }
      ]
    }).then(function (result) {
      if (!result) return;
      store.correctPeriod({ period_id: period.id, version: period.version,
                            fields: result.fields, reason: result.reason })
        .then(function () {
          ui.toast({ message: 'Period corrected.', kind: 'success' });
          window.ABF.app.route();
        }).catch(function (e) { ui.toastError('Correction failed: ' + e.message, e); });
    });
  }

  function doVoidPeriod(period, pair) {
    ui.promptReason({
      title: 'Void period',
      message: 'This will hide the ' + ui.CONDITION_LABEL[period.condition] + ' period starting ' + ui.formatTs(period.start_ts) + ' from floor-life calculations. It is never deleted.',
      confirmLabel: 'Void'
    }).then(function (reason) {
      if (!reason) return;
      store.voidPeriod({ period_id: period.id, reason: reason })
        .then(function () {
          ui.toast({ message: 'Period voided.', kind: 'success' });
          window.ABF.app.route();
        }).catch(function (e) { ui.toastError('Void failed: ' + e.message, e); });
    });
  }

  function doArchive(pair) {
    ui.promptReason({
      title: 'Archive pair ' + pair.id,
      message: 'Open periods will be closed. The pair is hidden from the default list but can be restored.',
      confirmLabel: 'Archive'
    }).then(function (reason) {
      if (!reason) return;
      store.archivePair({ pair_id: pair.id, reason: reason })
        .then(function () {
          ui.toast({ message: pair.id + ' archived.', kind: 'success' });
          location.hash = '#/pairs';
        }).catch(function (e) { ui.toastError('Archive failed: ' + e.message, e); });
    });
  }

  function doRestore(pair) {
    var condBtns = buildCondPicker('fridge');
    var reasonInput = ui.el('textarea', { rows: 2, placeholder: 'Why is this pair coming back?' });
    var errEl = ui.el('div', { class: 'error', hidden: true });

    // The picker has to be inside the dialog that is actually shown, or every
    // restore silently lands in the default condition.
    var body = ui.el('div', {}, [
      ui.el('p', { text: 'Pick the condition to restore into. A new period opens from now.' }),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Condition' }), condBtns.node]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Reason (required)' }), reasonInput]),
      errEl
    ]);

    ui.dialog({
      title: 'Restore pair ' + pair.id,
      body: body,
      actions: [
        { label: 'Cancel', value: null },
        {
          label: 'Restore', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (!reasonInput.value.trim()) { showErr(errEl, 'A reason is required'); return true; }
            return false;
          },
          value: function () { return { condition: condBtns.selected(), reason: reasonInput.value.trim() }; }
        }
      ]
    }).then(function (result) {
      if (!result) return;
      store.restorePair({ pair_id: pair.id, condition: result.condition, reason: result.reason })
        .then(function () {
          ui.toast({ message: pair.id + ' restored.', kind: 'success' });
          window.ABF.app.route();
        }).catch(function (e) { ui.toastError('Restore failed: ' + e.message, e); });
    });
  }

  /* ================================================================== *
   * SLOT, EDIT, PAIRING (spec §5, §6 - admin actions, all audited)
   * ================================================================== */

  /** Put the pair in a storage slot, or free the one it holds. */
  function showSlotDialog(pair) {
    var data = store.data();
    if (!store.getSetting('slots_enabled')) {
      return ui.toast({ message: 'Storage slots are switched off in Settings.' });
    }
    var locations = data.locations.filter(function (l) { return l.active !== false; });
    if (!locations.length) {
      return ui.toast({ kind: 'error', message: 'No storage location exists yet. Add one in Settings.' });
    }

    var chosen = { location_id: pair.location_id || locations[0].id, slot_no: pair.slot_no || null };
    var locSel = ui.el('select', {}, locations.map(function (l) {
      return ui.el('option', { value: l.id, text: l.name + ' (' + ui.CONDITION_LABEL[l.condition] + ')',
                               selected: l.id === chosen.location_id });
    }));
    var gridHost = ui.el('div');
    var errEl = ui.el('div', { class: 'error', hidden: true });

    function drawGrid() {
      var loc = store.byId('locations', locSel.value);
      if (!loc) return;
      var grid = ui.el('div', { class: 'slot-grid',
        style: { gridTemplateColumns: 'repeat(' + loc.cols + ', 1fr)' } });

      for (var n = 1; n <= loc.rows * loc.cols; n++) {
        (function (slotNo) {
          var occupant = data.roll_pairs.filter(function (p) {
            return !p.archived && p.location_id === loc.id && p.slot_no === slotNo && p.id !== pair.id;
          })[0];
          var mine = chosen.location_id === loc.id && chosen.slot_no === slotNo;

          grid.appendChild(ui.el('button', {
            type: 'button',
            class: 'slot ' + (occupant ? 'slot-blocked' : mine ? 'slot-ok' : 'slot-free'),
            title: occupant ? 'Taken by ' + occupant.id : 'Slot ' + slotNo,
            disabled: !!occupant,
            onclick: function () {
              chosen.location_id = loc.id;
              chosen.slot_no = mine ? null : slotNo;   // click again to clear
              drawGrid();
            }
          }, [
            ui.el('span', { class: 'slot-no', text: String(slotNo) }),
            occupant ? ui.el('span', { class: 'slot-pair', text: occupant.id.replace(/^ABF-/, '') })
                     : mine ? ui.el('span', { class: 'slot-pair', text: 'here' }) : null
          ]));
        })(n);
      }
      ui.mount(gridHost, grid);
    }

    locSel.addEventListener('change', function () {
      chosen.location_id = locSel.value;
      chosen.slot_no = null;
      drawGrid();
    });
    drawGrid();

    ui.dialog({
      title: 'Storage slot for ' + pair.id,
      body: ui.el('div', {}, [
        ui.el('p', { class: 'status-sub', text:
          'Click a free slot to take it, or click the one you hold to free it. ' +
          'A slot is released automatically when the pair leaves this condition or is archived.' }),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Location' }), locSel]),
        gridHost,
        errEl
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Save', kind: 'primary', value: function () { return chosen; } }
      ]
    }).then(function (result) {
      if (!result) return;
      store.assignSlot({ pair_id: pair.id, location_id: result.location_id,
                         slot_no: result.slot_no, reason: 'Slot changed from the pair page' })
        .then(function () {
          ui.toast({ kind: 'success', message: result.slot_no
            ? 'Now in slot ' + result.slot_no + '.' : 'Slot freed.' });
          window.ABF.app.route();
        })
        .catch(function (e) {
          if (/Nothing was changed/.test(e.message)) return;
          ui.toastError(e.message, e);
        });
    });
  }

  /** Correct the pair's own fields and each roll's supplier lot / initial length. */
  function showEditPairDialog(pair, rolls) {
    var data = store.data();
    var settings = store.settingsObject();

    var gradeSel = ui.el('select', {}, data.abf_grades
      .filter(function (g) { return g.active !== false || g.id === pair.grade_id; })
      .map(function (g) {
        return ui.el('option', { value: g.id, text: g.name, selected: g.id === pair.grade_id });
      }));
    var widthSel = ui.el('select', {}, (settings.film_widths_mm || [488, 484]).map(function (w) {
      return ui.el('option', { value: w, text: w + ' mm', selected: w === pair.film_width_mm });
    }));
    var abf = ui.el('input', { type: 'number', min: '0.1', step: '0.1',
                               value: store.thicknessesForPair(pair).abf_um });
    var pet = ui.el('input', { type: 'number', min: '0.1', step: '0.01',
                               value: store.thicknessesForPair(pair).pet_um });
    var note = ui.el('textarea', { rows: 2, value: pair.note || '' });

    var rollFields = rolls.map(function (roll) {
      var lot = ui.el('input', { type: 'text', value: roll.supplier_lot_no || '' });
      var len = ui.el('input', { type: 'number', min: '0.1', step: '0.1', value: roll.initial_length_m });
      return { roll: roll, lot: lot, len: len, node: ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [
          ui.el('label', { text: positionLabel(roll.position) + ' supplier lot' }), lot]),
        ui.el('div', { class: 'field' }, [
          ui.el('label', { text: positionLabel(roll.position) + ' initial length (m)' }), len])
      ]) };
    });

    var reason = ui.el('textarea', { rows: 2, placeholder: 'Why is this being corrected?' });
    var errEl = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: 'Edit ' + pair.id,
      body: ui.el('div', {}, [
        ui.el('p', { class: 'status-sub', text:
          'Corrects what the pair IS. To change where it has been, use the ' +
          'Condition History tab; to change how much is left, use the calculator.' }),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'ABF grade' }), gradeSel]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Film width' }), widthSel])
        ]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'ABF thickness (um)' }), abf]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'PET thickness (um)' }), pet])
        ])
      ].concat(rollFields.map(function (f) { return f.node; })).concat([
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Note' }), note]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Reason (required)' }), reason]),
        errEl
      ])),
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Save', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (!(parseFloat(abf.value) > 0) || !(parseFloat(pet.value) > 0)) {
              showErr(errEl, 'Thicknesses must be positive'); return true;
            }
            var bad = rollFields.filter(function (f) {
              return !f.lot.value.trim() || !(parseFloat(f.len.value) > 0);
            });
            if (bad.length) { showErr(errEl, 'Every roll needs a supplier lot and a positive length'); return true; }
            if (!reason.value.trim()) { showErr(errEl, 'A reason is required'); return true; }
            return false;
          },
          value: function () {
            return {
              reason: reason.value.trim(),
              pair: {
                grade_id: gradeSel.value,
                film_width_mm: parseFloat(widthSel.value),
                abf_thickness_um: parseFloat(abf.value),
                pet_thickness_um: parseFloat(pet.value),
                note: note.value.trim()
              },
              rolls: rollFields.map(function (f) {
                return { roll_id: f.roll.id, version: f.roll.version, fields: {
                  supplier_lot_no: f.lot.value.trim(),
                  initial_length_m: parseFloat(f.len.value)
                } };
              })
            };
          } }
      ]
    }).then(function (result) {
      if (!result) return;

      // Ignore the "nothing changed" rejection: only some of the parts may differ.
      function soft(promise) {
        return promise.catch(function (e) {
          if (/Nothing was changed/.test(e.message)) return null;
          throw e;
        });
      }

      soft(store.updatePair({ pair_id: pair.id, version: pair.version,
                              fields: result.pair, reason: result.reason }))
        .then(function () {
          return result.rolls.reduce(function (chain, r) {
            return chain.then(function () {
              return soft(store.updateRoll({ roll_id: r.roll_id, version: r.version,
                                             fields: r.fields, reason: result.reason }));
            });
          }, Promise.resolve());
        })
        .then(function () {
          ui.toast({ kind: 'success', message: 'Pair updated.' });
          window.ABF.app.route();
        })
        .catch(function (e) { ui.toastError('Could not save: ' + e.message, e); });
    });
  }

  /** Swap Top/Bottom, unpair, or re-pair with another single roll. */
  function showPairingMenu(pair, rolls) {
    var data = store.data();
    var singles = data.roll_pairs.filter(function (p) {
      return !p.archived && p.id !== pair.id && store.rollsOfPair(p.id).length === 1;
    });
    var isSingle = rolls.length === 1;

    // The choice IS the dialog's action, so there is no closing it by hand.
    var actions = [{ label: 'Close', value: null }];
    if (!isSingle) {
      actions.push({ label: 'Swap Top and Bottom', value: 'swap' });
      actions.push({ label: 'Unpair', value: 'unpair' });
    } else if (singles.length) {
      actions.push({ label: 'Re-pair with another roll', value: 'repair', kind: 'primary' });
    }

    var top = rolls.filter(function (r) { return r.position === 'T'; })[0];
    var bottom = rolls.filter(function (r) { return r.position === 'B'; })[0];

    ui.dialog({
      title: 'Pairing for ' + pair.id,
      body: ui.el('div', {}, [
        ui.el('p', { class: 'status-sub', text: isSingle
          ? 'This is a single roll. It can be joined to another single roll of the same grade.'
          : 'Top is ' + (top ? top.supplier_lot_no : '?') +
            ', Bottom is ' + (bottom ? bottom.supplier_lot_no : '?') + '.' }),
        (isSingle && !singles.length)
          ? ui.el('p', { class: 'hint', text: 'There is no other single roll to join.' })
          : null,
        ui.el('div', { class: 'gate-note', text:
          'History follows the physical roll, so periods and measurements move with it. ' +
          'Every change is audited and needs a reason.' })
      ]),
      actions: actions
    }).then(function (choice) {
      if (choice === 'swap') doSwap(pair);
      else if (choice === 'unpair') doUnpair(pair);
      else if (choice === 'repair') doRepair(pair, singles);
    });
  }

  function doSwap(pair) {
    ui.promptReason({
      title: 'Swap Top and Bottom',
      message: 'The labels swap; each roll keeps its own history, measurements and usage.',
      confirmLabel: 'Swap'
    }).then(function (reason) {
      if (!reason) return;
      store.swapPositions({ pair_id: pair.id, reason: reason }).then(function () {
        ui.toast({ kind: 'success', message: 'Top and Bottom swapped.' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Swap failed: ' + e.message, e); });
    });
  }

  function doUnpair(pair) {
    ui.promptReason({
      title: 'Unpair ' + pair.id,
      message: 'The Bottom roll moves to a new single-roll pair. Usage that consumed both ' +
               'rolls is mirrored, so neither roll changes length.',
      confirmLabel: 'Unpair'
    }).then(function (reason) {
      if (!reason) return;
      store.unpairPair({ pair_id: pair.id, reason: reason }).then(function (out) {
        ui.toast({ kind: 'success', message: 'Unpaired. The Bottom roll is now ' + out.created.id + '.' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Unpair failed: ' + e.message, e); });
    });
  }

  function doRepair(pair, singles) {
    var sel = ui.el('select', {}, singles.map(function (p) {
      return ui.el('option', { value: p.id,
        text: store.pairLotLabel(p) + '  -  ' + store.gradeLabel(p) + '  (' + p.id + ')' });
    }));
    var reason = ui.el('textarea', { rows: 2, placeholder: 'Why do these belong together?' });
    var errEl = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: 'Re-pair ' + pair.id,
      body: ui.el('div', {}, [
        ui.el('p', { class: 'status-sub', text:
          'This pair keeps its ID and becomes the Top. The roll you pick becomes the Bottom, ' +
          'and its old pair is archived as an empty shell so its history stays readable.' }),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Bottom roll' }), sel]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Reason (required)' }), reason]),
        errEl
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Re-pair', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (!reason.value.trim()) { showErr(errEl, 'A reason is required'); return true; }
            return false;
          },
          value: function () { return { pair_b: sel.value, reason: reason.value.trim() }; } }
      ]
    }).then(function (result) {
      if (!result) return;
      store.repairPairs({ pair_a: pair.id, pair_b: result.pair_b, reason: result.reason })
        .then(function () {
          ui.toast({ kind: 'success', message: 'Re-paired.' });
          window.ABF.app.route();
        })
        .catch(function (e) { ui.toastError('Re-pair failed: ' + e.message, e); });
    });
  }

  /* ================================================================== *
   * LIVE TICKER (1 s, spec §4)
   * ================================================================== */

  function tick() {
    if (!tickEls) return;
    try {
      tickEls.statusCard.update();
      tickEls.rollCards.forEach(function (rc) { rc.update(); });
      if (tickEls.rail) tickEls.rail.tick();
    } catch (e) {
      console.error('ABF: tick failed', e);
    }
  }

  /* ================================================================== *
   * SHARED HELPERS
   * ================================================================== */

  /** Condition picker (three radio-style buttons). Returns {node, selected, onChange}. */
  function buildCondPicker(defaultCond) {
    var chosen = defaultCond || 'freezer';
    var btns = [];
    var COND_ICON = { freezer: 'snowflake', fridge: 'thermometer', room: 'home' };
    var node = ui.el('div', { class: 'cond-picker' });

    domain.CONDITIONS.forEach(function (c) {
      var btn = ui.el('button', {
        class: 'cond-opt ' + c + (c === chosen ? ' selected' : ''),
        type: 'button',
        onclick: function () {
          chosen = c;
          btns.forEach(function (b) { b.el.classList.toggle('selected', b.cond === c); });
          if (picker.onChange) picker.onChange(c);
        }
      }, [ui.icon(COND_ICON[c], 20), ui.CONDITION_LABEL[c]]);
      btns.push({ el: btn, cond: c });
      node.appendChild(btn);
    });

    var picker = { node: node, selected: function () { return chosen; }, onChange: null };
    return picker;
  }

  function showErr(el, msg) { el.textContent = msg; el.hidden = false; }

  /** Convert a Date to a local datetime-local input value. */
  function toLocalIso(d) {
    var off = d.getTimezoneOffset();
    var local = new Date(d.getTime() - off * 60000);
    return local.toISOString().slice(0, 16);
  }

  return { render: render, tick: tick, title: 'Roll Pairs', icon: 'pairs' };
})();
