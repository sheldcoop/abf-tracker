/**
 * ABF Tracker v2 - views/home.js
 *
 * Home (#/home): one door per page - icon, title, one line. A card is a
 * place to start work, not a dashboard: no counts (after the metrology
 * tracker's home). The Dashboard keeps the KPIs; Home just opens doors.
 * Every card carries a data-scene key; js/ui/scene3d.js plays the scene
 * in the card's stage (still icon until it does).
 */
window.ABF = window.ABF || {};
window.ABF.views = window.ABF.views || {};
window.ABF.views.home = (function () {
  'use strict';

  var ui = window.ABF.ui;

  var DOORS = [
    { key: 'dashboard', icon: 'dashboard', title: 'Dashboard', scene: 'hourglass',
      desc: 'Floor life, stock and alerts at a glance' },
    { key: 'pairs', icon: 'pairs', title: 'Roll Pairs', scene: 'roll',
      desc: 'Register pairs, move them, measure length' },
    { key: 'lots', icon: 'lots', title: 'Substrate Lots', scene: 'stack',
      desc: 'Lots, usage runs and what each ABF did' },
    { key: 'pet2edge', icon: 'pet2edge', title: 'Edge Offset', scene: 'gauge',
      desc: 'Film centering, dummy panel and lot output' },
    { key: 'analytics', icon: 'analytics', title: 'Analytics', scene: 'bars',
      desc: 'Lifetimes, waste, forecast and bias' },
    { key: 'settings', icon: 'settings', title: 'Settings', scene: 'gear',
      desc: 'Users, lists, lot fields, look and data' },
    { key: 'help', icon: 'help', title: 'Help', scene: null,
      desc: 'Step-by-step guides for every task' }
  ];

  function card(o) {
    var attrs = { class: 'home-card', href: '#/' + o.key };
    if (o.scene) attrs.dataset = { scene: o.scene };
    return ui.el('a', attrs, [
      ui.el('span', { class: 'home-stage', 'aria-hidden': 'true' },
        ui.el('span', { class: 'home-icon', 'aria-hidden': 'true' }, ui.icon(o.icon, 26))),
      ui.el('span', { class: 'home-tx' }, [
        ui.el('b', { text: o.title }),
        ui.el('span', { class: 'home-d', text: o.desc })
      ])
    ]);
  }

  function render(main) {
    main.appendChild(ui.el('div', { class: 'home-hero' }, [
      ui.el('h1', { text: 'Floor life, stock and centering' }),
      ui.el('p', { class: 'home-sub', text:
        'Every ABF roll pair, every substrate lot, every millimetre - pick a door.' })
    ]));
    var grid = ui.el('div', { class: 'home-grid' }, DOORS.map(card));
    main.appendChild(ui.stagger(grid));
    mountScenes(main);
  }

  function mountScenes(main) {
    if (window.ABF.scene3d) {
      try { window.ABF.scene3d.mountAll(main); } catch (e) { /* still icons */ }
    }
  }

  return { render: render, doors: DOORS };
})();
