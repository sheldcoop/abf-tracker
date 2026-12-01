import type { BackendKind } from "../repositories/abf-repository";
import type { AdminAuthBackend } from "../services/admin-auth-service";

export interface SharePointListConfig {
  users: string;
  settings: string;
  lifetime_profiles: string;
  abf_grades: string;
  projects: string;
  buildups: string;
  locations: string;
  roll_pairs: string;
  rolls: string;
  condition_periods: string;
  substrate_lots: string;
  usage_runs: string;
  length_measurements: string;
  pet2edge_values: string;
  audit_log: string;
  legacy_id_map: string;
  system_state: string;
}

export interface AppRuntimeConfig {
  appName: string;
  dataBackend: BackendKind;
  adminAuthBackend: AdminAuthBackend;
  sharePointSiteUrl: string;
  sharePointLists: SharePointListConfig;
  dataverseEnvironmentUrl: string;
  dataverseApiVersion: string;
}

function str(key: string, fallback = ""): string {
  const v = import.meta.env[key];
  return typeof v === "string" ? v.trim() : fallback;
}

function pick<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const raw = str(key, "").toLowerCase() as T;
  return allowed.includes(raw) ? raw : fallback;
}

export function loadAppConfig(): AppRuntimeConfig {
  return {
    appName: str("VITE_APP_NAME", "ABF Tracker"),
    dataBackend: pick("VITE_DATA_BACKEND", ["local", "sharepoint", "dataverse"] as const, "local"),
    adminAuthBackend: pick("VITE_ADMIN_AUTH_BACKEND", ["local-pin", "entra-id"] as const, "local-pin"),
    sharePointSiteUrl: str("VITE_SHAREPOINT_SITE_URL"),
    sharePointLists: {
      users: str("VITE_SHAREPOINT_LIST_USERS", "ABF_Users"),
      settings: str("VITE_SHAREPOINT_LIST_SETTINGS", "ABF_Settings"),
      lifetime_profiles: str("VITE_SHAREPOINT_LIST_LIFETIME_PROFILES", "ABF_LifetimeProfiles"),
      abf_grades: str("VITE_SHAREPOINT_LIST_ABF_GRADES", "ABF_Grades"),
      projects: str("VITE_SHAREPOINT_LIST_PROJECTS", "ABF_Projects"),
      buildups: str("VITE_SHAREPOINT_LIST_BUILDUPS", "ABF_Buildups"),
      locations: str("VITE_SHAREPOINT_LIST_LOCATIONS", "ABF_Locations"),
      roll_pairs: str("VITE_SHAREPOINT_LIST_ROLL_PAIRS", "ABF_RollPairs"),
      rolls: str("VITE_SHAREPOINT_LIST_ROLLS", "ABF_Rolls"),
      condition_periods: str("VITE_SHAREPOINT_LIST_CONDITION_PERIODS", "ABF_ConditionPeriods"),
      substrate_lots: str("VITE_SHAREPOINT_LIST_SUBSTRATE_LOTS", "ABF_SubstrateLots"),
      usage_runs: str("VITE_SHAREPOINT_LIST_USAGE_RUNS", "ABF_UsageRuns"),
      length_measurements: str("VITE_SHAREPOINT_LIST_LENGTH_MEASUREMENTS", "ABF_LengthMeasurements"),
      pet2edge_values: str("VITE_SHAREPOINT_LIST_PET2EDGE_VALUES", "ABF_Pet2EdgeValues"),
      audit_log: str("VITE_SHAREPOINT_LIST_AUDIT_LOG", "ABF_AuditLog"),
      legacy_id_map: str("VITE_SHAREPOINT_LIST_LEGACY_ID_MAP", "ABF_LegacyIdMap"),
      system_state: str("VITE_SHAREPOINT_LIST_SYSTEM_STATE", "ABF_SystemState"),
    },
    dataverseEnvironmentUrl: str("VITE_DATAVERSE_ENVIRONMENT_URL"),
    dataverseApiVersion: str("VITE_DATAVERSE_API_VERSION", "v9.2"),
  };
}

