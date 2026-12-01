// Copy this file to abf-env.local.js (git-ignored if desired) and include it
// BEFORE app scripts in index.html when testing alternate runtime modes.
window.ABF_ENV = {
  app_name: 'ABF Tracker',
  data_backend: 'local', // local | sharepoint
  admin_auth_mode: 'local_pin', // local_pin | entra_id
  sharepoint_site_url: '',
  sharepoint_list_users: 'ABF_Users',
  sharepoint_list_settings: 'ABF_Settings',
  sharepoint_list_lifetime_profiles: 'ABF_LifetimeProfiles',
  sharepoint_list_abf_grades: 'ABF_Grades',
  sharepoint_list_projects: 'ABF_Projects',
  sharepoint_list_buildups: 'ABF_Buildups',
  sharepoint_list_locations: 'ABF_Locations',
  sharepoint_list_roll_pairs: 'ABF_RollPairs',
  sharepoint_list_rolls: 'ABF_Rolls',
  sharepoint_list_condition_periods: 'ABF_ConditionPeriods',
  sharepoint_list_substrate_lots: 'ABF_SubstrateLots',
  sharepoint_list_usage_runs: 'ABF_UsageRuns',
  sharepoint_list_length_measurements: 'ABF_LengthMeasurements',
  sharepoint_list_pet2edge_values: 'ABF_Pet2EdgeValues',
  sharepoint_list_audit_log: 'ABF_AuditLog',
  sharepoint_list_legacy_id_map: 'ABF_LegacyIdMap',
  sharepoint_list_system_state: 'ABF_SystemState'
};
