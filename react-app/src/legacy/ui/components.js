/**
 * ABF Tracker v2 - ui/components.js
 *
 * Panel, buttons, segmented control, checkbox/switch, instrument field,
 * KPI tile, life bar, tabs, empty state, skeleton.
 * Adds to ABF.ui (see ui/core.js for the load order).
 *
 * Rule: user text never reaches innerHTML. Use el()/text() or esc().
 */
(function (ui) {
  'use strict';

  var STATUS_LABEL = ui.STATUS_LABEL;
  var append = ui.append;
  var clear = ui.clear;
  var countUp = ui.countUp;
  var displayStatus = ui.displayStatus;
  var el = ui.el;
  var formatNumber = ui.formatNumber;
  var groupDigits = ui.groupDigits;
  var icon = ui.icon;
  var led = ui.led;
  var mount = ui.mount;
  var reducedMotion = ui.reducedMotion;
  var uid = ui.uid;
  var watchOffscreen = ui.watchOffscreen;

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
   * Empty states and skeletons
   * ------------------------------------------------------------------ */

  /** The empty-state illustration: a scope with the topic icon at its core. */
  function emptyArt(iconName) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('class', 'empty-art');
    svg.setAttribute('aria-hidden', 'true');
    // static markup from this file only
    svg.innerHTML =
      '<path class="ea-grid" d="M8 60h104M60 8v104" stroke-dasharray="2 5" fill="none"/>' +
      '<circle class="ea-ring" cx="60" cy="60" r="52" stroke-opacity=".2"/>' +
      '<circle class="ea-ring" cx="60" cy="60" r="40" stroke-opacity=".35" stroke-dasharray="3 6"/>' +
      '<g class="ea-orbit"><circle class="ea-dot" cx="60" cy="8" r="3"/>' +
      '<circle class="ea-dot" cx="112" cy="60" r="2" opacity=".55"/>' +
      '<circle class="ea-dot" cx="23" cy="97" r="2" opacity=".35"/></g>' +
      '<circle class="ea-core" cx="60" cy="60" r="26"/>';
    var mark = icon(iconName || 'inbox', 28);
    mark.setAttribute('x', '46');
    mark.setAttribute('y', '46');
    svg.appendChild(mark);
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

  ui.button = button;
  ui.emptyState = emptyState;
  ui.field = field;
  ui.kpiTile = kpiTile;
  ui.lifeBar = lifeBar;
  ui.panel = panel;
  ui.segmented = segmented;
  ui.skeleton = skeleton;
  ui.tabs = tabs;
  ui.toggle = toggle;
})(window.ABF.ui);
