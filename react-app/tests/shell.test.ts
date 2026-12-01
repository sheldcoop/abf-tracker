import { describe, expect, it } from "vitest";
import { parseShellHash, searchRecords, shellHash, statusSummary } from "../src/shell";
import type { AbfData } from "../src/types/abf";

const data = {
  schema_version: 2, revision: 1, saved_ts: null, saved_by: null, users: [], settings: [],
  lifetime_profiles: [], abf_grades: [{ id: "G1" }], projects: [], buildups: [], locations: [],
  roll_pairs: [{ id: "P1", grade_id: "G1" }],
  rolls: [{ id: "R1", pair_id: "P1", position: "T", supplier_lot_no: "SUP-77", initial_length_m: 2 }],
  condition_periods: [], substrate_lots: [{ id: "L1", name: "Lot Alpha" }], usage_runs: [],
  length_measurements: [], pet2edge_values: [{ id: "E1", lot_id: "L1", value_mm: 1.2 }],
  audit_log: [], legacy_id_map: [],
} as AbfData;

describe("shell helpers", () => {
  it("round-trips hash routes and selected records", () => {
    expect(parseShellHash(shellHash("roll_pairs", "P1", { status: "critical" }))).toEqual({
      view: "roll_pairs", selectedId: "P1", status: "critical",
    });
  });
  it("searches pairs, supplier lots, lots and edge readings", () => {
    expect(searchRecords(data, "SUP-77").some((result) => result.kind === "Supplier" && result.id === "P1")).toBe(true);
    expect(searchRecords(data, "alpha")[0]).toMatchObject({ kind: "Lot", id: "L1" });
  });
  it("summarizes active pair status like the legacy app", () => {
    // No lifetime profile: floor life reads 100 %, so only length counts. 2 m < 5 m warning -> low length, still OK.
    expect(statusSummary(data)).toMatchObject({ active: 1, ok: 1, blocked: 0, expired: 0, lowLength: 1 });
  });
  it("uses the default lifetime profile and marks an expired pair blocked", () => {
    const now = Date.parse("2026-01-10T00:00:00Z");
    const withProfile = {
      ...data,
      settings: [{ key: "default_profile_id", value_json: JSON.stringify("prof_std"), version: 1 }],
      lifetime_profiles: [{ id: "prof_std", name: "Std", room_max_h: 24, fridge_max_h: 100, freezer_max_h: 1000 }],
      condition_periods: [{ id: "C1", roll_id: "R1", condition: "room", start_ts: "2026-01-01T00:00:00Z", end_ts: null }],
    } as unknown as AbfData;
    expect(statusSummary(withProfile, now)).toMatchObject({ active: 1, blocked: 1, expired: 1 });
  });
});
