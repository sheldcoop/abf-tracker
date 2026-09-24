/**
 * ABF Tracker v2 - ui-kit.js
 *
 * Builds ui-kit.html: every component from ui.js in every state, in one
 * theme or all three side by side, plus a live WCAG contrast table.
 * Mock data only; nothing here touches the store.
 */
(function () {
  'use strict';

  var ui = window.ABF.ui;
  var el = ui.el;
  var THEMES = [['dark', 'Dark'], ['light', 'Light'], ['hc', 'High contrast']];
  var STATUSES = ['ok', 'warning', 'critical', 'expired', 'blocked'];
  var CONDITIONS = ['room', 'fridge', 'freezer'];

  var readouts = [];   // live readouts ticked every second

  /* ------------------------------------------------------------------ */

  function heatDemo() {
    var days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], hours = [];
    for (var h = 0; h < 24; h++) hours.push((h < 10 ? '0' : '') + h);
    // a shift pattern: busy 06-22 on weekdays, quiet at the weekend
    var values = days.map(function (d, r) {
      return hours.map(function (x, c) {
        if (c < 6 || c > 21) return 0;
        return Math.round((r < 5 ? 6 : 1) * (1 + Math.sin((c - 6) / 16 * Math.PI)) + (r * 7 + c) % 3);
      });
    });
    return ui.heatmap({ rows: days, cols: hours, values: values, colLabelEvery: 3, unit: 'Moves',
                        label: 'Example: moves by weekday and hour' });
  }

  function section(title, children, note) {
    return el('section', { class: 'kit-sec' }, [
      el('h2', { text: title }),
      note ? el('p', { class: 'kit-note', text: note }) : null,
      children
    ]);
  }

  function labelled(label, node) {
    return el('div', {}, [el('div', { class: 'kit-label', text: label }), node]);
  }

  /* --- Tokens + contrast -------------------------------------------- */

  function tokens() {
    var names = ['bg', 'surface', 'surface-2', 'inset', 'accent', 'ok', 'warning', 'critical',
                 'expired', 'blocked', 'danger', 'freezer', 'fridge', 'room'];
    return el('div', { class: 'kit-grid tight' }, names.map(function (n) {
      return el('div', { class: 'kit-swatch' }, [
        el('i', { style: { background: 'var(--' + n + ')' } }),
        el('code', { text: '--' + n })
      ]);
    }));
  }

  function parseRgb(s) {
    var m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  function over(a, b) { return [0, 1, 2].map(function (i) { return a[i] * a[3] + b[i] * (1 - a[3]); }).concat(1); }
  function lum(c) {
    var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

  /** Reads the real computed tokens of each theme, so the table can't drift. */
  function contrastTable() {
    var pairs = [
      ['fg', 'surface', 'Body text'], ['fg-muted', 'surface', 'Muted text'],
      ['fg-faint', 'surface-2', 'Faint text'], ['fg', 'inset', 'Field text'],
      ['accent', 'surface', 'Accent / link'], ['accent-fg', 'accent', 'Primary button'],
      ['on-danger', 'danger', 'Danger hover'], ['danger-fg', 'danger-bg', 'Error message'],
      ['ok-fg', 'ok-bg', 'OK chip'], ['warning-fg', 'warning-bg', 'Warning chip'],
      ['critical-fg', 'critical-bg', 'Critical chip'], ['expired-fg', 'expired-bg', 'Expired chip'],
      ['blocked-fg', 'blocked-bg', 'Blocked chip'],
      ['freezer', 'surface', 'Freezer label'], ['fridge', 'surface', 'Fridge label'], ['room', 'surface', 'Room label']
    ];
    var probes = THEMES.map(function (t) {
      var host = el('div', { 'data-theme': t[0], style: { position: 'absolute', visibility: 'hidden' } });
      document.body.appendChild(host);
      return host;
    });
    function read(host, name) {
      var p = el('i', { style: { color: 'var(--' + name + ')' } });
      host.appendChild(p);
      var c = parseRgb(getComputedStyle(p).color);
      host.removeChild(p);
      return c;
    }
    var rows = pairs.map(function (pr) {
      return el('tr', {}, [el('td', { text: pr[2] }), el('td', { class: 'mono', text: pr[0] + ' / ' + pr[1] })]
        .concat(probes.map(function (host) {
          var base = read(host, 'surface');
          var bg = read(host, pr[1]);
          if (bg[3] < 1) bg = over(bg, base);
          var fg = read(host, pr[0]);
          if (fg[3] < 1) fg = over(fg, bg);
          var r = ratio(fg, bg);
          return el('td', { class: 'num' }, [
            el('span', { class: r >= 4.5 ? 'pass' : 'fail', text: r.toFixed(2) + (r >= 4.5 ? ' AA' : ' FAIL') })
          ]);
        })));
    });
    probes.forEach(function (h) { h.parentNode.removeChild(h); });
    return el('div', { class: 'table-wrap' }, el('table', { class: 'grid kit-contrast' }, [
      el('thead', {}, el('tr', {}, [el('th', { text: 'Use' }), el('th', { text: 'Tokens' })]
        .concat(THEMES.map(function (t) { return el('th', { class: 'num', text: t[1] }); })))),
      el('tbody', {}, rows)
    ]));
  }

  /* --- Panels ------------------------------------------------------- */

  function panels() {
    function demo(title, opts, cls) {
      var p = ui.panel({
        title: title, icon: opts.icon || 'gauge', status: opts.status, glow: opts.glow,
        cls: cls, actions: opts.actions,
        body: el('p', { style: { margin: 0, color: 'var(--fg-muted)', fontSize: '13px' }, text: opts.text })
      });
      return p.node;
    }
    return el('div', { class: 'kit-grid' }, [
      demo('Default', { text: 'Title bar, icon, corner brackets.' }),
      demo('Hover', { text: 'Border lights up, soft glow.' }, 'is-hover'),
      demo('Selected', { text: 'Same accent as hover, stays on.' }, 'is-selected'),
      demo('With OK LED', { status: 'ok', text: 'Steady LED.' }),
      demo('Critical', { status: 'critical', glow: true, icon: 'alert', text: 'Pulsing LED and an orange glow.' }),
      demo('Expired', { status: 'expired', glow: true, icon: 'clock', text: 'Red glow, pulsing LED.' }),
      demo('Interactive', { text: 'Hover me.', actions: [ui.button('', { kind: 'ghost', icon: 'refresh', ariaLabel: 'Refresh', size: 'sm' })] }, 'is-interactive'),
      el('div', { class: 'card' }, [
        el('div', { class: 'card-head' }, [el('h2', { text: 'Legacy .card' })]),
        el('p', { style: { margin: 0, color: 'var(--fg-muted)', fontSize: '13px' }, text: 'Existing screens use .card; they pick up the same look.' })
      ])
    ]);
  }

  function leds() {
    return el('div', { class: 'kit-row' }, STATUSES.map(function (s) {
      return el('span', { class: 'kit-row', style: { margin: 0, gap: '8px', fontSize: '13px' } },
        [ui.led(s, ui.STATUS_LABEL[s]), ui.STATUS_LABEL[s]]);
    }));
  }

  /* --- Buttons ------------------------------------------------------ */

  function buttons() {
    var kinds = [['primary', 'Save move'], [null, 'Edit'], ['ghost', 'Cancel'], ['danger', 'Void entry']];
    var states = [['Default', ''], ['Hover', 'is-hover'], ['Pressed', 'is-active'], ['Focus', 'is-focus'], ['Disabled', 'disabled']];
    var rows = states.map(function (st) {
      return labelled(st[0], el('div', { class: 'kit-row' }, kinds.map(function (k) {
        var b = ui.button(k[1], { kind: k[0], icon: k[0] === 'primary' ? 'check' : k[0] === 'danger' ? 'trash' : k[0] ? null : 'edit',
                                   disabled: st[1] === 'disabled', cls: st[1] !== 'disabled' ? st[1] : '' });
        return b;
      })));
    });
    var busy = ui.button('Saving', { kind: 'primary', cls: 'is-busy' });
    rows.push(labelled('Sizes, busy, icon buttons', el('div', { class: 'kit-row' }, [
      ui.button('Small', { size: 'sm' }), ui.button('Large', { kind: 'primary', size: 'lg', icon: 'move' }), busy,
      el('button', { class: 'btn-icon', type: 'button', 'aria-label': 'Refresh' }, ui.icon('refresh', 18)),
      el('button', { class: 'btn-icon is-on', type: 'button', 'aria-label': 'Filter on', 'aria-pressed': 'true' }, ui.icon('filter', 18)),
      el('button', { class: 'btn-icon', type: 'button', 'aria-label': 'Disabled', disabled: true }, ui.icon('trash', 18))
    ])));
    return el('div', {}, rows);
  }

  /* --- Choices ------------------------------------------------------ */

  function choices() {
    var rolls = ui.segmented({ label: 'Rolls', value: 'both', options: [
      { value: 'both', label: 'Both' }, { value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }] });
    var len = ui.segmented({ label: 'Length', value: '50', options: [
      { value: '25', label: '25 m' }, { value: '50', label: '50 m' }, { value: 'custom', label: 'Custom' }] });
    var cond = ui.segmented({ label: 'Condition', value: 'fridge', options: [
      { value: 'freezer', label: 'Freezer', icon: 'snowflake' }, { value: 'fridge', label: 'Fridge', icon: 'thermometer' },
      { value: 'room', label: 'Room', icon: 'home' }, { value: 'x', label: 'Disabled', disabled: true }] });
    return el('div', { class: 'kit-grid' }, [
      labelled('Segmented: rolls', rolls.node),
      labelled('Segmented: length', len.node),
      labelled('Segmented with icons + disabled option', cond.node),
      labelled('Checkboxes', el('div', { class: 'kit-row' }, [
        ui.toggle({ label: 'Thaw penalty', checked: true }).node,
        ui.toggle({ label: 'Show archived' }).node,
        ui.toggle({ label: 'Disabled', disabled: true }).node])),
      labelled('Switches', el('div', { class: 'kit-row' }, [
        ui.toggle({ kind: 'switch', label: 'Reduce motion' }).node,
        ui.toggle({ kind: 'switch', label: 'Live alerts', checked: true }).node]))
    ]);
  }

  /* --- Fields ------------------------------------------------------- */

  function fields() {
    var f = [];
    f.push(ui.field({ label: 'Floor life', type: 'number', unit: 'h', value: '1254', hint: 'Room-equivalent hours' }).node);
    var focus = ui.field({ label: 'Length used', type: 'number', unit: 'm', value: '12.5' });
    focus.node.classList.add('is-focus');
    f.push(labelled('Focus (forced)', focus.node));
    var ok = ui.field({ label: 'Roll diameter', type: 'number', unit: 'mm', value: '182.4' });
    ok.setState('valid', 'Within range');
    f.push(labelled('Valid', ok.node));
    var bad = ui.field({ label: 'Corner TL', type: 'number', unit: 'µm', value: '312' });
    bad.setState('invalid', 'Over the 250 µm limit');
    f.push(labelled('Invalid', bad.node));
    f.push(labelled('Disabled', ui.field({ label: 'Core diameter', type: 'number', unit: 'mm', value: '76.2', disabled: true }).node));
    f.push(labelled('Select', ui.field({ label: 'Grade', value: 'b', options: [
      { value: 'a', label: 'GX-T31 15 µm' }, { value: 'b', label: 'GL-102 25 µm' }] }).node));
    f.push(labelled('Text', ui.field({ label: 'Supplier lot', value: '', placeholder: 'e.g. 24A-0815', hint: 'As printed on the label' }).node));
    f.push(labelled('Multiline', ui.field({ label: 'Reason', multiline: true, placeholder: 'Why is this change needed?' }).node));

    // a live one: validates as you type
    var live = ui.field({ label: 'Try me: 0 - 250', type: 'number', unit: 'µm', hint: 'Type a value' });
    live.input.addEventListener('input', function () {
      var v = parseFloat(live.input.value);
      if (live.input.value === '') live.setState(null);
      else if (!isFinite(v) || v < 0 || v > 250) live.setState('invalid', 'Must be 0 - 250 µm');
      else live.setState('valid', 'OK');
    });
    f.push(labelled('Live validation', live.node));

    // legacy .field markup, as used by current dialogs
    f.push(labelled('Legacy .field', el('div', { class: 'field' }, [
      el('label', { for: 'legacyIn', text: 'Notes' }), el('input', { id: 'legacyIn', type: 'text', value: 'Existing forms get the look too' })])));
    return el('div', { class: 'kit-grid' }, f);
  }

  /* --- Chips -------------------------------------------------------- */

  function chips() {
    return el('div', {}, [
      el('div', { class: 'kit-row' }, STATUSES.map(function (s) { return ui.statusChip(s); }).concat([ui.statusChip('neutral')])),
      el('div', { class: 'kit-row' }, [
        ui.statusChip({ status: 'blocked', expired: true, blocked: true, blocked_by_length: true }),
        el('span', { class: 'kit-note', style: { margin: 0 },
          text: '<- statusFor() result that is expired AND short on length: displayStatus() says Expired' })]),
      el('div', { class: 'kit-row' }, [
        ui.statusChip({ status: 'blocked', expired: false, blocked: true, blocked_by_length: true }),
        el('span', { class: 'kit-note', style: { margin: 0 }, text: '<- short on length only: Blocked, with the lock' })]),
      el('div', { class: 'kit-row' }, CONDITIONS.map(function (c) { return ui.conditionBadge(c); })
        .concat(CONDITIONS.map(function (c) { return ui.conditionBadge(c, 'lg'); })))
    ]);
  }

  /* --- KPI tiles ---------------------------------------------------- */

  function kpis() {
    var host = el('div', { class: 'kit-grid tight' });
    function paint() {
      ui.mount(host, [
        ui.kpiTile({ label: 'Active pairs', value: 1043, icon: 'pairs', sub: '2 086 rolls' }).node,
        ui.kpiTile({ label: 'OK', value: 912, status: 'ok', icon: 'check' }).node,
        ui.kpiTile({ label: 'Warning', value: 87, status: 'warning', icon: 'alert' }).node,
        ui.kpiTile({ label: 'Critical', value: 31, status: 'critical', icon: 'alert', sub: 'under 10 %' }).node,
        ui.kpiTile({ label: 'Expired', value: 6, status: 'expired', icon: 'clock' }).node,
        ui.kpiTile({ label: 'Blocked', value: 0, status: 'blocked', icon: 'lock', sub: 'zero is calm' }).node
      ]);
      ui.stagger(host);
    }
    paint();
    return el('div', {}, [host, el('div', { class: 'kit-row', style: { marginTop: '12px' } },
      [ui.button('Replay count-up', { icon: 'refresh', size: 'sm', onClick: paint })])]);
  }

  /* --- Life bars ---------------------------------------------------- */

  function bars() {
    var data = [['ok', 82], ['warning', 21], ['critical', 7], ['expired', 0], ['blocked', 46]];
    var host = el('div', { style: { display: 'grid', gap: '12px', maxWidth: '420px' } });
    function paint() {
      ui.mount(host, data.map(function (d) {
        return el('div', { style: { display: 'grid', gridTemplateColumns: '104px 1fr 56px', gap: '10px', alignItems: 'center' } }, [
          ui.statusChip(d[0]), ui.lifeBar(d[1], d[0], { size: d[0] === 'ok' ? 'lg' : '' }).node,
          el('span', { class: 'num', style: { textAlign: 'right', fontSize: '13px' }, text: d[1] + ' %' })]);
      }));
    }
    paint();
    return el('div', {}, [host, el('div', { class: 'kit-row', style: { marginTop: '12px' } },
      [ui.button('Replay grow-in', { icon: 'refresh', size: 'sm', onClick: paint })])]);
  }

  /* --- Hourglass ---------------------------------------------------- */

  function hourglassLab() {
    var st = { pct: 63, status: 'ok', condition: 'fridge' };
    var hg = ui.hourglass(st.pct, st.status, { condition: st.condition, size: 'hero' });
    var ro = ui.lifeReadout({ hours: 1254.62, pct: st.pct, condition: st.condition, roomEqH: 412, status: st.status });
    readouts.push({ ro: ro, hours: 1254.62 });

    function autoStatus(p) { return p <= 0 ? 'expired' : p <= 10 ? 'critical' : p <= 25 ? 'warning' : 'ok'; }
    var statusSeg;
    var range = el('input', { type: 'range', min: 0, max: 100, step: 0.5, value: st.pct, 'aria-label': 'Floor life %' });
    range.addEventListener('input', function () {
      st.pct = parseFloat(range.value);
      if (st.status !== 'blocked') { st.status = autoStatus(st.pct); statusSeg.set(st.status); }
      hg.set({ pct: st.pct, status: st.status });
      ro.update({ pct: st.pct, status: st.status });
    });
    var condSeg = ui.segmented({ label: 'Condition', value: st.condition, options: [
      { value: 'room', label: 'Room', icon: 'home' }, { value: 'fridge', label: 'Fridge', icon: 'thermometer' },
      { value: 'freezer', label: 'Freezer', icon: 'snowflake' }],
      onChange: function (v) { st.condition = v; hg.set({ condition: v }); ro.update({ condition: v }); } });
    statusSeg = ui.segmented({ label: 'Status', value: st.status, options: STATUSES.map(function (s) {
      return { value: s, label: ui.STATUS_LABEL[s] }; }),
      onChange: function (v) { st.status = v; hg.set({ status: v }); ro.update({ status: v }); } });

    return el('div', { class: 'panel' }, [
      el('div', { class: 'panel-head' }, [el('span', { class: 'panel-icon' }, ui.icon('hourglass', 16)),
        el('h2', { class: 'panel-title', text: 'Hourglass lab' })]),
      el('div', { class: 'panel-body' }, [
        el('div', { class: 'kit-hero' }, [hg.node, ro.node]),
        el('div', { class: 'kit-controls' }, [
          labelled('Floor life left', range),
          labelled('Condition (leave Freezer to see the flip + melt)', condSeg.node),
          labelled('Status', statusSeg.node),
          el('div', { class: 'kit-row' }, [
            ui.button('Thaw penalty burst', { icon: 'snowflake', size: 'sm', onClick: function () { hg.thaw(); } }),
            ui.button('Flip', { icon: 'refresh', size: 'sm', onClick: function () { hg.flip(); } })
          ])
        ])
      ])
    ]);
  }

  function hourglassMatrix() {
    var pct = { ok: 78, warning: 22, critical: 6, expired: 0, blocked: 55 };
    var cells = [el('div'), el('div', { class: 'h', text: 'Room' }), el('div', { class: 'h', text: 'Fridge' }), el('div', { class: 'h', text: 'Freezer' })];
    STATUSES.forEach(function (s) {
      cells.push(el('div', { class: 'r' }, ui.statusChip(s)));
      CONDITIONS.forEach(function (c) {
        cells.push(el('div', { class: 'c' }, ui.hourglass(pct[s], s, { condition: c, size: 'card' }).node));
      });
    });
    return el('div', { class: 'kit-hg-matrix' }, cells);
  }

  function hourglassMinis() {
    var rows = [['ok', 88, 'room'], ['ok', 64, 'fridge'], ['warning', 20, 'freezer'], ['critical', 8, 'room'], ['expired', 0, 'room'], ['blocked', 40, 'fridge']];
    return el('div', {}, [
      el('div', { class: 'kit-mini-row' }, rows.map(function (r) {
        return el('span', { class: 'kit-row', style: { margin: 0, gap: '6px' } }, [
          ui.hourglass(r[1], r[0], { condition: r[2], size: 'mini' }).node,
          el('span', { class: 'num', style: { fontSize: '12px' }, text: r[1] + '%' })]);
      })),
      el('div', { style: { marginTop: '16px', display: 'grid', gap: '10px', maxWidth: '520px' } }, [
        urgentRow('P-0412', 'GX-T31 15 µm', 'critical', 7.2, 'room', 5.9),
        urgentRow('P-0388', 'GL-102 25 µm', 'warning', 18.4, 'fridge', 311.5),
        urgentRow('P-0371', 'GX-T31 15 µm', 'expired', 0, 'room', 0)
      ])
    ]);
  }

  function urgentRow(id, grade, status, pct, cond, hours) {
    return el('a', { class: 'panel is-interactive', href: '#', style: { display: 'grid',
      gridTemplateColumns: '28px 1fr 140px 90px', gap: '12px', alignItems: 'center', padding: '10px 14px',
      textDecoration: 'none', color: 'inherit' }, onclick: function (e) { e.preventDefault(); } }, [
      ui.hourglass(pct, status, { condition: cond, size: 'mini' }).node,
      el('div', {}, [el('div', { class: 'mono', style: { fontWeight: 600 }, text: id }),
        el('div', { style: { fontSize: '12px', color: 'var(--fg-muted)' }, text: grade })]),
      ui.lifeBar(pct, status).node,
      el('div', { class: 'num', style: { textAlign: 'right', fontWeight: 600 }, text: ui.groupDigits(hours) + ' h' })
    ]);
  }

  function readoutsDemo() {
    var a = ui.lifeReadout({ hours: 5.93, pct: 7.2, condition: 'room', roomEqH: 5, status: 'critical', size: 'sm' });
    var b = ui.lifeReadout({ hours: 0, pct: 0, condition: 'room', roomEqH: 0, status: 'expired', size: 'sm' });
    var c = ui.lifeReadout({ hours: 21040.5, pct: 91.3, condition: 'freezer', roomEqH: 610, status: 'ok', size: 'sm' });
    readouts.push({ ro: a, hours: 5.93 });
    return el('div', { class: 'kit-grid' }, [a.node, b.node, c.node]);
  }


  /* --- Film roll, lot tags, pair plate ------------------------------- */

  function rollsDemo() {
    var rows = [[50, 50, 'ok', 'fridge', 'Full'], [30, 50, 'ok', 'room', '60 % left'],
                [12, 50, 'warning', 'room', '24 % left'], [5, 50, 'critical', 'room', '10 % left'],
                [44, 50, 'ok', 'freezer', 'Freezer: frost'], [20, 50, 'expired', 'room', 'Expired'],
                [2, 50, 'blocked', 'fridge', 'Blocked (short)'], [0, 50, 'ok', 'fridge', 'Used up']];
    var glyphs = el('div', { class: 'kit-row', style: { gap: '20px', alignItems: 'flex-end' } }, rows.map(function (r, i) {
      return el('div', { style: { display: 'grid', justifyItems: 'center', gap: '4px' } }, [
        ui.filmRoll({ position: i % 2 ? 'B' : 'T', remaining_m: r[0], initial_m: r[1], status: r[2],
                      condition: r[3], size: 'card' }).node,
        el('span', { class: 'kit-label', text: r[4] })
      ]);
    }));
    var fake = { split: true, roll_records: [
        { id: 'a', position: 'T', supplier_lot_no: 'C6524-330-A49', initial_length_m: 50 },
        { id: 'b', position: 'B', supplier_lot_no: 'C6524-330-A45', initial_length_m: 50 }],
      rolls: [{ roll_id: 'a', remaining_m: 44, condition: 'room', status: 'critical' },
              { roll_id: 'b', remaining_m: 12, condition: 'fridge', status: 'ok' }] };
    return el('div', {}, [
      glyphs,
      el('div', { class: 'kit-grid', style: { marginTop: '16px' } }, [
        labelled('Pair plate, large (pair page title)', ui.pairPlate(fake, { size: 'lg' })),
        labelled('Pair plate, mini (rail), split rolls', ui.pairPlate(fake, { size: 'mini' })),
        labelled('Lot tag', ui.lotTag({ position: 'T', lot: '5331-403-A04', remaining_m: 13, initial_m: 25,
                                        status: 'warning', condition: 'fridge' }))
      ])
    ]);
  }

  /* --- Table -------------------------------------------------------- */

  function table() {
    var data = [];
    var grades = ['GX-T31 15 µm', 'GL-102 25 µm', 'GX-92 35 µm'];
    for (var i = 0; i < 24; i++) {
      var s = STATUSES[i % 5];
      data.push({ id: 'P-' + (400 + i), grade: grades[i % 3], status: s, cond: CONDITIONS[i % 3],
                  h: [1840, 210, 12, 0, 640][i % 5] + i * 3, m: (48 - i * 1.3).toFixed(1) });
    }
    var tbody = el('tbody');
    data.forEach(function (d, i) {
      var tr = el('tr', { tabindex: '0', class: i === 2 ? 'is-selected' : i === 4 ? 'is-hover' : '' }, [
        el('td', { class: 'mono', style: { fontWeight: 600 }, text: d.id }),
        el('td', { text: d.grade }),
        el('td', {}, ui.statusChip(d.status)),
        el('td', {}, ui.conditionBadge(d.cond)),
        el('td', { class: 'num', text: ui.groupDigits(d.h) + ' h' }),
        el('td', { class: 'num', text: d.m + ' m' })
      ]);
      tbody.appendChild(tr);
    });
    tbody.addEventListener('click', function (e) {
      var tr = e.target.closest('tr');
      if (!tr) return;
      Array.prototype.forEach.call(tbody.children, function (r) { r.classList.remove('is-selected', 'is-hover'); });
      tr.classList.add('is-selected');
    });
    return el('div', { class: 'table-wrap tall', style: { maxHeight: '300px' } }, el('table', { class: 'grid' }, [
      el('thead', {}, el('tr', {}, ['Pair', 'Grade', 'Status', 'Condition', 'Time left', 'Length'].map(function (h, i) {
        return el('th', { class: i >= 4 ? 'num' : '', text: h });
      }))), tbody
    ]));
  }

  /* --- Tabs --------------------------------------------------------- */

  function tabsDemo() {
    var content = el('div', { class: 'panel-body', style: { padding: '8px 0 0' } });
    var text = {
      history: 'Condition periods, newest first.',
      usage: 'Usage runs and remaining length.',
      changes: 'Corrections and voids, with reasons.'
    };
    var t = ui.tabs([
      { key: 'history', label: 'History', icon: 'clock' },
      { key: 'usage', label: 'Usage & Length', icon: 'ruler' },
      { key: 'changes', label: 'Changes', icon: 'edit' }
    ], function (k) { ui.fadeSwap(content, el('p', { style: { margin: 0, color: 'var(--fg-muted)' }, text: text[k] })); });
    ui.mount(content, el('p', { style: { margin: 0, color: 'var(--fg-muted)' }, text: text.history }));
    return el('div', {}, [t.node, content, el('p', { class: 'kit-note', style: { marginTop: '8px' },
      text: 'Keyboard: focus a tab, then Left / Right / Home / End.' })]);
  }

  /* --- Overlays ----------------------------------------------------- */

  function overlays() {
    var slots = el('div', { class: 'kit-slots' });
    for (var i = 1; i <= 8; i++) {
      slots.appendChild(el('button', { type: 'button', class: 'kit-slot' + (i === 2 ? ' on' : i === 5 ? ' crit' : ''),
        dataset: { slot: String(i) }, text: i === 2 ? 'P-412' : i === 5 ? 'P-371' : String(i) }));
    }
    ui.bindTips(slots, '.kit-slot', function (t) {
      var n = t.dataset.slot;
      if (n !== '2' && n !== '5') return [el('div', { class: 'tip-title', text: 'Slot ' + n }), el('div', { class: 'tip-row', text: 'Empty' })];
      var crit = n === '5';
      return [
        el('div', { class: 'tip-title' }, [ui.led(crit ? 'critical' : 'ok'), crit ? 'P-0371' : 'P-0412']),
        ui.tipRow('Grade', 'GX-T31 15 µm'),
        ui.tipRow('Time left', crit ? '5 h 56 min' : '1 254 h'),
        ui.tipRow('Slot', 'Fridge 1 · ' + n)
      ];
    });

    var menuBtn = el('button', { class: 'user-btn', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, [
      el('span', { class: 'user-avatar', text: 'PK' }), el('span', { class: 'user-name', text: 'Prince Khurana' }), ui.icon('chevron_down', 14)]);
    menuBtn.addEventListener('click', function () {
      var reduce = document.documentElement.getAttribute('data-motion') === 'reduce';
      var sw = ui.toggle({ kind: 'switch', label: 'Reduce motion', checked: reduce, onChange: setMotion });
      ui.menu(menuBtn, [
        { node: sw.node },
        { sep: true },
        { label: 'Theme: Dark', icon: 'moon', aside: 'T' },
        { label: 'Change user', icon: 'user' }
      ], [el('b', { text: 'Prince Khurana' }), el('span', { text: 'admin' })]);
    });

    return el('div', { class: 'kit-grid' }, [
      labelled('Dialog', el('div', { class: 'kit-row' }, [
        ui.button('Open dialog', { kind: 'primary', icon: 'move', onClick: function () {
          var seg = ui.segmented({ label: 'Rolls', value: 'both', options: [
            { value: 'both', label: 'Both' }, { value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }] });
          ui.dialog({ title: 'Move pair P-0412', icon: 'move', body: el('div', {}, [
            labelled('Rolls', seg.node), el('div', { style: { height: '12px' } }),
            ui.field({ label: 'Moved at', type: 'text', value: '24.09.2026 14:05', mono: true }).node,
            ui.toggle({ label: 'Apply thaw penalty' }).node]),
            actions: [{ label: 'Cancel', value: null }, { label: 'Move', kind: 'primary', value: 'ok' }] });
        } }),
        ui.button('Confirm (danger)', { kind: 'danger', onClick: function () {
          ui.confirm({ title: 'Void this entry?', message: 'The period stays in the history, struck through.', danger: true, confirmLabel: 'Void' });
        } }),
        ui.button('Reason prompt', { onClick: function () { ui.promptReason({ message: 'Every correction needs a reason.' }); } })
      ])),
      labelled('Toasts', el('div', { class: 'kit-row' }, [
        ui.button('Info', { size: 'sm', onClick: function () { ui.toast('Theme: Dark'); } }),
        ui.button('Success', { size: 'sm', onClick: function () { ui.toast({ kind: 'success', message: 'Pair P-0412 moved to Fridge.' }); } }),
        ui.button('Warning', { size: 'sm', onClick: function () { ui.toast({ kind: 'warning', message: 'P-0388 drops to Warning in 6 h.' }); } }),
        ui.button('Error', { size: 'sm', onClick: function () { ui.toast({ kind: 'error', message: 'Could not save: the file is locked.',
          actions: [{ label: 'Retry' }] }); } })
      ])),
      labelled('Tooltip card (hover or Tab to a slot)', slots),
      labelled('User menu', menuBtn)
    ]);
  }


  /* --- Charts ------------------------------------------------------- */

  function charts() {
    var weeks = [];
    for (var w = 0; w < 12; w++) weeks.push('W' + (27 + w));
    var projects = [['C4F', [22, 30, 18, 41, 36, 28, 44, 39, 31, 47, 52, 38]],
                    ['SHIFT', [12, 8, 20, 14, 18, 24, 10, 16, 22, 18, 14, 26]],
                    ['HORUS', [4, 10, 6, 0, 8, 12, 14, 6, 10, 4, 12, 8]]];
    var grades = [['GX-T31 15 µm', 412, 'ok'], ['GL-102 25 µm', 268, 'ok'], ['GX-92 35 µm', 144, 'warning'],
                  ['GZ-41 20 µm', 61, 'critical'], ['GL-103 30 µm', 18, 'expired']];
    var lots = []; var dx = [], dy = [];
    for (var i = 0; i < 16; i++) {
      lots.push('L' + (140 + i));
      dx.push(+(Math.sin(i / 2.2) * 38 + i * 2.5 - 12).toFixed(1));
      dy.push(+(Math.cos(i / 3) * 24 - 8).toFixed(1));
    }
    function pick(what) {
      return function (index, ds) { ui.toast({ message: 'Would open ' + what(index, ds) }); };
    }

    var stock = ui.chart(function (t) {
      return { type: 'bar', data: {
        labels: grades.map(function (g) { return g[0]; }),
        datasets: [{ label: 'Usable metres', data: grades.map(function (g) { return g[1]; }),
          backgroundColor: grades.map(function (g) { return t.alpha(g[2], .75); }),
          hoverBackgroundColor: grades.map(function (g) { return t.color(g[2]); }),
          tipColor: grades.map(function (g) { return t.color(g[2]); }) }] },
        options: { indexAxis: 'y', plugins: { legend: { display: false } },
                   scales: { x: { beginAtZero: true, title: { display: true, text: 'm' } }, y: { grid: { display: false } } } } };
    }, { height: 220, label: 'Usable stock by grade', onPick: pick(function (i) { return 'grade ' + grades[i][0]; }),
         format: function (v) { return ui.formatNumber(v, 0) + ' m'; } });

    var usage = ui.chart(function (t) {
      return { type: 'bar', data: { labels: weeks, datasets: projects.map(function (p, i) {
        var c = t.series(i);
        return { label: p[0], data: p[1], stack: 'm', backgroundColor: ui.chartGradient(t, c, .95, .45),
                 hoverBackgroundColor: t.color(c), tipColor: t.color(c) };
      }) }, options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true,
        title: { display: true, text: 'roll-metres' } } } } };
    }, { height: 240, label: 'Usage per week by project', onPick: pick(function (i, ds) { return projects[ds][0] + ', ' + weeks[i]; }),
         format: function (v) { return ui.formatNumber(v, 1) + ' m'; } });

    var trend = ui.chart(function (t) {
      var limit = 50;
      return { type: 'line', data: { labels: lots, datasets: [
        { label: 'X shift', data: dx, borderColor: t.color('accent'), backgroundColor: ui.chartGradient(t, 'accent', .28, 0),
          fill: 'origin', pointBackgroundColor: dx.map(function (v) { return Math.abs(v) > limit ? t.color('danger') : t.color('accent'); }),
          tipColor: t.color('accent') },
        { label: 'Y shift', data: dy, borderColor: t.color('room'), pointBackgroundColor: t.color('room'), tipColor: t.color('room') },
        { label: '+ limit', data: lots.map(function () { return limit; }), borderColor: t.alpha('ok', .6), borderDash: [5, 5],
          borderWidth: 1, pointRadius: 0, pointHoverRadius: 0, tension: 0 },
        { label: '- limit', data: lots.map(function () { return -limit; }), borderColor: t.alpha('ok', .6), borderDash: [5, 5],
          borderWidth: 1, pointRadius: 0, pointHoverRadius: 0, tension: 0, fill: '-1', backgroundColor: t.alpha('ok', .06) }
      ] }, options: { plugins: { legend: { labels: { filter: function (it) { return it.text.indexOf('limit') === -1; } } } },
                      scales: { y: { title: { display: true, text: 'µm' } },
                                x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 10 } } } } };
    }, { height: 260, label: 'Edge Offset shift trend', expand: true, onPick: pick(function (i) { return 'lot ' + lots[i]; }),
         format: function (v) { return ui.formatNumber(v, 1) + ' µm'; } });

    var donut = ui.chart(function (t) {
      var parts = [['Room', 46, 'room'], ['Fridge', 31, 'fridge'], ['Freezer', 9, 'freezer'], ['Thaw penalty', 14, 'warning']];
      return { type: 'doughnut', data: { labels: parts.map(function (p) { return p[0]; }), datasets: [{
        label: 'Life lost', data: parts.map(function (p) { return p[1]; }),
        backgroundColor: parts.map(function (p) { return t.alpha(p[2], .85); }),
        hoverBackgroundColor: parts.map(function (p) { return t.color(p[2]); }),
        tipColor: parts.map(function (p) { return t.color(p[2]); }) }] },
        options: { plugins: { legend: { position: 'right' } } } };
    }, { height: 220, label: 'Life lost by source', format: function (v) { return v + ' %'; } });

    function box(title, iconName, c, sub) {
      return ui.panel({ title: title, icon: iconName, body: [sub ? el('p', { class: 'kit-note', style: { margin: '0 0 8px' }, text: sub }) : null, c.node] }).node;
    }
    return el('div', {}, [
      ui.hasChartJs() ? null : el('p', { class: 'kit-note', text: 'vendor/chart.umd.min.js was not found, so each chart shows the notice below.' }),
      el('div', { class: 'kit-grid', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))' } }, [
        box('Stock by grade', 'lots', stock, 'Bars in status colour. Click a bar.'),
        box('Usage per week', 'chart', usage, 'Stacked by project, gradient fill.'),
        box('Edge Offset trend', 'pet2edge', trend, 'Draws in point by point; out-of-limit points in red.'),
        box('Life lost by source', 'hourglass', donut, 'Condition colours.')
      ])
    ]);
  }

  /* --- Loading & empty ---------------------------------------------- */

  function loading() {
    return el('div', { class: 'kit-grid' }, [
      el('div', { class: 'panel' }, el('div', { class: 'panel-body' }, [
        el('div', { class: 'kit-row' }, [el('div', { class: 'skel circle' }), el('div', { style: { flex: 1 } }, ui.skeleton(2))]),
        ui.skeleton(4)])),
      el('div', { class: 'panel' }, el('div', { class: 'panel-body' }, el('div', { class: 'skel block' }))),
      el('div', { class: 'panel' }, ui.emptyState({ icon: 'pairs', title: 'No roll pairs yet',
        text: 'Register the first pair to start tracking its floor life.', actionLabel: 'Register pair' })),
      el('div', { class: 'panel' }, ui.emptyState({ icon: 'search', title: 'Nothing matches',
        text: 'Try fewer filters.' }))
    ]);
  }

  /* --- Typography --------------------------------------------------- */

  function typography() {
    return el('div', { class: 'kit-grid' }, [
      el('div', {}, [el('h1', { text: 'Page title 22' }), el('h2', { text: 'Section 16' }),
        el('p', { style: { color: 'var(--fg-muted)' }, text: 'Body 14 in Segoe UI Variable, muted text for secondary lines.' })]),
      el('div', {}, [
        el('div', { class: 'readout-hours', text: ui.groupDigits(1254) }),
        el('div', { class: 'mono', style: { color: 'var(--fg-muted)' }, text: '0123456789  12.5 m  182.4 mm  250 µm' })])
    ]);
  }

  /* ------------------------------------------------------------------ */

  // ui-kit.html?s=3-5 renders only sections 3..5 (0-based) - for screenshots
  var sectionRange = (location.search.match(/[?&]s=(\d+)-(\d+)/) || []).slice(1).map(Number);

  function gallery() {
    var all = gallery_();
    return sectionRange.length ? all.slice(sectionRange[0], sectionRange[1] + 1) : all;
  }

  function gallery_() {
    return [
      section('Colour tokens', tokens()),
      section('Typography & numbers', typography()),
      section('Panels', panels()),
      section('Status LEDs', leds()),
      section('Buttons', buttons()),
      section('Choices: segmented, checkbox, switch', choices()),
      section('Instrument fields', fields()),
      section('Status chips & condition badges', chips()),
      section('KPI tiles', kpis()),
      section('Life bars', bars()),
      section('Hourglass', el('div', { style: { display: 'grid', gap: '20px' } }, [
        hourglassLab(),
        labelled('Status × condition (room runs, fridge trickles, freezer frozen)', hourglassMatrix()),
        labelled('Mini (32 px, static) and urgent-list rows', hourglassMinis())
      ])),
      section('Film roll, lot tags, pair plate', rollsDemo(),
        'The roll seen end-on: wound radius = remaining length (area-true), film = status colour. Hover spins it.'),
      section('Life readout', readoutsDemo(), 'Text only updates each second; nothing re-renders.'),
      section('Charts (Chart.js, shared theme)', charts(),
        'One theme config in js/ui/charts.js: token colours, gradients, draw-in, panel-style tooltip, click to open, full screen.'),
      section('Heatmap', heatDemo(), 'Weekday x hour. Strength is the opacity of a colour layer; hover or focus a cell for the card.'),
      section('Data table', table(), 'Sticky header, hover row, selected row (accent bar). Click a row to select.'),
      section('Tabs', tabsDemo()),
      section('Dialog, toast, tooltip, menu', overlays()),
      section('Skeletons & empty states', loading())
    ];
  }

  var root = document.getElementById('kitRoot');
  var mode = 'dark';

  function render() {
    readouts = [];
    root.className = 'kit-root' + (mode === 'all' ? ' all' : '');
    if (mode === 'all') {
      document.documentElement.removeAttribute('data-theme');
      ui.mount(root, THEMES.map(function (t) {
        return el('div', { class: 'theme-scope', 'data-theme': t[0] }, [
          el('div', { class: 'kit-col-title', text: t[1] })].concat(gallery()));
      }));
    } else {
      document.documentElement.setAttribute('data-theme', mode);
      ui.mount(root, (sectionRange.length ? [] : [section('Contrast (WCAG AA, computed from the live tokens)', contrastTable())]).concat(gallery()));
    }
    ui.stagger(root);
  }

  function setMotion(reduce) {
    if (reduce) document.documentElement.setAttribute('data-motion', 'reduce');
    else document.documentElement.removeAttribute('data-motion');
    try { localStorage.setItem('abf.kit.motion', reduce ? 'reduce' : 'full'); } catch (e) { /* private mode */ }
  }

  function bar() {
    var themeSeg = ui.segmented({ label: 'Theme', value: mode, options: [
      { value: 'dark', label: 'Dark', icon: 'moon' }, { value: 'light', label: 'Light', icon: 'sun' },
      { value: 'hc', label: 'High contrast', icon: 'contrast' }, { value: 'all', label: 'All three', icon: 'grid' }],
      onChange: function (v) { mode = v; try { localStorage.setItem('abf.kit.mode', v); } catch (e) { /* */ } render(); } });
    var reduce = document.documentElement.getAttribute('data-motion') === 'reduce';
    ui.mount(document.getElementById('kitBar'), [
      el('h1', {}, [ui.icon('logo', 20), el('span', { text: 'ABF Tracker · UI kit' })]),
      el('div', { class: 'spacer' }),
      themeSeg.node,
      ui.toggle({ kind: 'switch', label: 'Reduce motion', checked: reduce, onChange: setMotion }).node,
      el('a', { class: 'btn btn-sm', href: 'index.html', text: 'Open app' })
    ]);
  }

  try {
    mode = localStorage.getItem('abf.kit.mode') || 'dark';
    // ui-kit.html?mode=light (or dark | hc | all) - handy for screenshots
    var qm = (location.search.match(/[?&]mode=(\w+)/) || [])[1];
    if (qm) mode = qm;
    if (/[?&]motion=reduce/.test(location.search)) document.documentElement.setAttribute('data-motion', 'reduce');
    if (localStorage.getItem('abf.kit.motion') === 'reduce') document.documentElement.setAttribute('data-motion', 'reduce');
  } catch (e) { /* private mode */ }
  bar();
  render();

  // one ticker, text only
  setInterval(function () {
    readouts.forEach(function (r) {
      r.hours = Math.max(0, r.hours - 1 / 3600);
      r.ro.update({ hours: r.hours });
    });
  }, 1000);
})();
