import { describe, expect, it } from "vitest";
import { snapshotCounts } from "../src/domain/abf-domain";

describe("abf-domain snapshot counts", () => {
  it("returns deterministic counts from loaded data", () => {
    const result = snapshotCounts({
      schema_version: 2,
      revision: 1,
      saved_ts: null,
      saved_by: null,
      users: [],
      settings: [],
      lifetime_profiles: [],
      abf_grades: [],
      projects: [],
      buildups: [],
      locations: [],
      roll_pairs: [{ id: "p1" }],
      rolls: [{ id: "r1" }, { id: "r2" }],
      condition_periods: [{ id: "c1" }],
      substrate_lots: [{ id: "l1" }],
      usage_runs: [],
      length_measurements: [],
      pet2edge_values: [{ id: "e1" }],
      audit_log: [{ id: "a1", ts: "", user_id: null, entity: "", entity_id: null, action: "", field: null, old_value: null, new_value: null, reason: null }],
      legacy_id_map: [],
    });

    expect(result).toEqual({
      pairs: 1,
      rolls: 2,
      lots: 1,
      periods: 1,
      usageRuns: 0,
      pet2edge: 1,
      audits: 1,
    });
  });
});
