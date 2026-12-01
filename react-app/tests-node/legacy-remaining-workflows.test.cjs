const test = require("node:test");
const assert = require("node:assert/strict");

function repository(data) {
  return {
    backend: "local",
    async loadData() { return data; },
    async checkConflict(expectedRevision) {
      return { hasConflict: expectedRevision !== data.revision, expectedRevision, actualRevision: data.revision };
    },
    async createRecord(collection, record) { data[collection].push(record); data.revision++; },
    async updateRecord(collection, id, patch) {
      const row = data[collection].find((candidate) => (candidate.id ?? candidate.key) === id);
      if (!row) throw new Error("missing");
      Object.assign(row, patch); data.revision++;
    },
    async archiveRecord(collection, id, reason) {
      Object.assign(data[collection].find((candidate) => candidate.id === id), { archived: true, archive_reason: reason });
      data.revision++;
    },
    async saveData() { throw new Error("not used"); },
    async loadAuditHistory() { return data.audit_log; },
  };
}

function snapshot() {
  return {
    schema_version: 2, revision: 0, saved_ts: null, saved_by: null,
    users: [], settings: [{ key: "status_warning_pct", value_json: "80", version: 1 }],
    lifetime_profiles: [{ id: "official", is_official: true }], abf_grades: [{ id: "g1" }],
    projects: [], buildups: [], locations: [{ id: "loc", name: "Room", rows: 2, cols: 2, condition: "room" }],
    roll_pairs: [{ id: "pair", grade_id: "g1", archived: false }],
    rolls: [{ id: "roll", pair_id: "pair", supplier_lot_no: "old", initial_length_m: 10 }],
    condition_periods: [{ id: "period", roll_id: "roll", condition: "room", start_ts: "2020-01-01T00:00:00.000Z", end_ts: null, voided: false }],
    substrate_lots: [{ id: "lot", name: "LOT", panels_planned: 1, setups_planned: 1 }],
    usage_runs: [], length_measurements: [], pet2edge_values: [], audit_log: [], legacy_id_map: [],
  };
}

test("remaining legacy writes validate, mutate, and audit through the repository", async () => {
  const { LegacyCoreWorkflowService } = await import("../tests-node-runtime/domain/services/legacy-core-workflow-service.js");
  const data = snapshot();
  const service = new LegacyCoreWorkflowService(repository(data), undefined, () => "2026-01-01T00:00:00.000Z", (kind) => `${kind}-${data.revision}`);
  const opts = () => ({ expectedRevision: data.revision, reason: "operator correction" });

  await service.assignSlot({ pair_id: "pair", location_id: "loc", slot_no: 1 }, opts());
  await service.updatePair({ pair_id: "pair", fields: { film_width_mm: 100 } }, opts());
  await service.updateRoll({ roll_id: "roll", fields: { supplier_lot_no: "new" } }, opts());
  await service.updateSubstrateLot({ lot_id: "lot", fields: { panels_planned: 2 } }, opts());
  await service.updateConditionPeriod({ period_id: "period", fields: { note: "corrected" } }, opts());
  await service.voidConditionPeriod("period", "entered in error", opts());
  const project = await service.createProject({ code: "PRJ", name: "Project" }, opts());
  await service.updateProject({ id: project.id, fields: { name: "Renamed" } }, opts());
  const buildup = await service.createBuildup({ code: "BUILD" }, opts());
  await service.updateBuildup({ id: buildup.id, fields: { active: false } }, opts());
  await service.updateSettings({ status_warning_pct: 90, default_profile_id: "official" }, opts());

  assert.equal(data.roll_pairs[0].slot_no, 1);
  assert.equal(data.rolls[0].supplier_lot_no, "new");
  assert.equal(data.condition_periods[0].voided, true);
  assert.equal(data.projects[0].name, "Renamed");
  assert.equal(data.buildups[0].active, false);
  assert.equal(JSON.parse(data.settings.find((row) => row.key === "status_warning_pct").value_json), 90);
  assert.ok(data.audit_log.length >= 10);
});

test("remaining legacy writes require reasons and reject occupied slots", async () => {
  const { LegacyCoreWorkflowService } = await import("../tests-node-runtime/domain/services/legacy-core-workflow-service.js");
  const data = snapshot();
  const service = new LegacyCoreWorkflowService(repository(data));
  await assert.rejects(() => service.updatePair({ pair_id: "pair", fields: { note: "x" } }, { expectedRevision: 0 }), /reason/i);
  await assert.rejects(() => service.assignSlot({ pair_id: "pair", location_id: "loc", slot_no: 9 }, { expectedRevision: 0, reason: "correction" }), /does not exist/i);
});

test("condition-period corrections reject voided and overlapping periods", async () => {
  const { LegacyCoreWorkflowService } = await import("../tests-node-runtime/domain/services/legacy-core-workflow-service.js");
  const data = snapshot();
  data.condition_periods.push({
    id: "period-2", roll_id: "roll", condition: "fridge",
    start_ts: "2020-02-01T00:00:00.000Z", end_ts: null, voided: false,
  });
  const service = new LegacyCoreWorkflowService(repository(data), undefined, () => "2026-01-01T00:00:00.000Z");
  await assert.rejects(
    () => service.updateConditionPeriod({ period_id: "period", fields: { end_ts: "2020-02-15T00:00:00.000Z" } }, { expectedRevision: 0, reason: "correction" }),
    /overlaps/i,
  );
  data.condition_periods[0].voided = true;
  await assert.rejects(
    () => service.updateConditionPeriod({ period_id: "period", fields: { note: "late" } }, { expectedRevision: 0, reason: "correction" }),
    /voided/i,
  );
});
