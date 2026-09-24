/**
 * ABF Tracker v2 - ui.js
 *
 * Shared UI helpers and the "Mission Control" component set: escaping, DOM
 * building, inline SVG icons, formatting, motion helpers, panel, LED,
 * buttons, segmented control, instrument field, KPI tile, life bar,
 * hourglass, life readout, tabs, dialog, toast, tooltip card, menu,
 * empty states and skeletons. ui-kit.html shows every one of them.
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
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4-6"/><path d="M12 18h.01"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    chevron_down: '<path d="m6 9 6 6 6-6"/>',
    chevron_right: '<path d="m9 6 6 6-6 6"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    motion: '<path d="M3 8h10M3 12h14M3 16h8"/><path d="M17 8h4M19 16h2"/>',
    hourglass: '<path d="M6 3h12M6 21h12"/><path d="M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>',
    ruler: '<path d="M3 17 17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
    split: '<path d="M6 3v6a6 6 0 0 0 6 6h0a6 6 0 0 1 6 6v0"/><path d="M18 3v6a6 6 0 0 1-3 5.2"/>'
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

  /* ------------------------------------------------------------------ *
   * Motion helpers
   *
   * Everything that moves checks reducedMotion() first. Two sources:
   * the OS setting, and the per-user toggle (data-motion on <html>).
   * ------------------------------------------------------------------ */

  function reducedMotion() {
    if (document.documentElement.getAttribute('data-motion') === 'reduce') return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /**
   * Pause CSS animations while a node is off-screen. One shared observer;
   * nodes that left the DOM are dropped every so often so it never leaks.
   */
  var offscreenIO = null;
  var offscreenNodes = [];
  function watchOffscreen(node) {
    if (!node || !('IntersectionObserver' in window)) return node;
    if (!offscreenIO) {
      offscreenIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { e.target.classList.toggle('offscreen', !e.isIntersecting); });
      }, { rootMargin: '80px' });
    }
    offscreenIO.observe(node);
    offscreenNodes.push(node);
    if (offscreenNodes.length % 64 === 0) {
      offscreenNodes = offscreenNodes.filter(function (n) {
        if (n.isConnected) return true;
        offscreenIO.unobserve(n);
        return false;
      });
    }
    return node;
  }

  /** Stagger the entrance of a container's children, 40 ms apart. */
  function stagger(container) {
    var kids = container.children;
    for (var i = 0; i < kids.length; i++) kids[i].style.setProperty('--i', Math.min(i, 14));
    container.classList.add('stagger');
    return container;
  }

  /** Replace a container's content with a short fade (tab panels). */
  function fadeSwap(container, children) {
    mount(container, children);
    container.classList.remove('fade-in');
    void container.offsetWidth; // restart the animation
    container.classList.add('fade-in');
    return container;
  }

  /** Count a number up from 0 on first paint. Text only. */
  function countUp(node, to, opts) {
    var o = opts || {};
    var fmt = o.format || function (v) { return formatNumber(v, o.decimals || 0); };
    if (!isFinite(to) || reducedMotion() || o.animate === false) { node.textContent = fmt(to); return; }
    var dur = o.duration || 900;
    var from = o.from || 0;
    var t0 = null;
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / dur);
      var eased = 1 - Math.pow(1 - k, 3);
      node.textContent = fmt(from + (to - from) * eased);
      if (k < 1) requestAnimationFrame(step);
    }
    node.textContent = fmt(from);
    requestAnimationFrame(step);
  }

  /** 12345 -> "12 345" with a narrow no-break space, for big readouts. */
  function groupDigits(n) {
    return String(Math.floor(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  /* ------------------------------------------------------------------ *
   * Status
   * ------------------------------------------------------------------ */

  var STATUS_LABEL = {
    ok: 'OK', warning: 'Warning', critical: 'Critical',
    expired: 'Expired', blocked: 'Blocked', neutral: 'Unknown'
  };

  var CONDITION_LABEL = { freezer: 'Freezer', fridge: 'Fridge', room: 'Room' };

  /**
   * THE one place that decides which status the UI shows.
   *
   * domain.statusFor() returns {status, expired, blocked, blocked_by_length}
   * and reports an expired roll as status 'blocked' with expired: true.
   * The UI splits that: expired -> 'expired' (red), blocked by length only
   * -> 'blocked' (grey, lock). A roll that is both expired and too short
   * shows Expired. Every view passes its statusFor() result through here.
   *
   * @param {Object|string} stats a statusFor() result, or a status name
   * @returns {string} ok | warning | critical | expired | blocked | neutral
   */
  function displayStatus(stats) {
    if (!stats) return 'neutral';
    if (typeof stats === 'string') return stats;
    if (stats.expired) return 'expired';
    if (stats.blocked || stats.blocked_by_length) return 'blocked';
    return stats.status || 'neutral';
  }

  /** Status chip. Accepts a status name or a statusFor() result. Blocked gets a lock. */
  function statusChip(statusResult) {
    var name = displayStatus(statusResult);
    var label = STATUS_LABEL[name] || STATUS_LABEL.neutral;
    return el('span', { class: 'chip ' + name + (name === 'blocked' ? ' has-icon' : '') }, [
      name === 'blocked' ? icon('lock', 11) : null,
      label
    ]);
  }

  /** A small status light. Critical and Expired pulse. */
  function led(status, label) {
    var s = displayStatus(status);
    var live = s === 'critical' || s === 'expired';
    var node = el('span', { class: 'led ' + s + (live ? ' live' : ''), 'aria-hidden': label ? null : 'true' });
    if (label) { node.setAttribute('role', 'img'); node.setAttribute('aria-label', label); }
    return live ? watchOffscreen(node) : node;
  }

  /* ------------------------------------------------------------------ *
   * Panel
   * ------------------------------------------------------------------ */

  /**
   * A console panel: title bar (icon, uppercase label, optional LED,
   * actions) and a body. Returns {node, body, setStatus}.
   * @param {Object} o {title, icon, status, actions, body, cls, flush, glow, tag}
   */
  function panel(o) {
    o = o || {};
    var ledHost = el('span', { class: 'panel-led' });
    var head = (o.title || o.actions) ? el('div', { class: 'panel-head' }, [
      o.icon ? el('span', { class: 'panel-icon' }, icon(o.icon, 16)) : null,
      o.title ? el('h2', { class: 'panel-title', text: o.title }) : null,
      ledHost,
      o.actions ? el('div', { class: 'panel-actions' }, o.actions) : null
    ]) : null;
    var body = el('div', { class: 'panel-body' + (o.flush ? ' flush' : '') }, o.body || null);
    var node = el(o.tag || 'section', {
      class: 'panel' + (o.cls ? ' ' + o.cls : ''),
      'aria-label': o.title || null
    }, [head, body]);

    function setStatus(status) {
      var s = status ? displayStatus(status) : null;
      mount(ledHost, s ? led(s, STATUS_LABEL[s]) : null);
      if (o.glow && (s === 'critical' || s === 'expired')) node.setAttribute('data-status', s);
      else node.removeAttribute('data-status');
    }
    if (o.status) setStatus(o.status);
    return { node: node, body: body, setStatus: setStatus };
  }

  /* ------------------------------------------------------------------ *
   * Buttons and choices
   * ------------------------------------------------------------------ */

  /**
   * button('Save', {kind: 'primary'|'danger'|'ghost', icon, size: 'sm'|'lg',
   *                 dataset, disabled, onClick, title, ariaLabel})
   */
  function button(label, o) {
    o = o || {};
    var cls = { primary: 'btn-primary', danger: 'btn-danger', ghost: 'btn-ghost' }[o.kind] || 'btn';
    if (o.size) cls += ' btn-' + o.size;
    if (o.cls) cls += ' ' + o.cls;
    return el('button', {
      class: cls, type: o.type || 'button', disabled: !!o.disabled,
      title: o.title || null, dataset: o.dataset || null,
      'aria-label': o.ariaLabel || null, onclick: o.onClick || null
    }, [o.icon ? icon(o.icon, 16) : null, label ? el('span', { text: label }) : null]);
  }

  var seq = 0;
  function uid(prefix) { seq += 1; return prefix + seq; }

  /**
   * Segmented control: a radio group that looks like a switch bank.
   * Arrow keys move between options (native radio behaviour).
   * @param {Object} o {label, options:[{value, label, icon, disabled}], value, onChange, name}
   */
  function segmented(o) {
    var name = o.name || uid('seg');
    var current = o.value;
    var inputs = [];
    var node = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': o.label || null });
    o.options.forEach(function (opt) {
      var input = el('input', {
        type: 'radio', name: name, value: String(opt.value),
        checked: String(opt.value) === String(current), disabled: !!opt.disabled
      });
      input.addEventListener('change', function () {
        if (!input.checked) return;
        current = opt.value;
        if (o.onChange) o.onChange(opt.value);
      });
      inputs.push(input);
      node.appendChild(el('label', { class: 'seg-opt' }, [
        input, el('span', {}, [opt.icon ? icon(opt.icon, 14) : null, opt.label])
      ]));
    });
    function set(v) {
      current = v;
      inputs.forEach(function (i) { i.checked = i.value === String(v); });
    }
    return { node: node, set: set, value: function () { return current; } };
  }

  /** A labelled checkbox or switch. kind: 'check' (default) or 'switch'. */
  function toggle(o) {
    var input = el('input', { type: 'checkbox', checked: !!o.checked, disabled: !!o.disabled,
                              role: o.kind === 'switch' ? 'switch' : null });
    if (o.onChange) input.addEventListener('change', function () { o.onChange(input.checked); });
    var node = el('label', { class: o.kind === 'switch' ? 'switch' : 'check' }, [input, el('span', { text: o.label })]);
    return { node: node, input: input };
  }

  /* ------------------------------------------------------------------ *
   * Instrument field
   * ------------------------------------------------------------------ */

  /**
   * A labelled input that looks like an instrument readout: dark well,
   * mono digits, unit inside the field, validity edge line and message.
   * Returns {node, input, setState(state, message), value()}.
   * @param {Object} o {label, id, name, type, value, unit, hint, placeholder,
   *                    mono, min, max, step, inputmode, required, disabled,
   *                    options:[{value,label}], multiline, cls}
   */
  function field(o) {
    o = o || {};
    var id = o.id || uid('fld');
    var msgId = id + '-msg';
    var mono = o.mono !== undefined ? o.mono : (o.type === 'number' || !!o.unit);
    var control;
    if (o.options) {
      control = el('select', { id: id, name: o.name || null, class: 'ifield-input' },
        o.options.map(function (opt) {
          return el('option', { value: opt.value, text: opt.label,
                                selected: String(opt.value) === String(o.value) });
        }));
    } else if (o.multiline) {
      control = el('textarea', { id: id, name: o.name || null, class: 'ifield-input', rows: o.rows || 3,
                                 placeholder: o.placeholder || null });
      if (o.value !== undefined) control.value = o.value;
    } else {
      control = el('input', {
        id: id, name: o.name || null, type: o.type || 'text',
        class: 'ifield-input' + (mono ? ' mono' : ''),
        value: o.value !== undefined && o.value !== null ? String(o.value) : null,
        placeholder: o.placeholder || null, min: o.min, max: o.max, step: o.step,
        inputmode: o.inputmode || (o.type === 'number' ? 'decimal' : null),
        required: !!o.required, autocomplete: 'off'
      });
    }
    control.setAttribute('aria-describedby', msgId);
    var msg = el('div', { class: 'ifield-msg', id: msgId, 'aria-live': 'polite' }, o.hint || null);
    var node = el('div', { class: 'ifield' + (o.cls ? ' ' + o.cls : '') }, [
      el('label', { class: 'ifield-label', for: id }, [
        o.label || '',
        o.unit ? el('span', { class: 'sr-only', text: ' (' + o.unit + ')' }) : null
      ]),
      el('div', { class: 'ifield-box' }, [
        control,
        o.unit ? el('span', { class: 'ifield-unit', text: o.unit, 'aria-hidden': 'true' }) : null
      ]),
      msg
    ]);
    if (o.disabled) { control.disabled = true; node.classList.add('is-disabled'); }

    function setState(state, message) {
      node.classList.toggle('is-valid', state === 'valid');
      node.classList.toggle('is-invalid', state === 'invalid');
      control.setAttribute('aria-invalid', state === 'invalid' ? 'true' : 'false');
      clear(msg);
      if (message) {
        append(msg, [icon(state === 'invalid' ? 'alert' : 'check', 14), el('span', { text: message })]);
      } else if (o.hint) {
        msg.textContent = o.hint;
      }
    }
    return { node: node, input: control, setState: setState, value: function () { return control.value; } };
  }

  /* ------------------------------------------------------------------ *
   * KPI tile, life bar
   * ------------------------------------------------------------------ */

  /**
   * KPI tile with a count-up on first paint.
   * @param {Object} o {label, value, status, icon, sub, href, decimals, animate}
   */
  function kpiTile(o) {
    var st = o.status || 'neutral';
    var valueEl = el('div', { class: 'kpi-tile-value' });
    var subEl = o.sub !== undefined ? el('div', { class: 'kpi-tile-sub', text: o.sub }) : null;
    var node = el(o.href ? 'a' : 'div', { class: 'kpi-tile ' + st, href: o.href || null }, [
      el('div', { class: 'kpi-tile-head' }, [
        el('span', { class: 'kpi-tile-label', text: o.label }),
        o.icon ? el('span', { class: 'kpi-tile-icon' }, icon(o.icon, 18)) : null
      ]),
      valueEl,
      subEl
    ]);
    function paintFlags(v) {
      node.classList.toggle('is-zero', v === 0);
      node.classList.toggle('is-live', v > 0 && (st === 'critical' || st === 'expired'));
    }
    paintFlags(o.value);
    // whole numbers group with a thin space, like every other readout
    function fmt(v) { return o.decimals ? formatNumber(v, o.decimals) : groupDigits(Math.round(v)); }
    countUp(valueEl, o.value, { format: fmt, animate: o.animate });
    function update(v, sub) {
      valueEl.textContent = fmt(v);
      if (subEl && sub !== undefined) subEl.textContent = sub;
      paintFlags(v);
    }
    return { node: node, update: update };
  }

  /**
   * Floor-life (or length) bar. The fill scales on X, so it animates on the
   * compositor. Grows in from zero on first paint.
   */
  function lifeBar(pct, status, o) {
    o = o || {};
    var extra = o.size ? ' ' + o.size : '';
    var fill = el('div', { class: 'lifebar-fill' });
    var node = el('div', {
      class: 'lifebar', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100',
      'aria-label': o.label || 'Floor life left'
    }, fill);
    function update(p, s) {
      var v = Math.max(0, Math.min(100, isFinite(p) ? p : 0));
      fill.style.transform = 'scaleX(' + (v / 100).toFixed(4) + ')';
      node.setAttribute('aria-valuenow', String(Math.round(v)));
      if (s) node.className = 'lifebar ' + displayStatus(s) + extra;
    }
    update(pct, status || 'ok');
    if (!reducedMotion()) {
      node.classList.add('is-entering');
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { node.classList.remove('is-entering'); });
      });
    }
    return { node: node, update: update };
  }

  /* ------------------------------------------------------------------ *
   * Hourglass
   *
   * Sand in the top bulb = floor life left, bottom bulb = spent. The sand
   * heights come from the real bulb outline, so half the sand looks like
   * half. Colour = status. The stream speed shows the condition: room runs,
   * fridge trickles, freezer stops and frosts over. Expired tints purple,
   * blocked turns grey with a lock.
   * ------------------------------------------------------------------ */

  var HG_GLASS = 'M24 12 C24 42 45 55 47 67 L47 73 C45 85 24 98 24 128 L76 128 C76 98 55 85 53 73 L53 67 C55 55 76 42 76 12 Z';
  var HG_TOP = 'M24 12 C24 42 45 55 47 67 L53 67 C55 55 76 42 76 12 Z';
  var HG_BOT = 'M47 73 C45 85 24 98 24 128 L76 128 C76 98 55 85 53 73 Z';
  var HG_NECK_TOP = 67, HG_NECK_BOT = 73, HG_BASE = 128, HG_H = 55;

  // Half-width of the top bulb at each row y = 12 .. 67, sampled from the
  // bezier. The bottom bulb is its mirror image.
  var HG_PROFILE = (function () {
    var w = [];
    for (var i = 0; i <= HG_H; i++) w.push(0);
    for (var t = 0; t <= 1.0001; t += 0.002) {
      var u = 1 - t;
      var x = u * u * u * 24 + 3 * u * u * t * 24 + 3 * u * t * t * 45 + t * t * t * 47;
      var y = u * u * u * 12 + 3 * u * u * t * 42 + 3 * u * t * t * 55 + t * t * t * 67;
      var row = Math.round(y - 12);
      if (row >= 0 && row <= HG_H) w[row] = Math.max(w[row], 50 - x);
    }
    for (var j = 1; j <= HG_H; j++) if (!w[j]) w[j] = w[j - 1];
    // cumulative area from the narrow end (top bulb fills up from the neck)
    // and from the wide end (bottom bulb piles up from the base)
    var fromNeck = [0], fromWide = [0];
    for (var k = 1; k <= HG_H; k++) {
      fromNeck.push(fromNeck[k - 1] + w[HG_H - k + 1]);
      fromWide.push(fromWide[k - 1] + w[k - 1]);
    }
    return { fromNeck: fromNeck, fromWide: fromWide };
  })();

  function hgHeight(fraction, cum) {
    var target = Math.max(0, Math.min(1, fraction)) * cum[HG_H];
    for (var k = 1; k <= HG_H; k++) {
      if (cum[k] >= target) {
        var prev = cum[k - 1];
        return (k - 1) + (cum[k] > prev ? (target - prev) / (cum[k] - prev) : 0);
      }
    }
    return HG_H;
  }

  function crystalPath(cx, cy, r) {
    var d = '';
    for (var a = 0; a < 3; a++) {
      var ang = a * Math.PI / 3;
      var dx = Math.cos(ang) * r, dy = Math.sin(ang) * r;
      d += 'M' + (cx - dx).toFixed(1) + ' ' + (cy - dy).toFixed(1) + 'L' + (cx + dx).toFixed(1) + ' ' + (cy + dy).toFixed(1);
    }
    return d;
  }

  /**
   * hourglass(pct, status, {condition, size: 'hero'|'card'|'mini'})
   * Returns {node, update(pct), set({pct, status, condition}), flip(), thaw()}.
   * Moving a roll out of the freezer (via set) flips the glass and melts the
   * frost on its own.
   */
  function hourglass(pct, status, opts) {
    var o = opts || {};
    var NS = 'http://www.w3.org/2000/svg';
    var id = uid('hg');
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 140');
    svg.setAttribute('role', 'img');

    function add(tag, attrs, parent) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      (parent || svg).appendChild(n);
      return n;
    }

    var defs = add('defs', {});
    add('path', { d: HG_TOP }, add('clipPath', { id: id + 't' }, defs));
    add('path', { d: HG_BOT }, add('clipPath', { id: id + 'b' }, defs));
    var grad = add('radialGradient', { id: id + 'g' }, defs);
    add('stop', { offset: '0', 'stop-color': 'currentColor', 'stop-opacity': '1' }, grad);
    add('stop', { offset: '1', 'stop-color': 'currentColor', 'stop-opacity': '0' }, grad);

    add('circle', { cx: 50, cy: 70, r: 64, class: 'hg-halo', fill: 'url(#' + id + 'g)' });

    var body = add('g', { class: 'hg-body' });
    add('rect', { x: 17, y: 12, width: 3, height: 116, class: 'hg-post' }, body);
    add('rect', { x: 80, y: 12, width: 3, height: 116, class: 'hg-post' }, body);
    add('path', { d: HG_GLASS, class: 'hg-glass' }, body);
    var sandTop = add('rect', { x: 20, y: HG_NECK_TOP, width: 60, height: 0,
                                class: 'hg-sand hg-sand-top', 'clip-path': 'url(#' + id + 't)' }, body);
    var sandBot = add('path', { d: '', class: 'hg-sand hg-sand-bot', 'clip-path': 'url(#' + id + 'b)' }, body);

    var stream = add('g', { class: 'hg-stream' }, body);
    var thread = add('rect', { x: 49.4, y: HG_NECK_TOP, width: 1.2, height: 0, class: 'hg-thread' }, stream);
    for (var g = 0; g < 4; g++) add('circle', { cx: 50, cy: HG_NECK_TOP - 1, r: 1.3, class: 'hg-grain' }, stream);

    var frost = add('g', { class: 'hg-frost' }, body);
    add('path', { d: HG_GLASS, class: 'hg-frost-veil' }, frost);
    add('path', {
      class: 'hg-crystal',
      d: crystalPath(31, 21, 5) + crystalPath(69, 27, 4) + crystalPath(58, 50, 2.8) +
         crystalPath(33, 116, 5) + crystalPath(66, 112, 4) + crystalPath(40, 96, 3)
    }, frost);

    add('path', { d: 'M29 18 C30 34 37 46 43 56', class: 'hg-shine' }, body);
    add('path', { d: 'M29 122 C30 108 35 98 41 89', class: 'hg-shine' }, body);
    add('path', { d: HG_GLASS, class: 'hg-edge' }, body);
    add('rect', { x: 13, y: 3, width: 74, height: 9, rx: 3, class: 'hg-cap' }, body);
    add('rect', { x: 13, y: 128, width: 74, height: 9, rx: 3, class: 'hg-cap' }, body);

    var lock = add('g', { class: 'hg-lock' }, body);
    add('path', { d: 'M44 67 v-5 a6 6 0 0 1 12 0 v5', class: 'hg-lock-shackle' }, lock);
    add('rect', { x: 40.5, y: 66, width: 19, height: 15, rx: 3, class: 'hg-lock-body' }, lock);

    var state = { pct: null, status: null, condition: null };
    var drawnPct = null;

    function draw(p) {
      var frac = p / 100;
      var hTop = hgHeight(frac, HG_PROFILE.fromNeck);
      sandTop.setAttribute('y', (HG_NECK_TOP - hTop).toFixed(2));
      sandTop.setAttribute('height', hTop.toFixed(2));

      var hBot = hgHeight(1 - frac, HG_PROFILE.fromWide);
      var pile = HG_BASE - hBot;
      var mound = (p > 0 && p < 100) ? Math.min(4, hBot * 0.4) : 0;
      sandBot.setAttribute('d', hBot <= 0.01 ? '' :
        'M20 ' + HG_BASE + ' V' + pile.toFixed(2) + ' H34 Q50 ' + (pile - 2 * mound).toFixed(2) +
        ' 66 ' + pile.toFixed(2) + ' H80 V' + HG_BASE + ' Z');

      var fall = Math.max(0, pile - mound - HG_NECK_TOP);
      thread.setAttribute('height', fall.toFixed(2));
      svg.style.setProperty('--hg-fall', fall.toFixed(1) + 'px');
    }

    function paint() {
      var s = displayStatus(state.status);
      var p = state.pct;
      // keep the transient classes (off-screen pause, flip in progress)
      var keep = ['offscreen', 'flip'].filter(function (k) { return svg.classList.contains(k); });
      svg.setAttribute('class', 'hg ' + s + ' cond-' + (state.condition || 'none') +
        ' size-' + (o.size || 'std') + (p <= 0 ? ' is-empty' : '') + (p >= 100 ? ' is-full' : '') +
        (keep.length ? ' ' + keep.join(' ') : ''));
      // redraw geometry only when the sand has visibly moved
      if (drawnPct === null || Math.abs(drawnPct - p) >= 0.05) { draw(p); drawnPct = p; }
      svg.setAttribute('aria-label', formatNumber(p, 0) + ' % of floor life left' +
        (state.condition ? ', ' + (CONDITION_LABEL[state.condition] || state.condition) : '') +
        (s === 'expired' ? ', expired' : s === 'blocked' ? ', blocked' : ''));
    }

    function set(next) {
      var prevCond = state.condition;
      if (next.pct !== undefined) state.pct = Math.max(0, Math.min(100, isFinite(next.pct) ? next.pct : 0));
      if (next.status !== undefined) state.status = next.status;
      if (next.condition !== undefined) state.condition = next.condition;
      paint();
      if (prevCond === 'freezer' && state.condition && state.condition !== 'freezer') flip();
    }

    function update(nextPct) { set({ pct: nextPct }); }

    function flip() {
      if (reducedMotion()) return;
      svg.classList.remove('flip');
      void svg.getBoundingClientRect();
      svg.classList.add('flip');
      setTimeout(function () { svg.classList.remove('flip'); }, 950);
    }

    /** Thaw penalty: a small burst of sand drops to the bottom. */
    function thaw() {
      if (reducedMotion()) return;
      var burst = add('g', { class: 'hg-burst' }, body);
      var pileTop = HG_BASE - hgHeight(1 - state.pct / 100, HG_PROFILE.fromWide);
      for (var i = 0; i < 9; i++) {
        var c = add('circle', { cx: 50 + (i % 3 - 1) * 1.5, cy: HG_NECK_TOP + 2, r: 1.5 }, burst);
        c.style.setProperty('--bx', ((i % 5) - 2) * 5 + 'px');
        c.style.setProperty('--by', Math.max(4, pileTop - HG_NECK_TOP - 4 - (i % 3) * 2) + 'px');
        c.style.animationDelay = (i * 45) + 'ms';
      }
      setTimeout(function () { if (burst.parentNode) burst.parentNode.removeChild(burst); }, 1200);
    }

    set({ pct: pct, status: status || 'ok', condition: o.condition || null });
    if (o.size !== 'mini') watchOffscreen(svg);
    return { node: svg, update: update, set: set, flip: flip, thaw: thaw };
  }

  /* ------------------------------------------------------------------ *
   * Life readout: "1 254 h :12:05 / left in FRIDGE / 63.2 % / room-eq"
   * update() changes text only - safe to call every second.
   * ------------------------------------------------------------------ */

  function lifeReadout(o) {
    o = o || {};
    var hoursEl = el('span', { class: 'readout-hours' });
    var secEl = el('span', { class: 'readout-sec', 'aria-hidden': 'true' });
    var whereEl = el('div', { class: 'readout-where' });
    var pctNum = el('span');
    var eqEl = el('b');
    var node = el('div', { class: 'readout' + (o.size === 'sm' ? ' sm' : ''), role: 'group' }, [
      el('div', { class: 'readout-main' }, [hoursEl, el('span', { class: 'readout-unit', text: 'h' }), secEl]),
      whereEl,
      el('div', { class: 'readout-stats' }, [
        el('span', { class: 'readout-pct' }, [pctNum, el('small', { text: '%' })]),
        o.roomEqH !== undefined ? el('span', { class: 'readout-eq' }, ['room-equivalent ', eqEl, ' h']) : null
      ])
    ]);
    var last = {};

    function update(n) {
      Object.keys(n || {}).forEach(function (k) { o[k] = n[k]; });
      var s = displayStatus(o.status || 'ok');
      var total = Math.max(0, Math.floor((isFinite(o.hours) ? o.hours : 0) * 3600));
      var h = Math.floor(total / 3600);
      hoursEl.textContent = groupDigits(h);
      secEl.textContent = ':' + pad2(Math.floor((total % 3600) / 60)) + ':' + pad2(total % 60);
      pctNum.textContent = formatNumber(isFinite(o.pct) ? o.pct : 0, 1);
      if (o.roomEqH !== undefined) eqEl.textContent = isFinite(o.roomEqH) ? groupDigits(o.roomEqH) : '-';

      var whereKey = s + '|' + o.condition;
      if (last.where !== whereKey) {
        last.where = whereKey;
        clear(whereEl);
        if (s === 'expired') append(whereEl, ['floor life ', el('b', { class: 'expired', text: 'SPENT' })]);
        else append(whereEl, ['left in ', el('b', { class: o.condition || '',
          text: (CONDITION_LABEL[o.condition] || '-').toUpperCase() })]);
        node.className = 'readout ' + s + (o.size === 'sm' ? ' sm' : '');
      }
      node.setAttribute('aria-label', h + ' hours left in ' + (CONDITION_LABEL[o.condition] || 'unknown') +
        ', ' + formatNumber(o.pct, 1) + ' percent of floor life');
    }
    update();
    return { node: node, update: update };
  }

  /* ------------------------------------------------------------------ *
   * Toasts
   * ------------------------------------------------------------------ */

  /**
   * Show a toast. Every error must also be logged and shown inline by the
   * caller - a toast alone is not enough (spec §"Code quality").
   * Slides in, shows a progress bar for its lifetime, pauses on hover.
   * @param {Object} o {message, kind, timeout_ms, actions:[{label, onClick}]}
   */
  function toast(o) {
    var opts = (typeof o === 'string') ? { message: o } : (o || {});
    var kind = opts.kind || 'info';
    var host = document.getElementById('toasts');
    if (!host) return null;

    var timeout = (opts.timeout_ms !== undefined) ? opts.timeout_ms
                : (kind === 'error' ? 0 : 5000); // errors stay until dismissed

    var node = el('div', { class: 'toast ' + kind, role: kind === 'error' ? 'alert' : null }, [
      icon(kind === 'error' ? 'alert' : kind === 'success' ? 'check' : kind === 'warning' ? 'alert' : 'info', 18),
      el('div', { class: 'toast-text' }, [
        el('div', { text: opts.message || '' }),
        opts.actions && opts.actions.length
          ? el('div', { class: 'toast-actions' }, opts.actions.map(function (a) {
              return el('button', {
                class: 'link', type: 'button',
                text: a.label,
                onclick: function () { dismiss(); if (a.onClick) a.onClick(); }
              });
            }))
          : null
      ]),
      el('button', { class: 'btn-icon', type: 'button', 'aria-label': 'Dismiss',
                     onclick: function () { dismiss(); } }, icon('close', 14)),
      timeout ? el('div', { class: 'toast-progress', style: { animationDuration: timeout + 'ms' } }) : null
    ]);
    host.appendChild(node);

    // hover pauses both the bar (CSS) and the timer (here)
    var remaining = timeout, startedAt = Date.now(), timer = null;
    function arm() { if (remaining > 0) { startedAt = Date.now(); timer = setTimeout(dismiss, remaining); } }
    if (timeout) {
      arm();
      node.addEventListener('mouseenter', function () {
        clearTimeout(timer); remaining -= Date.now() - startedAt;
      });
      node.addEventListener('mouseleave', arm);
    }

    var gone = false;
    function dismiss() {
      if (gone) return;
      gone = true;
      clearTimeout(timer);
      if (reducedMotion()) { remove(); return; }
      node.classList.add('leaving');
      setTimeout(remove, 190);
    }
    function remove() { if (node.parentNode) node.parentNode.removeChild(node); }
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
   * Scales and fades in over a blurred backdrop.
   * @param {Object} o {title, icon, wide, body (Node), actions:[{label, value, kind, validate}]}
   */
  function dialog(o) {
    return new Promise(function (resolve) {
      var host = document.getElementById('dialogHost') || document.body;
      var dlg = el('dialog', { class: 'modal' + (o.wide ? ' wide' : ''), 'aria-label': o.title || 'Dialog' });
      var settled = false;
      var opener = document.activeElement;

      function close(value) {
        if (settled) return;
        settled = true;
        function finish() {
          dlg.close();
          if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
          if (opener && opener.isConnected && opener.focus) opener.focus();
          resolve(value === undefined ? null : value);
        }
        if (reducedMotion()) return finish();
        dlg.classList.add('closing');
        setTimeout(finish, 140);
      }

      var head = el('div', { class: 'modal-head' }, [
        o.icon ? el('span', { class: 'panel-icon' }, icon(o.icon, 18)) : null,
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

      // Esc closes (spec §16). `cancel` fires for Esc.
      dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(null); });
      host.appendChild(dlg);
      dlg.showModal();
      var first = dlg.querySelector('.modal-body input, .modal-body select, .modal-body textarea, .btn-primary, button');
      if (first) first.focus();
    });
  }

  /** Yes/no confirmation. Resolves true or false. */
  function confirm(o) {
    var opts = (typeof o === 'string') ? { message: o } : (o || {});
    return dialog({
      title: opts.title || 'Please confirm',
      icon: opts.danger ? 'alert' : 'info',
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
    var fieldNode = el('div', { class: 'field' }, [
      el('label', { for: 'reasonInput', text: 'Reason' }), input, error
    ]);

    return dialog({
      title: opts.title || 'Reason required',
      icon: 'edit',
      body: el('div', {}, [opts.message ? el('p', { text: opts.message }) : null, fieldNode]),
      actions: [
        { label: 'Cancel', value: null },
        {
          label: opts.confirmLabel || 'Save', kind: 'primary',
          value: function () { return input.value.trim(); },
          validate: function () {
            var empty = input.value.trim() === '';
            error.hidden = !empty;
            fieldNode.classList.toggle('invalid', empty);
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

  /** The empty-state illustration: a scope with the topic icon at its core. */
  function emptyArt(iconName) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('class', 'empty-art');
    svg.setAttribute('aria-hidden', 'true');
    // static markup from this file only; iconName picks one of PATHS
    svg.innerHTML =
      '<path class="ea-grid" d="M8 60h104M60 8v104" stroke-dasharray="2 5" fill="none"/>' +
      '<circle class="ea-ring" cx="60" cy="60" r="52" stroke-opacity=".2"/>' +
      '<circle class="ea-ring" cx="60" cy="60" r="40" stroke-opacity=".35" stroke-dasharray="3 6"/>' +
      '<g class="ea-orbit"><circle class="ea-dot" cx="60" cy="8" r="3"/>' +
      '<circle class="ea-dot" cx="112" cy="60" r="2" opacity=".55"/>' +
      '<circle class="ea-dot" cx="23" cy="97" r="2" opacity=".35"/></g>' +
      '<circle class="ea-core" cx="60" cy="60" r="26"/>' +
      '<svg x="46" y="46" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      (PATHS[iconName] || PATHS.inbox) + '</svg>';
    return watchOffscreen(svg);
  }

  function emptyState(o) {
    return el('div', { class: 'empty' }, [
      emptyArt(o.icon || 'inbox'),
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
    return el('div', { class: 'skeleton', 'aria-busy': 'true', 'aria-label': 'Loading' }, kids);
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
   * Condition badges and tabs
   * ------------------------------------------------------------------ */

  var CONDITION_ICON = { freezer: 'snowflake', fridge: 'thermometer', room: 'home' };

  /** Coloured badge for a storage condition. size 'lg' for hero use. */
  function conditionBadge(condition, size) {
    return el('span', { class: 'cond-badge ' + (condition || '') + (size ? ' ' + size : '') }, [
      icon(CONDITION_ICON[condition] || 'alert', size === 'lg' ? 16 : 13),
      el('span', { text: CONDITION_LABEL[condition] || condition || '-' })
    ]);
  }

  /**
   * Tab bar with a sliding underline. Arrow keys move between tabs.
   * Returns {node, setActive}.
   * @param {Array} items [{key, label, icon?}]
   * @param {Function} onChange(key)
   */
  function tabs(items, onChange) {
    var bar = el('div', { class: 'tab-bar no-ink', role: 'tablist' });
    var ink = el('span', { class: 'tab-ink', 'aria-hidden': 'true' });
    var activeKey = items.length ? items[0].key : null;

    items.forEach(function (item) {
      bar.appendChild(el('button', {
        class: 'tab-btn', type: 'button', role: 'tab',
        dataset: { tabKey: item.key },
        onclick: function () { if (item.key !== activeKey) { setActive(item.key); onChange(item.key); } }
      }, [
        item.icon ? icon(item.icon, 14) : null,
        el('span', { text: item.label })
      ]));
    });
    bar.appendChild(ink);

    bar.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
      var btns = Array.prototype.slice.call(bar.querySelectorAll('.tab-btn'));
      var i = btns.indexOf(document.activeElement);
      if (i === -1) return;
      e.preventDefault();
      var next = e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1
               : (i + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length;
      btns[next].focus();
      btns[next].click();
    });

    function moveInk() {
      var b = bar.querySelector('.tab-btn.active');
      if (!b || !b.offsetWidth) return;
      ink.style.transform = 'translateX(' + b.offsetLeft + 'px) scaleX(' + (b.offsetWidth / 100) + ')';
    }

    function setActive(key) {
      activeKey = key;
      var btns = bar.querySelectorAll('.tab-btn');
      for (var i = 0; i < btns.length; i++) {
        var on = btns[i].dataset.tabKey === key;
        btns[i].classList.toggle('active', on);
        btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
        btns[i].setAttribute('tabindex', on ? '0' : '-1');
      }
      requestAnimationFrame(moveInk);
    }

    setActive(activeKey);
    // first placement without a slide, then let it glide
    requestAnimationFrame(function () {
      moveInk();
      requestAnimationFrame(function () { bar.classList.remove('no-ink'); });
    });
    if ('ResizeObserver' in window) new ResizeObserver(moveInk).observe(bar);

    return { node: bar, setActive: setActive };
  }

  /* ------------------------------------------------------------------ *
   * Tooltip card (one shared node) and popover menu
   * ------------------------------------------------------------------ */

  var tipNode = null;
  function tipHost() {
    if (!tipNode) {
      tipNode = el('div', { class: 'tip-card', role: 'tooltip', id: 'abfTip' });
      document.body.appendChild(tipNode);
    }
    return tipNode;
  }

  function showTip(target, content) {
    placeTip(target.getBoundingClientRect(), content);
    target.setAttribute('aria-describedby', 'abfTip');
  }

  /** Show the tooltip card above a rectangle ({left, top, right, bottom, width, height}). */
  function placeTip(r, content) {
    var t = tipHost();
    mount(t, content);
    var w = t.offsetWidth, h = t.offsetHeight;
    var left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    var top = r.top - h - 10;
    if (top < 8) top = r.bottom + 10;
    t.style.left = left + 'px';
    t.style.top = top + 'px';
    t.classList.add('show');
  }

  function hideTip(target) {
    if (tipNode) tipNode.classList.remove('show');
    if (target) target.removeAttribute('aria-describedby');
  }

  /**
   * Show a tooltip card for any element under `root` matching `selector`,
   * on hover and on keyboard focus. build(target) returns the card content.
   */
  function bindTips(root, selector, build) {
    function enter(e) {
      var t = e.target.closest && e.target.closest(selector);
      if (!t || !root.contains(t)) return;
      var content = build(t);
      if (content) showTip(t, content);
    }
    function leave(e) {
      var t = e.target.closest && e.target.closest(selector);
      if (!t) return;
      if (e.relatedTarget && t.contains(e.relatedTarget)) return;
      hideTip(t);
    }
    root.addEventListener('mouseover', enter);
    root.addEventListener('mouseout', leave);
    root.addEventListener('focusin', enter);
    root.addEventListener('focusout', leave);
  }

  /** Two-column row for a tooltip card. */
  function tipRow(label, value) {
    return el('div', { class: 'tip-row' }, [el('span', { text: label }), el('b', { text: value })]);
  }

  var openMenu = null;

  /**
   * Popover menu under an anchor button. Closes on Esc, outside click or
   * a choice. items: [{label, icon, aside, onClick} | {sep: true} | {node}]
   */
  function menu(anchor, items, head) {
    if (openMenu) { var wasSame = openMenu.anchor === anchor; openMenu.close(); if (wasSame) return null; }
    var node = el('div', { class: 'menu', role: 'menu' });
    if (head) node.appendChild(el('div', { class: 'menu-head' }, head));
    items.forEach(function (it) {
      if (it.sep) return node.appendChild(el('div', { class: 'menu-sep', role: 'separator' }));
      if (it.node) return node.appendChild(el('div', { class: 'menu-row' }, it.node));
      node.appendChild(el('button', {
        class: 'menu-item', type: 'button', role: 'menuitem',
        onclick: function () { close(); if (it.onClick) it.onClick(); }
      }, [it.icon ? icon(it.icon, 16) : null, el('span', { text: it.label }),
          it.aside ? el('span', { class: 'menu-aside', text: it.aside }) : null]));
    });
    document.body.appendChild(node);
    var r = anchor.getBoundingClientRect();
    node.style.top = (r.bottom + 8) + 'px';
    node.style.left = Math.max(8, Math.min(window.innerWidth - node.offsetWidth - 8, r.right - node.offsetWidth)) + 'px';
    anchor.setAttribute('aria-expanded', 'true');

    function onDoc(e) { if (!node.contains(e.target) && !anchor.contains(e.target)) close(); }
    function onKey(e) {
      if (e.key === 'Escape') { close(); anchor.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var list = Array.prototype.slice.call(node.querySelectorAll('.menu-item, input'));
      var i = list.indexOf(document.activeElement);
      e.preventDefault();
      var next = list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length];
      if (next) next.focus();
    }
    function close() {
      document.removeEventListener('mousedown', onDoc, true);
      document.removeEventListener('keydown', onKey, true);
      anchor.setAttribute('aria-expanded', 'false');
      if (node.parentNode) node.parentNode.removeChild(node);
      openMenu = null;
    }
    document.addEventListener('mousedown', onDoc, true);
    document.addEventListener('keydown', onKey, true);
    var first = node.querySelector('.menu-item, input');
    if (first) first.focus();
    openMenu = { anchor: anchor, close: close };
    return openMenu;
  }


  /* ------------------------------------------------------------------ *
   * Charts (Chart.js, vendor/chart.umd.min.js)
   *
   * One theme config for every chart. Colours come from the CSS tokens of
   * the element the chart sits in, so a chart follows Dark / Light / HC and
   * a nested theme scope. Tooltips are the same panel-style card as the
   * rest of the app. Bars grow from the axis, lines draw in point by point.
   * Without the vendor file, charts show a notice instead.
   * ------------------------------------------------------------------ */

  var CHART_TOKENS = ['fg', 'fg-muted', 'fg-faint', 'line', 'line-strong', 'surface', 'surface-2',
                      'accent', 'ok', 'warning', 'critical', 'expired', 'blocked', 'danger',
                      'freezer', 'fridge', 'room'];
  // categorical series order (projects, grades): distinct hues from the tokens
  var CHART_SERIES = ['accent', 'fridge', 'warning', 'freezer', 'ok', 'room', 'blocked'];

  var liveCharts = [];

  function hasChartJs() { return typeof window.Chart === 'function'; }

  function parseRgb(s) {
    var m = String(s).match(/rgba?\(([^)]+)\)/);
    if (!m) return [128, 128, 128, 1];
    var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }

  /**
   * Resolve the colour tokens in effect at `scope` (defaults to <html>).
   * Returns {rgb: {name: [r,g,b,a]}, color(name), alpha(name, a), series(i), font, mono}.
   */
  function chartTheme(scope) {
    var host = scope && scope.isConnected ? scope : document.body;
    var probe = el('i', { style: { position: 'absolute', visibility: 'hidden' } });
    host.appendChild(probe);
    var rgb = {};
    CHART_TOKENS.forEach(function (n) {
      probe.style.color = 'var(--' + n + ')';
      rgb[n] = parseRgb(getComputedStyle(probe).color);
    });
    host.removeChild(probe);
    var theme = {
      rgb: rgb,
      alpha: function (name, a) {
        var c = rgb[name] || parseRgb(name);
        return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (a === undefined ? c[3] : a) + ')';
      },
      color: function (name) { return theme.alpha(name); },
      series: function (i) { return CHART_SERIES[i % CHART_SERIES.length]; },
      font: getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'system-ui',
      mono: getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim() || 'monospace'
    };
    return theme;
  }

  /**
   * A vertical (or horizontal) gradient for a dataset fill, as a scriptable
   * option: backgroundColor: ui.chartGradient(theme, 'accent', .55, .05)
   */
  function chartGradient(theme, name, fromA, toA, horizontal) {
    return function (ctx) {
      var area = ctx.chart.chartArea;
      if (!area) return theme.alpha(name, fromA);
      var g = horizontal
        ? ctx.chart.ctx.createLinearGradient(area.left, 0, area.right, 0)
        : ctx.chart.ctx.createLinearGradient(0, area.bottom, 0, area.top);
      g.addColorStop(0, theme.alpha(name, toA));      // at the axis
      g.addColorStop(1, theme.alpha(name, fromA));
      return g;
    };
  }

  /** Line draw-in, point by point (Chart.js "progressive line"). */
  function progressiveAnimation(points) {
    var step = 900 / Math.max(1, points);
    function prevY(ctx) {
      if (ctx.index === 0) return ctx.chart.scales.y ? ctx.chart.scales.y.getPixelForValue(0) : 0;
      var meta = ctx.chart.getDatasetMeta(ctx.datasetIndex);
      var prev = meta.data[ctx.index - 1];
      return prev ? prev.getProps(['y'], true).y : 0;
    }
    return {
      x: { type: 'number', easing: 'linear', duration: step, from: NaN,
           delay: function (ctx) { if (ctx.type !== 'data' || ctx.xStarted) return 0; ctx.xStarted = true; return ctx.index * step; } },
      y: { type: 'number', easing: 'linear', duration: step, from: prevY,
           delay: function (ctx) { if (ctx.type !== 'data' || ctx.yStarted) return 0; ctx.yStarted = true; return ctx.index * step; } }
    };
  }

  function mergeDeep(target, src) {
    Object.keys(src || {}).forEach(function (k) {
      var v = src[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && typeof v !== 'function' &&
          target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
        mergeDeep(target[k], v);
      } else {
        target[k] = v;
      }
    });
    return target;
  }

  /** The panel-style tooltip, drawn in the shared tip card. */
  function chartTooltip(theme, o) {
    return function (context) {
      var tip = context.tooltip;
      if (!tip || tip.opacity === 0) { hideTip(); return; }
      var rows = (tip.dataPoints || []).map(function (dp) {
        var ds = dp.dataset;
        var swatch = ds.tipColor || (typeof ds.borderColor === 'string' ? ds.borderColor : theme.color('accent'));
        if (Array.isArray(ds.tipColor)) swatch = ds.tipColor[dp.dataIndex];
        var value = o.format ? o.format(dp.raw, dp) : dp.formattedValue;
        return el('div', { class: 'tip-row' }, [
          el('span', { class: 'tip-key' }, [el('i', { class: 'tip-swatch', style: { background: swatch } }),
            ds.label || dp.label || '']),
          el('b', { text: value })
        ]);
      });
      var r = context.chart.canvas.getBoundingClientRect();
      var x = r.left + tip.caretX, y = r.top + tip.caretY;
      placeTip({ left: x - 1, right: x + 1, top: y - 4, bottom: y + 4, width: 2, height: 8 },
        [el('div', { class: 'tip-title', text: (tip.title || []).join(' ') })].concat(rows,
          o.onPick ? [el('div', { class: 'tip-hint', text: 'Click to open' })] : []));
    };
  }

  /**
   * chart(build, {height, label, onPick, format, drawIn})
   *   build(theme) -> Chart.js config {type, data, options}. It is called
   *   again when the theme changes, so read colours from `theme`.
   *   onPick(index, datasetIndex, chart) makes points/bars clickable.
   *   format(raw, dataPoint) formats tooltip values.
   * Returns {node, chart(), refresh(), destroy()}.
   */
  function chart(build, o) {
    o = o || {};
    var box = el('div', { class: 'chart-box', style: { height: (o.height || 240) + 'px' } });
    if (!hasChartJs()) {
      mount(box, el('div', { class: 'chart-missing' }, [
        icon('chart', 20),
        el('div', {}, [el('b', { text: 'Chart library not found' }),
          el('span', { text: 'Put chart.umd.min.js (Chart.js 4) in the vendor folder.' })])
      ]));
      return { node: box, chart: function () { return null; }, refresh: function () {}, destroy: function () {} };
    }
    var canvas = el('canvas', { role: 'img', 'aria-label': o.label || 'Chart' });
    box.appendChild(canvas);
    var instance = null;
    var entry = { box: box, create: create, destroy: destroy };

    function config(animate) {
      var theme = chartTheme(box);
      var cfg = build(theme);
      var type = cfg.type;
      var scaled = type !== 'doughnut' && type !== 'pie' && type !== 'polarArea';
      var defaults = {
        responsive: true, maintainAspectRatio: false,
        color: theme.color('fg-muted'),
        font: { family: theme.font, size: 12 },
        layout: { padding: { top: 4, right: 4, bottom: 0, left: 0 } },
        interaction: { mode: type === 'line' || type === 'scatter' ? 'nearest' : 'index', intersect: type === 'scatter' },
        animation: animate ? { duration: 900, easing: 'easeOutQuart' } : false,
        plugins: {
          legend: { position: 'bottom', labels: { color: theme.color('fg-muted'), usePointStyle: true,
                    pointStyle: 'rectRounded', boxWidth: 8, boxHeight: 8, padding: 14,
                    font: { family: theme.font, size: 12 } } },
          tooltip: { enabled: false, external: chartTooltip(theme, o) }
        }
      };
      if (type === 'doughnut') defaults.cutout = '68%';
      if (animate && type === 'line' && o.drawIn !== false) {
        var n = 0;
        (cfg.data.datasets || []).forEach(function (d) { n = Math.max(n, (d.data || []).length); });
        defaults.animations = progressiveAnimation(n);
      }
      if (o.onPick) {
        defaults.onClick = function (evt, els, ch) {
          if (els && els.length) o.onPick(els[0].index, els[0].datasetIndex, ch);
        };
        defaults.onHover = function (evt, els) { canvas.style.cursor = els && els.length ? 'pointer' : 'default'; };
      }
      var options = mergeDeep(defaults, cfg.options || {});
      if (scaled) {
        options.scales = options.scales || { x: {}, y: {} };
        Object.keys(options.scales).forEach(function (k) {
          options.scales[k] = mergeDeep({
            grid: { color: theme.alpha('line'), drawTicks: false },
            border: { color: theme.alpha('line-strong') },
            ticks: { color: theme.color('fg-muted'), padding: 6, font: { family: theme.mono, size: 11 } },
            title: { color: theme.color('fg-muted'), font: { family: theme.font, size: 11 } }
          }, options.scales[k]);
        });
      }
      // datasets: rounded bars, smooth lines, visible points on hover only
      (cfg.data.datasets || []).forEach(function (d) {
        var t = d.type || type;
        if (t === 'bar' && d.borderRadius === undefined) d.borderRadius = 4;
        if (t === 'bar' && d.maxBarThickness === undefined) d.maxBarThickness = 38;
        if (t === 'line') {
          if (d.tension === undefined) d.tension = 0.3;
          if (d.pointRadius === undefined) d.pointRadius = 2.5;
          if (d.pointHoverRadius === undefined) d.pointHoverRadius = 5;
          if (d.borderWidth === undefined) d.borderWidth = 2;
        }
        if (t === 'doughnut' && d.borderColor === undefined) { d.borderColor = theme.color('surface'); d.borderWidth = 2; }
      });
      return { type: type, data: cfg.data, options: options, plugins: cfg.plugins || [] };
    }

    function create(animate) {
      if (instance) instance.destroy();
      instance = new window.Chart(canvas, config(animate));
    }

    // Create once the box is in the document (tokens need a real scope).
    var tries = 0;
    (function wait() {
      if (box.isConnected) { sweepCharts(); create(!reducedMotion()); liveCharts.push(entry); return; }
      if (++tries < 120) requestAnimationFrame(wait);
    })();

    function destroy() {
      if (instance) instance.destroy();
      instance = null;
      liveCharts = liveCharts.filter(function (e) { return e !== entry; });
    }
    return {
      node: box,
      chart: function () { return instance; },
      refresh: function () { if (instance) create(false); },
      destroy: destroy
    };
  }

  /** Destroy charts whose page was re-rendered away, so they never leak. */
  function sweepCharts() {
    liveCharts.slice().forEach(function (e) { if (!e.box.isConnected) e.destroy(); });
  }

  /** Rebuild every live chart with the current theme (call after a theme change). */
  function rethemeCharts() {
    sweepCharts();
    liveCharts.forEach(function (e) { e.create(false); });
  }

  return {
    esc: esc, el: el, append: append, clear: clear, mount: mount,
    icon: icon, ICONS: Object.keys(PATHS),
    formatTs: formatTs, formatDate: formatDate, formatDurationH: formatDurationH,
    formatNumber: formatNumber, formatMetres: formatMetres, formatPct: formatPct,
    groupDigits: groupDigits,
    countdownParts: countdownParts, countdown: countdown,
    hourglass: hourglass, lifeReadout: lifeReadout, lifeBar: lifeBar,
    STATUS_LABEL: STATUS_LABEL, CONDITION_LABEL: CONDITION_LABEL,
    displayStatus: displayStatus, statusChip: statusChip, led: led,
    conditionBadge: conditionBadge, tabs: tabs,
    panel: panel, button: button, segmented: segmented, toggle: toggle, field: field,
    kpiTile: kpiTile,
    toast: toast, toastError: toastError,
    dialog: dialog, confirm: confirm, promptReason: promptReason,
    emptyState: emptyState, skeleton: skeleton, pageHead: pageHead, initials: initials,
    bindTips: bindTips, showTip: showTip, placeTip: placeTip, hideTip: hideTip, tipRow: tipRow, menu: menu,
    chart: chart, chartTheme: chartTheme, chartGradient: chartGradient, rethemeCharts: rethemeCharts,
    hasChartJs: hasChartJs,
    reducedMotion: reducedMotion, watchOffscreen: watchOffscreen, stagger: stagger,
    fadeSwap: fadeSwap, countUp: countUp
  };
})();
