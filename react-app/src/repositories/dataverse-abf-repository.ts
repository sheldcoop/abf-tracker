import type { AbfData } from "../types/abf";
import type { AbfCollection, AbfRepository, ConflictResult, SaveResult } from "./abf-repository";

/**
 * Dataverse adapter boundary placeholder.
 * Table creation and connector wiring are intentionally out of scope here.
 */
export class DataverseAbfRepository implements AbfRepository {
  readonly backend = "dataverse" as const;

  constructor(
    private readonly environmentUrl: string,
    private readonly apiVersion: string,
  ) {}

  async loadData(): Promise<AbfData> {
    this.assertConfigured();
    return Promise.reject(new Error("Dataverse adapter is not configured in this build."));
  }

  async saveData(): Promise<SaveResult> {
    this.assertConfigured();
    return Promise.reject(new Error("Dataverse adapter is not configured in this build."));
  }

  createRecord(_collection: AbfCollection, _record: Record<string, unknown>): Promise<void> {
    this.assertConfigured();
    return Promise.reject(new Error("Dataverse createRecord is not configured in this build."));
  }

  updateRecord(_collection: AbfCollection, _id: string, _patch: Record<string, unknown>): Promise<void> {
    this.assertConfigured();
    return Promise.reject(new Error("Dataverse updateRecord is not configured in this build."));
  }

  archiveRecord(_collection: AbfCollection, _id: string, _reason: string): Promise<void> {
    this.assertConfigured();
    return Promise.reject(new Error("Dataverse archiveRecord is not configured in this build."));
  }

  async checkConflict(expectedRevision: number): Promise<ConflictResult> {
    this.assertConfigured();
    return { hasConflict: false, expectedRevision, actualRevision: expectedRevision };
  }

  async loadAuditHistory(): Promise<AbfData["audit_log"]> {
    this.assertConfigured();
    return [];
  }

  private assertConfigured() {
    if (!this.environmentUrl.trim()) {
      throw new Error("VITE_DATAVERSE_ENVIRONMENT_URL is required for Dataverse mode.");
    }
    if (!this.apiVersion.trim()) {
      throw new Error("VITE_DATAVERSE_API_VERSION is required for Dataverse mode.");
    }
  }
}
