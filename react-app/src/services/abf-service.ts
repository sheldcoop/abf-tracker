import type { AbfData } from "../types/abf";
import type { AbfRepository, BackendKind, DataVersion } from "../repositories/abf-repository";

/**
 * Loading and saving the whole dataset through a repository (local, SharePoint or Dataverse).
 * The write rules themselves live in the legacy store (store/abf-store.ts).
 */
export interface AbfDataService {
  readonly backend: BackendKind;
  load(): Promise<AbfData>;
  save(data: AbfData): Promise<AbfData>;
  /** Has someone else saved after `revision`? (cheap check for the minute refresh) */
  hasNewer(revision: number): Promise<boolean>;
  /** Earlier saves, when the storage keeps them (JSON mode); undefined otherwise. */
  readonly versions?: () => Promise<DataVersion[]>;
  readonly loadVersion?: (revision: number) => Promise<AbfData | null>;
}

export class RepositoryAbfDataService implements AbfDataService {
  readonly versions?: () => Promise<DataVersion[]>;
  readonly loadVersion?: (revision: number) => Promise<AbfData | null>;
  constructor(private readonly repository: AbfRepository) {
    if (repository.versions && repository.loadVersion) {
      this.versions = () => repository.versions!();
      this.loadVersion = (rev) => repository.loadVersion!(rev);
    }
  }
  get backend(): BackendKind {
    return this.repository.backend;
  }

  load(): Promise<AbfData> {
    return this.repository.loadData();
  }

  async hasNewer(revision: number): Promise<boolean> {
    return (await this.repository.checkConflict(revision)).hasConflict;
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

}
