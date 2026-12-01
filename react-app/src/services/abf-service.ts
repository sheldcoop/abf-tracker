import type { AbfData } from "../types/abf";
import type { AbfRepository, BackendKind } from "../repositories/abf-repository";
import { RepositoryAbfMutationService } from "./abf-mutation-service";
import { RollPairWorkflowService } from "./roll-pair-workflow-service";
import { LegacyCoreWorkflowService } from "./legacy-core-workflow-service";

export interface AbfDataService {
  readonly backend: BackendKind;
  readonly mutations: RepositoryAbfMutationService;
  readonly rollPairWorkflow: RollPairWorkflowService;
  readonly legacyWorkflow: LegacyCoreWorkflowService;
  load(): Promise<AbfData>;
  save(data: AbfData): Promise<AbfData>;
  loadAudit(limit?: number): Promise<AbfData["audit_log"]>;
}

export class RepositoryAbfDataService implements AbfDataService {
  readonly mutations: RepositoryAbfMutationService;
  readonly rollPairWorkflow: RollPairWorkflowService;
  readonly legacyWorkflow: LegacyCoreWorkflowService;

  constructor(private readonly repository: AbfRepository) {
    this.mutations = new RepositoryAbfMutationService(repository);
    this.rollPairWorkflow = new RollPairWorkflowService(repository, this.mutations);
    this.legacyWorkflow = new LegacyCoreWorkflowService(repository, this.mutations);
  }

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
