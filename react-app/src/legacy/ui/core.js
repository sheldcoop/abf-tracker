/**
 * ABF Tracker v2 - ui/core.js
 *
 * DOM building and escaping, icons, display formatting, motion helpers,
 * status (displayStatus, chip, LED, condition badge), page header.
 *
 * ABF.ui is built from five plain scripts, loaded in this order:
 *   core.js, components.js, hourglass.js, roll.js, overlays.js, charts.js
 * Each later file adds its components to ABF.ui. No modules, so it
 * still runs from file://. ui-kit.html shows every component.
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

  /* Glyphs: Lucide icons (lucide-static 1.49.0, ISC - same source the
     metrology tracker vendors), path data untouched. The app's own
     metaphors stay hand-drawn: dashboard, pairs, lots, pet2edge, logo,
     analytics, move, split, grid, snowflake, thermometer, motion. */
  var PATHS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    pairs: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    lots: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12"/>',
    pet2edge: '<rect x="3" y="4" width="18" height="16" rx="1"/><rect x="7" y="8" width="10" height="8" rx="1"/><path d="M12 2v2M12 20v2"/>',
    settings: '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>',
    search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    download: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
    save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>',
    contrast: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'log-out': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    logo: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M8 15h8"/>',
    inbox: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    archive: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    restore: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    move: '<path d="M5 9l-3 3 3 3"/><path d="M2 12h14"/><path d="M19 15l3-3-3-3"/><path d="M22 12H8"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    filter: '<path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"/>',
    trash: '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    snowflake: '<path d="M12 2v20M17 5l-5 5-5-5M17 19l-5-5-5 5M2 12h20M5 7l5 5-5 5M19 7l-5 5 5 5"/>',
    thermometer: '<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>',
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    chevron_left: '<path d="m15 18-6-6 6-6"/>',
    expand: '<path d="M15 3h6v6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/><path d="M9 21H3v-6"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
    gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    analytics: '<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="5"/><rect x="12" y="8" width="3" height="9"/><rect x="17" y="5" width="3" height="12"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    chevron_down: '<path d="m6 9 6 6 6-6"/>',
    chevron_right: '<path d="m9 18 6-6-6-6"/>',
    sliders: '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>',
    motion: '<path d="M3 8h10M3 12h14M3 16h8"/><path d="M17 8h4M19 16h2"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12 7.586 16.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    ruler: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>',
    keyboard: '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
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
    // round once, then split, so 30 h 59.6 min reads 31 h, never 30 h 60 min
    if (hours < 48) {
      var mins = Math.round(hours * 60);
      if (mins < 60) return mins + ' min';
      var h = Math.floor(mins / 60), m = mins % 60;
      return m ? h + ' h ' + m + ' min' : h + ' h';
    }
    var totalH = Math.round(hours);
    var days = Math.floor(totalH / 24), rem = totalH % 24;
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

  var seq = 0;
  function uid(prefix) { seq += 1; return prefix + seq; }

  /**
   * Tie each form label to its control for assistive tech. Many forms are
   * built as <div.field><label>Text</label><input></div>; a label without
   * `for` is not linked. For every .field, give the first control
   * an id if it has none and point the label at it; further controls in the
   * same field get an aria-label. Safe to run repeatedly.
   */
  var labelSeq = 0;
  function linkLabels(root) {
    if (!root || !root.querySelectorAll) return root;
    Array.prototype.forEach.call(root.querySelectorAll('.field, .ifield'), function (f) {
      var label = f.querySelector(':scope > label, :scope > .ifield-label');
      var controls = Array.prototype.filter.call(
        f.querySelectorAll('input:not([type="hidden"]), select, textarea'),
        function (x) { return !label || !label.contains(x); });
      if (!label || !controls.length) return;
      var text = label.textContent.trim();
      // the label names the first control; any others (a "custom value" box,
      // a second part) are named after it plus their own placeholder
      var ctl = controls[0];
      if (!ctl.id) { labelSeq += 1; ctl.id = 'lbl' + labelSeq; }
      if (label.tagName === 'LABEL') label.setAttribute('for', ctl.id);
      else if (!ctl.getAttribute('aria-label')) ctl.setAttribute('aria-label', text);
      controls.slice(1).forEach(function (other) {
        if (!other.getAttribute('aria-label')) {
          other.setAttribute('aria-label', text + ' - ' + (other.getAttribute('placeholder') || 'value'));
        }
      });
    });
    return root;
  }

  /** Page header with a title, optional subtitle and right-aligned actions. */
  /**
   * Short lot labels for chart axes: supplier lot numbers share a long prefix,
   * so keep the last 5 digits and any suffix ("607000019501.01" -> "19501.01").
   * When two lots end up with the same label, the build-up code tells them
   * apart ("19448 BU-03"). lots: [{id, name, buildup_id}]; codeOf(buildup_id)
   * returns the code. Returns {lot_id: label}.
   */
  function shortLotLabels(lots, codeOf) {
    var base = {}, count = {};
    lots.forEach(function (l) {
      var name = String(l.name || l.id);
      var m = name.match(/^(\d{6,})(.*)$/);
      var b = m ? m[1].slice(-5) + m[2] : (name.length > 12 ? '\u2026' + name.slice(-11) : name);
      base[l.id] = b;
      count[b] = (count[b] || 0) + 1;
    });
    var out = {};
    lots.forEach(function (l) {
      var code = count[base[l.id]] > 1 && l.buildup_id && codeOf ? codeOf(l.buildup_id) : '';
      out[l.id] = base[l.id] + (code ? ' ' + code : '');
    });
    return out;
  }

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

  return {
    CONDITION_ICON: CONDITION_ICON,
    CONDITION_LABEL: CONDITION_LABEL,
    STATUS_LABEL: STATUS_LABEL,
    append: append,
    clear: clear,
    conditionBadge: conditionBadge,
    countUp: countUp,
    countdownParts: countdownParts,
    displayStatus: displayStatus,
    el: el,
    esc: esc,
    fadeSwap: fadeSwap,
    formatDate: formatDate,
    formatDurationH: formatDurationH,
    formatMetres: formatMetres,
    formatNumber: formatNumber,
    formatPct: formatPct,
    formatTs: formatTs,
    groupDigits: groupDigits,
    icon: icon,
    initials: initials,
    led: led,
    mount: mount,
    pad2: pad2,
    pageHead: pageHead, linkLabels: linkLabels, shortLotLabels: shortLotLabels,
    reducedMotion: reducedMotion,
    stagger: stagger,
    statusChip: statusChip,
    uid: uid,
    watchOffscreen: watchOffscreen
  };
})();
