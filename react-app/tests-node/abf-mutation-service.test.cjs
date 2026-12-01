const test = require("node:test");
const assert = require("node:assert/strict");

function data(revision = 3) {
  return {
    schema_version: 2, revision, saved_ts: null, saved_by: null,
    users: [], settings: [], lifetime_profiles: [], abf_grades: [], projects: [],
    buildups: [], locations: [], roll_pairs: [{ id: "pair-1", archived: false, note: "old" }],
    rolls: [], condition_periods: [], substrate_lots: [], usage_runs: [],
    length_measurements: [], pet2edge_values: [], audit_log: [], legacy_id_map: [],
  };
}

function repository(snapshot) {
  return {
    backend: "local",
    async loadData() { return snapshot; },
    async checkConflict(expectedRevision) {
      return { hasConflict: snapshot.revision > expectedRevision, expectedRevision, actualRevision: snapshot.revision };
    },
    async createRecord(collection, record) {
      snapshot[collection].push(record);
      snapshot.revision += 1;
    },
    async updateRecord(collection, id, patch) {
      const row = snapshot[collection].find((item) => item.id === id);
      Object.assign(row, patch);
      snapshot.revision += 1;
    },
    async archiveRecord(collection, id, reason) {
      const row = snapshot[collection].find((item) => item.id === id);
      Object.assign(row, { archived: true, archive_reason: reason });
      snapshot.revision += 1;
    },
    async saveData() { throw new Error("not used"); },
    async loadAuditHistory() { return snapshot.audit_log; },
  };
}

test("create, update, and archive append typed audit entries", async () => {
  const { RepositoryAbfMutationService } = await import("../tests-node-runtime/domain/services/abf-mutation-service.js");
  const snapshot = data();
  const service = new RepositoryAbfMutationService(repository(snapshot), "user-1", () => "2026-01-01T00:00:00.000Z", () => "audit-1");

  const created = await service.create("projects", { id: "project-1", name: "ABF" }, { expectedRevision: 3 });
  assert.equal(created.auditEntries[0].action, "create");
  const updated = await service.update("roll_pairs", "pair-1", { note: "new" }, { expectedRevision: 5, reason: "Correction" });
  assert.equal(updated.auditEntries[0].old_value, "old");
  const archived = await service.archive("roll_pairs", "pair-1", "Finished", { expectedRevision: 7 });
  assert.equal(archived.auditEntries[0].field, "archived");
  assert.equal(snapshot.audit_log.length, 3);
  assert.equal(snapshot.audit_log[1].user_id, "user-1");
});

test("rejects stale revisions before mutating", async () => {
  const { RepositoryAbfMutationService, RevisionConflictError } = await import("../tests-node-runtime/domain/services/abf-mutation-service.js");
  const snapshot = data(9);
  const service = new RepositoryAbfMutationService(repository(snapshot));
  await assert.rejects(
    service.archive("roll_pairs", "pair-1", "Finished", { expectedRevision: 3 }),
    (error) => error instanceof RevisionConflictError && error.conflict.actualRevision === 9,
  );
  assert.equal(snapshot.roll_pairs[0].archived, false);
});
