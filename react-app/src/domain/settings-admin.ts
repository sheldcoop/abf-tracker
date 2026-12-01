import type { AbfAuditRow, AbfData } from "../types/abf";

export interface AuditFilter {
  query?: string;
  entity?: string;
  action?: string;
}

export function filterAuditRows(rows: AbfAuditRow[], filter: AuditFilter = {}): AbfAuditRow[] {
  const query = (filter.query ?? "").trim().toLowerCase();
  return rows
    .slice()
    .sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
    .filter((row) => {
      if (filter.entity && row.entity !== filter.entity) return false;
      if (filter.action && row.action !== filter.action) return false;
      if (!query) return true;
      return [
        row.entity, row.entity_id, row.action, row.field, row.reason, row.user_id,
        JSON.stringify(row.old_value), JSON.stringify(row.new_value),
      ].join(" ").toLowerCase().includes(query);
    });
}

export function serializeLocalData(data: AbfData): string {
  return `${JSON.stringify(data, null, 2)}\n`;
}

export function parseLocalData(text: string): AbfData {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Import failed: the selected file is not valid JSON.");
  }
  if (!value || typeof value !== "object") throw new Error("Import failed: the JSON root must be an object.");
  const data = value as Partial<AbfData>;
  const collections = [
    "users", "settings", "lifetime_profiles", "abf_grades", "projects", "buildups",
    "locations", "roll_pairs", "rolls", "condition_periods", "substrate_lots",
    "usage_runs", "length_measurements", "pet2edge_values", "audit_log", "legacy_id_map",
  ] as const;
  const missing = collections.filter((key) => !Array.isArray(data[key]));
  if (missing.length) throw new Error(`Import failed: missing collections: ${missing.join(", ")}.`);
  if (!Number.isInteger(data.schema_version) || !Number.isInteger(data.revision)) {
    throw new Error("Import failed: schema_version and revision must be integers.");
  }
  return data as AbfData;
}
