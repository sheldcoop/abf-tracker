/**
 * ABF Tracker v2 - views/settings.js
 *
 * Settings and admin (spec §11), behind the admin PIN. The PIN is soft
 * protection only: anyone with folder access can edit the JSON, so it guards
 * against mistakes, not against people.
 *
 * Tabs: Users, Lists, Lifetime profiles, Thresholds, Locations, Audit log,
 * Admin (PIN and purge).
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.settings = (function () {
  'use strict';
  var ui = window.ABF.ui;
  var store = window.ABF.store;
  var domain = window.ABF.domain;

  var TABS = [
    { key: 'users', label: 'Users', icon: 'user' },
    { key: 'lists', label: 'Lists', icon: 'lots' },
    { key: 'profiles', label: 'Lifetime profiles', icon: 'clock' },
    { key: 'thresholds', label: 'Thresholds', icon: 'settings' },
    { key: 'look', label: 'Look', icon: 'contrast' },
    { key: 'locations', label: 'Locations', icon: 'dashboard' },
    { key: 'health', label: 'Health', icon: 'alert' },
    { key: 'import', label: 'Import / export', icon: 'download' },
    { key: 'audit', label: 'Audit log', icon: 'refresh' },
    { key: 'admin', label: 'Admin', icon: 'alert' }
  ];

  var unlocked = false;       // PIN entered for this session
  var state = { tab: 'users', auditFilter: '' };

  function render(main) {
    main.appendChild(ui.pageHead('Settings', 'Users, lists, profiles, thresholds and the audit log'));

    if (!unlocked) return renderLock(main);

    var RENDER = { users: renderUsers, lists: renderLists, profiles: renderProfiles,
      thresholds: renderThresholds, look: renderLook, locations: renderLocations,
      health: renderHealth, 'import': renderImport, audit: renderAudit, admin: renderAdmin };
    var body = ui.el('div', { class: 'tab-body' });
    function show(key) {
      state.tab = key;
      ui.clear(body);
      (RENDER[key] || renderUsers)(body);
      ui.linkLabels(body);
      body.classList.remove('fade-in'); void body.offsetWidth; body.classList.add('fade-in');
    }
    // shared tab bar: sliding underline, arrow keys; only the body is redrawn
    var bar = ui.tabs(TABS.map(function (t) { return { key: t.key, label: t.label, icon: t.icon }; }), show);
    bar.setActive(state.tab);
    main.appendChild(bar.node);
    main.appendChild(body);
    (RENDER[state.tab] || renderUsers)(body);
  }

  /* ================================================================== *
   * PIN gate
   * ================================================================== */

  function renderLock(main) {
    var hasPin = !!store.getSetting('admin_pin_hash');
    var pin = ui.el('input', { type: 'password', inputmode: 'numeric',
                               placeholder: hasPin ? 'Admin PIN' : 'No PIN set yet' });
    var err = ui.el('div', { class: 'error', hidden: true });

    var card = ui.el('div', { class: 'card lock-card' }, [
      ui.el('div', { class: 'card-head' }, [ui.icon('settings', 16), ui.el('h2', { text: 'Admin area' })]),
      ui.el('p', { class: 'status-sub', text: hasPin
        ? 'Enter the admin PIN to change settings.'
        : 'No PIN has been set. You can open Settings now and set one under Admin.' }),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'PIN' }), pin]),
      err,
      ui.el('button', { class: 'btn-primary', type: 'button', text: 'Unlock',
        onclick: function () { attempt(); } }),
      ui.el('div', { class: 'gate-note', text:
        'This is soft protection. Anyone who can open the data folder can edit the JSON directly.' })
    ]);

    pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') attempt(); });

    function attempt() {
      err.hidden = true;
      store.verifyPin(pin.value).then(function (ok) {
        if (!ok) {
          err.textContent = 'Wrong PIN.';
          err.hidden = false;
          pin.select();
          return;
        }
        unlocked = true;
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Could not check the PIN: ' + e.message, e); });
    }

    main.appendChild(card);
  }

  /* ================================================================== *
   * Users
   * ================================================================== */

  function renderUsers(body) {
    var data = store.data();
    var me = store.currentUser();

    body.appendChild(card('Users', 'user', [
      ui.el('button', { class: 'btn-primary', type: 'button',
        onclick: userDialog }, [ui.icon('plus', 15), 'Add user'])
    ], ui.el('table', { class: 'grid' }, [
      head(['Name', 'Role', 'Active', '']),
      ui.el('tbody', {}, data.users.map(function (u) {
        return ui.el('tr', {}, [
          ui.el('td', {}, [
            ui.el('span', { class: 'strong', text: u.name }),
            (me && u.id === me.id) ? ui.el('span', { class: 'chip neutral', text: 'you' }) : null
          ]),
          ui.el('td', { text: u.is_admin ? 'Admin' : 'User' }),
          ui.el('td', {}, ui.el('span', { class: 'chip ' + (u.active ? 'ok' : 'neutral'),
                                          text: u.active ? 'Active' : 'Deactivated' })),
          ui.el('td', {}, ui.el('button', { class: 'btn', type: 'button', text: 'Edit',
            onclick: function () { userDialog(u); } }))
        ]);
      }))
    ])));
  }

  function userDialog(user) {
    var isEdit = user && user.id;
    var name = ui.el('input', { type: 'text', value: isEdit ? user.name : '' });
    var admin = ui.el('input', { type: 'checkbox', checked: isEdit ? !!user.is_admin : false });
    var active = ui.el('input', { type: 'checkbox', checked: isEdit ? user.active !== false : true });
    var err = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: isEdit ? 'Edit ' + user.name : 'Add user',
      body: ui.el('div', {}, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Name' }), name]),
        ui.el('div', { class: 'field' }, [ui.el('label', {}, [admin, ' Administrator'])]),
        isEdit ? ui.el('div', { class: 'field' }, [ui.el('label', {}, [active, ' Active'])]) : null,
        err
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: isEdit ? 'Save' : 'Add', kind: 'primary',
          validate: function () {
            err.hidden = true;
            if (!name.value.trim()) { showErr(err, 'Enter a name'); return true; }
            return false;
          },
          value: function () {
            return { name: name.value.trim(), is_admin: admin.checked, active: active.checked };
          } }
      ]
    }).then(function (result) {
      if (!result) return;
      var p = isEdit
        ? store.updateUser({ user_id: user.id, fields: result })
        : store.createUser(result);
      p.then(function () {
        ui.toast({ message: 'User saved.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Could not save the user: ' + e.message, e); });
    });
  }

  /* ================================================================== *
   * Lists: grades, film widths, projects, build-ups
   * ================================================================== */

  function renderLists(body) {
    var data = store.data();
    var settings = store.settingsObject();

    // ABF grades: a grade is a family; thickness lives on the pair (schema 2).
    body.appendChild(card('ABF grades', 'lots', [
      ui.el('button', { class: 'btn-primary', type: 'button',
        onclick: function () { gradeDialog(); } }, [ui.icon('plus', 15), 'Add grade'])
    ], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text:
        'A grade is the family only, e.g. GL102. The film thickness is chosen per roll pair, ' +
        'so one family covers 27.5, 37.5, 40 um and so on.' }),
      ui.el('table', { class: 'grid' }, [
        head(['Family', 'Default ABF', 'Default PET', 'Lifetime profile', 'Pairs', 'Active', '']),
        ui.el('tbody', {}, data.abf_grades.map(function (g) {
          var used = data.roll_pairs.filter(function (p) { return p.grade_id === g.id; }).length;
          var prof = g.profile_id ? store.byId('lifetime_profiles', g.profile_id) : null;
          return ui.el('tr', {}, [
            ui.el('td', { class: 'strong', text: g.name }),
            ui.el('td', { class: 'num', text: ui.formatNumber(g.abf_thickness_um, 1) + ' um' }),
            ui.el('td', { class: 'num', text: ui.formatNumber(g.pet_thickness_um, 2) + ' um' }),
            ui.el('td', { text: prof ? prof.name : 'default (' + defaultProfileName() + ')' }),
            ui.el('td', { class: 'num', text: String(used) }),
            ui.el('td', {}, ui.el('span', { class: 'chip ' + (g.active !== false ? 'ok' : 'neutral'),
                                            text: g.active !== false ? 'Active' : 'Hidden' })),
            ui.el('td', { class: 'row-actions' }, [ui.el('button', { class: 'btn', type: 'button', text: 'Edit',
              onclick: function () { gradeDialog(g); } }), deleteButton('abf_grades', g, g.name)])
          ]);
        }))
      ])
    ])));

    // Film widths
    var widthInput = ui.el('input', { type: 'number', min: '1', step: '1', placeholder: 'mm' });
    body.appendChild(card('Film widths', 'settings', [], ui.el('div', {}, [
      ui.el('div', { class: 'chip-row' }, (settings.film_widths_mm || []).map(function (w) {
        return ui.el('span', { class: 'chip neutral' }, [
          String(w) + ' mm',
          ui.el('button', { class: 'chip-x', type: 'button', title: 'Remove ' + w + ' mm',
            onclick: function () { setWidths((settings.film_widths_mm || [])
              .filter(function (x) { return x !== w; })); } }, '×')
        ]);
      })),
      ui.el('div', { class: 'input-row', style: { maxWidth: '260px', marginTop: '10px' } }, [
        widthInput,
        ui.el('button', { class: 'btn', type: 'button', text: 'Add', onclick: function () {
          var v = parseFloat(widthInput.value);
          if (!(v > 0)) return ui.toastError('Enter a width in mm.');
          var list = (settings.film_widths_mm || []).slice();
          if (list.indexOf(v) !== -1) return ui.toastError(v + ' mm is already in the list.');
          list.push(v);
          list.sort(function (a, b) { return b - a; });
          setWidths(list);
        } })
      ])
    ])));

    // Projects and build-ups
    [['projects', 'Projects', 'project'], ['buildups', 'Build-ups', 'build-up']].forEach(function (spec) {
      var collection = spec[0], title = spec[1], label = spec[2];
      body.appendChild(card(title, 'lots', [
        ui.el('button', { class: 'btn-primary', type: 'button',
          onclick: function () { listEntryDialog(collection, label); } }, [ui.icon('plus', 15), 'Add'])
      ], data[collection].length
        ? ui.el('table', { class: 'grid' }, [
            head(['Code', collection === 'projects' ? 'Name' : '', 'Lots', 'Active', '']),
            ui.el('tbody', {}, data[collection].map(function (row) {
              var used = data.substrate_lots.filter(function (l) {
                return l[collection === 'projects' ? 'project_id' : 'buildup_id'] === row.id;
              }).length;
              return ui.el('tr', {}, [
                ui.el('td', { class: 'strong', text: row.code }),
                ui.el('td', { text: row.name || '' }),
                ui.el('td', { class: 'num', text: String(used) }),
                ui.el('td', {}, ui.el('span', { class: 'chip ' + (row.active !== false ? 'ok' : 'neutral'),
                                                text: row.active !== false ? 'Active' : 'Hidden' })),
                ui.el('td', { class: 'row-actions' }, [ui.el('button', { class: 'btn', type: 'button', text: 'Edit',
                  onclick: function () { listEntryDialog(collection, label, row); } }), deleteButton(collection, row, row.code)])
              ]);
            }))
          ])
        : ui.emptyState({ icon: 'lots', title: 'No ' + title.toLowerCase() + ' yet',
            text: 'These fill the lot name: PROJECT-BUILDUP-YYMMDD-NN.' })));
    });

    // Lot fields: admin-defined extra fields asked on every lot.
    var fields = store.listLotFields(true);
    body.appendChild(card('Lot fields', 'lots', [
      ui.el('button', { class: 'btn-primary', type: 'button',
        onclick: function () { lotFieldDialog(); } }, [ui.icon('plus', 15), 'Add field'])
    ], fields.length
      ? ui.el('table', { class: 'grid' }, [
          head(['Label', 'Type', 'Required', 'Lots', 'Active', '']),
          ui.el('tbody', {}, fields.map(function (f) {
            var usage = store.lotFieldUsage(f.id);
            return ui.el('tr', {}, [
              ui.el('td', { class: 'strong', text: f.label }),
              ui.el('td', { text: window.ABF.extraFields.TYPE_LABEL[f.type] || f.type }),
              ui.el('td', { text: f.required ? 'Yes' : 'No' }),
              ui.el('td', { class: 'num', text: String(usage.count) }),
              ui.el('td', {}, ui.el('span', { class: 'chip ' + (f.active !== false ? 'ok' : 'neutral'),
                                              text: f.active !== false ? 'Active' : 'Hidden' })),
              ui.el('td', { class: 'row-actions' }, [ui.el('button', { class: 'btn', type: 'button', text: 'Edit',
                onclick: function () { lotFieldDialog(f); } }), lotFieldDeleteButton(f)])
            ]);
          }))
        ])
      : ui.emptyState({ icon: 'lots', title: 'No lot fields yet',
          text: 'Lots then hold only the core fields. Add one and it is asked on every new lot.' })));
  }

  /**
   * Delete for a lot field. Only possible while no lot answers it; otherwise
   * the dialog says which lots do and to hide it instead.
   */
  function lotFieldDeleteButton(f) {
    return ui.el('button', { class: 'btn-ghost danger-text', type: 'button', text: 'Delete',
      'aria-label': 'Delete field ' + f.label,
      onclick: function () {
        var usage = store.lotFieldUsage(f.id);
        if (usage.count) {
          ui.dialog({ title: 'Cannot delete ' + f.label, icon: 'lock',
            body: ui.el('p', { text: '"' + f.label + '" is still answered by ' + usage.text + '. ' +
              'Hiding it keeps the answers readable on those lots. Delete is only for unused fields.' }) });
          return;
        }
        ui.promptReason({ title: 'Delete field ' + f.label,
          message: 'No lot answers "' + f.label + '". Deleting removes it for good; the audit log keeps a record. Why?'
        }).then(function (reason) {
          if (!reason) return;
          store.deleteLotField(f.id, reason).then(function () {
            ui.toast({ kind: 'success', message: f.label + ' deleted.' });
            window.ABF.app.route();
          }).catch(function (e) { ui.toastError('Could not delete: ' + e.message, e); });
        });
      } });
  }

  /** Add or edit a lot field. Choice rows keep their IDs, so a rename keeps history. */
  function lotFieldDialog(f) {
    var XF = window.ABF.extraFields;
    var isEdit = !!(f && f.id);
    var label = ui.el('input', { type: 'text', placeholder: 'e.g. Customer',
                                 value: isEdit ? f.label : '' });
    var typeSel = ui.el('select', {}, XF.TYPES.map(function (t) {
      return ui.el('option', { value: t, text: XF.TYPE_LABEL[t],
                               selected: isEdit && f.type === t });
    }));
    var required = ui.el('input', { type: 'checkbox', checked: !!(isEdit && f.required) });
    var help = ui.el('input', { type: 'text', placeholder: 'Optional hint under the field',
                                value: isEdit ? (f.help || '') : '' });
    var unit = ui.el('input', { type: 'text', placeholder: 'e.g. mm',
                                value: isEdit ? (f.unit || '') : '' });
    var min = ui.el('input', { type: 'number',
                               value: isEdit && f.min !== null && f.min !== undefined ? f.min : '' });
    var max = ui.el('input', { type: 'number',
                               value: isEdit && f.max !== null && f.max !== undefined ? f.max : '' });
    var active = ui.el('input', { type: 'checkbox', checked: !isEdit || f.active !== false });
    var err = ui.el('div', { class: 'error', hidden: true });

    // Choice rows, one input each so renames keep their IDs.
    var choiceBox = ui.el('div', {});
    function choiceRow(id, text) {
      var input = ui.el('input', { type: 'text', placeholder: 'Choice label', value: text || '' });
      var row = ui.el('div', { class: 'choice-row' }, [input,
        ui.el('button', { class: 'btn', type: 'button', title: 'Remove this choice',
          onclick: function () { row.remove(); } }, '×')]);
      row._choiceId = id || null;
      row._input = input;
      return row;
    }
    function refreshChoices() {
      var isChoice = typeSel.value === 'choice' || typeSel.value === 'multichoice';
      choiceWrap.hidden = !isChoice;
      numWrap.hidden = typeSel.value !== 'number';
    }
    var choiceWrap = ui.el('div', { class: 'field' }, [
      ui.el('label', { text: 'Choices' }), choiceBox,
      ui.el('button', { class: 'btn', type: 'button',
        onclick: function () {
          choiceBox.appendChild(choiceRow(null, ''));
          choiceBox.lastChild.querySelector('input').focus();
        } }, [ui.icon('plus', 14), 'Add choice']),
      ui.el('div', { class: 'hint', text:
        'One label per row. Renaming a row keeps the answers; removing one keeps old answers readable. ' +
        'Typing a removed label again restores it with its history.' })
    ]);
    var numWrap = ui.el('div', { class: 'form-row' }, [
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Unit (optional)' }), unit]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Min (optional)' }), min]),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Max (optional)' }), max])
    ]);
    (isEdit && f.choices ? f.choices.filter(function (c) { return c.active !== false; })
                         : []).forEach(function (c) {
      choiceBox.appendChild(choiceRow(c.id, c.label));
    });
    if (!isEdit || !choiceBox.children.length) choiceBox.appendChild(choiceRow(null, ''));
    typeSel.addEventListener('change', refreshChoices);
    refreshChoices();

    ui.dialog({
      title: (isEdit ? 'Edit field ' : 'Add lot field'),
      body: ui.el('div', {}, [
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Label' }), label]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Type' }), typeSel])
        ]),
        ui.el('div', { class: 'field' }, [ui.el('label', {}, [required, ' Required on every lot'])]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Help (optional)' }), help]),
        numWrap,
        choiceWrap,
        isEdit ? ui.el('div', { class: 'field' }, [ui.el('label', {}, [active, ' Active']),
          ui.el('div', { class: 'hint', text:
            'Hiding it keeps every answer already given; it just leaves the lot dialogs.' })]) : null,
        err
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: isEdit ? 'Save' : 'Add', kind: 'primary',
          validate: function () {
            err.hidden = true;
            var def = collectFieldDef();
            var problem = XF.checkFieldDef(def);
            if (!label.value.trim()) { showErr(err, 'Enter a label'); return true; }
            if (problem) { showErr(err, problem); return true; }
            return false;
          },
          value: collectFieldDef }
      ]
    }).then(function (result) {
      if (!result) return;
      store.saveLotField({ id: isEdit ? f.id : undefined, version: isEdit ? f.version : undefined,
                           fields: result, reason: 'Edited in Settings' })
        .then(function () {
          ui.toast({ message: isEdit ? 'Field saved.' : 'Field added to every lot dialog.', kind: 'success' });
          window.ABF.app.route();
        })
        .catch(function (e) {
          if (/Nothing was changed/.test(e.message)) return;
          ui.toastError('Could not save: ' + e.message, e);
        });
    });

    function collectFieldDef() {
      var rows = Array.prototype.slice.call(choiceBox.children).map(function (row) {
        return { id: row._choiceId, label: row._input.value.trim() };
      }).filter(function (c) { return c.label !== ''; });
      return { label: label.value.trim(), type: typeSel.value, required: required.checked,
               help: help.value.trim(), unit: unit.value.trim(),
               min: min.value === '' ? null : Number(min.value),
               max: max.value === '' ? null : Number(max.value),
               choiceLabels: rows, active: active.checked };
    }
  }

  /**
   * Delete for an admin list entry. Only possible while nothing uses it;
   * otherwise the dialog says what uses it and to hide it instead.
   */
  function deleteButton(collection, row, name) {
    return ui.el('button', { class: 'btn-ghost danger-text', type: 'button', text: 'Delete',
      'aria-label': 'Delete ' + name,
      onclick: function () {
        var usage = store.entryUsage(collection, row.id);
        if (usage.count) {
          ui.dialog({ title: 'Cannot delete ' + name, icon: 'lock',
            body: ui.el('p', { text: name + ' is still used by ' + usage.text + '. Deleting it would leave them ' +
              'without a name. Hide it instead: Edit, then untick Active. Hidden entries stay in the history ' +
              'but are no longer offered in lists.' }) });
          return;
        }
        ui.promptReason({ title: 'Delete ' + name,
          message: name + ' is not used anywhere. Deleting removes it for good; the audit log keeps a record. Why?'
        }).then(function (reason) {
          if (!reason) return;
          store.deleteListEntry(collection, row.id, reason).then(function () {
            ui.toast({ kind: 'success', message: name + ' deleted.' });
            window.ABF.app.route();
          }).catch(function (e) { ui.toastError('Could not delete: ' + e.message, e); });
        });
      } });
  }

  function setWidths(list) {
    store.updateSettings({ film_widths_mm: list }, 'Film width list changed')
      .then(function () { window.ABF.app.route(); })
      .catch(function (e) { ui.toastError('Could not save: ' + e.message, e); });
  }

  function listEntryDialog(collection, label, row) {
    var isEdit = !!(row && row.id);
    var code = ui.el('input', { type: 'text', placeholder: 'e.g. PRJ',
                                value: isEdit ? row.code : '' });
    var name = ui.el('input', { type: 'text', placeholder: 'Optional long name',
                                value: isEdit ? (row.name || '') : '' });
    var active = ui.el('input', { type: 'checkbox', checked: isEdit ? row.active !== false : true });
    var err = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: (isEdit ? 'Edit ' : 'Add ') + label,
      body: ui.el('div', {}, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Code' }), code,
          ui.el('div', { class: 'hint', text: 'Used in lot names. Letters, numbers and dashes.' })]),
        collection === 'projects'
          ? ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Name' }), name]) : null,
        isEdit ? ui.el('div', { class: 'field' }, [ui.el('label', {}, [active, ' Active']),
          ui.el('div', { class: 'hint', text:
            'Hiding it keeps every lot that already uses it; it just leaves the pickers.' })]) : null,
        err
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: isEdit ? 'Save' : 'Add', kind: 'primary',
          validate: function () {
            err.hidden = true;
            if (!code.value.trim()) { showErr(err, 'Enter a code'); return true; }
            return false;
          },
          value: function () {
            return { code: code.value.trim(), name: name.value.trim(), active: active.checked };
          } }
      ]
    }).then(function (result) {
      if (!result) return;
      var p = isEdit
        ? store.updateListEntry(collection, { id: row.id, fields: result,
                                              reason: 'Edited in Settings' })
        : store.createListEntry(collection, result);
      p.then(function () {
        ui.toast({ message: label + (isEdit ? ' saved.' : ' added.'), kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) {
        if (/Nothing was changed/.test(e.message)) return;
        ui.toastError('Could not save: ' + e.message, e);
      });
    });
  }

  function gradeDialog(grade) {
    var isEdit = grade && grade.id;
    var settings = store.settingsObject();
    var name = ui.el('input', { type: 'text', value: isEdit ? grade.name : '',
                                placeholder: 'e.g. GL102' });
    var abf = ui.el('input', { type: 'number', min: '0.1', step: '0.1',
      value: isEdit ? grade.abf_thickness_um : settings.calc_abf_um });
    var pet = ui.el('input', { type: 'number', min: '0.1', step: '0.01',
      value: isEdit ? grade.pet_thickness_um : settings.calc_pet_um });
    var active = ui.el('input', { type: 'checkbox', checked: isEdit ? grade.active !== false : true });

    // Only official profiles may drive status (spec §4).
    var official = store.data().lifetime_profiles.filter(function (p) { return p.is_official; });
    var profSel = ui.el('select', {}, [
      ui.el('option', { value: '', text: 'Use the default (' + defaultProfileName() + ')' })
    ].concat(official.map(function (p) {
      return ui.el('option', { value: p.id, text: p.name, selected: isEdit && grade.profile_id === p.id });
    })));
    var err = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: isEdit ? 'Edit grade ' + grade.name : 'Add ABF grade',
      body: ui.el('div', {}, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Family' }), name,
          ui.el('div', { class: 'hint', text: 'Family only - no thickness. That is set per roll pair.' })]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Default ABF (um)' }), abf]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Default PET (um)' }), pet])
        ]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Lifetime profile' }), profSel]),
        isEdit ? ui.el('div', { class: 'field' }, [ui.el('label', {}, [active, ' Active'])]) : null,
        err
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Save', kind: 'primary',
          validate: function () {
            err.hidden = true;
            if (!name.value.trim()) { showErr(err, 'Enter the grade family'); return true; }
            if (!(parseFloat(abf.value) > 0) || !(parseFloat(pet.value) > 0)) {
              showErr(err, 'Thicknesses must be positive'); return true;
            }
            return false;
          },
          value: function () {
            return {
              grade_id: isEdit ? grade.id : null,
              name: name.value.trim(),
              abf_thickness_um: parseFloat(abf.value),
              pet_thickness_um: parseFloat(pet.value),
              profile_id: profSel.value || null,
              active: active.checked
            };
          } }
      ]
    }).then(function (result) {
      if (!result) return;
      store.saveGrade(result).then(function () {
        ui.toast({ message: 'Grade saved.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Could not save the grade: ' + e.message, e); });
    });
  }

  /* ================================================================== *
   * Lifetime profiles
   * ================================================================== */

  function renderProfiles(body) {
    var data = store.data();
    var defaultId = store.getSetting('default_profile_id');

    body.appendChild(card('Lifetime profiles', 'clock', [
      ui.el('button', { class: 'btn-primary', type: 'button',
        onclick: function () { profileDialog(); } }, [ui.icon('plus', 15), 'New profile'])
    ], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text:
        'Only a profile marked official can drive status. Profiles are versioned: ' +
        'a change creates a new profile, so past status never silently rewrites itself.' }),
      ui.el('table', { class: 'grid' }, [
        head(['Profile', 'Room', 'Fridge', 'Freezer', 'Thaw', 'Official', 'Source', '']),
        ui.el('tbody', {}, data.lifetime_profiles.map(function (p) {
          return ui.el('tr', { class: p.superseded_by ? 'period-voided' : '' }, [
            ui.el('td', {}, [
              ui.el('div', { class: 'strong', text: p.name }),
              p.id === defaultId ? ui.el('span', { class: 'chip ok', text: 'default' }) : null,
              p.superseded_by ? ui.el('span', { class: 'chip neutral', text: 'superseded' }) : null
            ]),
            ui.el('td', { class: 'num', text: ui.formatNumber(p.room_max_h, 1) + ' h' }),
            ui.el('td', { class: 'num', text: ui.formatNumber(p.fridge_max_h, 1) + ' h' }),
            ui.el('td', { class: 'num', text: ui.formatNumber(p.freezer_max_h, 0) + ' h' }),
            ui.el('td', { class: 'num', text: ui.formatNumber(p.thaw_penalty_room_h, 0) + ' h' }),
            ui.el('td', {}, ui.el('span', { class: 'chip ' + (p.is_official ? 'ok' : 'neutral'),
              text: p.is_official ? 'Official' : 'Estimate' })),
            ui.el('td', { class: 'hint', text: p.source || '-' }),
            ui.el('td', {}, ui.el('div', { class: 'head-actions' }, [
              ui.el('button', { class: 'btn', type: 'button',
                text: p.is_official ? 'Withdraw' : 'Make official',
                onclick: function () { toggleOfficial(p); } }),
              (p.is_official && p.id !== defaultId)
                ? ui.el('button', { class: 'btn', type: 'button', text: 'Set default',
                    onclick: function () { setDefaultProfile(p); } })
                : null
            ]))
          ]);
        }))
      ])
    ])));
  }

  function toggleOfficial(profile) {
    ui.promptReason({
      title: (profile.is_official ? 'Withdraw ' : 'Make official: ') + profile.name,
      message: profile.is_official
        ? 'Withdrawing means this profile can no longer drive status.'
        : 'An official profile drives the status shown everywhere. Say why this is now approved.'
    }).then(function (reason) {
      if (!reason) return;
      store.setProfileOfficial(profile.id, !profile.is_official, reason).then(function () {
        ui.toast({ message: 'Profile updated.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError(e.message, e); });
    });
  }

  function setDefaultProfile(profile) {
    ui.promptReason({
      title: 'Make ' + profile.name + ' the default',
      message: 'Every grade without its own profile will use this one. ' +
               'The status of those rolls changes immediately.'
    }).then(function (reason) {
      if (!reason) return;
      store.updateSettings({ default_profile_id: profile.id }, reason).then(function () {
        ui.toast({ message: profile.name + ' is now the default.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError(e.message, e); });
    });
  }

  function profileDialog(basedOn) {
    var src = basedOn || { room_max_h: 168, fridge_max_h: 2362.8, freezer_max_h: 21900,
                           thaw_penalty_room_h: 4 };
    var name = ui.el('input', { type: 'text', placeholder: 'e.g. Supplier 2027' });
    var room = ui.el('input', { type: 'number', min: '0.1', step: '0.1', value: src.room_max_h });
    var fridge = ui.el('input', { type: 'number', min: '0.1', step: '0.1', value: src.fridge_max_h });
    var freezer = ui.el('input', { type: 'number', min: '0.1', step: '1', value: src.freezer_max_h });
    var thaw = ui.el('input', { type: 'number', min: '0', step: '0.5', value: src.thaw_penalty_room_h });
    var source = ui.el('textarea', { rows: 2, placeholder: 'Datasheet, report or model this comes from' });
    var official = ui.el('input', { type: 'checkbox' });
    var err = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: 'New lifetime profile',
      body: ui.el('div', {}, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Name' }), name]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Room max (h)' }), room]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Fridge max (h)' }), fridge])
        ]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Freezer max (h)' }), freezer]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Thaw penalty (room h)' }), thaw])
        ]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Source (required)' }), source]),
        ui.el('div', { class: 'field' }, [ui.el('label', {}, [official, ' Mark as official straight away'])]),
        err
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Create', kind: 'primary',
          validate: function () {
            err.hidden = true;
            if (!name.value.trim()) { showErr(err, 'Enter a name'); return true; }
            if (!source.value.trim()) { showErr(err, 'The source text is required'); return true; }
            if (![room, fridge, freezer].every(function (i) { return parseFloat(i.value) > 0; })) {
              showErr(err, 'All three maxima must be positive'); return true;
            }
            return false;
          },
          value: function () {
            return {
              name: name.value.trim(),
              room_max_h: parseFloat(room.value), fridge_max_h: parseFloat(fridge.value),
              freezer_max_h: parseFloat(freezer.value),
              thaw_penalty_room_h: parseFloat(thaw.value) || 0,
              source: source.value.trim(), is_official: official.checked
            };
          } }
      ]
    }).then(function (result) {
      if (!result) return;
      store.saveProfile(result).then(function () {
        ui.toast({ message: 'Profile created.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Could not create the profile: ' + e.message, e); });
    });
  }

  function defaultProfileName() {
    var p = store.byId('lifetime_profiles', store.getSetting('default_profile_id'));
    return p ? p.name : 'none';
  }

  /* ================================================================== *
   * Thresholds and defaults
   * ================================================================== */

  var NUMBER_SETTINGS = [
    ['status_warning_pct', 'Warning at or below (%)', 0.5],
    ['status_critical_pct', 'Critical at or below (%)', 0.5],
    ['low_length_warning_m', 'Low length warning (m)', 0.5],
    ['min_usable_length_m', 'Blocked below (m)', 0.5],
    ['max_room_h_per_thaw', 'Max room hours per thaw (h)', 1],
    ['m_per_panel', 'Metres per panel', 0.1],
    ['m_per_setup', 'Metres per setup', 0.1],
    ['pet_target_tb_mm', 'Edge Offset target T/B (mm)', 0.1],
    ['pet_target_lr_mm', 'Edge Offset target L/R (mm)', 0.1],
    ['pet_default_tol_mm', 'Edge Offset default tolerance (mm)', 0.1],
    ['pet_panel_width_mm', 'Panel width (mm)', 1],
    ['pet_panel_height_mm', 'Panel height (mm)', 1],
    ['calc_core_id_mm', 'Calculator core ID (mm)', 0.1],
    ['calc_abf_um', 'Calculator default ABF (um)', 0.1],
    ['calc_pet_um', 'Calculator default PET (um)', 0.01]
  ];

  var FLAG_SETTINGS = [
    ['pet_back_mirrored', 'Back side: swap Left and Right before computing'],
    ['pet_derive_lr_from_width', 'Derive the L/R target from the film width'],
    ['slots_enabled', 'Use storage locations and slots'],
    ['browser_notifications', 'Show a browser notification when a pair turns critical or blocked']
  ];

  function renderThresholds(body) {
    var settings = store.settingsObject();
    var inputs = {};
    var err = ui.el('div', { class: 'error', hidden: true });

    var numberFields = NUMBER_SETTINGS.map(function (spec) {
      var input = ui.el('input', { type: 'number', step: String(spec[2]), value: settings[spec[0]] });
      inputs[spec[0]] = function () { return parseFloat(input.value); };
      return ui.el('div', { class: 'field' }, [ui.el('label', { text: spec[1] }), input]);
    });

    var flagFields = FLAG_SETTINGS.map(function (spec) {
      var box = ui.el('input', { type: 'checkbox', checked: !!settings[spec[0]] });
      inputs[spec[0]] = function () { return box.checked; };
      return ui.el('div', { class: 'field' }, [ui.el('label', {}, [box, ' ' + spec[1]])]);
    });

    body.appendChild(card('Thresholds and defaults', 'settings', [], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text:
        'Changing a threshold changes the status shown everywhere at once. ' +
        'Length factors apply to new usage runs; past runs keep the factors stored on them.' }),
      ui.el('div', { class: 'settings-grid' }, numberFields),
      ui.el('div', { class: 'settings-flags' }, flagFields.concat([
        ui.el('div', { class: 'field' }, ui.el('button', {
          class: 'btn', type: 'button',
          text: (typeof Notification === 'undefined') ? 'This browser has no notifications'
              : Notification.permission === 'granted' ? 'Notifications are allowed'
              : 'Allow browser notifications',
          disabled: typeof Notification === 'undefined' || Notification.permission === 'granted',
          onclick: function () {
            Notification.requestPermission().then(function (p) {
              ui.toast({ kind: p === 'granted' ? 'success' : 'warning',
                         message: p === 'granted' ? 'Notifications allowed.' : 'Notifications were not allowed.' });
              window.ABF.app.route();
            });
          }
        }))
      ])),
      err,
      ui.el('button', { class: 'btn-primary', type: 'button', text: 'Save settings',
        onclick: function () {
          err.hidden = true;
          var changes = {};
          var bad = null;
          Object.keys(inputs).forEach(function (key) {
            var v = inputs[key]();
            if (typeof v === 'number' && !isFinite(v)) bad = key;
            changes[key] = v;
          });
          if (bad) { showErr(err, 'Enter a number for "' + bad + '"'); return; }
          if (changes.status_critical_pct > changes.status_warning_pct) {
            showErr(err, 'Critical % must be at or below Warning %'); return;
          }
          ui.promptReason({ title: 'Save settings',
            message: 'Settings changes are audited. Why is this change being made?'
          }).then(function (reason) {
            if (!reason) return;
            store.updateSettings(changes, reason).then(function () {
              ui.toast({ message: 'Settings saved.', kind: 'success' });
              window.ABF.app.route();
            }).catch(function (e) { ui.toastError('Could not save: ' + e.message, e); });
          });
        } })
    ])));
  }

  /* ================================================================== *
   * Look: the office theme
   * ================================================================== */

  /**
   * Settings > Look: the theme everyone starts with. Every theme of
   * js/themes.js is shown as a live sample card; a click sets it as the
   * office default (audited, no reason prompt - like the film widths).
   * Each person can still pick their own in the user menu; that is kept
   * on their PC. Status colours mean the same in every theme.
   */
  function renderLook(body) {
    var TH = window.ABF.themes;
    var office = store.getSetting('office_theme');
    var officeKey = TH.byKey(office) ? office : TH.DEFAULT;
    var mine = null;
    try { mine = localStorage.getItem('abf.theme.' + store.status().currentUserId); } catch (e) {}
    if (!TH.byKey(mine)) mine = null;

    body.appendChild(card('Look - the office theme', 'contrast', [], [
      ui.el('p', { class: 'status-sub', text:
        'Everyone starts with ' + TH.byKey(officeKey).name + '. Click another card to change it for the whole office. ' +
        'A personal pick in the user menu (Theme) always wins and is kept on that PC.' }),
      ui.el('div', { class: 'theme-grid' }, TH.list.map(function (t) {
        var isOffice = officeKey === t.key;
        return ui.el('button', { class: 'theme-card' + (isOffice ? ' is-office' : ''), type: 'button',
          'aria-pressed': isOffice ? 'true' : 'false',
          title: isOffice ? t.name + ' is the office default' : 'Set ' + t.name + ' as the office default',
          onclick: function () { pickOfficeTheme(t.key); } }, [
          ui.el('span', { class: 'theme-swatches', 'aria-hidden': 'true' }, t.swatches.map(function (c) {
            return ui.el('span', { class: 'theme-swatch', style: { background: c } });
          })),
          ui.el('span', { class: 'theme-name' }, [
            ui.el('b', { text: t.name }),
            isOffice ? ui.el('span', { class: 'chip ok', text: 'Office' }) : null,
            mine === t.key ? ui.el('span', { class: 'chip neutral', text: 'Yours' }) : null
          ]),
          ui.el('span', { class: 'theme-mood', text: t.mood })
        ]);
      })),
      ui.el('p', { class: 'status-sub', text:
        'All themes live in one registry, js/themes.js (names, moods, swatches); ' +
        'their tokens live in css/app.css. A new theme is one entry plus one token block ' +
        '(tests/contrast.js checks it reads well).' })
    ]));

    function pickOfficeTheme(key) {
      if (key === officeKey) return;
      store.updateSettings({ office_theme: key === TH.DEFAULT ? null : key },
          'Office theme set in Settings > Look')
        .then(function () {
          ui.toast({ kind: 'success', message:
            'Everyone now starts with ' + TH.byKey(key).name + ' (unless they picked their own).' });
          window.ABF.app.refreshTheme();
          window.ABF.app.route();
        })
        .catch(function (e) { ui.toastError('Could not save: ' + e.message, e); });
    }
  }

  /* ================================================================== *
   * Locations
   * ================================================================== */

  function renderLocations(body) {
    var data = store.data();
    body.appendChild(card('Storage locations', 'dashboard', [
      ui.el('button', { class: 'btn-primary', type: 'button',
        onclick: function () { locationDialog(); } }, [ui.icon('plus', 15), 'Add location'])
    ], data.locations.length
      ? ui.el('table', { class: 'grid' }, [
          head(['Name', 'Condition', 'Grid', 'Slots', 'Used', 'Active', '']),
          ui.el('tbody', {}, data.locations.map(function (loc) {
            var used = data.roll_pairs.filter(function (p) {
              return !p.archived && p.location_id === loc.id && p.slot_no;
            }).length;
            return ui.el('tr', {}, [
              ui.el('td', { class: 'strong', text: loc.name }),
              ui.el('td', { text: ui.CONDITION_LABEL[loc.condition] || loc.condition }),
              ui.el('td', { class: 'num', text: loc.rows + ' x ' + loc.cols }),
              ui.el('td', { class: 'num', text: String(loc.rows * loc.cols) }),
              ui.el('td', { class: 'num', text: String(used) }),
              ui.el('td', {}, ui.el('span', { class: 'chip ' + (loc.active !== false ? 'ok' : 'neutral'),
                text: loc.active !== false ? 'Active' : 'Hidden' })),
              ui.el('td', { class: 'row-actions' }, [ui.el('button', { class: 'btn', type: 'button', text: 'Edit',
                onclick: function () { locationDialog(loc); } }), deleteButton('locations', loc, loc.name)])
            ]);
          }))
        ])
      : ui.emptyState({ icon: 'dashboard', title: 'No storage location yet',
          text: 'A location is a fridge or freezer with a grid of slots.' })));
  }

  function locationDialog(loc) {
    var isEdit = loc && loc.id;
    var name = ui.el('input', { type: 'text', value: isEdit ? loc.name : '' });
    var cond = ui.el('select', {}, domain.CONDITIONS.map(function (c) {
      return ui.el('option', { value: c, text: ui.CONDITION_LABEL[c],
                               selected: isEdit && loc.condition === c });
    }));
    var rows = ui.el('input', { type: 'number', min: '1', step: '1', value: isEdit ? loc.rows : 4 });
    var cols = ui.el('input', { type: 'number', min: '1', step: '1', value: isEdit ? loc.cols : 4 });
    var active = ui.el('input', { type: 'checkbox', checked: isEdit ? loc.active !== false : true });
    var err = ui.el('div', { class: 'error', hidden: true });

    ui.dialog({
      title: isEdit ? 'Edit ' + loc.name : 'Add storage location',
      body: ui.el('div', {}, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Name' }), name]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Condition' }), cond]),
        ui.el('div', { class: 'form-row' }, [
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Rows' }), rows]),
          ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Columns' }), cols])
        ]),
        isEdit ? ui.el('div', { class: 'field' }, [ui.el('label', {}, [active, ' Active'])]) : null,
        err
      ]),
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Save', kind: 'primary',
          validate: function () {
            err.hidden = true;
            if (!name.value.trim()) { showErr(err, 'Enter a name'); return true; }
            if (!(parseInt(rows.value, 10) > 0) || !(parseInt(cols.value, 10) > 0)) {
              showErr(err, 'Rows and columns must be at least 1'); return true;
            }
            return false;
          },
          value: function () {
            return { location_id: isEdit ? loc.id : null, name: name.value.trim(),
                     condition: cond.value, rows: parseInt(rows.value, 10),
                     cols: parseInt(cols.value, 10), active: active.checked };
          } }
      ]
    }).then(function (result) {
      if (!result) return;
      store.saveLocation(result).then(function () {
        ui.toast({ message: 'Location saved.', kind: 'success' });
        window.ABF.app.route();
      }).catch(function (e) { ui.toastError('Could not save the location: ' + e.message, e); });
    });
  }

  /* ================================================================== *
   * Health view (spec §8; the old tool's data health check)
   * ================================================================== */

  /**
   * Everything that looks wrong in the file, read-only. Legacy data is
   * imported as it is (spec §19.9), so this is where those problems surface
   * afterwards instead of disappearing with the import report.
   */
  function renderHealth(body) {
    var issues = collectIssues();

    var bySeverity = { error: [], warning: [], info: [] };
    issues.forEach(function (i) { bySeverity[i.severity].push(i); });

    body.appendChild(card('Data health', 'alert', [], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text: issues.length
        ? 'Found ' + bySeverity.error.length + ' problem(s), ' + bySeverity.warning.length +
          ' warning(s) and ' + bySeverity.info.length + ' note(s). Nothing is changed here - ' +
          'open the record and correct it with a reason.'
        : 'No problems found.' }),
      issues.length
        ? ui.el('table', { class: 'grid' }, [
            head(['', 'What', 'Where', '']),
            ui.el('tbody', {}, issues.map(function (i) {
              return ui.el('tr', {}, [
                ui.el('td', {}, ui.el('span', {
                  class: 'chip ' + (i.severity === 'error' ? 'expired'
                                  : i.severity === 'warning' ? 'warning' : 'neutral'),
                  text: i.severity === 'error' ? 'Problem'
                      : i.severity === 'warning' ? 'Warning' : 'Note' })),
                ui.el('td', { text: i.text }),
                ui.el('td', { class: 'hint', text: i.where }),
                ui.el('td', {}, i.href
                  ? ui.el('a', { class: 'btn', href: i.href, text: 'Open' })
                  : null)
              ]);
            }))
          ])
        : ui.emptyState({ icon: 'check', title: 'Everything checks out',
            text: 'No broken references, no gaps or overlaps, no negative lengths.' })
    ])));
  }

  /** Every check, in one place. Pure reads - this never writes. */
  function collectIssues() {
    var data = store.data();
    var settings = store.settingsObject();
    var now = Date.now();
    var issues = [];

    function add(severity, text, where, href) {
      issues.push({ severity: severity, text: text, where: where, href: href || null });
    }

    var pairIds = {}, rollIds = {}, lotIds = {};
    data.roll_pairs.forEach(function (p) { pairIds[p.id] = p; });
    data.rolls.forEach(function (r) { rollIds[r.id] = r; });
    data.substrate_lots.forEach(function (l) { lotIds[l.id] = l; });

    // Broken references
    data.rolls.forEach(function (roll) {
      if (!pairIds[roll.pair_id]) {
        add('error', 'Roll belongs to a pair that no longer exists', roll.id);
      }
    });
    data.condition_periods.forEach(function (p) {
      if (!rollIds[p.roll_id]) add('error', 'Condition period points at a missing roll', p.roll_id);
    });
    data.length_measurements.forEach(function (m) {
      if (!rollIds[m.roll_id]) add('error', 'Measurement points at a missing roll', m.roll_id);
    });
    data.usage_runs.forEach(function (r) {
      if (!pairIds[r.pair_id]) add('error', 'Usage run points at a missing pair', r.pair_id);
      if (!lotIds[r.lot_id]) add('error', 'Usage run points at a missing lot', r.lot_id);
    });
    data.pet2edge_values.forEach(function (v) {
      if (!lotIds[v.lot_id]) add('error', 'Edge Offset value points at a missing lot', v.lot_id);
    });

    // Per pair: open period, gaps, overlaps, slot, length
    data.roll_pairs.forEach(function (pair) {
      var href = '#/pairs/' + encodeURIComponent(pair.id);
      var rolls = store.rollsOfPair(pair.id);
      if (!rolls.length) {
        add('warning', 'Pair has no rolls', pair.id, href);
        return;
      }
      if (!store.byId('abf_grades', pair.grade_id)) {
        add('error', 'Pair uses an ABF grade that no longer exists', pair.id, href);
      }

      rolls.forEach(function (roll) {
        var periods = store.periodsOfRoll(roll.id).filter(function (p) { return !p.voided; });
        var open = periods.filter(function (p) { return p.end_ts === null; });

        if (!pair.archived && open.length === 0) {
          add('error', 'Roll has no open period, so its floor life has stopped',
              roll.id + ' (' + roll.supplier_lot_no + ')', href);
        }
        if (open.length > 1) {
          add('error', 'Roll has ' + open.length + ' open periods at once', roll.id, href);
        }
        if (pair.archived && open.length) {
          add('warning', 'Archived roll still has an open period', roll.id, href);
        }

        var closed = periods.filter(function (p) { return p.end_ts; })
          .sort(function (a, b) { return a.start_ts < b.start_ts ? -1 : 1; });
        for (var i = 0; i + 1 < closed.length; i++) {
          if (closed[i + 1].start_ts > closed[i].end_ts) {
            add('warning', 'Gap in the history: ' + ui.formatTs(closed[i].end_ts) + ' to ' +
                ui.formatTs(closed[i + 1].start_ts), roll.id, href);
          } else if (closed[i + 1].start_ts < closed[i].end_ts) {
            add('warning', 'Overlapping periods around ' + ui.formatTs(closed[i].end_ts),
                roll.id, href);
          }
        }
        periods.forEach(function (p) {
          if (p.end_ts && p.end_ts < p.start_ts) {
            add('error', 'Period ends before it starts', roll.id, href);
          }
          if (new Date(p.start_ts) > now) {
            add('warning', 'Period starts in the future', roll.id, href);
          }
        });

        // Length (spec §8: negative is clamped to 0 and flagged here)
        var len = domain.remainingLengthM({
          initial_length_m: roll.initial_length_m,
          measurements: data.length_measurements.filter(function (m) { return m.roll_id === roll.id; }),
          runs: data.usage_runs.filter(function (r) { return r.pair_id === pair.id; }),
          position: roll.position, settings: settings
        });
        if (len.is_negative) {
          add('error', 'Negative remaining length (' + ui.formatNumber(len.raw_m, 2) +
              ' m), shown as 0 m', roll.id + ' (' + roll.supplier_lot_no + ')', href);
        } else if (!pair.archived && len.is_low) {
          add('info', 'Low length: ' + ui.formatMetres(len.remaining_m) + ' left', roll.id, href);
        }
      });

      // Slots
      if (pair.slot_no) {
        var loc = store.byId('locations', pair.location_id);
        if (!loc) {
          add('error', 'Pair sits in a slot of a location that no longer exists', pair.id, href);
        } else {
          if (pair.slot_no > loc.rows * loc.cols) {
            add('error', 'Slot ' + pair.slot_no + ' is outside ' + loc.name, pair.id, href);
          }
          var clash = data.roll_pairs.filter(function (p) {
            return p.id !== pair.id && !p.archived &&
                   p.location_id === pair.location_id && p.slot_no === pair.slot_no;
          });
          if (clash.length) {
            add('error', 'Slot ' + pair.slot_no + ' in ' + loc.name + ' is shared with ' +
                clash[0].id, pair.id, href);
          }
          if (pair.archived) add('warning', 'Archived pair still holds a slot', pair.id, href);
        }
      }
    });

    // Lots
    data.substrate_lots.forEach(function (lot) {
      var href = '#/lots/' + encodeURIComponent(lot.id);
      var runs = data.usage_runs.filter(function (r) { return !r.voided && r.lot_id === lot.id; });
      if (!runs.length && !lot.archived) {
        add('info', 'Lot has no usage run yet', lot.name, href);
      }
      if (lot.legacy_name && !lot.project_id) {
        add('info', 'Imported lot has no project or build-up set', lot.name, href);
      }
      var values = data.pet2edge_values.filter(function (v) {
        return !v.voided && v.lot_id === lot.id;
      });
      ['dummy', 'output'].forEach(function (stage) {
        var n = values.filter(function (v) { return v.stage === stage; }).length;
        if (n > 0 && n < 16) {
          add('warning', 'Edge Offset ' + stage + ' stage has only ' + n + ' of 16 values', lot.name, href);
        }
      });
    });

    // Profiles and grades
    data.abf_grades.forEach(function (g) {
      if (!g.profile_id) return;
      var prof = store.byId('lifetime_profiles', g.profile_id);
      if (!prof) add('error', 'Grade points at a lifetime profile that no longer exists', g.name);
      else if (!prof.is_official) {
        add('error', 'Grade uses "' + prof.name + '", which is not official', g.name);
      }
    });
    if (!store.byId('lifetime_profiles', store.getSetting('default_profile_id'))) {
      add('error', 'The default lifetime profile is missing', 'Settings');
    }

    var order = { error: 0, warning: 1, info: 2 };
    return issues.sort(function (a, b) { return order[a.severity] - order[b.severity]; });
  }

  /* ================================================================== *
   * Import from the old tool, and export (spec §13)
   * ================================================================== */

  function renderImport(body) {
    var exporter = window.ABF.exporter;
    var importer = window.ABF.importer;
    var fileInput = ui.el('input', { type: 'file', accept: '.csv,text/csv' });
    var previewHost = ui.el('div');

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onerror = function () {
        ui.toastError('That file could not be read.');
      };
      reader.onload = function (e) {
        try {
          showPreview(previewHost, importer.parse(String(e.target.result)));
        } catch (err) {
          console.error('ABF: import parse failed', err);
          ui.clear(previewHost).appendChild(ui.el('div', { class: 'error', text: err.message }));
          ui.toastError('Import failed: ' + err.message, err);
        }
      };
      reader.readAsText(file);
    });

    body.appendChild(card('Import from the old tool', 'download', [], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text:
        'Pick the "Backup All" CSV the old ABF Live Tracker writes. You get a report first ' +
        'and nothing is written until you confirm. Running the same file twice cannot ' +
        'duplicate anything: every old ID is remembered.' }),
      ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Backup CSV' }), fileInput]),
      previewHost
    ])));

    body.appendChild(card('Export', 'download', [], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text: exporter.hasXlsx()
        ? 'SheetJS is present, so exports are real .xlsx workbooks.'
        : 'vendor/xlsx.full.min.js is not installed, so exports are written as CSV, ' +
          'which Excel opens directly. Drop the file into vendor/ for .xlsx workbooks.' }),
      ui.el('div', { class: 'head-actions' }, [
        exporter.button(['pairs'], 'Pairs'),
        exporter.button(['history'], 'History'),
        exporter.button(['lots'], 'Lots'),
        exporter.button(['usage'], 'Usage'),
        exporter.button(['measurements'], 'Measurements'),
        exporter.button(['pet2edge'], 'Edge Offset'),
        exporter.button(['audit'], 'Audit log')
      ]),
      ui.el('div', { style: { marginTop: '12px' } },
        ui.el('button', { class: 'btn-primary', type: 'button', onclick: function () {
          try {
            var out = window.ABF.exporter.exportAll();
            ui.toast({ kind: 'success', message: 'Exported ' + out.sheets + ' tables as ' +
                                                 out.format.toUpperCase() + '.' });
          } catch (e) { ui.toastError('Export failed: ' + e.message, e); }
        } }, [ui.icon('download', 15), 'Export everything']))
    ])));

    body.appendChild(card('Download a backup of the data file', 'save', [], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text:
        'A copy of abf_data.json is written to backups/ on the first save of each day. ' +
        'This button downloads one right now.' }),
      ui.el('button', { class: 'btn', type: 'button', onclick: function () {
        try {
          store.downloadAsFile();
          ui.toast({ kind: 'success', message: 'Backup downloaded.' });
        } catch (e) { ui.toastError('Could not download: ' + e.message, e); }
      } }, [ui.icon('download', 15), 'Download backup'])
    ])));
  }

  /** The preview report: counts, grade mapping and every anomaly found. */
  function showPreview(host, parsed) {
    var importer = window.ABF.importer;
    var data = store.data();
    var mapping = importer.gradeMapping(parsed);

    // The family of each legacy spelling can be corrected before writing.
    var mapRows = mapping.map(function (entry) {
      var family = ui.el('input', { type: 'text', value: entry.family, class: 'map-input' });
      var thickness = ui.el('input', { type: 'number', step: '0.1', min: '0.1',
                                       value: entry.abf_um, class: 'map-input' });
      family.addEventListener('input', function () { entry.family = family.value.trim(); });
      thickness.addEventListener('input', function () { entry.abf_um = parseFloat(thickness.value); });
      return ui.el('tr', {}, [
        ui.el('td', { class: 'strong', text: entry.legacy }),
        ui.el('td', {}, family),
        ui.el('td', {}, thickness),
        ui.el('td', { class: 'num', text: String(entry.rolls) })
      ]);
    });

    var resultHost = ui.el('div');

    function preview() {
      var built = importer.buildPlan(parsed, data, mapping,
                                     { user_id: store.status().currentUserId });
      var r = built.report;

      var counts = [
        ['Roll pairs', r.pairs + (r.repaired ? '  (' + r.repaired + ' re-paired)' : '')],
        ['Rolls', r.rolls],
        ['Legacy singles', r.legacy_singles],
        ['Condition periods', r.periods],
        ['Thaw penalties', r.thaw_penalties],
        ['Substrate lots', r.lots],
        ['Usage runs', r.runs + (r.merged_links ? '  (' + r.merged_links + ' duplicate links merged)' : '')],
        ['Legacy length corrections', r.corrections],
        ['Edge Offset values', r.pet2edge_values],
        ['New ABF grades', r.grades_new.join(', ') || 'none'],
        ['Already imported, skipped', r.skipped_existing.length]
      ];

      var problems = []
        .concat(r.penalty_fallback.map(function (t) {
          return 'Thaw penalty attached to the next period: ' + t; }))
        .concat(r.penalty_orphan.map(function (t) {
          return 'Thaw penalty attached to the closing period: ' + t; }))
        .concat(r.warnings);

      ui.mount(resultHost, [
        ui.el('h3', { text: 'What the import would create' }),
        ui.el('table', { class: 'grid' }, ui.el('tbody', {}, counts.map(function (c) {
          return ui.el('tr', {}, [ui.el('td', { text: c[0] }),
                                  ui.el('td', { class: 'num strong', text: String(c[1]) })]);
        }))),
        ui.el('h3', { text: problems.length + ' thing(s) to be aware of',
                      style: { marginTop: '16px' } }),
        problems.length
          ? ui.el('div', { class: 'p2e-fails' }, problems.slice(0, 60).map(function (t) {
              return ui.el('div', { class: 'p2e-fail', text: t });
            }))
          : ui.el('p', { class: 'status-sub', text: 'Nothing unusual was found.' }),
        problems.length > 60
          ? ui.el('p', { class: 'hint', text: '...and ' + (problems.length - 60) + ' more.' })
          : null,
        ui.el('p', { class: 'status-sub', style: { marginTop: '16px' }, text:
          'Anomalies are imported exactly as they are and can be corrected afterwards, ' +
          'with a reason, from the pair and lot pages.' }),
        ui.el('button', { class: 'btn-primary', type: 'button', onclick: function () {
          ui.confirm({
            title: 'Write the import?',
            message: 'This adds ' + r.pairs + ' pairs, ' + r.periods + ' periods, ' +
                     r.lots + ' lots and ' + r.runs + ' usage runs to your data file.',
            confirmLabel: 'Import now'
          }).then(function (ok) {
            if (!ok) return;
            store.applyImport(built.plan, r).then(function (counts) {
              ui.toast({ kind: 'success',
                message: 'Imported ' + counts.roll_pairs + ' pairs and ' +
                         counts.condition_periods + ' periods.' });
              window.ABF.app.route();
            }).catch(function (e) { ui.toastError('Import failed: ' + e.message, e); });
          });
        } }, [ui.icon('check', 15), 'Confirm and import'])
      ]);
    }

    ui.mount(host, [
      ui.el('h3', { text: 'Grade mapping', style: { marginTop: '16px' } }),
      ui.el('p', { class: 'status-sub', text:
        'Each legacy spelling becomes a grade family plus a film thickness on the pair. ' +
        'Correct anything that looks wrong, then refresh the report.' }),
      ui.el('table', { class: 'grid' }, [
        head(['Legacy name', 'Family', 'ABF thickness (um)', 'Rolls']),
        ui.el('tbody', {}, mapRows)
      ]),
      ui.el('button', { class: 'btn', type: 'button', style: { marginTop: '12px' },
        onclick: preview }, [ui.icon('refresh', 15), 'Refresh report']),
      resultHost
    ]);
    preview();
  }

  /* ================================================================== *
   * Audit log
   * ================================================================== */

  function renderAudit(body) {
    var data = store.data();
    var filter = ui.el('input', { type: 'search', value: state.auditFilter,
      placeholder: 'Filter by entity, ID, field, user or reason' });
    var tbody = ui.el('tbody');

    function fill() {
      state.auditFilter = filter.value.trim().toLowerCase();
      var q = state.auditFilter;
      var entries = data.audit_log.slice().reverse().filter(function (e) {
        if (!q) return true;
        var user = store.byId('users', e.user_id);
        return [e.entity, e.entity_id, e.action, e.field, e.reason, user && user.name,
                e.old_value, e.new_value]
          .map(function (v) { return v === null || v === undefined ? '' : String(v); })
          .join(' ').toLowerCase().indexOf(q) !== -1;
      }).slice(0, 300);

      ui.mount(tbody, entries.map(function (e) {
        var user = store.byId('users', e.user_id);
        return ui.el('tr', {}, [
          ui.el('td', { text: ui.formatTs(e.ts) }),
          ui.el('td', { text: user ? user.name : (e.user_id || 'system') }),
          ui.el('td', {}, [
            ui.el('span', { class: 'strong', text: e.entity }),
            ui.el('div', { class: 'hint', text: e.entity_id || '' })
          ]),
          ui.el('td', { text: e.action }),
          ui.el('td', { text: e.field || '-' }),
          ui.el('td', { class: 'hint', text: shortValue(e.old_value) + ' -> ' + shortValue(e.new_value) }),
          ui.el('td', { text: e.reason || '' })
        ]);
      }));

      if (!entries.length) {
        ui.mount(tbody, ui.el('tr', {}, ui.el('td', { colspan: '7' },
          ui.emptyState({ icon: 'refresh', title: 'Nothing matches',
            text: data.audit_log.length ? 'Clear the filter to see all entries.'
                                        : 'The audit log fills as soon as data changes.' }))));
      }
    }

    filter.addEventListener('input', fill);

    body.appendChild(card('Audit log', 'refresh', [filter], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text:
        data.audit_log.length + ' entries. Newest first, 300 shown at a time.' }),
      ui.el('table', { class: 'grid' }, [
        head(['When', 'User', 'Entity', 'Action', 'Field', 'Old -> new', 'Reason']),
        tbody
      ])
    ])));
    fill();
  }

  function shortValue(v) {
    if (v === null || v === undefined) return '-';
    var s = typeof v === 'string' ? v : JSON.stringify(v);
    return s.length > 40 ? s.slice(0, 39) + '…' : s;
  }

  /* ================================================================== *
   * Admin: PIN and purge
   * ================================================================== */

  /* Restore a daily backup: pick a date, give a reason, confirm. */
  function restoreCard() {
    var list = ui.el('div', { class: 'backup-list' }, ui.el('p', { class: 'status-sub', text: 'Reading backups…' }));
    var chosen = null;
    var go = ui.el('button', { class: 'btn-danger', type: 'button', text: 'Restore selected backup', disabled: true,
      onclick: function () {
        if (!chosen) return;
        ui.promptReason({ title: 'Restore ' + chosen.date,
          message: 'All data goes back to how it was on ' + chosen.date + '. Changes made since then are replaced. ' +
                   'The current file is saved first as a safety copy, and the audit log keeps everything. Why?'
        }).then(function (reason) {
          if (!reason) return;
          store.restoreBackup(chosen.name, reason).then(function (r) {
            ui.toast({ kind: 'success', timeout_ms: 8000,
                       message: 'Restored ' + chosen.date + '. The previous data is kept in ' + r.safety_copy + '.' });
            window.ABF.app.route();
          }).catch(function (e) { ui.toastError('Could not restore: ' + e.message, e); });
        });
      } });

    store.listBackups().then(function (rows) {
      if (!rows.length) {
        ui.mount(list, ui.el('p', { class: 'status-sub', text: 'No backups yet. The first one is written with the first save of the day.' }));
        return;
      }
      ui.mount(list, ui.el('div', { class: 'backup-rows', role: 'radiogroup', 'aria-label': 'Backups' }, rows.map(function (b, i) {
        return ui.el('label', { class: 'check backup-row' }, [
          ui.el('input', { type: 'radio', name: 'backupPick', value: b.name,
            onchange: function () { chosen = b; go.disabled = false; } }),
          ui.el('span', { class: 'mono', text: b.date }),
          ui.el('span', { class: 'hint', text: (i === 0 ? 'latest  ·  ' : '') + b.size_kb + ' KB' })
        ]);
      })));
    }).catch(function (e) {
      ui.mount(list, ui.el('p', { class: 'error', text: 'Could not read the backups folder: ' + e.message }));
    });

    return card('Restore from backup', 'refresh', [], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text: 'A copy of the data is kept every day for 30 days in the backups folder. ' +
        'Pick a day to put everything back to how it was then.' }),
      list, go
    ]));
  }

  function renderAdmin(body) {
    body.appendChild(restoreCard());
    var hasPin = !!store.getSetting('admin_pin_hash');
    var pin1 = ui.el('input', { type: 'password', inputmode: 'numeric', placeholder: '4 to 12 digits' });
    var pin2 = ui.el('input', { type: 'password', inputmode: 'numeric', placeholder: 'Repeat' });
    var pinErr = ui.el('div', { class: 'error', hidden: true });

    body.appendChild(card('Admin PIN', 'settings', [], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text: hasPin
        ? 'A PIN is set. Only its SHA-256 hash is stored.'
        : 'No PIN is set yet, so Settings is open to anyone. Set one now.' }),
      ui.el('div', { class: 'form-row' }, [
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'New PIN' }), pin1]),
        ui.el('div', { class: 'field' }, [ui.el('label', { text: 'Repeat' }), pin2])
      ]),
      pinErr,
      ui.el('button', { class: 'btn-primary', type: 'button', text: hasPin ? 'Change PIN' : 'Set PIN',
        onclick: function () {
          pinErr.hidden = true;
          if (!/^[0-9]{4,12}$/.test(pin1.value.trim())) { showErr(pinErr, 'The PIN must be 4 to 12 digits'); return; }
          if (pin1.value.trim() !== pin2.value.trim()) { showErr(pinErr, 'The two PINs do not match'); return; }
          store.setAdminPin(pin1.value.trim(), 'Admin PIN changed').then(function () {
            ui.toast({ message: 'PIN saved.', kind: 'success' });
            pin1.value = ''; pin2.value = '';
            window.ABF.app.route();
          }).catch(function (e) { ui.toastError('Could not save the PIN: ' + e.message, e); });
        } })
    ])));

    // Purge: the only hard delete in the app.
    var days = ui.el('input', { type: 'number', min: '0', step: '1', value: '365' });
    var data = store.data();
    var archived = data.roll_pairs.filter(function (p) { return p.archived; }).length;

    body.appendChild(card('Purge archived pairs', 'trash', [], ui.el('div', {}, [
      ui.el('p', { class: 'status-sub', text:
        archived + ' archived pair(s) in the file. Purging deletes them and their rolls, periods, ' +
        'usage runs and measurements for good. This is the only delete in the app; the audit entry stays.' }),
      ui.el('div', { class: 'field', style: { maxWidth: '260px' } },
        [ui.el('label', { text: 'Older than (days)' }), days]),
      ui.el('button', { class: 'btn-danger', type: 'button', text: 'Purge',
        onclick: function () {
          var d = parseInt(days.value, 10);
          if (!(d >= 0)) return ui.toastError('Enter a number of days.');
          ui.confirm({
            title: 'Purge archived pairs',
            message: 'This permanently deletes archived pairs older than ' + d +
                     ' days, with all their history. It cannot be undone.',
            confirmLabel: 'Purge for good', danger: true
          }).then(function (ok) {
            if (!ok) return;
            return ui.promptReason({ title: 'Why purge?',
              message: 'This is recorded in the audit log.' }).then(function (reason) {
              if (!reason) return;
              store.purgeArchived(d, reason).then(function (counts) {
                ui.toast({ kind: 'success', message: 'Purged ' + counts.pairs + ' pair(s), ' +
                  counts.rolls + ' roll(s) and ' + counts.periods + ' period(s).' });
                window.ABF.app.route();
              }).catch(function (e) { ui.toastError('Purge failed: ' + e.message, e); });
            });
          });
        } })
    ])));
  }

  /* ================================================================== *
   * Small builders
   * ================================================================== */

  function card(title, icon, actions, content) {
    return ui.el('div', { class: 'card' }, [
      ui.el('div', { class: 'card-head' }, [
        ui.icon(icon, 16), ui.el('h2', { text: title }),
        ui.el('div', { class: 'spacer' })
      ].concat(actions || [])),
      content
    ]);
  }

  function head(labels) {
    return ui.el('thead', {}, ui.el('tr', {}, labels.map(function (l) {
      return ui.el('th', { text: l });
    })));
  }

  function showErr(el, msg) { el.textContent = msg; el.hidden = false; }

  return { render: render, title: 'Settings', icon: 'settings' };
})();
