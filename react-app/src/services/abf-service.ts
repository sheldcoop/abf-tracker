import type { AbfData } from "../types/abf";
import type { AbfRepository, BackendKind } from "../repositories/abf-repository";

/**
 * Loading and saving the whole dataset through a repository (local, SharePoint or Dataverse).
 * The write rules themselves live in the legacy store (store/abf-store.ts).
 */
export interface AbfDataService {
  readonly backend: BackendKind;
  load(): Promise<AbfData>;
  save(data: AbfData): Promise<AbfData>;
  loadAudit(limit?: number): Promise<AbfData["audit_log"]>;
}

export class RepositoryAbfDataService implements AbfDataService {
  constructor(private readonly repository: AbfRepository) {}
  get backend(): BackendKind {
    return this.repository.backend;
  }

  load(): Promise<AbfData> {
    return this.repository.loadData();
  }

  async save(data: AbfData): Promise<AbfData> {
    const conflict = await this.repository.checkConflict(data.revision);
    if (conflict.hasConflict) {
      throw new Error(
        `Data changed in another session. Expected revision ${conflict.expectedRevision}, found ${conflict.actualRevision}.`,
      );
    }
    const saved = await this.repository.saveData(data);
    return { ...data, revision: saved.revision, saved_ts: saved.saved_ts, saved_by: saved.saved_by };
  }

  loadAudit(limit = 200): Promise<AbfData["audit_log"]> {
    return this.repository.loadAuditHistory(limit);
  }
}
