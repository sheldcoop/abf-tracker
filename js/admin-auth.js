/**
 * Admin authentication boundary.
 *
 * local_pin: existing PIN hash verification through store.verifyPin()
 * entra_id: placeholder for future Microsoft Entra ID integration.
 */
window.ABF = window.ABF || {};
window.ABF.adminAuth = (function () {
  'use strict';

  function mode() {
    var cfg = (window.ABF.config && window.ABF.config.get && window.ABF.config.get()) || {};
    return cfg.admin_auth_mode || 'local_pin';
  }

  function verifyAdmin(pin) {
    var m = mode();
    if (m === 'local_pin') return window.ABF.store.verifyPin(pin);
    return Promise.reject(new Error('Microsoft Entra ID admin authentication is not configured in this build.'));
  }

  return {
    mode: mode,
    verifyAdmin: verifyAdmin
  };
})();

