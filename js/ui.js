/**
 * ABF Tracker v2 - ui.js
 *
 * Shared UI helpers: escaping, DOM building, inline SVG icons, formatting,
 * toasts, dialogs, empty states and skeletons.
 *
 * Rule: user text never reaches innerHTML. Use el()/text() or esc().
 */
window.ABF = window.ABF || {};
window.ABF.ui = (function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Escaping and DOM building
   * ------------------------------------------------------------------ */

  /** Escape text for the rare case where a string must go into markup. */
  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /**
   * Build an element.
   * el('div', {class: 'card', dataset: {action: 'x'}}, ['text', childEl])
   * Text children are set with textContent, so they can never inject markup.
   */
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (key) {
      var v = attrs[key];
      if (v === null || v === undefined || v === false) return;
      if (key === 'class') node.className = v;
      else if (key === 'text') node.textContent = v;
      else if (key === 'html') node.innerHTML = v;       // static markup only
      else if (key === 'dataset') Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; });
      else if (key === 'style') Object.keys(v).forEach(function (s) { node.style[s] = v[s]; });
      else if (key.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(key.slice(2), v);
      else if (v === true) node.setAttribute(key, '');
      else node.setAttribute(key, v);
    });
    append(node, children);
    return node;
  }

  /** Append children. Nested arrays are flattened, so callers can group freely. */
  function append(parent, children) {
    if (children === null || children === undefined) return parent;
    (Array.isArray(children) ? children : [children]).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) return append(parent, c);
      parent.appendChild(typeof c === 'object' && c.nodeType ? c : document.createTextNode(String(c)));
    });
    return parent;
  }

  /** Replace everything inside a node. */
  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  function mount(node, children) { return append(clear(node), children); }

  /* ------------------------------------------------------------------ *
   * Icons - inline SVG, no emojis (spec §16)
   * ------------------------------------------------------------------ */

  var PATHS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    pairs: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    lots: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12"/>',
    pet2edge: '<rect x="3" y="4" width="18" height="16" rx="1"/><rect x="7" y="8" width="10" height="8" rx="1"/><path d="M12 2v2M12 20v2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H1a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 2.6 7a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 7 2.6 1.7 1.7 0 0 0 8.1 1V1a2 2 0 1 1 4 0v.1A1.7 1.7 0 0 0 15 2.6h.1a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1h.1a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v5M12 18h.01"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
    download: '<path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M4 21h16"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h7V3M8 21v-7h8v7"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5"/>',
    contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    logo: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M8 15h8"/>',
    inbox: '<path d="M3 12h5l2 3h4l2-3h5"/><path d="M5 5h14l2 7v7H3v-7z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    archive: '<path d="M3 3h18v4H3zM5 7v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7"/><path d="M10 12h4"/>',
    restore: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.7 2.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 3"/>',
    edit: '<path d="M17 3l4 4L7 21H3v-4z"/>',
    move: '<path d="M5 9l-3 3 3 3"/><path d="M2 12h14"/><path d="M19 15l3-3-3-3"/><path d="M22 12H8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    filter: '<path d="M3 4h18l-7 8v6l-4 2V12z"/>',
    trash: '<path d="M4 6h16M9 6V4h6v2"/><path d="M6 6v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6"/><path d="M10 10v6M14 10v6"/>',
    snowflake: '<path d="M12 2v20M17 5l-5 5-5-5M17 19l-5-5-5 5M2 12h20M5 7l5 5-5 5M19 7l-5 5 5 5"/>',
    thermometer: '<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>',
    home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    chevron_left: '<path d="M15 18l-6-6 6-6"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'
  };

  /** Inline SVG icon element. `name` must be one of PATHS - never user text. */
  function icon(name, size) {
    var s = size || 18;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', s);
    svg.setAttribute('height', s);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = PATHS[name] || PATHS.alert; // static strings from this file
    return svg;
  }

  /* ------------------------------------------------------------------ *
   * Formatting (display only - never used for storage)
   * ------------------------------------------------------------------ */

  var VIENNA = 'Europe/Vienna';

  /** dd.mm.yyyy HH:MM in Europe/Vienna, 24 h (spec §"Domain"). */
  function formatTs(ts) {
    if (!ts) return '-';
    var d = (ts instanceof Date) ? ts : new Date(typeof ts === 'number' ? ts : String(ts));
    if (isNaN(d.getTime())) return '-';
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: VIENNA, day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(d).reduce(function (o, p) { o[p.type] = p.value; return o; }, {});
    return parts.day + '.' + parts.month + '.' + parts.year + ' ' + parts.hour + ':' + parts.minute;
  }

  /** dd.mm.yyyy without the time. */
  function formatDate(ts) {
    var s = formatTs(ts);
    return s === '-' ? s : s.slice(0, 10);
  }

  /** A duration in hours as "12 d 7 h" / "7 h 30 min" / "45 min". */
  function formatDurationH(hours) {
    if (!isFinite(hours)) return '-';
    if (hours < 0) hours = 0;
    if (hours < 1) return Math.round(hours * 60) + ' min';
    if (hours < 48) {
      var h = Math.floor(hours);
      var m = Math.round((hours - h) * 60);
      return m ? h + ' h ' + m + ' min' : h + ' h';
    }
    var days = Math.floor(hours / 24);
    var rem = Math.round(hours - days * 24);
    return rem ? days + ' d ' + rem + ' h' : days + ' d';
  }

  /** Thousands-separated number with fixed decimals. */
  function formatNumber(value, decimals) {
    if (!isFinite(value)) return '-';
    return new Intl.NumberFormat('en-GB', {
      minimumFractionDigits: decimals || 0, maximumFractionDigits: (decimals === undefined) ? 0 : decimals
    }).format(value);
  }

  function formatMetres(value) {
    return isFinite(value) ? formatNumber(value, 1) + ' m' : '-';
  }

  function formatPct(value) {
    return isFinite(value) ? formatNumber(value, 1) + ' %' : '-';
  }

  /**
   * Split a duration in hours into whole days, hours, minutes and seconds,
   * for a live countdown. Negative input reads as all zeros.
   */
  function countdownParts(hours) {
    var total = Math.max(0, Math.floor((isFinite(hours) ? hours : 0) * 3600));
    return {
      days: Math.floor(total / 86400),
      hours: Math.floor((total % 86400) / 3600),
      minutes: Math.floor((total % 3600) / 60),
      seconds: total % 60,
      total_seconds: total
    };
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /**
   * A live countdown: days, hours, minutes, seconds in separate cells so the
   * numbers do not jump as they change width. Call update(hours) each second.
   */
  function countdown(hours) {
    var cells = {};
    function cell(key, label) {
      cells[key] = el('span', { class: 'cd-value tnum', text: '00' });
      return el('span', { class: 'cd-unit' }, [
        cells[key], el('span', { class: 'cd-label', text: label })
      ]);
    }
    var node = el('div', { class: 'countdown', role: 'timer', 'aria-live': 'off' }, [
      cell('days', 'days'), el('span', { class: 'cd-sep', text: ':' }),
      cell('hours', 'hrs'), el('span', { class: 'cd-sep', text: ':' }),
      cell('minutes', 'min'), el('span', { class: 'cd-sep', text: ':' }),
      cell('seconds', 'sec')
    ]);

    function update(nextHours) {
      var p = countdownParts(nextHours);
      cells.days.textContent = String(p.days);
      cells.hours.textContent = pad2(p.hours);
      cells.minutes.textContent = pad2(p.minutes);
      cells.seconds.textContent = pad2(p.seconds);
      node.classList.toggle('spent', p.total_seconds === 0);
      node.setAttribute('aria-label', p.days + ' days ' + p.hours + ' hours ' +
                        p.minutes + ' minutes ' + p.seconds + ' seconds left');
    }
    update(hours);
    return { node: node, update: update };
  }

  /**
   * An hourglass whose sand shows how much floor life is left: the top bulb
   * empties as the bottom fills, with a thin stream while any life remains.
   * `update(pct)` moves the sand; the status tints it.
   */
  function hourglass(pct, status) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 140');
    svg.setAttribute('class', 'hourglass');
    svg.setAttribute('role', 'img');

    function add(tag, attrs, parent) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      (parent || svg).appendChild(n);
      return n;
    }

    // Clip the sand to the glass outline so it can never spill.
    var defs = add('defs', {});
    var clip = add('clipPath', { id: 'hg-top-' + Math.random().toString(36).slice(2) }, defs);
    add('path', { d: 'M22 16 H78 L54 66 H46 Z' }, clip);
    var clipBottom = add('clipPath', { id: 'hg-bot-' + Math.random().toString(36).slice(2) }, defs);
    add('path', { d: 'M46 74 H54 L78 124 H22 Z' }, clipBottom);

    // Frame
    add('rect', { x: 16, y: 8, width: 68, height: 8, rx: 4, class: 'hg-frame' });
    add('rect', { x: 16, y: 124, width: 68, height: 8, rx: 4, class: 'hg-frame' });
    add('path', { d: 'M22 16 H78 L54 66 V74 L78 124 H22 L46 74 V66 Z', class: 'hg-glass' });

    // Sand
    var topSand = add('rect', { x: 20, y: 16, width: 60, height: 50,
                                class: 'hg-sand', 'clip-path': 'url(#' + clip.id + ')' });
    var bottomSand = add('rect', { x: 20, y: 74, width: 60, height: 50,
                                   class: 'hg-sand', 'clip-path': 'url(#' + clipBottom.id + ')' });
    var stream = add('rect', { x: 49, y: 64, width: 2, height: 12, class: 'hg-stream' });

    function update(nextPct) {
      var p = Math.max(0, Math.min(100, isFinite(nextPct) ? nextPct : 0));
      // Top bulb holds what is left; it drains from its own top edge.
      var topH = 50 * (p / 100);
      topSand.setAttribute('y', 66 - topH);
      topSand.setAttribute('height', topH);
      // Bottom bulb holds what is spent; it piles up from the base.
      var botH = 50 * (1 - p / 100);
      bottomSand.setAttribute('y', 124 - botH);
      bottomSand.setAttribute('height', botH);
      stream.style.display = (p > 0 && p < 100) ? '' : 'none';
      svg.setAttribute('aria-label', Math.round(p) + ' % of floor life left');
    }

    svg.setAttribute('class', 'hourglass hg-' + (status || 'ok'));
    update(pct);
    return { node: svg, update: update };
  }

  var STATUS_LABEL = {
    ok: 'OK', warning: 'Warning', critical: 'Critical',
    expired: 'Expired', blocked: 'Blocked', neutral: 'Unknown'
  };

  var CONDITION_LABEL = { freezer: 'Freezer', fridge: 'Fridge', room: 'Room' };

  /** Status chip element. Expired rolls read "Expired" but style as blocked. */
  function statusChip(statusResult) {
    var name = (statusResult && statusResult.status) ? statusResult.status : (statusResult || 'neutral');
    var label = STATUS_LABEL[name] || STATUS_LABEL.neutral;
    if (name === 'blocked' && statusResult && statusResult.expired) label = 'Expired';
    return el('span', { class: 'chip ' + name, text: label });
  }

  /* ------------------------------------------------------------------ *
   * Toasts
   * ------------------------------------------------------------------ */

  /**
   * Show a toast. Every error must also be logged and shown inline by the
   * caller - a toast alone is not enough (spec §"Code quality").
   * @param {Object} o {message, kind, timeout_ms, actions:[{label, onClick}]}
   */
  function toast(o) {
    var opts = (typeof o === 'string') ? { message: o } : (o || {});
    var kind = opts.kind || 'info';
    var host = document.getElementById('toasts');
    if (!host) return null;

    var node = el('div', { class: 'toast ' + kind }, [
      icon(kind === 'error' ? 'alert' : kind === 'success' ? 'check' : 'inbox', 18),
      el('div', { class: 'toast-text' }, [
        el('div', { text: opts.message || '' }),
        opts.actions && opts.actions.length
          ? el('div', { class: 'toast-actions' }, opts.actions.map(function (a) {
              return el('button', {
                class: 'link', type: 'button',
                text: a.label,
                onclick: function () { dismiss(); a.onClick && a.onClick(); }
              });
            }))
          : null
      ])
    ]);

    var closeBtn = el('button', { class: 'btn-icon', type: 'button', 'aria-label': 'Dismiss',
                                  onclick: function () { dismiss(); } }, icon('close', 14));
    node.appendChild(closeBtn);
    host.appendChild(node);

    var timeout = (opts.timeout_ms !== undefined) ? opts.timeout_ms
                : (kind === 'error' ? 0 : 5000); // errors stay until dismissed
    var timer = timeout ? setTimeout(dismiss, timeout) : null;

    function dismiss() {
      if (timer) clearTimeout(timer);
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    return { dismiss: dismiss };
  }

  function toastError(message, error) {
    if (error) console.error('ABF:', message, error);
    return toast({ message: message, kind: 'error' });
  }

  /* ------------------------------------------------------------------ *
   * Dialogs
   * ------------------------------------------------------------------ */

  /**
   * Open a modal. Returns a promise resolving to the value passed by an
   * action button, or null when cancelled (Esc, backdrop, Cancel).
   * @param {Object} o {title, body (Node), actions:[{label, value, kind, validate}]}
   */
  function dialog(o) {
    return new Promise(function (resolve) {
      var host = document.getElementById('dialogHost');
      var dlg = el('dialog', { class: 'modal', 'aria-label': o.title || 'Dialog' });
      var settled = false;

      function close(value) {
        if (settled) return;
        settled = true;
        dlg.close();
        if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
        resolve(value === undefined ? null : value);
      }

      var head = el('div', { class: 'modal-head' }, [
        el('h2', { text: o.title || '' }),
        el('button', { class: 'btn-icon', type: 'button', 'aria-label': 'Close',
                       onclick: function () { close(null); } }, icon('close', 16))
      ]);

      var body = el('div', { class: 'modal-body' }, o.body || null);

      var actions = (o.actions || [{ label: 'Close', value: null }]).map(function (a) {
        return el('button', {
          class: a.kind === 'primary' ? 'btn-primary' : a.kind === 'danger' ? 'btn-danger' : 'btn',
          type: 'button', text: a.label,
          onclick: function () {
            if (a.validate) {
              var problem = a.validate();
              if (problem) return; // the validator shows the inline message
            }
            close(a.value === undefined ? true : (typeof a.value === 'function' ? a.value() : a.value));
          }
        });
      });

      dlg.appendChild(head);
      dlg.appendChild(body);
      dlg.appendChild(el('div', { class: 'modal-foot' }, actions));

      // Esc closes (spec §16). `cancel` fires for Esc and for the backdrop.
      dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(null); });

      host.appendChild(dlg);
      dlg.showModal();
      var first = dlg.querySelector('input, select, textarea, .btn-primary, button');
      if (first) first.focus();
    });
  }

  /** Yes/no confirmation. Resolves true or false. */
  function confirm(o) {
    var opts = (typeof o === 'string') ? { message: o } : (o || {});
    return dialog({
      title: opts.title || 'Please confirm',
      body: el('p', { text: opts.message || '' }),
      actions: [
        { label: opts.cancelLabel || 'Cancel', value: false },
        { label: opts.confirmLabel || 'Confirm', value: true, kind: opts.danger ? 'danger' : 'primary' }
      ]
    }).then(function (v) { return v === true; });
  }

  /**
   * Ask for a mandatory reason (spec §12: every correction needs one).
   * Resolves the reason string, or null if cancelled.
   */
  function promptReason(o) {
    var opts = o || {};
    var input = el('textarea', { rows: 3, id: 'reasonInput', placeholder: 'Why is this change needed?' });
    var error = el('div', { class: 'error', hidden: true, text: 'A reason is required.' });
    var field = el('div', { class: 'field' }, [
      el('label', { for: 'reasonInput', text: 'Reason' }), input, error
    ]);

    return dialog({
      title: opts.title || 'Reason required',
      body: el('div', {}, [opts.message ? el('p', { text: opts.message }) : null, field]),
      actions: [
        { label: 'Cancel', value: null },
        {
          label: opts.confirmLabel || 'Save', kind: 'primary',
          value: function () { return input.value.trim(); },
          validate: function () {
            var empty = input.value.trim() === '';
            error.hidden = !empty;
            field.classList.toggle('invalid', empty);
            if (empty) input.focus();
            return empty;
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------ *
   * Empty states and skeletons
   * ------------------------------------------------------------------ */

  function emptyState(o) {
    return el('div', { class: 'empty' }, [
      el('div', { class: 'empty-icon' }, icon(o.icon || 'inbox', 40)),
      el('h2', { text: o.title || 'Nothing here yet' }),
      o.text ? el('p', { text: o.text }) : null,
      o.actionLabel ? el('button', {
        class: 'btn-primary', type: 'button', text: o.actionLabel,
        onclick: o.onAction || function () {}
      }) : null
    ]);
  }

  function skeleton(rows) {
    var n = rows || 5;
    var kids = [];
    for (var i = 0; i < n; i++) {
      kids.push(el('div', { class: 'skeleton-row', style: { width: (60 + (i % 4) * 12) + '%' } }));
    }
    return el('div', { class: 'skeleton' }, kids);
  }

  /** Page header with a title, optional subtitle and right-aligned actions. */
  function pageHead(title, subtitle, actions) {
    return el('div', { class: 'page-head' }, [
      el('div', {}, [
        el('h1', { text: title }),
        subtitle ? el('div', { class: 'page-sub', text: subtitle }) : null
      ]),
      el('div', { class: 'spacer' }),
      actions || null
    ]);
  }

  /** Initials for the user avatar, e.g. "Prince Khurana" -> "PK". */
  function initials(name) {
    return String(name || '?').trim().split(/\s+/).slice(0, 2)
      .map(function (w) { return w[0].toUpperCase(); }).join('');
  }

  /* ------------------------------------------------------------------ *
   * Condition badges and tabs (M4)
   * ------------------------------------------------------------------ */

  var CONDITION_ICON = { freezer: 'snowflake', fridge: 'thermometer', room: 'home' };

  /** Coloured badge for a storage condition. */
  function conditionBadge(condition) {
    return el('span', { class: 'cond-badge ' + (condition || '') }, [
      icon(CONDITION_ICON[condition] || 'alert', 14),
      el('span', { text: CONDITION_LABEL[condition] || condition || '-' })
    ]);
  }

  /**
   * Reusable tab bar. Returns {node, setActive}.
   * @param {Array} items [{key, label, icon?}]
   * @param {Function} onChange(key)
   */
  function tabs(items, onChange) {
    var bar = el('div', { class: 'tab-bar', role: 'tablist' });
    var activeKey = items.length ? items[0].key : null;

    items.forEach(function (item) {
      var btn = el('button', {
        class: 'tab-btn', type: 'button', role: 'tab',
        'aria-selected': item.key === activeKey ? 'true' : 'false',
        dataset: { tabKey: item.key },
        onclick: function () { setActive(item.key); onChange(item.key); }
      }, [
        item.icon ? icon(item.icon, 14) : null,
        el('span', { text: item.label })
      ]);
      bar.appendChild(btn);
    });

    function setActive(key) {
      activeKey = key;
      var btns = bar.querySelectorAll('.tab-btn');
      for (var i = 0; i < btns.length; i++) {
        var k = btns[i].dataset.tabKey;
        btns[i].classList.toggle('active', k === key);
        btns[i].setAttribute('aria-selected', k === key ? 'true' : 'false');
      }
    }

    return { node: bar, setActive: setActive };
  }

  return {
    esc: esc, el: el, append: append, clear: clear, mount: mount,
    icon: icon, ICONS: Object.keys(PATHS),
    formatTs: formatTs, formatDate: formatDate, formatDurationH: formatDurationH,
    formatNumber: formatNumber, formatMetres: formatMetres, formatPct: formatPct,
    countdownParts: countdownParts, countdown: countdown, hourglass: hourglass,
    STATUS_LABEL: STATUS_LABEL, CONDITION_LABEL: CONDITION_LABEL, statusChip: statusChip,
    conditionBadge: conditionBadge, tabs: tabs,
    toast: toast, toastError: toastError,
    dialog: dialog, confirm: confirm, promptReason: promptReason,
    emptyState: emptyState, skeleton: skeleton, pageHead: pageHead, initials: initials
  };
})();
