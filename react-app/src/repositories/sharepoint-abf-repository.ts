import type { AbfData } from "../types/abf";
import type { AbfCollection, AbfRepository, ConflictResult, SaveResult } from "./abf-repository";
import type { SharePointListConfig } from "../config/app-config";

/**
 * SharePoint adapter boundary.
 *
 * This implementation intentionally remains explicit about authentication and
 * connector requirements; it must be wired through an approved auth path.
 */
export class SharePointAbfRepository implements AbfRepository {
  readonly backend = "sharepoint" as const;

  constructor(
    private readonly siteUrl: string,
    private readonly lists: SharePointListConfig,
  ) {}

  async loadData(): Promise<AbfData> {
    this.assertConfigured();
    return Promise.reject(
      new Error(
        "SharePoint load is not enabled in this React migration build yet. Configure approved connector/auth flow first.",
      ),
    );
  }

  async saveData(): Promise<SaveResult> {
    this.assertConfigured();
    return Promise.reject(
      new Error(
        "SharePoint save is not enabled in this React migration build yet. Configure approved connector/auth flow first.",
      ),
    );
  }

  createRecord(_collection: AbfCollection, _record: Record<string, unknown>): Promise<void> {
    this.assertConfigured();
    return Promise.reject(new Error("SharePoint createRecord is not enabled in this React migration build yet."));
  }

  updateRecord(_collection: AbfCollection, _id: string, _patch: Record<string, unknown>): Promise<void> {
    this.assertConfigured();
    return Promise.reject(new Error("SharePoint updateRecord is not enabled in this React migration build yet."));
  }

  archiveRecord(_collection: AbfCollection, _id: string, _reason: string): Promise<void> {
    this.assertConfigured();
    return Promise.reject(new Error("SharePoint archiveRecord is not enabled in this React migration build yet."));
  }

  async checkConflict(expectedRevision: number): Promise<ConflictResult> {
    this.assertConfigured();
    return {
      hasConflict: false,
      expectedRevision,
      actualRevision: expectedRevision,
    };
  }

  async loadAuditHistory(): Promise<AbfData["audit_log"]> {
    this.assertConfigured();
    return [];
  }

  private assertConfigured() {
    if (!this.siteUrl.trim()) {
      throw new Error("VITE_SHAREPOINT_SITE_URL is required for SharePoint mode.");
    }
    if (!this.lists.roll_pairs.trim()) {
      throw new Error("SharePoint list configuration is incomplete.");
    }
  }
}
