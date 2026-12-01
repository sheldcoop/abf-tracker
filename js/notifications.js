/**
 * Future notification boundary (Teams / email / Power Automate).
 * Disabled by default in local mode.
 */
window.ABF = window.ABF || {};
window.ABF.notifications = (function () {
  'use strict';

  function notify() {
    return Promise.resolve({ delivered: false, reason: 'disabled' });
  }

  return {
    notifyThresholdAlert: notify,
    notifyAdminEvent: notify
  };
})();

