const test = require("node:test");
const assert = require("node:assert/strict");
const base = {
  schema_version: 2, revision: 1, saved_ts: null, saved_by: null,
  users: [], settings: [{ key: "low_length_warning_m", value_json: "5" }, { key: "min_usable_length_m", value_json: "0" }],
  lifetime_profiles: [], abf_grades: [], projects: [{ id: "p1", name: "Project" }],
  buildups: [{ id: "b1", name: "Build-up" }], locations: [], roll_pairs: [{ id: "pair-1", grade_id: "g1", top_lot: "A", bottom_lot: "B" }],
  rolls: [{ id: "r1", pair_id: "pair-1", position: "T", initial_length_m: 10 }, { id: "r2", pair_id: "pair-1", position: "B", initial_length_m: 10 }],
  condition_periods: [], substrate_lots: [{ id: "lot-1", project_id: "p1", buildup_id: "b1", panels_planned: 5, setups_planned: 1 }],
  usage_runs: [{ id: "run-1", pair_id: "pair-1", lot_id: "lot-1", run_ts: "2026-01-01", panels: 2, setups: 1, length_used_m: 3 }],
  length_measurements: [], pet2edge_values: [], audit_log: [], legacy_id_map: [],
};

test("pair detail model presents both rolls and usage", async () => {
  const { pairDetailRows, rollPositionLabel } = await import("../tests-node-runtime/domain/domain/detail-view.js");
  const model = pairDetailRows(base, base.roll_pairs[0], Date.parse("2026-01-02"));
  assert.equal(model.rolls.length, 2);
  assert.equal(model.runs.length, 1);
  assert.equal(model.lengths[0].remaining_m, 7);
  assert.equal(rollPositionLabel(model.rolls[0]), "Top");
});

test("lot detail model totals active material and readings", async () => {
  const { lotDetailRows } = await import("../tests-node-runtime/domain/domain/detail-view.js");
  const model = lotDetailRows(base, base.substrate_lots[0]);
  assert.equal(model.runs.length, 1);
  assert.equal(model.usedM, 3);
  assert.equal(model.petValues.length, 0);
});
