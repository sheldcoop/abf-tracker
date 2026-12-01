const test = require("node:test");
const assert = require("node:assert/strict");

test("pairInsights uses typed floor-life and length domain calculations", async () => {
  const { pairInsights } = await import("../tests-node-runtime/domain/domain/insights.js");
  const data = {
    settings: [{ key: "low_length_warning_m", value_json: "5", version: 1 }],
    lifetime_profiles: [{ id: "profile", room_max_h: 100, fridge_max_h: 200, freezer_max_h: 400 }],
    roll_pairs: [{ id: "P1", grade_id: "G1" }],
    rolls: [{ id: "R1", pair_id: "P1", position: "T", initial_length_m: 4 }],
    condition_periods: [{ id: "C1", roll_id: "R1", condition: "room", start_ts: "2026-01-01T00:00:00Z", end_ts: "2026-01-01T01:00:00Z" }],
    length_measurements: [], usage_runs: [], substrate_lots: [], audit_log: [],
    abf_grades: [{ id: "G1", profile_id: "profile" }], projects: [], buildups: [], locations: [], pet2edge_values: [],
  };
  const [summary] = pairInsights(data, Date.parse("2026-01-01T02:00:00Z"));
  assert.equal(summary.low_length, true);
  assert.equal(summary.length_m, 4);
  assert.equal(summary.status, "ok");
  // the grade's profile drives floor life: 1 h in the room of 100 h = 99 % left
  assert.equal(summary.has_profile, true);
  assert.equal(Math.round(summary.pct), 99);
});
