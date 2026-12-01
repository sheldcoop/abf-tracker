/**
 * SharePoint backend: one list per collection (18 lists, SHAREPOINT_LIST_BLUEPRINT.md).
 *
 * Load: every list is read in full (all pages) and turned back into the app's dataset.
 * Save: only items whose record changed since the last load/save are written (create / update /
 * delete), then the revision row in ABF_SystemState goes up by one.
 * Conflict: before writing, the revision row is read again; a higher revision means someone else
 * saved meanwhile, so nothing is written and the app offers Reload.
 * A save that fails half way keeps what was written; the next save (Retry) writes the rest, because
 * the snapshot only records items that were actually written.
 */
import type { AbfData } from "../types/abf";
import type { AbfRepository, ConflictResult, SaveResult } from "./abf-repository";
import type { SharePointListConfig } from "../config/app-config";
import type { ListClient, ListItem } from "./sharepoint/list-client";
import { COLLECTIONS, type Collection, fromItem, listNameFor, recordKey, toItem } from "./sharepoint/mapping";

const META_KEY = "meta";
const PARALLEL = 6;
type Snapshot = Map<string, { itemId: string; json: string }>;
interface Meta { revision: number; saved_ts: string | null; saved_by: string | null; schema_version: number }

/** Runs tasks with at most `n` at a time. */
async function inBatches<T>(tasks: Array<() => Promise<T>>, n = PARALLEL): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < tasks.length; i += n) out.push(...(await Promise.all(tasks.slice(i, i + n).map((t) => t()))));
  return out;
}

export class SharePointAbfRepository implements AbfRepository {
  readonly backend = "sharepoint" as const;
  private snapshots = new Map<Collection, Snapshot>();
  private metaItemId: string | null = null;
  private loadedRevision = 0;
  /** Problems found while loading (items without readable data, duplicates); shown in Settings > Health later. */
  readonly loadWarnings: string[] = [];

  constructor(
    private readonly client: ListClient,
    private readonly lists: SharePointListConfig,
    /** Dataset to start from when the lists are empty (the legacy seed: default settings and profiles). */
    private readonly seed: () => AbfData,
  ) {}

  private allListNames() { return [...COLLECTIONS.map((c) => listNameFor(c, this.lists)), this.lists.system_state]; }

  async loadData(): Promise<AbfData> {
    this.client.ensureLists(this.allListNames());
    this.loadWarnings.length = 0;
    const [metaItems, ...perCollection] = await inBatches<ListItem[]>([
      () => this.client.readAll(this.lists.system_state),
      ...COLLECTIONS.map((c) => () => this.client.readAll(listNameFor(c, this.lists))),
    ]);
    const meta = this.readMeta(metaItems);
    if (!meta && perCollection.every((items) => !items.length)) {
      // Empty site: start from the seed; the first save writes it.
      this.snapshots = new Map(COLLECTIONS.map((c) => [c, new Map()]));
      this.loadedRevision = 0;
      return { ...this.seed(), revision: 0 };
    }
    const data = { schema_version: meta?.schema_version ?? 2, revision: meta?.revision ?? 0, saved_ts: meta?.saved_ts ?? null, saved_by: meta?.saved_by ?? null } as AbfData;
    this.snapshots = new Map();
    COLLECTIONS.forEach((c, i) => {
      const snap: Snapshot = new Map();
      const rows: Record<string, unknown>[] = [];
      for (const item of perCollection[i]) {
        const r = fromItem(item);
        if (!r) { this.loadWarnings.push(`${listNameFor(c, this.lists)} item ${item.ID} has no readable data_json and was skipped`); continue; }
        const key = recordKey(c, r);
        if (snap.has(key)) { this.loadWarnings.push(`${listNameFor(c, this.lists)} has two items for ${key}; item ${item.ID} was skipped`); continue; }
        snap.set(key, { itemId: String(item.ID), json: JSON.stringify(r) });
        rows.push(r);
      }
      (data as unknown as Record<string, unknown>)[c] = rows;
      this.snapshots.set(c, snap);
    });
    this.loadedRevision = data.revision;
    return data;
  }

  async checkConflict(expectedRevision: number): Promise<ConflictResult> {
    const meta = this.readMeta(await this.client.readAll(this.lists.system_state));
    const actual = meta?.revision ?? 0;
    return { hasConflict: actual > expectedRevision, expectedRevision, actualRevision: actual };
  }

  async saveData(data: AbfData): Promise<SaveResult> {
    const metaItems = await this.client.readAll(this.lists.system_state);
    const current = this.readMeta(metaItems);
    if (current && current.revision > this.loadedRevision) {
      throw new Error(`Data was changed by ${current.saved_by ?? "someone else"} at ${current.saved_ts ?? "an unknown time"}. Reload?`);
    }

    // Lookups (users, lists) first, history last; deletes after writes so references never dangle.
    const writes: Array<() => Promise<void>> = [];
    const deletes: Array<() => Promise<void>> = [];
    for (const c of COLLECTIONS) {
      const list = listNameFor(c, this.lists);
      const snap = this.snapshots.get(c) ?? new Map();
      this.snapshots.set(c, snap);
      const rows = ((data as unknown as Record<string, unknown>)[c] as Record<string, unknown>[] | undefined) ?? [];
      const seen = new Set<string>();
      for (const r of rows) {
        const key = recordKey(c, r);
        seen.add(key);
        const json = JSON.stringify(r);
        const prev = snap.get(key);
        if (prev && prev.json === json) continue;
        writes.push(async () => {
          if (prev) { await this.client.update(list, prev.itemId, toItem(c, r)); snap.set(key, { itemId: prev.itemId, json }); }
          else { const itemId = await this.client.create(list, toItem(c, r)); snap.set(key, { itemId, json }); }
        });
      }
      for (const [key, prev] of snap) {
        if (!seen.has(key)) deletes.push(async () => { await this.client.remove(list, prev.itemId); snap.delete(key); });
      }
    }
    await inBatches(writes);
    await inBatches(deletes);

    const meta: Meta = { revision: (current?.revision ?? this.loadedRevision) + 1, saved_ts: new Date().toISOString(),
      saved_by: data.saved_by ?? null, schema_version: data.schema_version ?? 2 };
    await this.writeMeta(meta);
    this.loadedRevision = meta.revision;
    return { revision: meta.revision, saved_ts: meta.saved_ts, saved_by: meta.saved_by };
  }

  private readMeta(items: ListItem[]): Meta | null {
    const item = items.find((i) => i.state_key === META_KEY || i.Title === META_KEY);
    if (!item) return null;
    this.metaItemId = String(item.ID);
    try {
      const m = JSON.parse(String(item.state_value_json ?? "{}"));
      return { revision: Number(m.revision) || 0, saved_ts: m.saved_ts ?? null, saved_by: m.saved_by ?? null, schema_version: Number(m.schema_version) || 2 };
    } catch { return { revision: Number(item.version) || 0, saved_ts: null, saved_by: null, schema_version: 2 }; }
  }

  private async writeMeta(meta: Meta) {
    const fields = { Title: META_KEY, state_key: META_KEY, state_value_json: JSON.stringify(meta), version: meta.revision, updated_ts: meta.saved_ts,
      data_json: JSON.stringify({ key: META_KEY, ...meta }) };
    if (this.metaItemId) await this.client.update(this.lists.system_state, this.metaItemId, fields);
    else this.metaItemId = await this.client.create(this.lists.system_state, fields);
  }
}
