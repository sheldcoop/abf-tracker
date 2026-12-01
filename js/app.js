/**
 * ABF Tracker v2 - app.js
 *
 * The shell: browser check, data-folder gate, user picker, theme,
 * hash router, alert banner, and the two timers (1 s ticker, 30 s
 * revision check).
 *
 * No inline onclick anywhere: clicks are handled by delegation on
 * [data-action]. All writes go through store.js.
 */
window.ABF = window.ABF || {};
window.ABF.app = (function () {
  'use strict';

  var ui = window.ABF.ui;
  var store = window.ABF.store;
  var domain = window.ABF.domain;
  var sharepointRepository = window.ABF.sharepointRepository;

  function TH() { return window.ABF.themes; }

  var ROUTES = ['home', 'dashboard', 'pairs', 'lots', 'pet2edge', 'analytics', 'settings', 'help'];
  var NAV_KEY = { home: 'o', dashboard: 'd', pairs: 'p', lots: 'l', pet2edge: 'e',
                  analytics: 'a', settings: 's', help: 'h' };
  var NAV_LABEL = {
    home: 'Home', dashboard: 'Dashboard', pairs: 'Roll Pairs', lots: 'Substrate Lots',
    pet2edge: 'Edge Offset', analytics: 'Analytics', settings: 'Settings', help: 'Help'
  };

  var app = {
    route: 'dashboard',
    query: '',
    theme: 'dark',
    tickTimer: null,
    revisionTimer: null,
    currentView: null
  };

  /* ------------------------------------------------------------------ *
   * Boot
   * ------------------------------------------------------------------ */

  function boot() {
    var backend = store.backendMode();
    applyTheme(readTheme(null));
    applyMotion(readMotion(null));
    applyNav(readNav(null));
    wireGlobalEvents();
    paintStaticChrome();

    if (!store.isSupported()) return showUnsupported();
    if (backend === 'sharepoint') return showSharePointMode();

    store.hasSavedHandle()
      .then(function (has) { return has ? tryReconnect() : showConnect(); })
      .catch(function (e) {
        console.error('ABF: start-up failed', e);
        showConnect(e.message);
      });
  }

  function showSharePointMode() {
    function line(text) { return ui.el('li', { text: text }); }
    return Promise.resolve()
      .then(function () {
        if (sharepointRepository && typeof sharepointRepository.listMetadata === 'function') {
          return sharepointRepository.listMetadata();
        }
        throw new Error('SharePoint repository adapter was not loaded.');
      })
      .then(function (meta) {
        var missing = (meta.lists || []).filter(function (x) { return !x.ok; });
        var available = (meta.lists || []).filter(function (x) { return x.ok; });
        var title = meta.ok
          ? 'SharePoint mode is configured (read-only checks passed)'
          : 'SharePoint mode is partially configured';
        var lead = meta.ok
          ? 'Site and configured list names are reachable. Live ABF list CRUD is still disabled in this stage.'
          : 'The site is reachable, but one or more configured lists are missing or inaccessible.';
        gate([
          ui.el('h1', { text: title }),
          ui.el('p', { class: 'gate-lead', text: lead }),
          ui.el('ul', {}, [
            line('Site: ' + ((meta.site && (meta.site.title || meta.site.url)) ? (meta.site.title + ' (' + meta.site.url + ')') : 'available')),
            line('Accessible configured lists: ' + available.length),
            line('Missing/inaccessible configured lists: ' + missing.length)
          ]),
          missing.length ? ui.el('details', {}, [
            ui.el('summary', { text: 'Show list issues' }),
            ui.el('ul', {}, missing.map(function (m) {
              return line(m.title + ': ' + (m.error || 'Not accessible'));
            }))
          ]) : null,
          ui.el('div', { class: 'gate-actions' }, [
            ui.el('button', { class: 'btn-primary', type: 'button', dataset: { action: 'switch-local-session' } },
              [ui.icon('refresh', 18), 'Switch to local mode for this browser session'])
          ])
        ]);
      })
      .catch(function (e) {
        gate([
          ui.el('h1', { text: 'SharePoint mode is not ready' }),
          ui.el('p', { class: 'gate-lead', text:
            'This app can run in local mode now. SharePoint mode needs connector-backed list integration and approved tenant access.' }),
          ui.el('p', { class: 'error', text: (e && e.message) ? e.message : 'SharePoint repository is not configured.' }),
          ui.el('div', { class: 'gate-actions' }, [
            ui.el('button', { class: 'btn-primary', type: 'button', dataset: { action: 'switch-local-session' } },
              [ui.icon('refresh', 18), 'Switch to local mode for this browser session'])
          ])
        ]);
      });
  }

  function switchLocalSession() {
    window.ABF_ENV = window.ABF_ENV || {};
    window.ABF_ENV.data_backend = 'local';
    location.reload();
  }

  /** Reconnect silently if permission is still granted, else offer a button. */
  function tryReconnect() {
    return store.reconnect().then(function (data) {
      if (!data) return showConnect();
      afterLoad();
    }).catch(function (e) {
      console.error('ABF: reconnect failed', e);
      showConnect(e.message);
    });
  }

  /* ------------------------------------------------------------------ *
   * Gate screens
   * ------------------------------------------------------------------ */

  function gate(children) {
    var g = document.getElementById('gate');
    var card = document.getElementById('gateCard');
    document.getElementById('shell').hidden = true;
    g.hidden = false;
    ui.mount(card, [
      ui.el('div', { class: 'gate-brand' }, [
        // a full roll winding in: what this tool keeps track of
        (function () { var r = ui.filmRoll({ position: 'T', remaining_m: 1, initial_m: 1, status: 'ok', size: 'sm' });
                       if (!ui.reducedMotion()) r.node.classList.add('enter'); return r.node; })(),
        ui.el('strong', { text: 'ABF Tracker v2' })
      ]),
      children
    ]);
  }

  function showUnsupported() {
    gate([
      ui.el('h1', { text: 'This browser is not supported' }),
      ui.el('p', { class: 'gate-lead', text: store.unsupportedMessage() }),
      ui.el('div', { class: 'gate-note', text:
        'ABF Tracker keeps your data in a folder you pick. That needs the File System Access API, ' +
        'which only Edge and Chrome provide. Nothing is installed either way.' })
    ]);
  }

  function showConnect(errorMessage) {
    gate([
      ui.el('h1', { text: 'Connect your data folder' }),
      ui.el('p', { class: 'gate-lead', text:
        'Pick the folder that holds abf_data.json. It can be on this PC or on a network drive. ' +
        'An empty folder is set up for you.' }),
      errorMessage ? ui.el('p', { class: 'error', text: errorMessage }) : null,
      ui.el('div', { class: 'gate-actions' }, [
        ui.el('button', { class: 'btn-primary', type: 'button', dataset: { action: 'connect' } },
              [ui.icon('folder', 18), 'Choose data folder'])
      ]),
      ui.el('div', { class: 'gate-note', text:
        'The folder is remembered, so next time this is one click. Daily backups are written to backups/ inside it.' })
    ]);
  }

  function connect() {
    store.connect().then(function () {
      ui.toast({ message: 'Data folder connected.', kind: 'success' });
      afterLoad();
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return; // the user closed the picker
      console.error('ABF: connect failed', e);
      ui.toastError(e.message || 'Could not open that folder.', e);
      showConnect(e.message);
    });
  }

  /** After a successful load: set the system actor, then show the shell. */
  function afterLoad() {
    var remembered = store.rememberedUserId();
    if (remembered) {
      try {
        store.setCurrentUser(remembered);
        return enterAs(remembered);
      } catch (e) { /* user was removed or deactivated - ask again */ }
    }
    showUserPicker();
  }

  function showUserPicker() {
    var users = (store.data().users || []).filter(function (u) { return u.active; });
    gate([
      ui.el('h1', { text: 'Who is working?' }),
      ui.el('p', { class: 'gate-lead', text:
        'Your name is shown top right and recorded in every audit entry. No password.' }),
      ui.el('div', { class: 'user-list' }, users.map(function (u) {
        return ui.el('button', { class: 'user-pick', type: 'button', dataset: { action: 'set-user', userId: u.id } }, [
          ui.el('span', { class: 'user-avatar', text: ui.initials(u.name) }),
          ui.el('span', { text: u.name }),
          u.is_admin ? ui.el('span', { class: 'role', text: 'Admin' }) : null
        ]);
      })),
      ui.el('div', { class: 'gate-note', text: 'More users are added in Settings.' })
    ]);
  }

  function setUser(userId) {
    try {
      store.setCurrentUser(userId);
      enterAs(userId);
    } catch (e) {
      ui.toastError(e.message, e);
    }
  }

  /** The user is known: apply their preferences, welcome first-timers, else open. */
  function enterAs(userId) {
    var identity = window.ABF.identity;
    applyTheme(readTheme(userId));   // their theme, not the default one
    applyMotion(readMotion(userId));
    applyNav(readNav(userId));
    if (identity && !identity.welcomed(userId)) showWelcome(userId);
    else openShell();
  }

  /**
   * First-visit welcome card (one per user, per PC): a greeting and the
   * three first steps. "Let's go" folds it away into the shell.
   */
  var pendingWelcome = null;

  function showWelcome(userId) {
    var u = store.currentUser();
    if (!u) return openShell();
    pendingWelcome = userId;
    var first = String(u.name || '').split(' ')[0] || 'there';
    gate([
      ui.el('div', { class: 'gate-brand' }, [
        (function () { var r = ui.filmRoll({ position: 'T', remaining_m: 1, initial_m: 1, status: 'ok', size: 'sm' });
                       if (!ui.reducedMotion()) r.node.classList.add('enter'); return r.node; })(),
        ui.el('strong', { text: 'ABF Tracker v2' })
      ]),
      ui.el('div', { class: 'home-welcome', dataset: { scene: 'welcome' } }, [
        ui.el('span', { class: 'home-stage', 'aria-hidden': 'true' }),
        ui.el('div', { class: 'welcome-body' }, [
          ui.el('h1', { text: 'Welcome, ' + first }),
          ui.el('p', { class: 'gate-lead', text:
            'Floor life, stock and centering for every ABF roll pair - at a glance. ' +
            (u.is_admin ? 'You are an admin: users and lists live in Settings.' : 'Your name is recorded in every audit entry.') }),
          ui.el('ol', { class: 'welcome-steps' }, [
            ['pairs', 'Register a roll pair, Top and Bottom together'],
            ['lots', 'Register a substrate lot: project, build-up and date name it'],
            ['dashboard', 'Watch floor life, stock and alerts on the Dashboard']
          ].map(function (st) {
            return ui.el('li', {}, [ui.el('span', { class: 'welcome-step-ic' }, ui.icon(st[0], 18)),
              ui.el('span', { text: st[1] })]);
          })),
          ui.el('div', { class: 'gate-actions' }, [
            ui.el('button', { class: 'btn-primary', type: 'button', dataset: { action: 'welcome-go' } },
                  'Let\'s go')
          ])
        ])
      ])
    ]);
    if (window.ABF.scene3d) {
      try { window.ABF.scene3d.mountAll(document.getElementById('gate')); } catch (e) { /* still icon */ }
    }
  }

  function welcomeGo() {
    var identity = window.ABF.identity;
    try { if (identity && pendingWelcome) identity.setWelcomed(pendingWelcome); } catch (e) {}
    pendingWelcome = null;
    openShell();
  }

  /** Sign out: forget this PC's user and show the picker again. */
  function signOut() {
    window.ABF.identity.signOut();
    pendingWelcome = null;
    paintUser();
    showUserPicker();
  }

  /* ------------------------------------------------------------------ *
   * Shell
   * ------------------------------------------------------------------ */

  function homeKey(userId) { return 'abf.home.' + (userId || 'default'); }

  function readHome(userId) {
    try { var v = localStorage.getItem(homeKey(userId)); return ROUTES.indexOf(v) !== -1 ? v : 'home'; }
    catch (e) { return 'home'; }
  }

  function openShell() {
    document.getElementById('gate').hidden = true;
    document.getElementById('shell').hidden = false;
    // no page in the address: open this user's start page
    var h = location.hash;
    if (!h || h === '#' || h === '#/') {
      history.replaceState(null, '', '#/' + readHome(store.status().currentUserId));
    }
    paintUser();
    paintFooter();
    startTimers();
    route();
    noticeRecovery();
  }

  /** Once per session: the data file was torn and came back from the previous copy. */
  function noticeRecovery() {
    if (app.recoveryNoted || !store.status().recoveredFromPrev) return;
    app.recoveryNoted = true;
    ui.toast({ kind: 'warning',
      message: 'The data file was damaged and was recovered from the previous copy. ' +
               'Check the latest entries; the daily copies in backups/ are untouched.' });
  }

  /** Icons and labels that never change. */
  function paintStaticChrome() {
    ui.mount(document.getElementById('brandMark'), ui.icon('logo', 20));
    ui.mount(document.getElementById('searchIcon'), ui.icon('search', 16));
    ui.mount(document.getElementById('keysBtn'), ui.icon('keyboard', 18));
    if (document.getElementById('signOutBtn')) {
      ui.mount(document.getElementById('signOutBtn'), ui.icon('log-out', 18));
    }
    paintThemeBtn();
    ui.mount(document.getElementById('helpBtn'), ui.icon('help', 18));
    ui.mount(document.getElementById('userCaret'), ui.icon('chevron_down', 14));

    ROUTES.forEach(function (name) {
      var a = document.querySelector('.nav-item[data-route="' + name + '"]');
      if (!a) return;
      ui.mount(a, [
        ui.icon(name, 18),
        ui.el('span', { class: 'nav-label', text: NAV_LABEL[name] }),
        ui.el('span', { class: 'nav-badge', hidden: true })
      ]);
      a.title = NAV_LABEL[name] + '  (g ' + NAV_KEY[name] + ')';   // the tooltip on the tablet icon rail
    });
  }

  function paintUser() {
    var u = store.currentUser();
    if (!u) return;
    document.getElementById('userAvatar').textContent = ui.initials(u.name);
    document.getElementById('userName').textContent = u.name;
  }

  function paintFooter() {
    var s = store.status();
    ui.mount(document.getElementById('navFolder'), [ui.icon('folder', 12),
      s.folderName ? s.folderName : 'Data folder connected']);
    document.getElementById('navRev').textContent = 'Revision ' + s.revision;
    paintSaveLed();
  }

  /* ------------------------------------------------------------------ *
   * Save LED (top bar). The store reports failures (pendingSave); a save
   * in flight shows as a change counted (changeSeq) whose revision has
   * not been written yet.
   * ------------------------------------------------------------------ */

  var seen = { seq: null, rev: null, state: '' };

  function saveState() {
    var s = store.status();
    if (seen.seq === null) { seen.seq = s.changeSeq; seen.rev = s.revision; }
    if (s.pendingSave) return 'failed';
    if (s.changeSeq !== seen.seq && s.revision === seen.rev) return 'saving';
    seen.seq = s.changeSeq; seen.rev = s.revision;
    return 'saved';
  }

  /* Undo: a button next to the save lamp for 10 s after each change, and Ctrl+Z. */
  var undoTimer = null;

  function paintUndo() {
    var btn = document.getElementById('undoBtn');
    if (!btn) return;
    var info = store.undoInfo();
    clearTimeout(undoTimer);
    btn.hidden = !info;
    if (!info) return;
    btn.title = 'Undo: ' + info.label + '  (Ctrl+Z)';
    btn.setAttribute('aria-label', 'Undo the last change: ' + info.label);
    ui.mount(btn, [ui.icon('refresh', 14), ui.el('span', { text: 'Undo' })]);
    undoTimer = setTimeout(paintUndo, info.ms_left + 50);
  }

  function undo() {
    if (!store.undoInfo()) return;
    store.undoLast().then(function (label) {
      paintUndo();
      route();
      ui.toast({ kind: 'success', message: 'Undone: ' + label + '.', timeout_ms: 3000 });
    }).catch(function (e) { paintUndo(); ui.toastError('Could not undo: ' + e.message, e); });
  }

  function paintSaveLed() {
    var btn = document.getElementById('saveLed');
    if (!btn || !store.data()) return;
    var st = saveState();
    var s = store.status();
    var key = st + '|' + s.savedTs;
    if (key === seen.state) return;
    seen.state = key;
    var when = s.savedTs ? ui.formatTs(s.savedTs).slice(11) : '';
    var text = st === 'failed' ? 'Not saved · retry' : st === 'saving' ? 'Saving…' : 'Saved' + (when ? ' ' + when : '');
    btn.className = 'save-led ' + st;
    btn.title = st === 'failed' ? 'The last change is only in memory. Click to retry or download it.'
      : 'Last saved ' + (s.savedTs ? ui.formatTs(s.savedTs) : '-') + (s.savedBy ? ' by ' + s.savedBy : '');
    ui.mount(btn, [ui.led(st === 'failed' ? 'expired' : st === 'saving' ? 'warning' : 'ok'),
                   ui.el('span', { class: 'num', text: text })]);
  }

  /* ------------------------------------------------------------------ *
   * Theme (remembered per user, spec §16)
   * ------------------------------------------------------------------ */

  function themeKey(userId) { return 'abf.theme.' + (userId || 'default'); }

  /** The office default (Settings > Look); the app default while no file is loaded. */
  function officeTheme() {
    try {
      var v = store.data() ? store.getSetting('office_theme') : null;
      if (TH().byKey(v)) return v;
    } catch (e) { /* no file yet, or an old file without the setting */ }
    return TH().DEFAULT;
  }

  function readTheme(userId) {
    try {
      var v = localStorage.getItem(themeKey(userId));
      if (TH().byKey(v)) return v;   // a saved choice always wins
    } catch (e) { /* private mode */ }
    return officeTheme();
  }

  function applyTheme(theme) {
    app.theme = TH().apply(TH().byKey(theme) ? theme : officeTheme());
    ui.rethemeCharts();   // canvas colours don't follow CSS on their own
  }

  /* Reduce motion (per user). The OS setting is honoured by CSS on its own;
     this is the extra in-app switch. */
  function motionKey(userId) { return 'abf.motion.' + (userId || 'default'); }

  function readMotion(userId) {
    try { return localStorage.getItem(motionKey(userId)) === 'reduce'; }
    catch (e) { return false; }
  }

  function applyMotion(reduce) {
    app.reduceMotion = !!reduce;
    if (reduce) document.documentElement.setAttribute('data-motion', 'reduce');
    else document.documentElement.removeAttribute('data-motion');
  }

  /* Side menu: full or collapsed to icons (per user), so pages get the width. */
  function navKey(userId) { return 'abf.nav.' + (userId || 'default'); }

  function readNav(userId) {
    try { return localStorage.getItem(navKey(userId)) === 'collapsed'; }
    catch (e) { return false; }
  }

  function applyNav(collapsed) {
    if (collapsed) document.documentElement.setAttribute('data-nav', 'collapsed');
    else document.documentElement.removeAttribute('data-nav');
    var btn = document.getElementById('navCollapse');
    if (!btn) return;
    var label = collapsed ? 'Expand the menu' : 'Collapse the menu';
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    btn.setAttribute('aria-label', label);
    btn.title = label + '  ([)';
    ui.mount(btn, [ui.icon(collapsed ? 'chevron_right' : 'chevron_left', 16),
                   ui.el('span', { class: 'nav-label', text: 'Collapse' })]);
  }

  function toggleNav() {
    var collapsed = document.documentElement.getAttribute('data-nav') !== 'collapsed';
    applyNav(collapsed);
    try { localStorage.setItem(navKey(store.status().currentUserId), collapsed ? 'collapsed' : 'full'); }
    catch (e) { /* private mode */ }
  }

  function setReduceMotion(reduce) {
    applyMotion(reduce);
    var s = store.status();
    try { localStorage.setItem(motionKey(s.currentUserId), reduce ? 'reduce' : 'full'); }
    catch (e) { /* private mode */ }
  }

  function setTheme(next) {
    applyTheme(next);
    var s = store.status();
    try { localStorage.setItem(themeKey(s.currentUserId), next); } catch (e) { /* private mode */ }
    paintThemeBtn();
  }

  /** Topbar theme button: preview the next theme with its own icon. */
  function paintThemeBtn() {
    var btn = document.getElementById('themeBtn');
    if (!btn) return;
    var list = TH().list;
    var next = list[(list.map(function (t) { return t.key; }).indexOf(app.theme) + 1) % list.length];
    var icons = { dark: 'moon', light: 'sun', hc: 'contrast' };
    ui.mount(btn, ui.icon(icons[next.key] || 'contrast', 18));
    btn.title = 'Next theme: ' + next.name;
    btn.setAttribute('aria-label', 'Next theme: ' + next.name);
  }

  function nextTheme() {
    var list = TH().list;
    var keys = list.map(function (t) { return t.key; });
    setTheme(keys[(keys.indexOf(app.theme) + 1) % keys.length]);
  }

  /* ------------------------------------------------------------------ *
   * Router
   * ------------------------------------------------------------------ */

  function parseHash() {
    var raw = (location.hash || '').replace(/^#\/?/, '');
    var parts = raw.split('?');
    var segments = (parts[0] || '').split('/');
    var name = segments[0] || '';
    var subpath = segments.slice(1).join('/') || '';
    var q = '', status = '';
    if (parts[1]) {
      var m = /(?:^|&)q=([^&]*)/.exec(parts[1]);
      if (m) q = decodeURIComponent(m[1]);
      var st = /(?:^|&)status=(\w+)/.exec(parts[1]);   // #/pairs?status=critical (from KPI tiles)
      if (st) status = st[1];
    }
    return { route: ROUTES.indexOf(name) === -1 ? 'dashboard' : name, subpath: subpath, query: q, status: status };
  }

  function route() {
    if (!store.status().loaded) return;
    var parsed = parseHash();
    app.route = parsed.route;
    app.query = parsed.query;
    app.subpath = parsed.subpath || '';
    app.status = parsed.status || '';

    document.querySelectorAll('.nav-item').forEach(function (a) {
      a.classList.toggle('active', a.dataset.route === app.route);
      if (a.dataset.route === app.route) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    var main = document.getElementById('main');
    ui.clear(main);
    var view = window.ABF.views[app.route];
    app.currentView = view || null;

    if (!view) {
      main.appendChild(ui.emptyState({ icon: 'alert', title: 'Unknown page',
        text: 'That address does not exist. Use the navigation on the left.' }));
      return;
    }

    try {
      view.render(main, { query: app.query, subpath: app.subpath, status: app.status });
      ui.linkLabels(main);
    } catch (e) {
      console.error('ABF: view "' + app.route + '" failed to render', e);
      ui.clear(main).appendChild(ui.emptyState({
        icon: 'alert', title: 'This page could not be shown',
        text: e.message || 'Unexpected error. The details are in the browser console (F12).'
      }));
      ui.toastError('The ' + NAV_LABEL[app.route] + ' page failed to load.', e);
    }

    main.classList.remove('page-enter');
    void main.offsetWidth;            // restart the entrance animation
    main.classList.add('page-enter');
    main.focus();
    paintAlertBanner();
  }

  /* ------------------------------------------------------------------ *
   * Alert banner and nav badges (spec §10)
   * ------------------------------------------------------------------ */

  /** Count pairs by status (a pair takes the worst of its rolls). Cached in summaries.js. */
  function statusCounts() {
    if (!store.data()) return { ok: 0, warning: 0, critical: 0, blocked: 0, expired: 0, low_length: 0, active: 0 };
    return window.ABF.summaries.counts();
  }

  /**
   * The alert strip on every page: one segment per status with a count,
   * pulsing LEDs for Critical and Expired, and a live clock. Repainted on
   * each route and whenever the cached counts change (checked each second).
   */
  var lastCountsKey = '';

  function paintAlertBanner() {
    var banner = document.getElementById('alertBanner');
    var counts;
    try { counts = statusCounts(); }
    catch (e) { console.error('ABF: could not compute alert counts', e); banner.hidden = true; return; }
    lastCountsKey = JSON.stringify(counts);

    var blockedOnly = counts.blocked - counts.expired;
    var urgent = counts.warning + counts.critical + counts.blocked + counts.low_length;
    setNavBadge('pairs', counts.critical + counts.blocked, counts.expired ? 'expired' : 'critical');
    maybeNotify(counts);

    if (!counts.active) { banner.hidden = true; return; }
    banner.hidden = false;

    function seg(status, n, label, href) {
      return ui.el('a', { class: 'strip-seg ' + status + (n ? '' : ' zero'), href: href }, [
        ui.led(n ? status : 'neutral'),
        ui.el('b', { class: 'num', text: String(n) }),
        ui.el('span', { text: label })
      ]);
    }

    ui.mount(banner, [
      ui.el('span', { class: 'strip-state ' + (urgent ? 'alert' : 'ok') }, [
        ui.led(urgent ? (counts.expired ? 'expired' : counts.critical ? 'critical' : 'warning') : 'ok'),
        urgent ? 'Attention' : 'All OK'
      ]),
      ui.el('div', { class: 'strip-segs' }, [
        seg('ok', counts.ok, 'OK', '#/pairs?status=ok'),
        seg('warning', counts.warning, 'Warning', '#/pairs?status=warning'),
        seg('critical', counts.critical, 'Critical', '#/pairs?status=critical'),
        seg('expired', counts.expired, 'Expired', '#/pairs?status=blocked'),
        seg('blocked', blockedOnly, 'Blocked', '#/pairs?status=blocked'),
        seg('warning', counts.low_length, 'Low length', '#/pairs')
      ]),
      ui.el('div', { class: 'spacer' }),
      ui.el('span', { class: 'strip-active' }, [ui.el('b', { class: 'num', text: String(counts.active) }), ' active']),
      ui.el('span', { class: 'strip-clock num', id: 'stripClock', 'aria-hidden': 'true' })
    ]);
    paintClock();
  }

  var clockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vienna',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

  function paintClock() {
    var c = document.getElementById('stripClock');
    if (c) c.textContent = clockFmt.format(new Date());
  }

  /** Called by the 1 s ticker: clock text, and a repaint only if counts changed. */
  function tickAlertBanner() {
    paintClock();
    if (!store.data()) return;
    if (JSON.stringify(statusCounts()) !== lastCountsKey) paintAlertBanner();
  }

  function setNavBadge(routeName, count, kind) {
    var a = document.querySelector('.nav-item[data-route="' + routeName + '"] .nav-badge');
    if (!a) return;
    a.textContent = count ? String(count) : '';
    a.className = 'nav-badge ' + (kind || '');
    a.hidden = !count;
  }

  /* ------------------------------------------------------------------ *
   * Search (spec §16) - pairs, lots and PET2EDGE, not just pairs
   * ------------------------------------------------------------------ */

  function wireSearch() {
    var box = document.getElementById('search');
    if (!box) return;
    var results = ui.el('div', { class: 'search-results', hidden: true });
    box.parentNode.appendChild(results);

    function hide() { results.hidden = true; }

    function matches(query) {
      var data = store.data();
      if (!data) return [];
      var q = query.toLowerCase();
      var out = [];

      // the cached summaries already hold each pair's rolls: no per-key scan of all rolls
      window.ABF.summaries.all().forEach(function (s) {
        var pair = s.pair;
        if (out.length > 30) return;
        var lots = s.roll_records.map(function (r) { return r.supplier_lot_no; });
        var hay = (pair.id + ' ' + lots.join(' ') + ' ' + store.gradeLabel(pair)).toLowerCase();
        if (hay.indexOf(q) === -1) return;
        out.push({ kind: 'Pair', label: store.pairLotLabel(pair), pair: pair,
                   sub: store.gradeLabel(pair) + '  ·  ' + pair.id,
                   href: '#/pairs/' + encodeURIComponent(pair.id) });
      });

      data.substrate_lots.forEach(function (lot) {
        if (out.length > 30) return;
        var hay = (lot.name + ' ' + (lot.description || '')).toLowerCase();
        if (hay.indexOf(q) === -1) return;
        out.push({ kind: 'Lot', label: lot.name, sub: lot.description || 'Substrate lot',
                   href: '#/lots/' + encodeURIComponent(lot.id) });
        out.push({ kind: 'Edge Offset', label: lot.name, sub: 'Film centering for this lot',
                   href: '#/pet2edge/' + encodeURIComponent(lot.id) });
      });

      return out.slice(0, 8);
    }

    function draw() {
      var q = box.value.trim();
      if (q.length < 2) return hide();
      var found = matches(q);
      if (!found.length) {
        ui.mount(results, ui.el('div', { class: 'search-empty', text: 'Nothing matches "' + q + '"' }));
        results.hidden = false;
        return;
      }
      ui.mount(results, found.map(function (m) {
        // each hit looks like what it is: a pair as its two rolls, a lot as a panel
        var s = m.pair ? window.ABF.summaries.forPair(m.pair.id) : null;
        return ui.el('a', { class: 'search-hit', href: m.href, onclick: hide }, [
          ui.el('span', { class: 'search-kind' }, [
            m.pair ? null : ui.panelGlyph(), ui.el('span', { text: m.kind })]),
          s ? ui.el('span', { class: 'search-label' }, ui.pairPlate(s, { size: 'mini' }))
            : ui.el('span', { class: 'search-label mono', text: m.label }),
          ui.el('span', { class: 'search-sub', text: m.sub })
        ]);
      }));
      results.hidden = false;
    }

    box.addEventListener('input', draw);
    box.addEventListener('focus', draw);
    box.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { hide(); return; }
      if (ev.key !== 'Enter') return;
      var first = results.querySelector('.search-hit');
      if (first && !results.hidden) { location.hash = first.getAttribute('href'); hide(); return; }
      var q = box.value.trim();
      location.hash = '#/pairs' + (q ? '?q=' + encodeURIComponent(q) : '');
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('.search')) hide();
    });
  }

  /* ------------------------------------------------------------------ *
   * Optional browser notifications (spec §10)
   * ------------------------------------------------------------------ */

  var lastNotified = '';

  /** Notify once per change, and only while the tab is open and allowed. */
  function maybeNotify(counts) {
    if (!store.getSetting('browser_notifications')) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    var urgent = counts.critical + counts.blocked;
    if (!urgent) { lastNotified = ''; return; }
    var key = counts.critical + '/' + counts.blocked;
    if (key === lastNotified) return;
    lastNotified = key;

    try {
      new Notification('ABF Tracker', {
        body: counts.blocked + ' blocked, ' + counts.critical + ' critical roll pair(s).',
        tag: 'abf-status'
      });
    } catch (e) {
      console.error('ABF: notification failed', e);
    }
  }

  /* ------------------------------------------------------------------ *
   * Timers: 1 s live ticker, 30 s revision check (spec §10)
   * ------------------------------------------------------------------ */

  function startTimers() {
    if (app.tickTimer) clearInterval(app.tickTimer);
    if (app.revisionTimer) clearInterval(app.revisionTimer);

    app.tickTimer = setInterval(function () {
      if (document.hidden) return;
      try { tickAlertBanner(); paintSaveLed(); } catch (e) { console.error('ABF: top bar tick failed', e); }
      if (app.currentView && typeof app.currentView.tick === 'function') {
        try { app.currentView.tick(); }
        catch (e) { console.error('ABF: ticker failed', e); }
      }
    }, 1000);

    app.revisionTimer = setInterval(checkRevision, 30000);
  }

  function checkRevision() {
    if (document.hidden) return;
    store.checkForExternalChange().then(function (change) {
      var banner = document.getElementById('conflictBanner');
      if (!change) { banner.hidden = true; return; }
      banner.hidden = false;
      ui.mount(banner, [
        ui.icon('alert', 16),
        ui.el('span', { text: 'Data was changed by ' + (change.saved_by || 'someone else') +
                              ' at ' + ui.formatTs(change.saved_ts) + '.' }),
        ui.el('div', { class: 'spacer' }),
        ui.el('button', { class: 'btn', type: 'button', dataset: { action: 'reload-data' } },
              [ui.icon('refresh', 16), 'Reload'])
      ]);
    });
  }

  function reloadData() {
    // Reloading throws away whatever is still unsaved, so never do it silently
    // when a save has failed (spec §15).
    if (store.status().pendingSave) {
      return ui.confirm({
        title: 'Discard the unsaved change?',
        message: 'A change could not be saved and is still only in memory. ' +
                 'Reloading takes the file from disk and loses it. ' +
                 'Download it first if you need it.',
        confirmLabel: 'Reload and lose it', danger: true
      }).then(function (ok) { if (ok) doReload(); });
    }
    doReload();
  }

  function doReload() {
    store.load().then(function () {
      document.getElementById('conflictBanner').hidden = true;
      paintFooter();
      route();
      noticeRecovery();
      if (!store.status().recoveredFromPrev) ui.toast({ message: 'Data reloaded.', kind: 'success' });
    }).catch(function (e) {
      ui.toastError('Could not reload the data file: ' + e.message, e);
    });
  }

  /** Called by store consumers after a failed save, to show the recovery toast. */
  function reportSaveFailure(error) {
    paintSaveLed();
    ui.toast({
      message: error.code === 'revision_conflict'
        ? error.message
        : 'The change could not be saved: ' + error.message,
      kind: 'error',
      actions: [
        { label: 'Retry', onClick: function () {
            store.retrySave().then(function () {
              paintFooter();
              ui.toast({ message: 'Saved.', kind: 'success' });
            }).catch(function (e2) { reportSaveFailure(e2); });
          } },
        { label: 'Download as file', onClick: function () { store.downloadAsFile(); } }
      ]
    });
  }

  /* ------------------------------------------------------------------ *
   * User menu
   * ------------------------------------------------------------------ */

  function openUserMenu(anchor) {
    var u = store.currentUser();
    if (!u) return;
    var s = store.status();
    var uid = s.currentUserId;
    var themeIcons = { dark: 'moon', light: 'sun', hc: 'contrast' };
    var themeSeg = ui.segmented({ label: 'Theme', value: app.theme, options: TH().list.map(function (t) {
      return { value: t.key, label: t.name === 'High contrast' ? 'HC' : t.name,
               icon: themeIcons[t.key] || null };
    }), onChange: setTheme });
    var motion = ui.toggle({ kind: 'switch', label: 'Reduce motion', checked: !!app.reduceMotion,
                             onChange: function (on) { setReduceMotion(on); } });
    var home = ui.el('select', { class: 'input menu-select', 'aria-label': 'Start page' },
      ROUTES.filter(function (r) { return r !== 'settings' && r !== 'help'; }).map(function (r) {
        return ui.el('option', { value: r, text: NAV_LABEL[r], selected: r === readHome(uid) });
      }));
    home.addEventListener('change', function () {
      try { localStorage.setItem(homeKey(uid), home.value); } catch (e) { /* private mode */ }
      ui.toast({ message: 'Start page: ' + NAV_LABEL[home.value], timeout_ms: 1800 });
    });
    var roll = ui.filmRoll({ position: ui.initials(u.name).slice(0, 1), remaining_m: 1, initial_m: 1, size: 'sm' });

    ui.menu(anchor, [
      { node: [ui.el('span', { text: 'Theme' }), themeSeg.node] },
      { node: motion.node },
      { node: [ui.el('span', { text: 'Start page' }), home] },
      { sep: true },
      { label: 'Keyboard shortcuts', icon: 'keyboard', aside: '?', onClick: showKeys },
      { label: 'Reload from disk', icon: 'refresh', onClick: reloadData },
      { sep: true },
      { node: ui.el('div', { class: 'menu-folder' }, [
        ui.el('div', {}, [ui.icon('folder', 12), ' ', s.folderName || 'Data folder']),
        ui.el('div', { class: 'num', text: 'Revision ' + s.revision + '  ·  saved ' +
          (s.savedTs ? ui.formatTs(s.savedTs) : '-') + (s.pendingSave ? '  ·  NOT SAVED' : '') })
      ]) }
    ], [ui.el('div', { class: 'menu-who' }, [roll.node, ui.el('div', {}, [
      ui.el('b', { text: u.name }), ui.el('span', { text: u.is_admin ? 'Admin' : 'User' })])])]);
  }

  /* ------------------------------------------------------------------ *
   * Keyboard shortcuts
   * ------------------------------------------------------------------ */

  var KEYS = [
    ['Go to', [['g o', 'Home'], ['g d', 'Dashboard'], ['g p', 'Roll Pairs'], ['g l', 'Substrate Lots'],
               ['g e', 'Edge Offset'], ['g a', 'Analytics'], ['g s', 'Settings'], ['g h', 'Help']]],
    ['Anywhere', [['/', 'Search pairs, lots and Edge Offset'], ['?', 'This list'], ['Ctrl+Z', 'Undo the last change (for 10 s)'], ['[', 'Collapse or expand the side menu'],
                  ['Esc', 'Close a dialog or menu, clear the search']]],
    ['On a pair', [['m', 'Move the pair']]],
    ['In lists and tabs', [['Tab', 'Next control'], ['← →', 'Switch tab or option'], ['Enter', 'Open']]]
  ];

  function showKeys() {
    ui.dialog({ title: 'Keyboard shortcuts', icon: 'keyboard', body: ui.el('div', { class: 'keys' },
      KEYS.map(function (group) {
        return ui.el('section', { class: 'keys-group' }, [
          ui.el('h3', { text: group[0] }),
          ui.el('dl', {}, group[1].map(function (k) {
            return [ui.el('dt', {}, k[0].split(' ').map(function (part) { return ui.el('kbd', { text: part }); })),
                    ui.el('dd', { text: k[1] })];
          }))
        ]);
      })) });
  }

  var gPending = 0;

  function onShortcut(ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (document.querySelector('dialog[open]') || document.querySelector('.menu')) return;
    if (document.getElementById('shell').hidden) return;
    if (gPending && Date.now() - gPending < 1200) {
      gPending = 0;
      var to = Object.keys(NAV_KEY).filter(function (r) { return NAV_KEY[r] === ev.key; })[0];
      if (to) { ev.preventDefault(); location.hash = '#/' + to; }
      return;
    }
    if (ev.key === 'g') { gPending = Date.now(); return; }
    if (ev.key === '?') { ev.preventDefault(); showKeys(); return; }
    if (ev.key === '[') { ev.preventDefault(); toggleNav(); return; }
    if (ev.key === 'm' && app.route === 'pairs' && app.subpath) {
      var move = document.querySelector('.pair-detail-head [data-shortcut="move"]');
      if (move) { ev.preventDefault(); move.click(); }
    }
  }

  /* ------------------------------------------------------------------ *
   * Global events - delegation only, no inline handlers
   * ------------------------------------------------------------------ */

  var ACTIONS = {
    'connect': connect,
    'switch-local-session': switchLocalSession,
    'set-user': function (el2) { setUser(el2.dataset.userId); },
    'sign-out': signOut,
    'welcome-go': welcomeGo,
    'theme-next': nextTheme,
    'pick-user': showUserPicker,
    'user-menu': openUserMenu,
    'show-keys': showKeys,
    'nav-collapse': toggleNav,
    'undo': undo,
    'reload-data': reloadData,
    'save-state': function () {
      var s = store.status();
      if (s.pendingSave && s.lastError) reportSaveFailure(s.lastError);
      else ui.toast({ message: 'All changes are saved' + (s.savedTs ? ' (' + ui.formatTs(s.savedTs) + ')' : '') + '.',
                      kind: 'success', timeout_ms: 2500 });
    }
  };

  function wireGlobalEvents() {
    document.addEventListener('click', function (ev) {
      var target = ev.target.closest('[data-action]');
      if (!target) return;
      var fn = ACTIONS[target.dataset.action];
      if (!fn) return;
      ev.preventDefault();
      fn(target, ev);
    });

    window.addEventListener('hashchange', route);
    window.addEventListener('abf:committed', function () { setTimeout(paintUndo, 0); });

    document.addEventListener('keydown', function (ev) {
      // "/" focuses search unless the user is already typing somewhere
      var tag = (ev.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || ev.target.isContentEditable;
      if (ev.key === '/' && !typing && !ev.ctrlKey && !ev.metaKey) {
        var box = document.getElementById('search');
        if (box) { ev.preventDefault(); box.focus(); box.select(); }
      }
      if (ev.key === 'Escape' && ev.target.id === 'search') {
        ev.target.value = '';
        ev.target.blur();
      }
      if (!typing && (ev.ctrlKey || ev.metaKey) && !ev.shiftKey && (ev.key === 'z' || ev.key === 'Z') &&
          !document.querySelector('dialog[open]') && store.undoInfo()) {
        ev.preventDefault(); undo(); return;
      }
      if (!typing) onShortcut(ev);
    });

    wireSearch();

    // A failed save must never be silent (spec §15).
    window.addEventListener('abf:save-failed', function (ev) {
      if (ev.detail) reportSaveFailure(ev.detail);
    });

    window.addEventListener('error', function (ev) {
      console.error('ABF: uncaught error', ev.error || ev.message);
      ui.toast({ kind: 'error', message: 'Something went wrong. The details are in the console (F12).' });
    });

    window.addEventListener('unhandledrejection', function (ev) {
      console.error('ABF: unhandled promise rejection', ev.reason);
      var message = (ev.reason && ev.reason.message) ? ev.reason.message : 'An action did not finish.';
      ui.toast({ kind: 'error', message: message });
    });
  }

  /** Re-apply the effective theme (personal pick, else office default). */
  function refreshTheme() {
    applyTheme(readTheme(store.status().currentUserId));
  }

  return {
    boot: boot,
    route: route,
    refreshTheme: refreshTheme,
    reloadData: reloadData,
    reportSaveFailure: reportSaveFailure,
    paintAlertBanner: paintAlertBanner,
    paintFooter: paintFooter,
    statusCounts: statusCounts,
    setReduceMotion: setReduceMotion,
    state: app
  };
})();

document.addEventListener('DOMContentLoaded', function () { window.ABF.app.boot(); });
