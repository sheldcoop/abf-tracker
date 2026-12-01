const test = require("node:test");
const assert = require("node:assert/strict");

function snapshot() {
  return {
    schema_version: 2, revision: 0, saved_ts: null, saved_by: null,
    users: [], settings: [{ key: "m_per_panel", value_json: "2", version: 1 }],
    lifetime_profiles: [], abf_grades: [], projects: [{ id: "p" }], buildups: [{ id: "b" }],
    locations: [], roll_pairs: [{ id: "pair", archived: false }], rolls: [{ id: "roll", pair_id: "pair" }],
    condition_periods: [], substrate_lots: [], usage_runs: [], length_measurements: [],
    pet2edge_values: [], audit_log: [], legacy_id_map: [],
  };
}
function repository(data) {
  return {
    backend: "local", async loadData() { return data; },
    async checkConflict(expectedRevision) { return { hasConflict: data.revision !== expectedRevision, expectedRevision, actualRevision: data.revision }; },
    async createRecord(collection, record) { data[collection].push(record); data.revision++; },
    async updateRecord(collection, id, patch) { Object.assign(data[collection].find((r) => r.id === id), patch); data.revision++; },
    async archiveRecord(collection, id, reason) { Object.assign(data[collection].find((r) => r.id === id), { archived: true, archive_reason: reason }); data.revision++; },
    async saveData() { throw new Error("not used"); }, async loadAuditHistory() { return data.audit_log; },
  };
}

test("legacy core writes validate, calculate, void, and audit through repositories", async () => {
  const { LegacyCoreWorkflowService } = await import("../tests-node-runtime/domain/services/legacy-core-workflow-service.js");
  const data = snapshot();
  const service = new LegacyCoreWorkflowService(repository(data), undefined, () => "2026-01-01T00:00:00.000Z", (kind) => `${kind}-${data.revision}`);
  const options = { expectedRevision: 0, reason: "operator correction" };
  const lot = await service.createSubstrateLot({ name: "LOT-1", panels_planned: 2, setups_planned: 1, project_id: "p", buildup_id: "b" }, options);
  const run = await service.createUsageRun({ pair_id: "pair", lot_id: lot.id, run_ts: "2025-12-31T00:00:00Z", panels: 2, setups: 0 }, { expectedRevision: data.revision });
  assert.equal(run.length_used_m, 4);
  const measurement = await service.createLengthMeasurement({ roll_id: "roll", radial_thickness_mm: 10, core_id_mm: 83.8, abf_um: 20, pet_um: 52.33 }, { expectedRevision: data.revision });
  assert.ok(measurement.measured_length_m > 40);
  await service.setPet2Edge({ lot_id: lot.id, stage: "output", side: "front", corner: "TL", edge: "tb", value_mm: 12 }, { expectedRevision: data.revision });
  await service.voidRecord({ collection: "usage_runs", id: run.id, reason: "entered in error" }, { expectedRevision: data.revision });
  assert.equal(data.usage_runs[0].voided, true);
  assert.equal(data.audit_log.length, 6);
});

test("pair archive and restore preserve reasoned mutations", async () => {
  const { LegacyCoreWorkflowService } = await import("../tests-node-runtime/domain/services/legacy-core-workflow-service.js");
  const data = snapshot();
  const service = new LegacyCoreWorkflowService(repository(data), undefined, () => "2026-01-01T00:00:00.000Z", (kind) => `${kind}-${data.revision}`);
  const archived = await service.archivePair("pair", "finished", { expectedRevision: 0 });
  assert.equal(archived.id, "pair");
  const restored = await service.restorePair("pair", "room", "reopened", { expectedRevision: data.revision });
  assert.equal(restored.id, "pair");
  assert.equal(data.roll_pairs[0].archived, false);
  assert.equal(data.condition_periods.length, 1);
});
