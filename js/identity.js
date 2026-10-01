/**
 * ABF Tracker v2 - identity.js
 *
 * WHO is at the keyboard comes from ONE module (after the metrology
 * tracker's identity.js). Today it is soft identity for a small team:
 * the user picker remembers the choice on this PC, sign-out forgets it
 * and shows the picker again. Later this module can read SSO and keep
 * the same shape; screens do not change.
 *
 *   remembered()       -> the remembered user record, or null
 *   signOut()          forget the user on this PC and clear the session
 *   welcomed(userId)   first-visit welcome card already shown
 *   setWelcomed(userId) remember the welcome as shown
 */
window.ABF = window.ABF || {};
window.ABF.identity = (function () {
  'use strict';

  var store = window.ABF.store;

  function lsGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function lsSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* private mode */ }
  }

  function lsDel(key) {
    try { localStorage.removeItem(key); } catch (e) { /* private mode */ }
  }

  /** The remembered user, if they are still active. */
  function remembered() {
    var id = store.rememberedUserId();
    if (!id) return null;
    try {
      var u = store.data() && store.byId('users', id);
      return u && u.active ? u : null;
    } catch (e) { return null; }
  }

  /** Sign out: forget this PC's user and clear the session. */
  function signOut() {
    store.signOut();
  }

  function welcomeKey(userId) { return 'abf.welcomed.' + userId; }

  function welcomed(userId) {
    return lsGet(welcomeKey(userId)) === '1';
  }

  function setWelcomed(userId) {
    lsSet(welcomeKey(userId), '1');
  }

  // delete the remembered user without signing the session out (tests only)
  function _forgetRemembered() {
    lsDel('abf.current_user_id');
  }

  return {
    remembered: remembered,
    signOut: signOut,
    welcomed: welcomed,
    setWelcomed: setWelcomed,
    _forgetRemembered: _forgetRemembered
  };
})();
