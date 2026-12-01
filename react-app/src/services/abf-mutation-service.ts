import type { AbfAuditRow } from "../types/abf";
import type { AbfCollection, AbfRepository, ConflictResult } from "../repositories/abf-repository";

export interface MutationOptions {
  expectedRevision: number;
  actorId?: string | null;
  reason?: string | null;
  auditField?: string | null;
  auditOldValue?: unknown;
  auditNewValue?: unknown;
}

export interface MutationResult {
  collection: AbfCollection;
  id: string | null;
  revision: number;
  auditEntries: AbfAuditRow[];
}

export class RevisionConflictError extends Error {
  readonly code = "revision_conflict";

  constructor(readonly conflict: ConflictResult) {
    super(
      `Data changed in another session. Expected revision ${conflict.expectedRevision}, found ${conflict.actualRevision}.`,
    );
    this.name = "RevisionConflictError";
  }
}

/**
 * Application-level write orchestration. Repositories own persistence; this
 * service owns optimistic locking and the audit trail shared by all backends.
 */
export class RepositoryAbfMutationService {
  constructor(
    private readonly repository: AbfRepository,
    private readonly actorId = "actor_system",
    private readonly now: () => string = () => new Date().toISOString(),
    private readonly nextAuditId: () => string = () =>
      `aud_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`,
  ) {}

  async create(
    collection: Exclude<AbfCollection, "audit_log">,
    record: Record<string, unknown>,
    options: MutationOptions,
  ): Promise<MutationResult> {
    this.validateOptions(options);
    if (!record || typeof record !== "object") throw new Error("A record is required.");
    await this.assertCurrent(options.expectedRevision);
    await this.repository.createRecord(collection, record);
    const id = getRecordId(record);
    const auditEntries = [this.audit(
      collection,
      id,
      "create",
      options.auditField ?? null,
      options.auditOldValue ?? null,
      options.auditField ? options.auditNewValue : record,
      options,
    )];
    await this.appendAudits(auditEntries);
    return this.result(collection, id, auditEntries);
  }

  async update(
    collection: Exclude<AbfCollection, "audit_log">,
    id: string,
    patch: Record<string, unknown>,
    options: MutationOptions,
  ): Promise<MutationResult> {
    this.validateOptions(options);
    if (!id.trim()) throw new Error("A record id is required.");
    if (!patch || Object.keys(patch).length === 0) throw new Error("An update patch is required.");
    const before = await this.findRecord(collection, id);
    await this.assertCurrent(options.expectedRevision);
    await this.repository.updateRecord(collection, id, patch);
    const auditEntries = Object.keys(patch)
      .filter((field) => before[field] !== patch[field])
      .map((field) => this.audit(collection, id, "update", field, before[field] ?? null, patch[field], options));
    await this.appendAudits(auditEntries);
    return this.result(collection, id, auditEntries);
  }

  async archive(
    collection: Exclude<AbfCollection, "audit_log">,
    id: string,
    reason: string,
    options: MutationOptions,
  ): Promise<MutationResult> {
    this.validateOptions(options);
    if (!reason.trim()) throw new Error("A reason is required to archive a record.");
    const before = await this.findRecord(collection, id);
    await this.assertCurrent(options.expectedRevision);
    await this.repository.archiveRecord(collection, id, reason);
    const auditEntries = [this.audit(collection, id, "archive", "archived", before.archived ?? false, true, {
      ...options,
      reason,
    })];
    await this.appendAudits(auditEntries);
    return this.result(collection, id, auditEntries);
  }

  private async assertCurrent(expectedRevision: number): Promise<void> {
    const conflict = await this.repository.checkConflict(expectedRevision);
    if (conflict.hasConflict) throw new RevisionConflictError(conflict);
  }

  private async findRecord(collection: AbfCollection, id: string): Promise<Record<string, unknown>> {
    const data = await this.repository.loadData();
    const rows = data[collection];
    if (!Array.isArray(rows)) throw new Error(`Collection ${collection} is not writable.`);
    const row = rows.find((candidate) => getRecordId(candidate as Record<string, unknown>) === id);
    if (!row) throw new Error(`Record ${id} not found in ${collection}.`);
    return { ...(row as Record<string, unknown>) };
  }

  private async appendAudits(entries: AbfAuditRow[]): Promise<void> {
    for (const entry of entries) {
      await this.repository.createRecord("audit_log", entry as unknown as Record<string, unknown>);
    }
  }

  private audit(
    collection: AbfCollection,
    id: string | null,
    action: string,
    field: string | null,
    oldValue: unknown,
    newValue: unknown,
    options: MutationOptions,
  ): AbfAuditRow {
    return {
      id: this.nextAuditId(),
      ts: this.now(),
      user_id: options.actorId ?? this.actorId,
      entity: entityName(collection),
      entity_id: id,
      action,
      field,
      old_value: oldValue,
      new_value: newValue,
      reason: options.reason ?? null,
    };
  }

  private async result(collection: AbfCollection, id: string | null, auditEntries: AbfAuditRow): Promise<MutationResult>;
  private async result(collection: AbfCollection, id: string | null, auditEntries: AbfAuditRow[]): Promise<MutationResult>;
  private async result(collection: AbfCollection, id: string | null, auditEntries: AbfAuditRow | AbfAuditRow[]): Promise<MutationResult> {
    const data = await this.repository.loadData();
    return { collection, id, revision: data.revision, auditEntries: Array.isArray(auditEntries) ? auditEntries : [auditEntries] };
  }

  private validateOptions(options: MutationOptions): void {
    if (!Number.isInteger(options.expectedRevision) || options.expectedRevision < 0) {
      throw new Error("expectedRevision must be a non-negative integer.");
    }
  }
}

function getRecordId(record: Record<string, unknown>): string | null {
  const value = record.id ?? record.app_id ?? record.key ?? record.setting_key;
  return typeof value === "string" && value.trim() ? value : null;
}

function entityName(collection: AbfCollection): string {
  const names: Partial<Record<AbfCollection, string>> = {
    roll_pairs: "roll_pair",
    condition_periods: "condition_period",
    substrate_lots: "substrate_lot",
    usage_runs: "usage_run",
    length_measurements: "length_measurement",
    pet2edge_values: "pet2edge_value",
    lifetime_profiles: "lifetime_profile",
    abf_grades: "abf_grade",
    legacy_id_map: "legacy_id_map",
  };
  return names[collection] ?? collection.replace(/s$/, "");
}
