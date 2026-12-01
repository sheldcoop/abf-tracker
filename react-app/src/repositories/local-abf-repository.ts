import type { AbfData } from "../types/abf";
import type { AbfRepository, ConflictResult, SaveResult } from "./abf-repository";

const STORAGE_KEY = "abf-tracker.react.data";

function readJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export class LocalAbfRepository implements AbfRepository {
  readonly backend = "local" as const;

  async loadData(): Promise<AbfData> {
    const fromStorage = readJson<AbfData>(localStorage.getItem(STORAGE_KEY));
    if (fromStorage) return fromStorage;
    try {
      const response = await fetch("abf_data.seed.json");
      if (response.ok) {
        return (await response.json()) as AbfData;
      }
    } catch {
      // handled by skeleton fallback below
    }
    return createEmptyData();
  }

  async saveData(data: AbfData): Promise<SaveResult> {
    const saved: AbfData = {
      ...data,
      saved_ts: new Date().toISOString(),
      revision: Number(data.revision || 0) + 1,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    return { revision: saved.revision, saved_ts: saved.saved_ts, saved_by: saved.saved_by ?? "actor_system" };
  }

  async checkConflict(expectedRevision: number): Promise<ConflictResult> {
    const current = readJson<AbfData>(localStorage.getItem(STORAGE_KEY));
    const actual = current?.revision ?? 0;
    return {
      hasConflict: actual > expectedRevision,
      expectedRevision,
      actualRevision: actual,
    };
  }

}

function createEmptyData(): AbfData {
  return {
    schema_version: 2,
    revision: 0,
    saved_ts: null,
    saved_by: "actor_system",
    users: [{ id: "actor_system", name: "System Operator", active: true, is_admin: false }],
    settings: [],
    lifetime_profiles: [],
    abf_grades: [],
    projects: [],
    buildups: [],
    locations: [],
    roll_pairs: [],
    rolls: [],
    condition_periods: [],
    substrate_lots: [],
    usage_runs: [],
    length_measurements: [],
    pet2edge_values: [],
    audit_log: [],
    legacy_id_map: [],
  };
}
