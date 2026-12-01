import type {
  AbfAuditRow,
  AbfConditionPeriod,
  AbfRoll,
  AbfRollPair,
  AbfTimestamp,
} from "../types/abf";
import type { AbfRepository } from "../repositories/abf-repository";
import {
  RepositoryAbfMutationService,
  type MutationOptions,
} from "./abf-mutation-service.js";

export type AbfCondition = "room" | "fridge" | "freezer";

export interface CreatePairInput {
  grade_id: string;
  film_width_mm: number;
  top_lot: string;
  bottom_lot: string;
  initial_length_m: number;
  condition: AbfCondition;
  start_ts?: AbfTimestamp;
  note?: string;
}

export interface MovePairInput {
  pair_id: string;
  condition: AbfCondition;
  ts?: AbfTimestamp;
  thaw_penalty?: boolean | number;
  note?: string;
}

export interface RollPairWorkflowResult {
  pair: AbfRollPair;
  rolls: AbfRoll[];
  condition_periods: AbfConditionPeriod[];
  revision: number;
  auditEntries: AbfAuditRow[];
}

type IdFactory = (kind: "pair" | "roll" | "period") => string;

/**
 * Coordinates the multi-record mutations needed to register and move a pair.
 * Persistence, optimistic locking, and audit records remain owned by the
 * RepositoryAbfMutationService.
 */
export class RollPairWorkflowService {
  private readonly mutation: RepositoryAbfMutationService;
  private readonly now: () => string;
  private readonly nextId: IdFactory;

  constructor(
    private readonly repository: AbfRepository,
    mutation?: RepositoryAbfMutationService,
    now: () => string = () => new Date().toISOString(),
    nextId: IdFactory = defaultId,
  ) {
    this.mutation = mutation ?? new RepositoryAbfMutationService(repository);
    this.now = now;
    this.nextId = nextId;
  }

  async createPair(
    input: CreatePairInput,
    options: MutationOptions,
  ): Promise<RollPairWorkflowResult> {
    const data = await this.repository.loadData();
    const start = this.timestamp(input.start_ts, "start");
    this.validateCreate(input, data.abf_grades.some((grade) => grade.id === input.grade_id), start);

    const pair: AbfRollPair = {
      id: this.nextId("pair"),
      grade_id: input.grade_id,
      film_width_mm: input.film_width_mm,
      top_lot: input.top_lot.trim(),
      bottom_lot: input.bottom_lot.trim(),
      created_ts: new Date(this.now()).toISOString(),
      archived: false,
      note: input.note?.trim() ?? "",
    };
    const rolls: AbfRoll[] = ([
      ["T", input.top_lot],
      ["B", input.bottom_lot],
    ] as const).map(([position, lot]) => ({
      id: this.nextId("roll"),
      pair_id: pair.id,
      position,
      supplier_lot_no: lot.trim(),
      initial_length_m: input.initial_length_m,
      archived: false,
    }));
    const periods: AbfConditionPeriod[] = rolls.map((roll) => ({
      id: this.nextId("period"),
      roll_id: roll.id,
      condition: input.condition,
      start_ts: start,
      end_ts: null,
      thaw_penalty: 0,
      note: input.note?.trim() ?? "",
      kind: "normal",
      voided: false,
    }));

    let revision = options.expectedRevision;
    const auditEntries = [];
    for (const [collection, record] of [
      ["roll_pairs", pair],
      ...rolls.map((roll) => ["rolls", roll] as const),
      ...periods.map((period) => ["condition_periods", period] as const),
    ] as const) {
      const result = await this.mutation.create(collection, record as Record<string, unknown>, {
        ...options,
        expectedRevision: revision,
      });
      revision = result.revision;
      auditEntries.push(...result.auditEntries);
    }
    return { pair, rolls, condition_periods: periods, revision, auditEntries };
  }

