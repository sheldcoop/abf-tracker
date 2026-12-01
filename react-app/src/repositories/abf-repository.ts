import type { AbfData } from "../types/abf";

export type BackendKind = "local" | "sharepoint" | "dataverse";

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

export interface AbfRepository {
  readonly backend: BackendKind;
  loadData(): Promise<AbfData>;
  saveData(data: AbfData): Promise<SaveResult>;
  createRecord(collection: AbfCollection, record: Record<string, unknown>): Promise<void>;
  updateRecord(collection: AbfCollection, id: string, patch: Record<string, unknown>): Promise<void>;
  archiveRecord(collection: AbfCollection, id: string, reason: string): Promise<void>;
  checkConflict(expectedRevision: number): Promise<ConflictResult>;
  loadAuditHistory(limit?: number): Promise<AbfData["audit_log"]>;
}
