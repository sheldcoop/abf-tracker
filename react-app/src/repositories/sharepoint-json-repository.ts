/**
 * Single-document mode: the whole dataset as ONE JSON document (the same format as the HTML app's
 * abf_data.json), stored in the SharePoint list ABF_Document. A list text column holds about 63,000
 * characters, so the document is split into parts of 60,000.
 *
 * Every save writes the new revision's parts first and only then removes the previous revision's
 * parts, so a reader always finds one complete revision (the newest complete one wins).
 * Before writing, the newest revision is read again: if someone else saved meanwhile, nothing is
 * written and the app offers Reload.
 */
import type { AbfData } from "../types/abf";
import type { AbfRepository, ConflictResult, SaveResult } from "./abf-repository";
import type { ListClient, ListItem } from "./sharepoint/list-client";

export const PART_CHARS = 60000;

interface Part { itemId: string; rev: number; no: number; content: string }

export class SharePointJsonRepository implements AbfRepository {
  readonly backend = "sharepoint-json" as const;
  private loadedRevision = 0;

  constructor(private readonly client: ListClient, private readonly list: string, private readonly seed: () => AbfData) {}

  private async parts(): Promise<Part[]> {
    const items = await this.client.readAll(this.list);
    return items.map((i: ListItem) => ({ itemId: String(i.ID), rev: Number(i.doc_rev) || 0, no: Number(i.part_no) || 0, content: String(i.content ?? "") }));
  }

  /** The newest revision whose parts are all there and form valid JSON. */
  private newest(parts: Part[]): { rev: number; data: AbfData } | null {
    const revs = [...new Set(parts.map((p) => p.rev))].sort((a, b) => b - a);
    for (const rev of revs) {
      const mine = parts.filter((p) => p.rev === rev).sort((a, b) => a.no - b.no);
      if (!mine.length || mine.some((p, i) => p.no !== i + 1)) continue;
      try {
        const data = JSON.parse(mine.map((p) => p.content).join("")) as AbfData;
        if (data && typeof data === "object" && Array.isArray(data.roll_pairs)) return { rev, data };
      } catch { /* incomplete: try an older revision */ }
    }
    return null;
  }

  async loadData(): Promise<AbfData> {
    this.client.ensureLists([this.list]);
    const found = this.newest(await this.parts());
    if (!found) { this.loadedRevision = 0; return { ...this.seed(), revision: 0 }; }
    this.loadedRevision = found.rev;
    return { ...found.data, revision: found.rev };
  }

  async checkConflict(expectedRevision: number): Promise<ConflictResult> {
    const found = this.newest(await this.parts());
    const actual = found?.rev ?? 0;
    return { hasConflict: actual > expectedRevision, expectedRevision, actualRevision: actual };
  }

  async saveData(data: AbfData): Promise<SaveResult> {
    const before = await this.parts();
    const current = this.newest(before);
    if (current && current.rev > this.loadedRevision) {
      throw new Error(`Data was changed by ${current.data.saved_by ?? "someone else"} at ${current.data.saved_ts ?? "an unknown time"}. Reload?`);
    }
    // above every revision present, complete or not, so leftovers of a failed save never mix in
    const rev = Math.max(this.loadedRevision, ...before.map((p) => p.rev)) + 1;
    const saved_ts = new Date().toISOString();
    const json = JSON.stringify({ ...data, revision: rev, saved_ts });
    const chunks: string[] = [];
    for (let i = 0; i < json.length; i += PART_CHARS) chunks.push(json.slice(i, i + PART_CHARS));
    // 1. the new revision, complete
    for (let i = 0; i < chunks.length; i++) {
      await this.client.create(this.list, { Title: `rev ${rev} part ${i + 1}/${chunks.length}`, doc_rev: rev, part_no: i + 1, content: chunks[i] });
    }
    // 2. only then remove everything else (older revisions and leftovers of a save that failed half way)
    for (const p of before) await this.client.remove(this.list, p.itemId);
    this.loadedRevision = rev;
    return { revision: rev, saved_ts, saved_by: data.saved_by ?? null };
  }
}
