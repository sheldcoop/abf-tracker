const test = require("node:test");
const assert = require("node:assert/strict");

test("filterAuditRows matches old/new values, reasons and sorts newest first", async () => {
  const { filterAuditRows } = await import("../tests-node-runtime/domain/domain/settings-admin.js");
  const rows = [
    { id: "1", ts: "2026-01-01", user_id: "u", entity: "grade", entity_id: "g1", action: "update", field: "name", old_value: "Old", new_value: "New", reason: "calibration" },
    { id: "2", ts: "2026-02-01", user_id: "u", entity: "project", entity_id: "p1", action: "create", field: null, old_value: null, new_value: { name: "Pilot" }, reason: null },
  ];
  assert.deepEqual(filterAuditRows(rows, { query: "calibration" }).map((row) => row.id), ["1"]);
  assert.deepEqual(filterAuditRows(rows).map((row) => row.id), ["2", "1"]);
});

test("local JSON serialization round trips and rejects incomplete snapshots", async () => {
  const { parseLocalData, serializeLocalData } = await import("../tests-node-runtime/domain/domain/settings-admin.js");
  const data = { schema_version: 2, revision: 3, saved_ts: null, saved_by: null,
    users: [], settings: [], lifetime_profiles: [], abf_grades: [], projects: [], buildups: [], locations: [],
    roll_pairs: [], rolls: [], condition_periods: [], substrate_lots: [], usage_runs: [], length_measurements: [],
    pet2edge_values: [], audit_log: [], legacy_id_map: [] };
  assert.deepEqual(parseLocalData(serializeLocalData(data)), data);
  assert.throws(() => parseLocalData("{}"), /missing collections/);
});
