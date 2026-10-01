/**
 * ABF Tracker v2 - views/lots.js
 *
 * Substrate Lots: list, create with the live name builder, and the lot detail
 * with its usage runs and linked pairs.
 *
 * All writes go through store.js; all math through domain.js.
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.lots = (function () {
  'use strict';
  var ui = window.ABF.ui;
  var store = window.ABF.store;
  var domain = window.ABF.domain;

  function render(main, opts) {
    if (opts && opts.subpath) return renderDetail(main, decodeURIComponent(opts.subpath));
    renderList(main, opts);
  }

  /* ================================================================== *
   * LIST
   * ================================================================== */

  function renderList(main, opts) {
    var data = store.data();
    var query = ((opts && opts.query) || '').toLowerCase();

    main.appendChild(ui.pageHead('Substrate Lots',
      'Panels processed with ABF. Each lot records its usage runs and Edge Offset values.',
      ui.el('div', { class: 'head-actions' }, [
        window.ABF.exporter.button(['lots', 'usage'], 'Export'),
        ui.el('button', { class: 'btn-primary', type: 'button', onclick: showCreateDialog },
              [ui.icon('plus', 16), 'New lot'])
      ])));

    /* --- filters (project, build-up, archived) --- */
    var fProject = ui.el('select', { 'aria-label': 'Filter by project' }, [ui.el('option', { value: '', text: 'All projects' })]
      .concat(data.projects.map(function (p) {
        return ui.el('option', { value: p.id, text: p.name ? p.code + ' - ' + p.name : p.code });
      }))
      .concat([ui.el('option', { value: '__none__', text: 'No project set' })]));

    var fBuildup = ui.el('select', { 'aria-label': 'Filter by build-up' }, [ui.el('option', { value: '', text: 'All build-ups' })]
      .concat(data.buildups.map(function (b) {
        return ui.el('option', { value: b.id, text: b.code });
      }))
      .concat([ui.el('option', { value: '__none__', text: 'No build-up set' })]));

    var fArchived = ui.el('input', { type: 'checkbox' });
    var countEl = ui.el('span', { class: 'filter-count' });
    var tbody = ui.el('tbody');
    var emptyHost = ui.el('div');

    main.appendChild(ui.el('div', { class: 'filter-bar' }, [
      ui.icon('filter', 14), fProject, fBuildup,
      ui.el('label', {}, [fArchived, 'Show archived']),
      ui.el('div', { class: 'spacer' }),
      countEl
    ]));

    // Project and build-up first: that is how the lots are looked up.
    var card = ui.el('div', { class: 'card' }, [
      ui.el('table', { class: 'grid' }, [
        ui.el('thead', {}, ui.el('tr', {}, [
          ui.el('th', { text: 'Project' }), ui.el('th', { text: 'Build-up' }),
          ui.el('th', { text: 'Lot' }), ui.el('th', { text: 'Description' }),
          ui.el('th', { text: 'Panels / setups' }), ui.el('th', { text: 'Pairs' }),
          ui.el('th', { text: 'ABF used' }), ui.el('th', { text: 'Created' })
        ])),
        tbody
      ]),
      emptyHost
    ]);
    main.appendChild(card);

    function rebuild() {
      ui.clear(tbody);
      ui.clear(emptyHost);

      var lots = data.substrate_lots.filter(function (lot) {
        if (!fArchived.checked && lot.archived) return false;
        if (fProject.value === '__none__' ? lot.project_id : (fProject.value && lot.project_id !== fProject.value)) return false;
        if (fBuildup.value === '__none__' ? lot.buildup_id : (fBuildup.value && lot.buildup_id !== fBuildup.value)) return false;
        if (!query) return true;
        var XF = window.ABF.extraFields;
        var hay = [lot.name, lot.description, shortLabel('projects', lot.project_id),
                   shortLabel('buildups', lot.buildup_id)]
          .concat(store.listLotFields(true).map(function (f) {
            return XF.answerText(f, (lot.extra || {})[f.id]);
          })).join(' ').toLowerCase();
        return hay.indexOf(query) !== -1;
      }).slice().sort(function (a, b) {
        // Group by project, then build-up, then newest first.
        var pa = shortLabel('projects', a.project_id), pb = shortLabel('projects', b.project_id);
        if (pa !== pb) return pa.localeCompare(pb);
        var ba = shortLabel('buildups', a.buildup_id), bb = shortLabel('buildups', b.buildup_id);
        if (ba !== bb) return ba.localeCompare(bb);
        return String(b.created_ts || '').localeCompare(String(a.created_ts || ''));
      });

      countEl.textContent = lots.length + ' shown';

      if (!lots.length) {
        emptyHost.appendChild(ui.emptyState({
          icon: 'lots',
          title: data.substrate_lots.length ? 'No lot matches these filters' : 'No substrate lots yet',
          text: data.substrate_lots.length
            ? 'Clear the filters to see all lots.'
            : 'Create a lot to record which panels were laminated with which roll pair.',
          actionLabel: data.substrate_lots.length ? null : 'New lot',
          onAction: showCreateDialog
        }));
        return;
      }

      lots.forEach(function (lot) {
        var runs = activeRuns(data, { lot_id: lot.id });
        var used = runs.reduce(function (sum, r) { return sum + (r.length_used_m || 0); }, 0);
        var pairs = uniq(runs.map(function (r) { return r.pair_id; }));

        tbody.appendChild(ui.el('tr', { class: 'row-link' + (lot.archived ? ' archived' : ''),
          onclick: function () { location.hash = '#/lots/' + encodeURIComponent(lot.id); } }, [
          ui.el('td', { class: 'strong', text: shortLabel('projects', lot.project_id) }),
          ui.el('td', { text: shortLabel('buildups', lot.buildup_id) }),
          ui.el('td', {}, [
            ui.el('a', { class: 'lot-name', href: '#/lots/' + encodeURIComponent(lot.id),
                         onclick: function (e) { e.stopPropagation(); } },
                  [ui.panelGlyph(), ui.el('span', { class: 'mono', text: lot.name })]),
            lot.legacy_name ? ui.el('span', { class: 'chip neutral', text: 'legacy' }) : null,
            lot.archived ? ui.el('span', { class: 'chip neutral', text: 'archived' }) : null
          ]),
          ui.el('td', { text: lot.description || '-' }),
          ui.el('td', { class: 'num', text: ui.formatNumber(lot.panels_planned) + ' / ' +
                                             ui.formatNumber(lot.setups_planned) }),
          ui.el('td', { class: 'num', text: pairs.length ? String(pairs.length) : '-' }),
          ui.el('td', { class: 'num', text: used ? ui.formatMetres(used) : '-' }),
          ui.el('td', { text: ui.formatDate(lot.created_ts) })
        ]));
      });
    }

    [fProject, fBuildup, fArchived].forEach(function (n) { n.addEventListener('change', rebuild); });
    rebuild();
  }

  /* ================================================================== *
   * CREATE
   * ================================================================== */

  function showCreateDialog(onCreated) {
    var data = store.data();
    var settings = store.settingsObject();

    var projectSel = ui.el('select', {});
    var buildupSel = ui.el('select', {});
    var dateInput = ui.el('input', { type: 'date', value: store._pure.viennaDate() });
    var preview = ui.el('div', { class: 'name-preview num', text: '-' });
    var legacyCheck = ui.el('input', { type: 'checkbox' });
    var legacyName = ui.el('input', { type: 'text', placeholder: 'e.g. 607000019448 BU3', disabled: true });

    var panels = ui.el('input', { type: 'number', min: '0', step: '1', value: '0' });
    var setups = ui.el('input', { type: 'number', min: '0', step: '1', value: '0' });
    var panelSize = ui.el('input', { type: 'text', placeholder: 'e.g. 510 x 515 mm' });
    var panelMaterial = ui.el('input', { type: 'text' });
    var doe = ui.el('input', { type: 'text', placeholder: 'Customer / DOE ID' });
    var description = ui.el('textarea', { rows: 2 });
    var tol = ui.el('input', { type: 'number', min: '0', step: '0.1', value: settings.pet_default_tol_mm });
    var extra = extraInputs(store.listLotFields(), {});
    var errEl = ui.el('div', { class: 'error', hidden: true });

    function fillList(sel, rows, empty) {
      ui.mount(sel, [ui.el('option', { value: '', text: empty })].concat(
        rows.filter(function (r) { return r.active !== false; }).map(function (r) {
          return ui.el('option', { value: r.id, text: r.name ? r.code + ' - ' + r.name : r.code });
        })));
    }
    fillList(projectSel, data.projects, '-- pick project --');
    fillList(buildupSel, data.buildups, '-- pick build-up --');

    function currentSeq() {
      return store.nextLotSeq(dateInput.value);
    }

    function updatePreview() {
      if (legacyCheck.checked) {
        preview.textContent = legacyName.value.trim() || '-';
        return;
      }
      var p = store.byId('projects', projectSel.value);
      var b = store.byId('buildups', buildupSel.value);
      preview.textContent = (p && b)
        ? store._pure.buildLotName(p.code, b.code, dateInput.value, currentSeq())
        : '-';
    }

    [projectSel, buildupSel, dateInput].forEach(function (n) { n.addEventListener('change', updatePreview); });
    legacyName.addEventListener('input', updatePreview);
    legacyCheck.addEventListener('change', function () {
      var on = legacyCheck.checked;
      legacyName.disabled = !on;
      projectSel.disabled = on;
      buildupSel.disabled = on;
      updatePreview();
    });

    var body = ui.el('div', {}, [
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [
          ui.el('label', { text: 'Project' }),
          ui.el('div', { class: 'input-row' }, [projectSel,
            ui.el('button', { class: 'btn', type: 'button', title: 'Add project',
                              onclick: function () { addListEntry('projects', projectSel, 'project', updatePreview); } },
                  ui.icon('plus', 14))])
        ]),
        ui.el('div', { class: 'field' }, [
          ui.el('label', { text: 'Build-up' }),
          ui.el('div', { class: 'input-row' }, [buildupSel,
            ui.el('button', { class: 'btn', type: 'button', title: 'Add build-up',
                              onclick: function () { addListEntry('buildups', buildupSel, 'build-up', updatePreview); } },
                  ui.icon('plus', 14))])
        ])
      ]),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Lot date' }), dateInput]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Lot name' }), preview])
      ]),
      ui.el('div', { class: 'field' }, [
        ui.el('label', {}, [legacyCheck, ' Legacy or imported lot - type the name by hand']),
        legacyName
      ]),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Planned panels' }), panels]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Planned setups' }), setups])
      ]),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Panel size' }), panelSize]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Panel material' }), panelMaterial])
      ]),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Customer / DOE ID' }), doe]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Allowed Edge Offset deviation (mm)' }), tol])
      ]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Description' }), description]),
      extra.node,
      errEl
    ]);

    updatePreview();

    ui.dialog({
      title: 'New substrate lot',
      body: body,
      actions: [
        { label: 'Cancel', value: null },
        {
          label: 'Create lot', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (legacyCheck.checked) {
              if (!legacyName.value.trim()) { showErr(errEl, 'Enter the legacy lot name'); return true; }
            } else if (!projectSel.value || !buildupSel.value) {
              showErr(errEl, 'Pick a project and a build-up, or tick "legacy lot" to type a name');
              return true;
            }
            if (!dateInput.value) { showErr(errEl, 'Pick the lot date'); return true; }
            if (parseFloat(panels.value) < 0 || parseFloat(setups.value) < 0) {
              showErr(errEl, 'Panels and setups cannot be negative'); return true;
            }
            try { extra.getExtra(); }
            catch (e) { showErr(errEl, e.message); return true; }
            return false;
          },
          value: function () {
            var legacy = legacyCheck.checked;
            return {
              name: preview.textContent,
              project_id: legacy ? null : projectSel.value,
              buildup_id: legacy ? null : buildupSel.value,
              lot_date: dateInput.value,
              seq_no: legacy ? null : currentSeq(),
              panels_planned: parseFloat(panels.value) || 0,
              setups_planned: parseFloat(setups.value) || 0,
              panel_size: panelSize.value.trim(),
              panel_material: panelMaterial.value.trim(),
              customer_doe_id: doe.value.trim(),
              description: description.value.trim(),
              pet_tolerance_mm: parseFloat(tol.value),
              legacy_name: legacy,
              extra: extra.getExtra()
            };
          }
        }
      ]
    }).then(function (result) {
      if (!result) return;
      store.createLot(result).then(function (lot) {
        ui.toast({ message: 'Lot ' + lot.name + ' created.', kind: 'success' });
        // Called from the register-pair dialog: hand the lot back instead of
        // navigating away and losing what was typed.
        if (typeof onCreated === 'function') return onCreated(lot);
        location.hash = '#/lots/' + encodeURIComponent(lot.id);
      }).catch(function (e) { ui.toastError('Could not create the lot: ' + e.message, e); });
    });
  }

  /* ================================================================== *
   * DETAIL
   * ================================================================== */

  function renderDetail(main, lotId) {
    var data = store.data();
    var lot = store.byId('substrate_lots', lotId);
    if (!lot) {
      main.appendChild(ui.emptyState({ icon: 'alert', title: 'Lot not found',
        text: 'No substrate lot with that ID.',
        actionLabel: 'Back to list', onAction: function () { location.hash = '#/lots'; } }));
      return;
    }

    var runs = activeRuns(data, { lot_id: lot.id });
    var used = runs.reduce(function (s, r) { return s + (r.length_used_m || 0); }, 0);

    var head = ui.pageHead(
      lot.name + (lot.archived ? '  (archived)' : ''),
      lot.description || 'Substrate lot', ui.el('div', { class: 'head-actions' }, [
      ui.el('a', { class: 'btn', href: '#/lots', text: 'All lots' }),
      ui.el('button', { class: 'btn', type: 'button',
                        onclick: function () { showEditDialog(lot); } }, [ui.icon('edit', 16), 'Edit lot']),
      ui.el('button', { class: lot.archived ? 'btn' : 'btn-danger', type: 'button',
                        onclick: function () { toggleArchive(lot); } },
            [ui.icon(lot.archived ? 'restore' : 'archive', 16), lot.archived ? 'Restore' : 'Archive']),
      lot.archived ? null : ui.el('button', { class: 'btn-primary', type: 'button',
                        onclick: function () { showRunDialog(lot); } }, [ui.icon('plus', 16), 'Link ABF pair'])
    ]));
    var h1 = head.querySelector('h1');
    h1.classList.add('lot-title', 'mono');
    h1.insertBefore(ui.panelGlyph({ size: 'lg' }), h1.firstChild);
    main.appendChild(head);

    // Facts, then the answered admin-defined extra fields.
    var XF = window.ABF.extraFields;
    var extraFacts = XF.shownFields(store.listLotFields(true), lot.extra || {})
      .filter(function (f) { return !XF.isEmptyAnswer((lot.extra || {})[f.id]); })
      .map(function (f) { return fact(f.label, XF.answerText(f, lot.extra[f.id])); });
    main.appendChild(ui.el('div', { class: 'card' }, [
      ui.el('div', { class: 'fact-grid' }, [
        fact('Planned panels', ui.formatNumber(lot.panels_planned)),
        fact('Planned setups', ui.formatNumber(lot.setups_planned)),
        fact('ABF used', ui.formatMetres(used)),
        fact('Runs', String(runs.length)),
        fact('Panel size', lot.panel_size || '-'),
        fact('Panel material', lot.panel_material || '-'),
        fact('Customer / DOE', lot.customer_doe_id || '-'),
        fact('Edge Offset tolerance', ui.formatNumber(lot.pet_tolerance_mm, 1) + ' mm'),
        fact('Project', labelOf('projects', lot.project_id)),
        fact('Build-up', labelOf('buildups', lot.buildup_id)),
        fact('Created', ui.formatTs(lot.created_ts))
      ].concat(extraFacts))
    ]));

    // Usage runs
    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('lots', 16), ui.el('h2', { text: 'Usage runs' })
    ]));

    if (!runs.length) {
      card.appendChild(ui.emptyState({
        icon: 'lots', title: 'No usage runs yet',
        text: 'Link the ABF pair that laminated this lot. The link records the metres used; both rolls are consumed equally.',
        actionLabel: 'Link ABF pair', onAction: function () { showRunDialog(lot); }
      }));
    } else {
      card.appendChild(ui.el('table', { class: 'grid' }, [
        ui.el('thead', {}, ui.el('tr', {}, [
          ui.el('th', { text: 'When' }), ui.el('th', { text: 'Pair' }), ui.el('th', { text: 'Rolls' }),
          ui.el('th', { text: 'Panels' }), ui.el('th', { text: 'Setups' }),
          ui.el('th', { text: 'Used' }), ui.el('th', { text: 'Note' }), ui.el('th', {})
        ])),
        ui.el('tbody', {}, runs.map(function (run) {
          return ui.el('tr', {}, [
            ui.el('td', { text: ui.formatTs(run.run_ts) }),
            ui.el('td', {}, (function () {
              var s = window.ABF.summaries.forPair(run.pair_id);
              return ui.el('a', { class: 'run-pair', href: '#/pairs/' + encodeURIComponent(run.pair_id),
                                  title: run.pair_id }, s ? ui.pairPlate(s, { size: 'mini' }) : run.pair_id);
            })()),
            ui.el('td', { text: rollsLabel(run.rolls_affected) }),
            ui.el('td', { class: 'num', text: ui.formatNumber(run.panels) }),
            ui.el('td', { class: 'num', text: ui.formatNumber(run.setups) }),
            ui.el('td', { class: 'num', text: ui.formatMetres(run.length_used_m) }),
            ui.el('td', { text: run.note || (run.kind === 'legacy' ? 'imported' : '-') }),
            ui.el('td', {}, ui.el('button', {
              class: 'btn-icon', type: 'button', title: 'Void this run',
              onclick: function () { voidRun(run); }
            }, ui.icon('trash', 15)))
          ]);
        }))
      ]));
    }
    main.appendChild(card);

    main.appendChild(ui.el('div', { class: 'card' }, [
      ui.el('div', { class: 'card-head' }, [
        ui.icon('pet2edge', 16), ui.el('h2', { text: 'Edge Offset' }),
        ui.el('div', { class: 'spacer' }),
        ui.el('a', { class: 'btn', href: '#/pet2edge/' + encodeURIComponent(lot.id),
                     text: 'Open centering check' })
      ]),
      ui.el('p', { class: 'status-sub', text: petSummary(lot, data) })
    ]));

    main.appendChild(buildChangesCard(lot, data));
  }

  /** Just the code for the list columns; blank when a legacy lot has none. */
  function shortLabel(collection, id) {
    if (!id) return '-';
    var row = store.byId(collection, id);
    return row ? row.code : '-';
  }

  /** Which project / build-up a lot belongs to, or a clear "not set". */
  function labelOf(collection, id) {
    if (!id) return 'not set';
    var row = store.byId(collection, id);
    return row ? (row.name ? row.code + ' - ' + row.name : row.code) : 'unknown';
  }

  /**
   * Edit a lot. Imported legacy lots arrive with no project or build-up, so
   * this is how they get one without touching their legacy name.
   */
  function showEditDialog(lot) {
    var data = store.data();
    var projectSel = listSelect('projects', data.projects, lot.project_id);
    var buildupSel = listSelect('buildups', data.buildups, lot.buildup_id);
    var panels = ui.el('input', { type: 'number', min: '0', step: '1', value: lot.panels_planned });
    var setups = ui.el('input', { type: 'number', min: '0', step: '1', value: lot.setups_planned });
    var panelSize = ui.el('input', { type: 'text', value: lot.panel_size || '' });
    var panelMaterial = ui.el('input', { type: 'text', value: lot.panel_material || '' });
    var doe = ui.el('input', { type: 'text', value: lot.customer_doe_id || '' });
    var description = ui.el('textarea', { rows: 2, value: lot.description || '' });
    var tol = ui.el('input', { type: 'number', min: '0', step: '0.1', value: lot.pet_tolerance_mm });
    var extra = extraInputs(store.listLotFields(true), lot.extra || {});
    var errEl = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: 'Edit ' + lot.name,
      body: ui.el('div', {}, [
        lot.legacy_name ? ui.el('p', { class: 'status-sub', text:
          'This lot was imported with a legacy name. The name stays as it is; ' +
          'setting a project and build-up makes it sort and report with the others.' }) : null,
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Project' }),
            ui.el('div', { class: 'input-row' }, [projectSel,
              ui.el('button', { class: 'btn', type: 'button', title: 'Add project',
                onclick: function () { addListEntry('projects', projectSel, 'project', updatePreview); } },
                ui.icon('plus', 14))])]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Build-up' }),
            ui.el('div', { class: 'input-row' }, [buildupSel,
              ui.el('button', { class: 'btn', type: 'button', title: 'Add build-up',
                onclick: function () { addListEntry('buildups', buildupSel, 'build-up', updatePreview); } },
                ui.icon('plus', 14))])])
        ]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Planned panels' }), panels]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Planned setups' }), setups])
        ]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Panel size' }), panelSize]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Panel material' }), panelMaterial])
        ]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Customer / DOE ID' }), doe]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Edge Offset tolerance (mm)' }), tol])
        ]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Description' }), description]),
        extra.node,
        errEl
      ]),
      actions: [
        { label: 'Cancel', value: null },
        {
          label: 'Save', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (!(parseFloat(tol.value) >= 0)) { showErr(errEl, 'Tolerance must be 0 or more'); return true; }
            try { extra.getExtra(); }
            catch (e) { showErr(errEl, e.message); return true; }
            return false;
          },
          value: function () {
            return {
              project_id: projectSel.value || null,
              buildup_id: buildupSel.value || null,
              panels_planned: parseFloat(panels.value) || 0,
              setups_planned: parseFloat(setups.value) || 0,
              panel_size: panelSize.value.trim(),
              panel_material: panelMaterial.value.trim(),
              customer_doe_id: doe.value.trim(),
              description: description.value.trim(),
              pet_tolerance_mm: parseFloat(tol.value),
              extra: extra.getExtra()
            };
          }
        }
      ]
    }).then(function (fields) {
      if (!fields) return;
      store.updateLot({ lot_id: lot.id, version: lot.version, fields: fields })
        .then(function () {
          ui.toast({ message: 'Lot updated.', kind: 'success' });
          window.ABF.app.route();
        })
        .catch(function (e) {
          if (e.code === 'validation' && /Nothing was changed/.test(e.message)) {
            ui.toast({ message: 'Nothing was changed.' });
            return;
          }
          ui.toastError('Could not save the lot: ' + e.message, e);
        });
    });
  }

  /**
   * Admin-defined extra fields (js/extra-fields.js) for the lot dialogs.
   * Returns {node, getExtra}: getExtra() reads the inputs and returns stored
   * answers, throwing the first validation message for the dialog to show.
   */
  function extraInputs(allFields, extra) {
    var XF = window.ABF.extraFields;
    var shown = XF.shownFields(allFields, extra || {});
    var controls = shown.map(function (f) {
      return { f: f, ctl: extraControl(f, (extra || {})[f.id]) };
    });
    return {
      node: controls.length
        ? ui.el('div', { class: 'extra-fields' }, [
            ui.el('h3', { text: 'Extra fields' })
          ].concat(controls.map(function (c) { return c.ctl.node; })))
        : null,
      getExtra: function () {
        var raw = {};
        controls.forEach(function (c) { raw[c.f.id] = c.ctl.get(); });
        return XF.normalizeExtra(allFields, raw);
      }
    };
  }

  /**
   * One input per field type, built on ui.field (label, hint, unit and select
   * styling included). get() returns the raw (unnormalized) value.
   */
  function extraControl(f, value) {
    var XF = window.ABF.extraFields;
    var label = f.label + (f.required ? ' *' : '');
    var hint = f.help || null;
    function wrap(fld, get) { return { node: fld.node, get: get || fld.value }; }
    switch (f.type) {
      case 'longtext':
        return wrap(ui.field({ label: label, hint: hint, multiline: true, rows: 2,
          value: value || '' }));
      case 'number': {
        var numFld = ui.field({ label: label, hint: hint, type: 'number',
          unit: f.unit || null,
          min: (f.min === null || f.min === undefined) ? undefined : f.min,
          max: (f.max === null || f.max === undefined) ? undefined : f.max,
          value: (value === null || value === undefined) ? '' : value });
        return { node: numFld.node, get: function () {
          return numFld.value() === '' ? null : Number(numFld.value());
        } };
      }
      case 'choice':
        return wrap(ui.field({ label: label, hint: hint, value: value || '',
          options: [{ value: '', label: '- none -' }]
            .concat(XF.liveChoices(f, value).map(function (c) {
              return { value: c.id, label: c.label + (c.active === false ? ' (hidden)' : '') };
            })) }));
      case 'multichoice': {
        var boxes = XF.liveChoices(f, value).map(function (c) {
          var box = ui.el('input', { type: 'checkbox',
            checked: Array.isArray(value) && value.indexOf(c.id) !== -1 });
          return { c: c, box: box };
        });
        return { node: ui.el('div', { class: 'ifield' }, [
            ui.el('label', { class: 'ifield-label', text: label }),
            ui.el('div', { class: 'check-list' }, boxes.map(function (b) {
              return ui.el('label', { class: 'check' }, [b.box,
                ui.el('span', { text: b.c.label + (b.c.active === false ? ' (hidden)' : '') })]);
            })),
            hint ? ui.el('div', { class: 'ifield-msg', text: hint }) : null
          ]),
          get: function () {
            return boxes.filter(function (b) { return b.box.checked; }).map(function (b) { return b.c.id; });
          } };
      }
      case 'yesno':
        return wrap(ui.field({ label: label, hint: hint,
          value: value === true ? 'yes' : value === false ? 'no' : '',
          options: [{ value: '', label: '- none -' }, { value: 'yes', label: 'Yes' },
                    { value: 'no', label: 'No' }] }));
      case 'date': {
        var dateFld = ui.field({ label: label, hint: hint, type: 'date', value: value || '' });
        return { node: dateFld.node, get: function () { return dateFld.value() || null; } };
      }
      default:
        return wrap(ui.field({ label: label, hint: hint, type: 'text', value: value || '' }));
    }
  }

  function listSelect(collection, rows, selectedId) {
    return ui.el('select', {}, [ui.el('option', { value: '', text: '-- none --' })].concat(
      rows.filter(function (r) { return r.active !== false; }).map(function (r) {
        return ui.el('option', { value: r.id, text: r.name ? r.code + ' - ' + r.name : r.code,
                                 selected: r.id === selectedId });
      })));
  }

  /**
   * Add a project or build-up without leaving the dialog. These are admin
   * lists (Settings, M8) that start empty, so blocking here would block every
   * lot. `after` runs once the list is refreshed, e.g. to redraw the preview.
   */
  function addListEntry(collection, sel, label, after) {
    var codeInput = ui.el('input', { type: 'text', placeholder: 'e.g. PRJ' });
    var nameInput = ui.el('input', { type: 'text', placeholder: 'Optional long name' });
    var addErr = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: 'Add ' + label,
      body: ui.el('div', {}, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Code' }), codeInput,
          ui.el('div', { class: 'hint', text: 'Becomes part of every lot name. Letters, numbers and dashes.' })]),
        collection === 'projects'
          ? ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Name' }), nameInput])
          : null,
        addErr
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Add', kind: 'primary',
          validate: function () {
            addErr.hidden = true;
            if (!codeInput.value.trim()) { showErr(addErr, 'Enter a code'); return true; }
            return false;
          },
          value: function () { return { code: codeInput.value.trim(), name: nameInput.value.trim() }; } }
      ]
    }).then(function (result) {
      if (!result) return;
      store.createListEntry(collection, result).then(function (row) {
        var keep = row.id;
        ui.mount(sel, [ui.el('option', { value: '', text: '-- none --' })].concat(
          store.data()[collection].filter(function (r) { return r.active !== false; })
            .map(function (r) {
              return ui.el('option', { value: r.id, text: r.name ? r.code + ' - ' + r.name : r.code });
            })));
        sel.value = keep;
        if (after) after();
        ui.toast({ message: row.code + ' added.', kind: 'success' });
      }).catch(function (e) { ui.toastError('Could not add ' + label + ': ' + e.message, e); });
    });
  }

  /** How many PET2EDGE values this lot has, per stage. */
  function petSummary(lot, data) {
    var counts = { dummy: 0, output: 0 };
    data.pet2edge_values.forEach(function (v) {
      if (v.voided || v.lot_id !== lot.id) return;
      if (counts[v.stage] !== undefined) counts[v.stage]++;
    });
    if (!counts.dummy && !counts.output) {
      return 'No centering values yet. A full stage is 16 values: front and back, four corners, two edges.';
    }
    return 'Dummy Panel: ' + counts.dummy + ' of 16 values   ·   Lot Output: ' +
           counts.output + ' of 16 values.';
  }

  /** Archive or restore a lot. A reason is required either way (spec §12). */
  function toggleArchive(lot) {
    var archiving = !lot.archived;
    ui.promptReason({
      title: (archiving ? 'Archive ' : 'Restore ') + lot.name,
      message: archiving
        ? 'The lot is hidden from the default list. Its usage runs and Edge Offset values stay exactly as they are.'
        : 'The lot goes back into the active list.',
      confirmLabel: archiving ? 'Archive' : 'Restore'
    }).then(function (reason) {
      if (!reason) return;
      store.updateLot({ lot_id: lot.id, version: lot.version,
                        fields: { archived: archiving }, reason: reason })
        .then(function () {
          ui.toast({ kind: 'success', message: archiving ? 'Lot archived.' : 'Lot restored.' });
          window.ABF.app.route();
        })
        .catch(function (e) { ui.toastError('Could not save: ' + e.message, e); });
    });
  }

  /**
   * Every audited change that touched this lot, its usage runs or its
   * PET2EDGE values (spec §12).
   */
  function buildChangesCard(lot, data) {
    var ids = {};
    ids[lot.id] = true;
    data.usage_runs.forEach(function (r) { if (r.lot_id === lot.id) ids[r.id] = true; });
    data.pet2edge_values.forEach(function (v) { if (v.lot_id === lot.id) ids[v.id] = true; });

    var entries = data.audit_log.filter(function (e) { return ids[e.entity_id]; })
      .slice().reverse();

    var card = ui.el('div', { class: 'card' }, ui.el('div', { class: 'card-head' }, [
      ui.icon('refresh', 16), ui.el('h2', { text: 'History of changes' }),
      ui.el('div', { class: 'spacer' }),
      ui.el('span', { class: 'hint', text: entries.length + ' entries' })
    ]));

    if (!entries.length) {
      card.appendChild(ui.emptyState({ icon: 'refresh', title: 'No changes yet',
        text: 'Every edit, usage run and Edge Offset value shows up here with its reason.' }));
      return card;
    }

    card.appendChild(ui.el('table', { class: 'grid' }, [
      ui.el('thead', {}, ui.el('tr', {}, [
        ui.el('th', { text: 'When' }), ui.el('th', { text: 'User' }),
        ui.el('th', { text: 'What' }), ui.el('th', { text: 'Old -> new' }),
        ui.el('th', { text: 'Reason' })
      ])),
      ui.el('tbody', {}, entries.slice(0, 100).map(function (e) {
        var user = store.byId('users', e.user_id);
        return ui.el('tr', {}, [
          ui.el('td', { text: ui.formatTs(e.ts) }),
          ui.el('td', { text: user ? user.name : (e.user_id || 'system') }),
          ui.el('td', { text: e.entity + ' ' + e.action + (e.field ? ' (' + e.field + ')' : '') }),
          ui.el('td', { class: 'hint', text: short(e.old_value) + ' -> ' + short(e.new_value) }),
          ui.el('td', { text: e.reason || '' })
        ]);
      }))
    ]));
    return card;
  }

  function short(v) {
    if (v === null || v === undefined) return '-';
    var s = typeof v === 'string' ? v : JSON.stringify(v);
    return s.length > 36 ? s.slice(0, 35) + '\u2026' : s;
  }

  function fact(label, value) {
    return ui.el('div', { class: 'fact' }, [
      ui.el('div', { class: 'fact-label', text: label }),
      ui.el('div', { class: 'fact-value num', text: value })
    ]);
  }

  /* ================================================================== *
   * USAGE RUN
   * ================================================================== */

  /**
   * Add a usage run. Either the lot is fixed (from the lot page) or the pair
   * is fixed (from the pair page); the other one is picked here.
   */
  function showRunDialog(lot, pair) {
    var data = store.data();
    var settings = store.settingsObject();

    var pairSel = ui.el('select', {}, [ui.el('option', { value: '', text: '-- pick pair --' })].concat(
      data.roll_pairs.filter(function (p) { return !p.archived; }).map(function (p) {
        return ui.el('option', {
          value: p.id,
          text: store.pairLotLabel(p) + '  -  ' + store.gradeLabel(p) + '  (' + p.id + ')',
          selected: pair && p.id === pair.id
        });
      })));
    var lotSel = ui.el('select', {}, [ui.el('option', { value: '', text: '-- pick lot --' })].concat(
      data.substrate_lots.filter(function (l) { return !l.archived; }).map(function (l) {
        return ui.el('option', { value: l.id, text: l.name, selected: lot && l.id === lot.id });
      })));
    if (pair) pairSel.disabled = true;
    if (lot) lotSel.disabled = true;

    var rollsSel = ui.el('select', {}, [
      ui.el('option', { value: 'both', text: 'Both rolls (normal)' }),
      ui.el('option', { value: 'T', text: 'Top only' }),
      ui.el('option', { value: 'B', text: 'Bottom only' })
    ]);
    var source = lot || (pair ? null : null);
    var panels = ui.el('input', { type: 'number', min: '0', step: '1',
                                  value: String((lot && lot.panels_planned) || 0) });
    var setups = ui.el('input', { type: 'number', min: '0', step: '1',
                                  value: String((lot && lot.setups_planned) || 0) });
    var tsInput = ui.el('input', { type: 'datetime-local', value: toLocalIso(new Date()) });
    var noteInput = ui.el('textarea', { rows: 2, placeholder: 'Optional' });
    var usedOut = ui.el('div', { class: 'name-preview num', text: '-' });
    var errEl = ui.el('div', { class: 'error', hidden: true });

    function recompute() {
      var m = domain.lengthUsedForRunM({
        panels: parseFloat(panels.value) || 0, setups: parseFloat(setups.value) || 0,
        m_per_panel: settings.m_per_panel, m_per_setup: settings.m_per_setup
      });
      usedOut.textContent = ui.formatMetres(m) + '  (' +
        ui.formatNumber(settings.m_per_panel, 2) + ' m/panel, ' +
        ui.formatNumber(settings.m_per_setup, 2) + ' m/setup)';
    }
    [panels, setups].forEach(function (n) { n.addEventListener('input', recompute); });

    // Picking a lot from the pair page pre-fills its planned panels and setups.
    lotSel.addEventListener('change', function () {
      var l = store.byId('substrate_lots', lotSel.value);
      if (l) { panels.value = l.panels_planned; setups.value = l.setups_planned; recompute(); }
    });
    recompute();

    ui.dialog({
      // a link between a lot and a pair IS a usage run: the metres it used
      title: pair && !lot ? 'Link lot to ' + store.pairLotLabel(pair) : lot && !pair ? 'Link ABF pair to ' + lot.name : 'Link lot and ABF pair',
      body: ui.el('div', {}, [
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Roll pair' }), pairSel]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Substrate lot' }), lotSel])
        ]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Rolls affected' }), rollsSel]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Run time' }), tsInput])
        ]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Panels' }), panels]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Setups' }), setups])
        ]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'ABF consumed' }), usedOut]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Note' }), noteInput]),
        errEl
      ]),
      actions: [
        { label: 'Cancel', value: null },
        {
          label: 'Add run', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (!pairSel.value) { showErr(errEl, 'Pick a roll pair'); return true; }
            if (!lotSel.value) { showErr(errEl, 'Pick a substrate lot'); return true; }
            if (!tsInput.value) { showErr(errEl, 'Enter the run time'); return true; }
            if (new Date(tsInput.value) > new Date()) { showErr(errEl, 'The run time cannot be in the future'); return true; }
            if ((parseFloat(panels.value) || 0) <= 0 && (parseFloat(setups.value) || 0) <= 0) {
              showErr(errEl, 'Enter panels or setups - a run with no consumption changes nothing'); return true;
            }
            return false;
          },
          value: function () {
            return {
              pair_id: pairSel.value, lot_id: lotSel.value, rolls_affected: rollsSel.value,
              panels: parseFloat(panels.value) || 0, setups: parseFloat(setups.value) || 0,
              run_ts: new Date(tsInput.value).toISOString(), note: noteInput.value.trim()
            };
          }
        }
      ]
    }).then(function (result) {
      if (!result) return;
      store.addUsageRun(result).then(function (run) {
        ui.toast({ message: 'Run added: ' + ui.formatMetres(run.length_used_m) + ' consumed.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Could not add the run: ' + e.message, e); });
    });
  }

  function voidRun(run) {
    ui.promptReason({
      title: 'Void usage run',
      message: 'The ' + ui.formatMetres(run.length_used_m) + ' will be given back to the rolls. ' +
               'The run is hidden, never deleted.',
      confirmLabel: 'Void run'
    }).then(function (reason) {
      if (!reason) return;
      store.voidRecord('usage_runs', run.id, reason).then(function () {
        ui.toast({ message: 'Run voided.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Void failed: ' + e.message, e); });
    });
  }

  /* ================================================================== *
   * CALCULATOR (spec §8) - opened from the pair page
   * ================================================================== */

  /**
   * Measure a roll with the calculator and save the result as a length
   * measurement. Never overwrites silently: measured vs expected is shown,
   * and the paired roll is only updated after asking.
   */
  function showCalculator(roll, pair, expected_m) {
    var settings = store.settingsObject();
    // The pair carries its own film thicknesses (schema 2).
    var t = store.thicknessesForPair(pair);

    var radial = ui.el('input', { type: 'number', min: '0.1', step: '0.1', placeholder: 'mm' });
    var core = ui.el('input', { type: 'number', min: '1', step: '0.1', value: settings.calc_core_id_mm });
    var abf = ui.el('input', { type: 'number', min: '1', step: '0.1', value: t.abf_um });
    var pet = ui.el('input', { type: 'number', min: '1', step: '0.01', value: t.pet_um });
    var noteInput = ui.el('textarea', { rows: 2, placeholder: 'Optional' });
    var applyBoth = ui.el('input', { type: 'checkbox' });
    var resultEl = ui.el('div', { class: 'calc-result num', text: '-' });
    var diffEl = ui.el('div', { class: 'hint', text: '' });
    var errEl = ui.el('div', { class: 'error', hidden: true });

    function recompute() {
      errEl.hidden = true;
      var v = {
        radial_thickness_mm: parseFloat(radial.value),
        core_id_mm: parseFloat(core.value),
        abf_um: parseFloat(abf.value),
        pet_um: parseFloat(pet.value)
      };
      try {
        var m = domain.calcRollLengthM(v);
        resultEl.textContent = ui.formatNumber(m, 2) + ' m';
        if (isFinite(expected_m)) {
          var d = m - expected_m;
          diffEl.textContent = 'Expected now: ' + ui.formatNumber(expected_m, 2) + ' m   ·   difference ' +
                               (d >= 0 ? '+' : '') + ui.formatNumber(d, 2) + ' m';
        }
        return m;
      } catch (e) {
        resultEl.textContent = '-';
        diffEl.textContent = '';
        return null;
      }
    }
    [radial, core, abf, pet].forEach(function (n) { n.addEventListener('input', recompute); });

    var otherRoll = store.rollsOfPair(pair.id).filter(function (r) { return r.id !== roll.id; })[0];

    ui.dialog({
      title: 'Measure roll ' + roll.id,
      body: ui.el('div', {}, [
        ui.el('p', { class: 'status-sub', text:
          store.gradeLabel(pair) + '  -  L = pi (R_out squared - R_core squared) / (ABF + PET). ' +
          'Saved as a measurement, not as an overwrite of the remaining length.' }),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Radial thickness (mm)' }), radial]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Core ID (mm)' }), core])
        ]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'ABF thickness (um)' }), abf]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'PET thickness (um)' }), pet])
        ]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Measured length' }), resultEl, diffEl]),
        otherRoll ? ui.el('div', { class: 'field' }, [
          ui.el('label', {}, [applyBoth, ' Apply the same measurement to ' + otherRoll.id])
        ]) : null,
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Note' }), noteInput]),
        errEl
      ]),
      actions: [
        { label: 'Cancel', value: null },
        {
          label: 'Save measurement', kind: 'primary',
          validate: function () {
            errEl.hidden = true;
            if (recompute() === null) { showErr(errEl, 'Fill in all four numbers with positive values'); return true; }
            return false;
          },
          value: function () {
            return {
              radial_thickness_mm: parseFloat(radial.value),
              core_id_mm: parseFloat(core.value),
              abf_um: parseFloat(abf.value),
              pet_um: parseFloat(pet.value),
              expected_length_m: isFinite(expected_m) ? expected_m : null,
              note: noteInput.value.trim(),
              applyBoth: applyBoth.checked && !!otherRoll
            };
          }
        }
      ]
    }).then(function (result) {
      if (!result) return;
      var first = { roll_id: roll.id, radial_thickness_mm: result.radial_thickness_mm,
                    core_id_mm: result.core_id_mm, abf_um: result.abf_um, pet_um: result.pet_um,
                    expected_length_m: result.expected_length_m, note: result.note };
      store.addMeasurement(first).then(function (m) {
        if (!result.applyBoth) return m;
        var second = {};
        Object.keys(first).forEach(function (k) { second[k] = first[k]; });
        second.roll_id = otherRoll.id;
        second.expected_length_m = null;
        return store.addMeasurement(second).then(function () { return m; });
      }).then(function (m) {
        ui.toast({ message: 'Measured ' + ui.formatNumber(m.measured_length_m, 2) + ' m.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Could not save the measurement: ' + e.message, e); });
    });
  }

  /* ================================================================== *
   * HELPERS
   * ================================================================== */

  /** Non-voided usage runs, optionally filtered by lot or pair. */
  function activeRuns(data, filter) {
    return data.usage_runs.filter(function (r) {
      if (r.voided) return false;
      if (filter.lot_id && r.lot_id !== filter.lot_id) return false;
      if (filter.pair_id && r.pair_id !== filter.pair_id) return false;
      return true;
    }).sort(function (a, b) { return String(b.run_ts).localeCompare(String(a.run_ts)); });
  }

  function rollsLabel(affected) {
    if (!affected || affected === 'both') return 'Both';
    return { T: 'Top only', B: 'Bottom only', S: 'Single' }[affected] || affected;
  }

  function uniq(list) {
    var seen = {};
    return list.filter(function (v) { return seen[v] ? false : (seen[v] = true); });
  }

  function showErr(el, msg) { el.textContent = msg; el.hidden = false; }

  function toLocalIso(d) {
    var local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  return {
    render: render,
    title: 'Substrate Lots',
    icon: 'lots',
    // used by views/pairs.js
    showCreateDialog: showCreateDialog,
    showRunDialog: showRunDialog,
    showCalculator: showCalculator,
    voidRun: voidRun,
    activeRuns: activeRuns,
    rollsLabel: rollsLabel
  };
})();
