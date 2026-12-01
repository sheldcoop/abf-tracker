const test = require("node:test");
const assert = require("node:assert/strict");

function snapshot(revision = 0) {
  return {
    schema_version: 2, revision, saved_ts: null, saved_by: null,
    users: [], settings: [], lifetime_profiles: [], abf_grades: [{ id: "g1" }],
    projects: [], buildups: [], locations: [], roll_pairs: [], rolls: [],
    condition_periods: [], substrate_lots: [], usage_runs: [],
    length_measurements: [], pet2edge_values: [], audit_log: [], legacy_id_map: [],
  };
}

function repository(data) {
  const id = (record) => record.id ?? record.key;
  return {
    backend: "local",
    async loadData() { return data; },
    async checkConflict(expectedRevision) {
      return { hasConflict: data.revision > expectedRevision, expectedRevision, actualRevision: data.revision };
    },
    async createRecord(collection, record) {
      data[collection].push(record);
      data.revision += 1;
    },
    async updateRecord(collection, recordId, patch) {
      const row = data[collection].find((item) => id(item) === recordId);
      if (!row) throw new Error("not found");
      Object.assign(row, patch);
      data.revision += 1;
    },
    async archiveRecord() { throw new Error("not used"); },
    async saveData() { throw new Error("not used"); },
    async loadAuditHistory() { return data.audit_log; },
  };
}

test("createPair creates two rolls and open periods with audited mutations", async () => {
  const { RollPairWorkflowService } = await import("../tests-node-runtime/domain/services/roll-pair-workflow-service.js");
  const data = snapshot();
  const ids = { pair: 0, roll: 0, period: 0 };
  const service = new RollPairWorkflowService(
    repository(data),
    undefined,
    () => "2026-01-01T12:00:00.000Z",
    (kind) => `${kind}-${++ids[kind]}`,
  );
  const result = await service.createPair({
    grade_id: "g1", film_width_mm: 488, top_lot: "TOP-1", bottom_lot: "BOT-1",
    initial_length_m: 100, condition: "freezer",
  }, { expectedRevision: 0, actorId: "u1" });

  assert.equal(data.roll_pairs.length, 1);
  assert.deepEqual(data.rolls.map((roll) => roll.supplier_lot_no), ["TOP-1", "BOT-1"]);
  assert.equal(data.condition_periods.length, 2);
  assert.ok(data.condition_periods.every((period) => period.end_ts === null && period.thaw_penalty === 0));
  assert.equal(result.auditEntries.length, 5);
  assert.equal(data.audit_log.length, 5);
});

test("movePair closes open periods, opens new ones, and applies freezer thaw penalty", async () => {
  const { RollPairWorkflowService } = await import("../tests-node-runtime/domain/services/roll-pair-workflow-service.js");
  const data = snapshot();
  const ids = { pair: 0, roll: 0, period: 0 };
  const service = new RollPairWorkflowService(repository(data), undefined, () => "2026-01-02T12:00:00.000Z",
    (kind) => `${kind}-${++ids[kind]}`);
  const created = await service.createPair({
    grade_id: "g1", film_width_mm: 488, top_lot: "T", bottom_lot: "B",
    initial_length_m: 80, condition: "freezer", start_ts: "2026-01-01T00:00:00Z",
  }, { expectedRevision: 0 });
  const moved = await service.movePair({
    pair_id: created.pair.id, condition: "room", ts: "2026-01-02T00:00:00Z", thaw_penalty: true,
  }, { expectedRevision: created.revision });

  assert.equal(data.condition_periods.filter((period) => period.end_ts === null).length, 2);
  assert.deepEqual(data.condition_periods.map((period) => period.thaw_penalty), [0, 0, 1, 1]);
  assert.ok(data.condition_periods.slice(0, 2).every((period) => period.end_ts === "2026-01-02T00:00:00.000Z"));
  assert.equal(moved.condition_periods[0].condition, "room");
});

test("movePair rejects future moves, non-freezer thaw penalties, and archived pairs", async () => {
  const { RollPairWorkflowService } = await import("../tests-node-runtime/domain/services/roll-pair-workflow-service.js");
  const data = snapshot();
  const service = new RollPairWorkflowService(repository(data), undefined, () => "2026-01-03T00:00:00.000Z");
  const created = await service.createPair({
    grade_id: "g1", film_width_mm: 488, top_lot: "T", bottom_lot: "B",
    initial_length_m: 80, condition: "room",
  }, { expectedRevision: 0 });
  await assert.rejects(() => service.movePair({
    pair_id: created.pair.id, condition: "freezer", thaw_penalty: true,
  }, { expectedRevision: created.revision }), /only applies when a roll leaves the Freezer/);
  await assert.rejects(() => service.movePair({
    pair_id: created.pair.id, condition: "freezer", ts: "2026-01-04T00:00:00Z",
  }, { expectedRevision: created.revision }), /cannot be in the future/);
  data.roll_pairs[0].archived = true;
  await assert.rejects(() => service.movePair({
    pair_id: created.pair.id, condition: "freezer",
  }, { expectedRevision: data.revision }), /archived/);
});
