import { calcRollLengthM } from "../domain/abf-domain.js";
import type {
  AbfConditionPeriod, AbfLengthMeasurement, AbfPet2EdgeValue,
  AbfRoll, AbfRollPair, AbfSubstrateLot, AbfUsageRun,
} from "../types/abf";
import type { AbfRepository } from "../repositories/abf-repository";
import { RepositoryAbfMutationService, type MutationOptions, type MutationResult } from "./abf-mutation-service.js";

type IdKind = "lot" | "run" | "measurement" | "pet2edge" | "period" | "project" | "buildup";
type IdFactory = (kind: IdKind) => string;
export interface SubstrateLotInput extends Partial<AbfSubstrateLot> {
  name: string; panels_planned: number; setups_planned: number;
}
export interface SubstrateLotUpdate { lot_id?: string; id?: string; fields: Partial<AbfSubstrateLot> & Record<string, unknown>; }
export interface UsageRunInput {
  pair_id: string; lot_id: string; run_ts: string | number; panels: number; setups: number;
  m_per_panel?: number; m_per_setup?: number; rolls_affected?: "T" | "B" | "S" | "both";
  note?: string; kind?: string;
}
export interface LengthMeasurementInput {
  roll_id: string; radial_thickness_mm: number; core_id_mm: number; abf_um: number; pet_um: number;
  expected_length_m?: number | null; ts?: string | number; note?: string; kind?: string;
}
export interface Pet2EdgeInput extends Omit<AbfPet2EdgeValue, "id" | "ts" | "voided"> {
  lot_id: string; stage: "dummy" | "output"; side: "front" | "back"; corner: "TL" | "TR" | "BL" | "BR"; edge: "tb" | "lr";
  value_mm: number | null; ts?: string | number; kind?: string;
}
export interface VoidInput { collection: "usage_runs" | "length_measurements" | "pet2edge_values" | "roll_pairs" | "substrate_lots"; id: string; reason: string; }
export interface FieldUpdate { id: string; fields: Record<string, unknown>; }
export interface PairSlotInput { pair_id: string; location_id?: string | null; slot_no?: number | null; }
export interface ConditionPeriodUpdate { period_id: string; fields: Partial<AbfConditionPeriod> & Record<string, unknown>; }
export interface ListEntryInput { code: string; name?: string; }
export interface SettingsUpdate { values: Record<string, unknown>; }

