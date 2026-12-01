/**
 * App record <-> SharePoint list item.
 * Every item stores the complete record in `data_json` (what the app reads back), and mirrors it into
 * the list's own columns for indexes, views and Power BI. The column list is generated from
 * SHAREPOINT_LIST_BLUEPRINT.md by sharepoint/build_list_definitions.py.
 */
import columnsJson from "./columns.generated.json";
import type { AbfData } from "../../types/abf";
import type { SharePointListConfig } from "../../config/app-config";

export type Collection = keyof SharePointListConfig & keyof AbfData | "lot_fields";
type Column = { name: string; spec: string };

/** Collections stored one record per item, in load/save order (lookups first). */
export const COLLECTIONS: Collection[] = [
  "users", "settings", "lifetime_profiles", "abf_grades", "projects", "buildups", "locations", "lot_fields",
  "roll_pairs", "rolls", "condition_periods", "substrate_lots", "usage_runs", "length_measurements", "pet2edge_values",
  "audit_log", "legacy_id_map",
];

/** Blueprint list title for each collection (the default list names). */
const BLUEPRINT_LIST: Record<Collection, string> = {
  users: "ABF_Users", settings: "ABF_Settings", lifetime_profiles: "ABF_LifetimeProfiles", abf_grades: "ABF_Grades",
  projects: "ABF_Projects", buildups: "ABF_Buildups", locations: "ABF_Locations", lot_fields: "ABF_LotFields",
  roll_pairs: "ABF_RollPairs", rolls: "ABF_Rolls", condition_periods: "ABF_ConditionPeriods", substrate_lots: "ABF_SubstrateLots",
  usage_runs: "ABF_UsageRuns", length_measurements: "ABF_LengthMeasurements", pet2edge_values: "ABF_Pet2EdgeValues",
  audit_log: "ABF_AuditLog", legacy_id_map: "ABF_LegacyIdMap",
};
const COLUMNS: Record<string, Column[]> = Object.fromEntries((columnsJson as Array<{ list: string; columns: Column[] }>).map((l) => [l.list, l.columns]));
export const columnsOf = (c: Collection | "system_state") => COLUMNS[c === "system_state" ? "ABF_SystemState" : BLUEPRINT_LIST[c]] ?? [];

/** The stable key of a record within its collection. */
export function recordKey(c: Collection, r: Record<string, unknown>): string {
  if (c === "settings") return String(r.key);
  if (c === "legacy_id_map") return `${r.old_id}|${r.new_entity}`;
  return String(r.id);
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** One column's value for SharePoint, or undefined to leave it out. */
function columnValue(col: Column, r: Record<string, unknown>, key: string): unknown {
  const n = col.name, spec = col.spec.toLowerCase();
  let v: unknown;
  if (n === "data_json") return JSON.stringify(r);
  if (n === "app_id") v = key;
  else if (n === "setting_key") v = r.key;
  else if (n === "field_name") v = r.field;
  else if (n in r) v = r[n];
  else if (n.endsWith("_json") && n.slice(0, -5) in r) v = r[n.slice(0, -5)];
  else v = undefined;
  if (v === undefined) return null;
  if (spec.startsWith("multiple lines")) return v === null ? null : typeof v === "string" ? v : JSON.stringify(v);
  if (spec.startsWith("yes/no")) return Boolean(v);
  if (spec.startsWith("number")) { const x = typeof v === "string" ? Number(v) : v; return isNum(x) ? x : null; }
  if (spec.startsWith("date")) { const d = v ? new Date(String(v)) : null; return d && !Number.isNaN(d.getTime()) ? (spec.startsWith("date only") ? d.toISOString().slice(0, 10) : d.toISOString()) : null; }
  if (spec.startsWith("choice")) return v === null || v === "" ? null : { Value: String(v) };
  return v === null ? null : String(v).slice(0, 255);
}

/** The item fields to write for a record (Title + mirror columns + data_json). */
export function toItem(c: Collection, r: Record<string, unknown>): Record<string, unknown> {
  const key = recordKey(c, r);
  const item: Record<string, unknown> = { Title: key.slice(0, 255) };
  for (const col of columnsOf(c)) item[col.name] = columnValue(col, r, key);
  return item;
}

/** The record stored in an item, or null when the item has no readable data_json. */
export function fromItem(item: Record<string, unknown>): Record<string, unknown> | null {
  const raw = item.data_json;
  if (typeof raw !== "string" || !raw.trim()) return null;
  try { const r = JSON.parse(raw); return r && typeof r === "object" ? r : null; } catch { return null; }
}

export const listNameFor = (c: Collection, lists: SharePointListConfig) => lists[c as keyof SharePointListConfig];
