/**
 * ABF Tracker runtime configuration.
 *
 * Plain JS app (no bundler): configuration comes from window.ABF_ENV if present,
 * with safe defaults for local JSON-file mode.
 */
window.ABF = window.ABF || {};
window.ABF.config = (function () {
  'use strict';

  var env = window.ABF_ENV || {};

  function str(v, fallback) {
    return (typeof v === 'string' && v.trim()) ? v.trim() : fallback;
  }

  function pick(v, allowed, fallback) {
    var x = str(v, '').toLowerCase();
    return allowed.indexOf(x) !== -1 ? x : fallback;
  }

  var cfg = {
    app_name: str(env.app_name, 'ABF Tracker'),
    data_backend: pick(env.data_backend, ['local', 'sharepoint'], 'local'),
    admin_auth_mode: pick(env.admin_auth_mode, ['local_pin', 'entra_id'], 'local_pin'),
    sharepoint: {
      site_url: str(env.sharepoint_site_url, ''),
      lists: {
        users: str(env.sharepoint_list_users, 'ABF_Users'),
        settings: str(env.sharepoint_list_settings, 'ABF_Settings'),
        lifetime_profiles: str(env.sharepoint_list_lifetime_profiles, 'ABF_LifetimeProfiles'),
        abf_grades: str(env.sharepoint_list_abf_grades, 'ABF_Grades'),
        projects: str(env.sharepoint_list_projects, 'ABF_Projects'),
        buildups: str(env.sharepoint_list_buildups, 'ABF_Buildups'),
        locations: str(env.sharepoint_list_locations, 'ABF_Locations'),
        roll_pairs: str(env.sharepoint_list_roll_pairs, 'ABF_RollPairs'),
        rolls: str(env.sharepoint_list_rolls, 'ABF_Rolls'),
        condition_periods: str(env.sharepoint_list_condition_periods, 'ABF_ConditionPeriods'),
        substrate_lots: str(env.sharepoint_list_substrate_lots, 'ABF_SubstrateLots'),
        usage_runs: str(env.sharepoint_list_usage_runs, 'ABF_UsageRuns'),
        length_measurements: str(env.sharepoint_list_length_measurements, 'ABF_LengthMeasurements'),
        pet2edge_values: str(env.sharepoint_list_pet2edge_values, 'ABF_Pet2EdgeValues'),
        audit_log: str(env.sharepoint_list_audit_log, 'ABF_AuditLog'),
        legacy_id_map: str(env.sharepoint_list_legacy_id_map, 'ABF_LegacyIdMap'),
        system_state: str(env.sharepoint_list_system_state, 'ABF_SystemState')
      }
    }
  };

  function get() { return cfg; }

  return { get: get };
})();