  async movePair(
    input: MovePairInput,
    options: MutationOptions,
  ): Promise<RollPairWorkflowResult> {
    const data = await this.repository.loadData();
    const pair = data.roll_pairs.find((candidate) => candidate.id === input.pair_id);
    if (!pair) throw new Error(`Roll pair ${input.pair_id} not found.`);
    if (pair.archived) throw new Error("This pair is archived. Restore it first.");
    const ts = this.timestamp(input.ts, "move");
    if (!isCondition(input.condition)) throw new Error("Pick a target condition.");

    const rolls = data.rolls.filter((roll) => roll.pair_id === pair.id);
    if (!rolls.length) throw new Error("No rolls to move.");
    const openPeriods = rolls.map((roll) => {
      const open = data.condition_periods.find(
        (period) => period.roll_id === roll.id && !period.voided && period.end_ts == null,
      );
      if (!open) throw new Error(`Roll ${roll.id} has no open condition period.`);
      if (new Date(ts).getTime() < new Date(open.start_ts as string | number).getTime()) {
        throw new Error(`The move time is before the current period started (${open.start_ts}).`);
      }
      return open;
    });
    const penalty = input.thaw_penalty ? 1 : 0;
    if (penalty && openPeriods.some((period) => period.condition !== "freezer")) {
      throw new Error("A thaw penalty only applies when a roll leaves the Freezer.");
    }
    if (openPeriods.every((period) => period.condition === input.condition)) {
      throw new Error(`The pair is already in the ${input.condition}.`);
    }

    let revision = options.expectedRevision;
    const auditEntries = [];
    const periods: AbfConditionPeriod[] = [];
    for (const [roll, open] of rolls.map((roll, index) => [roll, openPeriods[index]] as const)) {
      let result = await this.mutation.update(
        "condition_periods",
        open.id as string,
        { end_ts: ts },
        { ...options, expectedRevision: revision },
      );
      revision = result.revision;
      auditEntries.push(...result.auditEntries);
      const period: AbfConditionPeriod = {
        id: this.nextId("period"),
        roll_id: roll.id,
        condition: input.condition,
        start_ts: ts,
        end_ts: null,
        thaw_penalty: penalty,
        note: input.note?.trim() ?? "",
        kind: "normal",
        voided: false,
      };
      result = await this.mutation.create("condition_periods", period as Record<string, unknown>, {
        ...options,
        expectedRevision: revision,
      });
      revision = result.revision;
      auditEntries.push(...result.auditEntries);
      periods.push(period);
    }
    return { pair, rolls, condition_periods: periods, revision, auditEntries };
  }

  private timestamp(value: AbfTimestamp | undefined, label: string): string {
    const date = value == null ? new Date(this.now()) : new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error(`The ${label} time is invalid.`);
    if (date.getTime() > new Date(this.now()).getTime()) {
      throw new Error(`The ${label} time cannot be in the future.`);
    }
    return date.toISOString();
  }

  private validateCreate(
    input: CreatePairInput,
    gradeExists: boolean,
    _start: string,
  ): void {
    if (!input.grade_id?.trim()) throw new Error("Pick an ABF grade.");
    if (!gradeExists) throw new Error(`ABF grade ${input.grade_id} not found.`);
    if (!Number.isFinite(input.film_width_mm) || input.film_width_mm <= 0) {
      throw new Error("Film width must be a positive number.");
    }
    if (!input.top_lot?.trim()) throw new Error("Enter the Top supplier lot.");
    if (!input.bottom_lot?.trim()) throw new Error("Enter the Bottom supplier lot.");
    if (!Number.isFinite(input.initial_length_m) || input.initial_length_m <= 0) {
      throw new Error("Nominal length must be a positive number.");
    }
    if (!isCondition(input.condition)) throw new Error("Pick a start condition.");
  }
}

function isCondition(value: unknown): value is AbfCondition {
  return value === "room" || value === "fridge" || value === "freezer";
}

function defaultId(kind: "pair" | "roll" | "period"): string {
  return `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
