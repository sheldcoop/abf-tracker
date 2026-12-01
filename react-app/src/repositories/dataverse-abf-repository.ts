import type { AbfData } from "../types/abf";
import type { AbfRepository, ConflictResult, SaveResult } from "./abf-repository";

/**
 * Placeholder for the later move to Dataverse (see DATAVERSE_MIGRATION_BLUEPRINT.md).
 * It mirrors the SharePoint repository: one table per list, same columns.
 */
export class DataverseAbfRepository implements AbfRepository {
  readonly backend = "dataverse" as const;

  constructor(private readonly environmentUrl: string, private readonly apiVersion: string) {}

  loadData(): Promise<AbfData> { return Promise.reject(this.notReady()); }
  saveData(_data: AbfData): Promise<SaveResult> { return Promise.reject(this.notReady()); }
  checkConflict(_expectedRevision: number): Promise<ConflictResult> { return Promise.reject(this.notReady()); }

  private notReady() {
    return new Error(`Dataverse is not set up in this build (environment "${this.environmentUrl || "not configured"}", API ${this.apiVersion}).`);
  }
}