export class LegacyCoreWorkflowService {
  private readonly mutation: RepositoryAbfMutationService;
  constructor(
    private readonly repository: AbfRepository,
    mutation?: RepositoryAbfMutationService,
    private readonly now: () => string = () => new Date().toISOString(),
    private readonly nextId: IdFactory = (kind) => `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
  ) { this.mutation = mutation ?? new RepositoryAbfMutationService(repository); }

  async createSubstrateLot(input: SubstrateLotInput, options: MutationOptions): Promise<AbfSubstrateLot & { mutation: MutationResult }> {
    const data = await this.repository.loadData();
    this.validateLot(input, data);
    const lot: AbfSubstrateLot = { ...input, id: this.nextId("lot"), name: input.name.trim(), project_id: input.project_id ?? null, buildup_id: input.buildup_id ?? null, archived: false, created_ts: this.now() };
    const mutation = await this.mutation.create("substrate_lots", lot as Record<string, unknown>, { ...options, auditNewValue: lot.name });
    return { ...lot, mutation };
  }

  async updateSubstrateLot(input: SubstrateLotUpdate, options: MutationOptions): Promise<MutationResult> {
    const data = await this.repository.loadData();
    const lotId = input.lot_id ?? input.id;
    if (!lotId) throw new Error("A substrate lot id is required.");
    const lot = data.substrate_lots.find((row) => row.id === lotId);
    if (!lot) throw new Error(`Substrate lot ${lotId} not found.`);
    const fields = input.fields;
    if (!Object.keys(fields).length) throw new Error("Nothing was changed");
    if ("name" in fields) {
      if (typeof fields.name !== "string" || !fields.name.trim()) throw new Error("The lot needs a name");
      if (!options.reason?.trim()) throw new Error("A reason is required to rename a lot");
      if (data.substrate_lots.some((row) => row.id !== lot.id && row.name === fields.name)) throw new Error(`A substrate lot called ${fields.name} already exists`);
    }
    this.validateRefs(fields, data);
    for (const key of ["panels_planned", "setups_planned"]) if (key in fields && (!isNumber(fields[key]) || (fields[key] as number) < 0)) throw new Error("Panels and setups must be 0 or more");
    return this.mutation.update("substrate_lots", lot.id, fields, options);
  }

  updateLot(input: SubstrateLotUpdate, options: MutationOptions): Promise<MutationResult> {
    return this.updateSubstrateLot(input, options);
  }

  async assignSlot(input: PairSlotInput, options: MutationOptions): Promise<MutationResult> {
    if (!options.reason?.trim()) throw new Error("A reason is required to assign or reassign a slot");
    const data = await this.repository.loadData();
      const pair = data.roll_pairs.find((row) => row.id === input.pair_id);
      if (!pair) throw new Error(`Roll pair ${input.pair_id} not found.`);
      if (pair.archived) throw new Error("This pair is archived.");
      const slot = input.slot_no == null ? null : input.slot_no;
      const locationId = slot === null ? null : input.location_id;
      if (slot !== null) {
        if (!locationId) throw new Error("A location is required when assigning a slot.");
        const location = data.locations.find((row) => row.id === locationId);
        if (!location) throw new Error(`Location ${locationId} not found.`);
        if (!Number.isInteger(slot) || !isNumber(location.rows) || !isNumber(location.cols) || slot < 1 || slot > location.rows * location.cols) {
          throw new Error(`Slot ${slot} does not exist in ${location.name ?? location.id}.`);
        }
        const taken = data.roll_pairs.find((row) => row.id !== pair.id && !row.archived && row.location_id === locationId && row.slot_no === slot);
        if (taken) throw new Error(`Slot ${slot} in ${location.name ?? location.id} is already used by ${taken.id}.`);
        const rollIds = data.rolls.filter((roll) => roll.pair_id === pair.id).map((roll) => roll.id);
        const conditions = data.condition_periods.filter((period) => rollIds.includes(period.roll_id ?? "") && !period.voided && period.end_ts == null).map((period) => period.condition);
        if (!conditions.includes(location.condition as string)) throw new Error(`This pair is not in the ${location.condition}, so it cannot sit in ${location.name ?? location.id}.`);
      }
      if (pair.location_id === locationId && pair.slot_no === slot) throw new Error("Nothing was changed");
      return this.mutation.update("roll_pairs", pair.id, { location_id: locationId, slot_no: slot }, options);
    }

    async updatePair(input: FieldUpdate & { pair_id?: string }, options: MutationOptions): Promise<MutationResult> {
      const id = input.pair_id ?? input.id;
      if (!options.reason?.trim()) throw new Error("A reason is required to change a pair");
      const data = await this.repository.loadData();
      const pair = data.roll_pairs.find((row) => row.id === id);
      if (!pair) throw new Error(`Roll pair ${id} not found.`);
      const allowed = ["grade_id", "film_width_mm", "abf_thickness_um", "pet_thickness_um", "note"];
      const patch: Record<string, unknown> = {};
      for (const field of allowed) if (field in input.fields) {
        const value = input.fields[field];
        if (field === "grade_id" && value && !data.abf_grades.some((grade) => grade.id === value)) throw new Error(`ABF grade ${value} not found.`);
        if (["film_width_mm", "abf_thickness_um", "pet_thickness_um"].includes(field) && (!isNumber(value) || value <= 0)) throw new Error(`${field} must be a positive number`);
        if (pair[field] !== value) patch[field] = value;
      }
      if (!Object.keys(patch).length) throw new Error("Nothing was changed");
      return this.mutation.update("roll_pairs", id, patch, options);
    }

    async updateRoll(input: FieldUpdate & { roll_id?: string }, options: MutationOptions): Promise<MutationResult> {
      const id = input.roll_id ?? input.id;
      if (!options.reason?.trim()) throw new Error("A reason is required to change a roll");
      const data = await this.repository.loadData();
      const roll = data.rolls.find((row) => row.id === id);
      if (!roll) throw new Error(`Roll ${id} not found.`);
      const patch: Record<string, unknown> = {};
      for (const field of ["supplier_lot_no", "initial_length_m"]) if (field in input.fields) {
        const value = input.fields[field];
        if (field === "supplier_lot_no" && (typeof value !== "string" || !value.trim())) throw new Error("Enter the supplier lot");
        if (field === "initial_length_m" && (!isNumber(value) || value <= 0)) throw new Error("The initial length must be positive");
        if (roll[field] !== value) patch[field] = value;
      }
      if (!Object.keys(patch).length) throw new Error("Nothing was changed");
      return this.mutation.update("rolls", id, patch, options);
    }

    async updateConditionPeriod(input: ConditionPeriodUpdate, options: MutationOptions): Promise<MutationResult> {
      if (!options.reason?.trim()) throw new Error("A reason is required for every correction");
      const data = await this.repository.loadData();
      const period = data.condition_periods.find((row) => row.id === input.period_id);
      if (!period) throw new Error(`Condition period ${input.period_id} not found.`);
      if (period.voided) throw new Error("A voided condition period cannot be changed");
      const patch: Record<string, unknown> = {};
      for (const field of ["start_ts", "end_ts", "note", "thaw_penalty", "condition"]) if (field in input.fields) {
        let value = input.fields[field];
        if ((field === "start_ts" || field === "end_ts") && value != null) value = timestamp(value as string | number);
        if (field === "condition" && !["room", "fridge", "freezer"].includes(String(value))) throw new Error(`Unknown condition: ${value}`);
        if (field === "thaw_penalty" && (!isNumber(value) || value < 0 || !Number.isInteger(value))) throw new Error("The thaw penalty must be a whole number of ticks");
        if (period[field] !== value) patch[field] = value;
      }
      const start = patch.start_ts ?? period.start_ts;
      const end = patch.end_ts ?? period.end_ts;
      if (start && end && new Date(String(end)) < new Date(String(start))) throw new Error("The end time is before the start time");
      const startDate = start == null ? null : new Date(String(start));
      const endDate = end == null ? null : new Date(String(end));
      if (startDate && Number.isNaN(startDate.getTime())) throw new Error("The start time is invalid");
      if (endDate && Number.isNaN(endDate.getTime())) throw new Error("The end time is invalid");
      if (startDate && startDate > new Date(this.now())) throw new Error("The start time cannot be in the future");
      if (endDate && endDate > new Date(this.now())) throw new Error("The end time cannot be in the future");
      const overlaps = data.condition_periods.some((candidate) => {
        if (candidate.id === period.id || candidate.roll_id !== period.roll_id || candidate.voided) return false;
        const candidateStart = new Date(String(candidate.start_ts));
        const candidateEnd = candidate.end_ts == null ? null : new Date(String(candidate.end_ts));
        return (endDate == null || candidateStart <= endDate) &&
          (candidateEnd == null || !startDate || candidateEnd >= startDate);
      });
      if (overlaps) throw new Error("The condition period overlaps another period for this roll");
      if (!Object.keys(patch).length) throw new Error("Nothing was changed");
      return this.mutation.update("condition_periods", input.period_id, patch, options);
    }

    async voidConditionPeriod(periodId: string, reason: string, options: MutationOptions): Promise<MutationResult> {
      if (!reason?.trim()) throw new Error("A reason is required to void a period");
      const data = await this.repository.loadData();
      const period = data.condition_periods.find((row) => row.id === periodId);
      if (!period) throw new Error(`Condition period ${periodId} not found.`);
      if (period.voided) throw new Error("This period is already voided");
      return this.mutation.update("condition_periods", periodId, { voided: true, void_reason: reason }, { ...options, reason });
    }
    updatePeriod(input: ConditionPeriodUpdate, options: MutationOptions): Promise<MutationResult> {
      return this.updateConditionPeriod(input, options);
    }
    voidPeriod(periodId: string, reason: string, options: MutationOptions): Promise<MutationResult> {
      return this.voidConditionPeriod(periodId, reason, options);
    }

    async createProject(input: ListEntryInput, options: MutationOptions): Promise<MutationResult> {
      return this.createListEntry("projects", input, options);
    }
    async createBuildup(input: ListEntryInput, options: MutationOptions): Promise<MutationResult> {
      return this.createListEntry("buildups", input, options);
    }
    createBuildUp(input: ListEntryInput, options: MutationOptions): Promise<MutationResult> {
      return this.createBuildup(input, options);
    }
    async updateProject(input: FieldUpdate, options: MutationOptions): Promise<MutationResult> {
      if (!options.reason?.trim()) throw new Error("A reason is required to change a project");
      return this.updateListEntry("projects", input, options);
    }
    async updateBuildup(input: FieldUpdate, options: MutationOptions): Promise<MutationResult> {
      if (!options.reason?.trim()) throw new Error("A reason is required to change a build-up");
      return this.updateListEntry("buildups", input, options);
    }
    updateBuildUp(input: FieldUpdate, options: MutationOptions): Promise<MutationResult> {
      return this.updateBuildup(input, options);
    }

    async updateSettings(changes: Record<string, unknown>, options: MutationOptions): Promise<MutationResult[]> {
      if (!options.reason?.trim()) throw new Error("A reason is required to change settings");
      if (!changes || !Object.keys(changes).length) throw new Error("Nothing to change");
      const data = await this.repository.loadData();
      const warning = changes.status_warning_pct ?? setting(data, "status_warning_pct");
      const critical = changes.status_critical_pct ?? setting(data, "status_critical_pct");
      for (const [key, value] of Object.entries(changes)) {
        if ((key === "status_warning_pct" || key === "status_critical_pct") && (!isNumber(value) || value < 0 || value > 100)) throw new Error(`${key} must be between 0 and 100`);
        if (key === "default_profile_id") {
          const profile = data.lifetime_profiles.find((row) => row.id === value);
          if (!profile) throw new Error(`Lifetime profile ${value} not found.`);
          if (profile.is_official !== true) throw new Error("Only an official profile can be the default");
        }
      }
      if (isNumber(warning) && isNumber(critical) && critical > warning) throw new Error("Critical % must be at or below Warning %");
      const results: MutationResult[] = [];
      let revision = options.expectedRevision;
      for (const [key, value] of Object.entries(changes)) {
        const row = data.settings.find((candidate) => candidate.key === key);
        const old = row ? parseSetting(row.value_json) : undefined;
        if (JSON.stringify(old) === JSON.stringify(value)) continue;
        const result = row
          ? await this.mutation.update("settings", key, { value_json: JSON.stringify(value), version: (row.version ?? 0) + 1 }, { ...options, expectedRevision: revision, auditField: key, auditOldValue: old, auditNewValue: value })
          : await this.mutation.create("settings", { key, value_json: JSON.stringify(value), version: 1 }, { ...options, expectedRevision: revision, auditField: key, auditOldValue: null, auditNewValue: value });
        results.push(result); revision = result.revision;
      }
      return results;
    }
    updateSetting(changes: Record<string, unknown>, options: MutationOptions): Promise<MutationResult[]> {
      return this.updateSettings(changes, options);
    }

    private async createListEntry(collection: "projects" | "buildups", input: ListEntryInput, options: MutationOptions): Promise<MutationResult> {
      const code = input.code?.trim().toUpperCase();
      if (!code || !/^[A-Z0-9-]+$/.test(code)) throw new Error("Use letters, numbers and dashes only");
      const data = await this.repository.loadData();
      if (data[collection].some((row) => row.code === code)) throw new Error(`${code} already exists`);
      const record: Record<string, unknown> = { id: this.nextId(collection === "projects" ? "project" : "buildup"), code, active: true };
      if (collection === "projects") {
        if (!input.name?.trim()) throw new Error("A project needs a name");
        record.name = input.name.trim();
      } else if (input.name !== undefined) {
        if (!input.name.trim()) throw new Error("The build-up name cannot be empty");
        record.name = input.name.trim();
      }
      return this.mutation.create(collection, record, { ...options, auditField: "code", auditNewValue: code });
    }

    private async updateListEntry(collection: "projects" | "buildups", input: FieldUpdate, options: MutationOptions): Promise<MutationResult> {
      const data = await this.repository.loadData();
      const row = data[collection].find((candidate) => candidate.id === input.id);
      if (!row) throw new Error(`Not found: ${input.id}`);
      const patch: Record<string, unknown> = {};
      for (const field of ["code", "name", "active"]) if (field in input.fields) {
        let value = input.fields[field];
        if (field === "code") {
          if (typeof value !== "string" || !/^[A-Z0-9-]+$/i.test(value.trim())) throw new Error("Use letters, numbers and dashes only");
          value = value.trim().toUpperCase();
          if (data[collection].some((candidate) => candidate.id !== input.id && candidate.code === value)) throw new Error(`${value} already exists`);
        }
        if (field === "name") {
          if (typeof value !== "string" || !value.trim()) throw new Error("The name cannot be empty");
          value = value.trim();
        }
        if (row[field] !== value) patch[field] = value;
      }
      if (!Object.keys(patch).length) throw new Error("Nothing was changed");
      return this.mutation.update(collection, input.id, patch, options);
    }
  async createUsageRun(input: UsageRunInput, options: MutationOptions): Promise<AbfUsageRun & { mutation: MutationResult }> {
    const data = await this.repository.loadData();
    if (!data.roll_pairs.some((row) => row.id === input.pair_id)) throw new Error(`Roll pair ${input.pair_id} not found.`);
    if (!data.substrate_lots.some((row) => row.id === input.lot_id)) throw new Error(`Substrate lot ${input.lot_id} not found.`);
    if (!isNumber(input.panels) || input.panels < 0) throw new Error("Panels must be 0 or more");
    if (!isNumber(input.setups) || input.setups < 0) throw new Error("Setups must be 0 or more");
    const affected = input.rolls_affected ?? "both";
    if (!["both", "T", "B", "S"].includes(affected)) throw new Error(`Unknown rolls_affected: ${affected}`);
      const mPerPanel = input.m_per_panel ?? setting(data, "m_per_panel");
    const mPerSetup = input.m_per_setup ?? setting(data, "m_per_setup");
    const length = input.panels * (mPerPanel ?? 0) + input.setups * (mPerSetup ?? 0);
    const run: AbfUsageRun = { ...input, id: this.nextId("run"), rolls_affected: affected, m_per_panel: mPerPanel, m_per_setup: mPerSetup, length_used_m: length, run_ts: timestamp(input.run_ts), voided: false };
    const mutation = await this.mutation.create("usage_runs", run as Record<string, unknown>, { ...options, auditField: "length_used_m", auditNewValue: length });
    return { ...run, mutation };
  }

  calculateLengthMeasurement(input: LengthMeasurementInput): number {
    if (!isNumber(input.radial_thickness_mm) || input.radial_thickness_mm <= 0) throw new Error("Radial thickness must be positive");
    return calcRollLengthM(input);
  }

  async createLengthMeasurement(input: LengthMeasurementInput, options: MutationOptions): Promise<AbfLengthMeasurement & { mutation: MutationResult }> {
    const data = await this.repository.loadData();
    if (!data.rolls.some((row) => row.id === input.roll_id)) throw new Error(`Roll ${input.roll_id} not found.`);
    const measured = this.calculateLengthMeasurement(input);
    const measurement: AbfLengthMeasurement = { roll_id: input.roll_id, id: this.nextId("measurement"), measured_length_m: measured, ts: timestamp(input.ts), expected_length_m: input.expected_length_m ?? undefined, voided: false, radial_thickness_mm: input.radial_thickness_mm, core_id_mm: input.core_id_mm, abf_um: input.abf_um, pet_um: input.pet_um, note: input.note, kind: input.kind };
    const mutation = await this.mutation.create("length_measurements", measurement as Record<string, unknown>, { ...options, auditField: "measured_length_m", auditOldValue: measurement.expected_length_m, auditNewValue: measured });
    return { ...measurement, mutation };
  }

  async setPet2Edge(input: Pet2EdgeInput, options: MutationOptions): Promise<MutationResult> {
    const data = await this.repository.loadData();
    if (!data.substrate_lots.some((row) => row.id === input.lot_id)) throw new Error(`Substrate lot ${input.lot_id} not found.`);
    if (input.value_mm !== null && (!isNumber(input.value_mm) || input.value_mm < 0)) throw new Error("The value must be a positive number of mm");
    const existing = data.pet2edge_values.find((row) => !row.voided && row.lot_id === input.lot_id && row.stage === input.stage && row.side === input.side && row.corner === input.corner && row.edge === input.edge);
    if (existing) {
      if (existing.value_mm === input.value_mm) return { collection: "pet2edge_values", id: existing.id ?? null, revision: data.revision, auditEntries: [] };
      if (!options.reason?.trim()) throw new Error("A reason is required to change an existing PET2EDGE value");
      return this.mutation.update("pet2edge_values", existing.id as string, { value_mm: input.value_mm, ts: timestamp(input.ts) }, options);
    }
    const value: AbfPet2EdgeValue = { lot_id: input.lot_id, stage: input.stage, side: input.side, corner: input.corner, edge: input.edge, value_mm: input.value_mm ?? undefined, id: this.nextId("pet2edge"), ts: timestamp(input.ts), voided: false, kind: input.kind };
    return this.mutation.create("pet2edge_values", value as Record<string, unknown>, { ...options, auditField: "value_mm", auditNewValue: input.value_mm });
  }

  async voidRecord(input: VoidInput, options: MutationOptions): Promise<MutationResult> {
    if (!input.reason?.trim()) throw new Error("A reason is required");
    const data = await this.repository.loadData();
    const row = data[input.collection].find((candidate) => candidate.id === input.id);
    if (!row) throw new Error(`Record ${input.id} not found.`);
    if (row.voided) throw new Error("This record is already voided");
    return this.mutation.update(input.collection, input.id, { voided: true, void_reason: input.reason }, { ...options, reason: input.reason, auditField: undefined });
  }

  async archivePair(pairId: string, reason: string, options: MutationOptions, ts?: string | number): Promise<MutationResult> {
    return this.archiveOrRestorePair(pairId, reason, options, true, ts);
  }
  async restorePair(pairId: string, condition: "room" | "fridge" | "freezer", reason: string, options: MutationOptions, ts?: string | number): Promise<MutationResult> {
    if (!["room", "fridge", "freezer"].includes(condition)) throw new Error("Pick a condition to restore into");
    const result = await this.archiveOrRestorePair(pairId, reason, options, false, ts);
    let revision = result.revision;
    const data = await this.repository.loadData();
    for (const roll of data.rolls.filter((row) => row.pair_id === pairId)) {
      const period: AbfConditionPeriod = { id: this.nextId("period"), roll_id: roll.id, condition, start_ts: timestamp(ts), end_ts: null, thaw_penalty: 0, voided: false, kind: "normal" };
      const created = await this.mutation.create("condition_periods", period as Record<string, unknown>, { ...options, expectedRevision: revision });
      revision = created.revision;
    }
    return { ...result, revision };
  }

  private async archiveOrRestorePair(pairId: string, reason: string, options: MutationOptions, archive: boolean, ts?: string | number): Promise<MutationResult> {
    if (!reason?.trim()) throw new Error(`A reason is required to ${archive ? "archive" : "restore"} a pair`);
    const data = await this.repository.loadData();
    const pair = data.roll_pairs.find((row) => row.id === pairId);
    if (!pair) throw new Error(`Roll pair ${pairId} not found.`);
    if (!!pair.archived !== archive) { /* valid state */ } else throw new Error(`This pair is already ${archive ? "archived" : "restored"}.`);
    let revision = options.expectedRevision;
    const when = timestamp(ts);
    for (const roll of data.rolls.filter((row) => row.pair_id === pairId)) {
      if (archive) {
        const open = data.condition_periods.find((p) => p.roll_id === roll.id && !p.voided && p.end_ts == null);
        if (open) { const result = await this.mutation.update("condition_periods", open.id as string, { end_ts: when }, { ...options, expectedRevision: revision }); revision = result.revision; }
        const result = await this.mutation.archive("rolls", roll.id, reason, { ...options, expectedRevision: revision }); revision = result.revision;
      } else {
        const result = await this.mutation.update("rolls", roll.id, { archived: false }, { ...options, expectedRevision: revision }); revision = result.revision;
      }
    }
    return archive
      ? this.mutation.archive("roll_pairs", pairId, reason, { ...options, expectedRevision: revision })
      : this.mutation.update("roll_pairs", pairId, { archived: false, archive_reason: null, archived_ts: null }, { ...options, expectedRevision: revision });
  }

  private validateLot(input: SubstrateLotInput, data: Awaited<ReturnType<AbfRepository["loadData"]>>): void {
    if (!input.name?.trim()) throw new Error("The lot needs a name");
    if (data.substrate_lots.some((row) => row.name === input.name)) throw new Error(`A substrate lot called ${input.name} already exists`);
    if (!isNumber(input.panels_planned) || input.panels_planned < 0 || !isNumber(input.setups_planned) || input.setups_planned < 0) throw new Error("Panels and setups must be 0 or more");
    this.validateRefs(input, data);
  }
  private validateRefs(fields: Record<string, unknown>, data: Awaited<ReturnType<AbfRepository["loadData"]>>): void {
    if (fields.project_id && !data.projects.some((row) => row.id === fields.project_id)) throw new Error(`Project ${fields.project_id} not found.`);
    if (fields.buildup_id && !data.buildups.some((row) => row.id === fields.buildup_id)) throw new Error(`Build-up ${fields.buildup_id} not found.`);
  }
}

function isNumber(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value); }
function setting(data: Awaited<ReturnType<AbfRepository["loadData"]>>, key: string): number | undefined {
  const row = data.settings.find((item) => item.key === key); if (!row) return undefined;
  const value = parseSetting(row.value_json); return isNumber(value) ? value : undefined;
}
function parseSetting(value: string): unknown { try { return JSON.parse(value); } catch { return undefined; } }
function timestamp(value?: string | number): string {
  const date = value == null ? new Date() : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("The time is invalid.");
  if (date.getTime() > Date.now()) throw new Error("The time cannot be in the future.");
  return date.toISOString();
}

export { LegacyCoreWorkflowService as AbfCoreWorkflowService };
