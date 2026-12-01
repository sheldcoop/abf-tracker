import type { AbfData } from "../types/abf";

export type BackendKind = "local" | "sharepoint" | "sharepoint-json" | "dataverse";

export interface SaveResult {
  revision: number;
  saved_ts: string | null;
  saved_by: string | null;
}

export interface ConflictResult {
  hasConflict: boolean;
  expectedRevision: number;
  actualRevision: number;
}

export type AbfCollection =
  | "users"
  | "settings"
  | "lifetime_profiles"
  | "abf_grades"
  | "projects"
  | "buildups"
  | "locations"
  | "roll_pairs"
  | "rolls"
  | "condition_periods"
  | "substrate_lots"
  | "usage_runs"
  | "length_measurements"
  | "pet2edge_values"
  | "audit_log"
  | "legacy_id_map";

/**
 * Where the dataset lives. The app loads the whole dataset once, the legacy store rules change it
 * in memory, and saveData writes it back (a backend may write only the rows that changed).
 */
export interface AbfRepository {
  readonly backend: BackendKind;
  loadData(): Promise<AbfData>;
  saveData(data: AbfData): Promise<SaveResult>;
  /** Has someone else saved since `expectedRevision` was loaded? */
  checkConflict(expectedRevision: number): Promise<ConflictResult>;
  /** Earlier saves kept by the storage (JSON mode keeps the last 10), newest first. */
  versions?(): Promise<DataVersion[]>;
  /** One earlier save, to restore it. */
  loadVersion?(revision: number): Promise<AbfData | null>;
}

export interface DataVersion { revision: number; saved_ts: string | null; saved_by: string | null }
