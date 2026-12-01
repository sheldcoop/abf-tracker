/**
 * One SharePoint list as the app sees it: read every item (all pages), create, update, delete.
 * PowerAppsListClient goes through the Power Apps SharePoint connector (getClient), the same
 * client the generated per-list services wrap. Tests use an in-memory client.
 */
import { getClient } from "@microsoft/power-apps/data";
import { dataSourcesInfo } from "../../../.power/schemas/appschemas/dataSourcesInfo";

export type ListItem = Record<string, unknown> & { ID?: number | string };

export interface ListClient {
  /** Fails with a clear message when a list is not connected to the app. */
  ensureLists(listNames: string[]): void;
  readAll(list: string): Promise<ListItem[]>;
  create(list: string, fields: Record<string, unknown>): Promise<string>;
  update(list: string, itemId: string, fields: Record<string, unknown>): Promise<void>;
  remove(list: string, itemId: string): Promise<void>;
}

/** The connector names a data source after the list, in lower case (e.g. "abf_rollpairs"). */
export const dataSourceName = (list: string) => list.toLowerCase();

function check<T>(result: { success: boolean; data: T; error?: unknown }, what: string): T {
  if (!result.success) {
    const e = result.error as { message?: string } | undefined;
    throw new Error(`SharePoint ${what} failed${e?.message ? `: ${e.message}` : ""}`);
  }
  return result.data;
}

export class PowerAppsListClient implements ListClient {
  private readonly info = dataSourcesInfo as Record<string, unknown>;
  private readonly client = getClient(dataSourcesInfo as never);

  ensureLists(listNames: string[]) {
    const missing = listNames.filter((l) => !(dataSourceName(l) in this.info));
    if (missing.length) {
      throw new Error(`These SharePoint lists are not connected to the app yet: ${missing.join(", ")}. ` +
        "Run `pac code add-data-source -a sharepointonline -t <list> -d <site>` for each, then build and push again.");
    }
  }

  async readAll(list: string) {
    const out: ListItem[] = [];
    let skipToken: string | undefined;
    do {
      const r = await this.client.retrieveMultipleRecordsAsync<ListItem>(dataSourceName(list), { maxPageSize: 500, ...(skipToken ? { skipToken } : {}) });
      out.push(...check(r, `reading ${list}`));
      skipToken = r.skipToken;
    } while (skipToken);
    return out;
  }

  async create(list: string, fields: Record<string, unknown>) {
    const r = await this.client.createRecordAsync<Record<string, unknown>, ListItem>(dataSourceName(list), fields);
    return String(check(r, `adding to ${list}`).ID);
  }

  async update(list: string, itemId: string, fields: Record<string, unknown>) {
    check(await this.client.updateRecordAsync<Record<string, unknown>, ListItem>(dataSourceName(list), itemId, fields), `updating ${list}`);
  }

  async remove(list: string, itemId: string) {
    check(await this.client.deleteRecordAsync(dataSourceName(list), itemId), `deleting from ${list}`);
  }
}

/** In-memory lists, for tests and for trying the SharePoint code path without a tenant. */
export class MemoryListClient implements ListClient {
  readonly lists = new Map<string, Map<string, ListItem>>();
  private nextId = 1;
  calls = { create: 0, update: 0, remove: 0 };
  ensureLists() { /* all lists exist */ }
  private list(name: string) { if (!this.lists.has(name)) this.lists.set(name, new Map()); return this.lists.get(name)!; }
  async readAll(list: string) { return [...this.list(list).values()].map((i) => ({ ...i })); }
  async create(list: string, fields: Record<string, unknown>) { const id = String(this.nextId++); this.list(list).set(id, { ...fields, ID: id }); this.calls.create++; return id; }
  async update(list: string, itemId: string, fields: Record<string, unknown>) {
    const l = this.list(list); const cur = l.get(itemId);
    if (!cur) throw new Error(`SharePoint updating ${list} failed: item ${itemId} not found`);
    l.set(itemId, { ...cur, ...fields }); this.calls.update++;
  }
  async remove(list: string, itemId: string) { this.list(list).delete(itemId); this.calls.remove++; }
}
