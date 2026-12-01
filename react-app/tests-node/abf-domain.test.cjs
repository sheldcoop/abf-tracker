const test = require("node:test");
const assert = require("node:assert/strict");

test("snapshotCounts returns stable collection counts", async () => {
  const { snapshotCounts } = await import("../tests-node-runtime/domain/domain/abf-domain.js");
  const counts = snapshotCounts({
    roll_pairs: [{ id: "p1" }],
    rolls: [{ id: "r1" }, { id: "r2" }],
    substrate_lots: [{ id: "l1" }],
    condition_periods: [{ id: "c1" }, { id: "c2" }, { id: "c3" }],
    usage_runs: [],
    pet2edge_values: [{ id: "e1" }],
    audit_log: [{ id: "a1" }],
  });

  assert.deepEqual(counts, {
    pairs: 1,
    rolls: 2,
    lots: 1,
    periods: 3,
    usageRuns: 0,
    pet2edge: 1,
    audits: 1,
  });
});

test("consumedFraction applies storage time and thaw penalties", async () => {
  const { consumedFraction, floorLifePct } = await import("../tests-node-runtime/domain/domain/abf-domain.js");
  const profile = { room_max_h: 100, fridge_max_h: 200, freezer_max_h: 400, thaw_penalty_room_h: 10 };
  const periods = [
    { condition: "room", start_ts: "2026-01-01T00:00:00Z", end_ts: "2026-01-01T10:00:00Z", thaw_penalty: 1 },
    { condition: "freezer", start_ts: "2026-01-01T10:00:00Z", end_ts: null },
    { condition: "room", start_ts: "2026-01-01T10:00:00Z", end_ts: "2026-01-01T11:00:00Z", voided: true },
  ];
  const result = consumedFraction(periods, profile, "2026-01-01T14:00:00Z");
  assert.equal(result.storage_fraction, 10 / 100 + 4 / 400);
  assert.equal(result.penalty_fraction, 10 / 100);
  assert.equal(floorLifePct(periods, profile, "2026-01-01T14:00:00Z"), 79);
});

test("remainingLengthM uses the newest measurement and later runs only", async () => {
  const { remainingLengthM } = await import("../tests-node-runtime/domain/domain/abf-domain.js");
  const result = remainingLengthM({
    initial_length_m: 100,
    position: "T",
    measurements: [{ ts: "2026-01-01T10:00:00Z", measured_length_m: 80 }],
    runs: [
      { run_ts: "2026-01-01T09:00:00Z", length_used_m: 20, rolls_affected: "T" },
      { run_ts: "2026-01-01T11:00:00Z", panels: 2, setups: 1, m_per_panel: 3, m_per_setup: 2, rolls_affected: "T" },
      { run_ts: "2026-01-01T12:00:00Z", length_used_m: 50, rolls_affected: "B" },
    ],
  });
  assert.equal(result.base_m, 80);
  assert.equal(result.used_since_base_m, 8);
  assert.equal(result.remaining_m, 72);
});

test("pet2edgeMetrics reports incomplete and mirrored complete measurements", async () => {
  const { pet2edgeMetrics } = await import("../tests-node-runtime/domain/domain/abf-domain.js");
  const values = {
    TL: { tb: 13, lr: 10 }, TR: { tb: 13, lr: 12 },
    BL: { tb: 13, lr: 10 }, BR: { tb: 13, lr: 12 },
  };
  const incomplete = pet2edgeMetrics({ values: { TL: values.TL }, side: "front" });
  assert.equal(incomplete.complete, false);
  const complete = pet2edgeMetrics({
    values, side: "back", settings: { pet_back_mirrored: true }, tolerance_mm: 1,
  });
  assert.equal(complete.complete, true);
  assert.equal(complete.mirrored, true);
  assert.equal(complete.pass, true);
});

test("floor life applies condition time and thaw penalties", async () => {
  const { consumedFraction, floorLifePct } = await import("../tests-node-runtime/domain/domain/abf-domain.js");
  const profile = { room_max_h: 100, fridge_max_h: 200, freezer_max_h: 400, thaw_penalty_room_h: 10 };
  const periods = [
    { condition: "room", start_ts: "2026-01-01T00:00:00Z", end_ts: "2026-01-01T10:00:00Z", thaw_penalty: 1 },
    { condition: "fridge", start_ts: "2026-01-01T10:00:00Z", end_ts: "2026-01-02T10:00:00Z" }
  ];
  const breakdown = consumedFraction(periods, profile, "2026-01-03T00:00:00Z");
  assert.equal(breakdown.fraction, 0.32);
  assert.equal(floorLifePct(periods, profile, "2026-01-03T00:00:00Z"), 68);
});

test("remaining length uses the newest measurement and affected runs", async () => {
  const { remainingLengthM } = await import("../tests-node-runtime/domain/domain/abf-domain.js");
  const result = remainingLengthM({
    initial_length_m: 100,
    position: "T",
    measurements: [{ ts: "2026-01-02T00:00:00Z", measured_length_m: 80 }],
    runs: [
      { run_ts: "2026-01-01T00:00:00Z", rolls_affected: "T", length_used_m: 10 },
      { run_ts: "2026-01-03T00:00:00Z", rolls_affected: "B", length_used_m: 20 },
      { run_ts: "2026-01-04T00:00:00Z", rolls_affected: "T", length_used_m: 15 }
    ],
    settings: { low_length_warning_m: 10, min_usable_length_m: 5 }
  });
  assert.deepEqual(result, {
    remaining_m: 65, raw_m: 65, used_since_base_m: 15, base_m: 80,
    base_ts: Date.parse("2026-01-02T00:00:00Z"), is_negative: false,
    is_low: false, is_blocked: false
  });
});

test("PET2EDGE metrics and deltas preserve centering behavior", async () => {
  const { pet2edgeMetrics, pet2edgeDelta } = await import("../tests-node-runtime/domain/domain/abf-domain.js");
  const values = {
    TL: { tb: 1, lr: 2 }, TR: { tb: 1, lr: 6 },
    BL: { tb: 5, lr: 2 }, BR: { tb: 5, lr: 6 }
  };
  const front = pet2edgeMetrics({
    values, side: "front",
    settings: { pet_target_tb_mm: 3, pet_target_lr_mm: 4, pet_panel_height_mm: 100 },
    tolerance_mm: 2
  });
  assert.equal(front.complete, true);
  assert.equal(front.x_shift_mm, -2);
  assert.equal(front.y_shift_mm, -2);
  assert.deepEqual(pet2edgeDelta(front, { ...front, x_shift_mm: 1 }), {
    x_shift_mm: -3, y_shift_mm: 0, skew_mrad: 0
  });
});
