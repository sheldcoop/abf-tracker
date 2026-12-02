// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SharePointAbfRepository } from "../src/repositories/sharepoint-abf-repository";
import { MemoryListClient } from "../src/repositories/sharepoint/list-client";
import { COLLECTIONS, columnsOf, toItem } from "../src/repositories/sharepoint/mapping";
import { loadAppConfig } from "../src/config/app-config";
import { legacyStore } from "../src/store/abf-store";
import type { AbfData } from "../src/types/abf";

const lists = loadAppConfig().sharePointLists;
const testData = () => {
  const s = legacyStore()._pure;
  return s.migrate(s.validateAndFill(JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")))) as AbfData;
};
const seed = () => { const s = legacyStore()._pure; return s.migrate(s.validateAndFill(s.seedData())) as AbfData; };
const strip = (d: AbfData) => { const { revision, saved_ts, saved_by, ...rest } = d; void revision; void saved_ts; void saved_by; return rest; };

describe("SharePoint repository (in-memory lists)", () => {
  it("starts from the seed on an empty site", async () => {
    const repo = new SharePointAbfRepository(new MemoryListClient(), lists, seed);
    const d = await repo.loadData();
    expect(d.revision).toBe(0);
    expect(d.lifetime_profiles.length).toBeGreaterThan(0);
  });

  it("writes the whole test dataset and reads back exactly the same data", async () => {
    const client = new MemoryListClient();
    const repo = new SharePointAbfRepository(client, lists, seed);
    await repo.loadData();
    const data = testData();
    const saved = await repo.saveData(data);
    expect(saved.revision).toBe(1);
    const total = COLLECTIONS.reduce((n, c) => n + (((data as unknown as Record<string, unknown[]>)[c]) ?? []).length, 0);
    expect(client.calls.create).toBe(total + 1);   // + the revision row
    const back = await new SharePointAbfRepository(client, lists, seed).loadData();
    expect(strip(back)).toEqual(strip(data));
    expect(back.revision).toBe(1);
  });

  it("saves only what changed, through the legacy store rules", async () => {
    const client = new MemoryListClient();
    const repo = new SharePointAbfRepository(client, lists, seed);
    await repo.loadData();
    await repo.saveData(testData());
    const loaded = await repo.loadData();
    const store = legacyStore();
    store._react_attach(loaded, "usr_prince", (doc: AbfData) => repo.saveData(doc));
    client.calls = { create: 0, update: 0, remove: 0 };
    const pair = loaded.roll_pairs.find((p) => !p.archived)!;
    await store.updatePair({ pair_id: pair.id, version: pair.version, fields: { note: "changed" }, reason: "test" });
    // one pair update + one audit entry + the revision row
    expect(client.calls).toEqual({ create: 1, update: 2, remove: 0 });
    expect((await new SharePointAbfRepository(client, lists, seed).loadData()).roll_pairs.find((p) => p.id === pair.id)?.note).toBe("changed");
  });

  it("deletes items for records that were removed (purge)", async () => {
    const client = new MemoryListClient();
    const repo = new SharePointAbfRepository(client, lists, seed);
    await repo.loadData();
    const data = testData();
    await repo.saveData(data);
    const removed = data.usage_runs.pop()!;
    await repo.saveData(data);
    expect(client.calls.remove).toBe(1);
    const back = await new SharePointAbfRepository(client, lists, seed).loadData();
    expect(back.usage_runs.some((r) => r.id === removed.id)).toBe(false);
  });

  it("refuses to overwrite a newer save by someone else", async () => {
    const client = new MemoryListClient();
    const a = new SharePointAbfRepository(client, lists, seed);
    await a.loadData();
    await a.saveData(testData());
    const mine = await a.loadData();
    const other = new SharePointAbfRepository(client, lists, seed);
    const theirs = await other.loadData();
    theirs.saved_by = "usr_marco";
    theirs.projects = [...theirs.projects, { id: "prj_x", code: "X" }];
    await other.saveData(theirs);
    mine.buildups = [...mine.buildups, { id: "bu_y", code: "Y" }];
    await expect(a.saveData(mine)).rejects.toThrow(/changed by usr_marco/);
    expect((await a.checkConflict(mine.revision)).hasConflict).toBe(true);
  });

  it("a save that fails half way can be retried and finishes the rest", async () => {
    const client = new MemoryListClient();
    const repo = new SharePointAbfRepository(client, lists, seed);
    await repo.loadData();
    const data = testData();
    let failAfter = 50;
    const create = client.create.bind(client);
    client.create = async (l, f) => { if (failAfter-- <= 0) throw new Error("network"); return create(l, f); };
    await expect(repo.saveData(data)).rejects.toThrow("network");
    client.create = create;
    await repo.saveData(data);
    const back = await new SharePointAbfRepository(client, lists, seed).loadData();
    expect(strip(back)).toEqual(strip(data));
  });

  it("mirrors records into the list columns (Title, keys, numbers, choices, JSON)", () => {
    const d = testData();
    const pair = toItem("roll_pairs", d.roll_pairs[0] as never);
    expect(pair.Title).toBe(d.roll_pairs[0].id);
    expect(pair.app_id).toBe(d.roll_pairs[0].id);
    expect(typeof pair.archived).toBe("boolean");
    const v = toItem("pet2edge_values", d.pet2edge_values[0] as never);
    expect(v.stage).toEqual({ Value: d.pet2edge_values[0].stage });
    expect(v.edge).toEqual({ Value: d.pet2edge_values[0].edge });
    const setting = toItem("settings", d.settings[0] as never);
    expect(setting.setting_key).toBe(d.settings[0].key);
    const audit = toItem("audit_log", d.audit_log[0] as never);
    expect(audit.field_name).toBe(d.audit_log[0].field ?? null);
    for (const c of COLLECTIONS) expect(columnsOf(c).some((col) => col.name === "data_json")).toBe(true);
  });

  it("every choice value in the data is allowed by its column", () => {
    const d = testData() as unknown as Record<string, Record<string, unknown>[]>;
    for (const c of COLLECTIONS) for (const col of columnsOf(c)) {
      const m = col.spec.match(/choice:\s*([^)]+)/i);
      if (!m) continue;
      const allowed = m[1].split("/").map((x) => x.trim());
      for (const r of d[c] ?? []) if (r[col.name] !== undefined && r[col.name] !== null) expect(allowed, `${c}.${col.name}`).toContain(String(r[col.name]));
    }
  });
});

describe("connected list names", () => {
  it("finds a list whether the CLI (pac or pa) named it in lower case, with spaces or as written", async () => {
    const { findSourceName } = await import("../src/repositories/sharepoint/list-client");
    expect(findSourceName("ABF_RollPairs", { abf_rollpairs: {} })).toBe("abf_rollpairs");
    expect(findSourceName("ABF_RollPairs", { ABF_RollPairs: {} })).toBe("ABF_RollPairs");
    expect(findSourceName("ABF_RollPairs", { "abf rollpairs": {} })).toBe("abf rollpairs");
    expect(findSourceName("ABF_RollPairs", { abf_rolls: {} })).toBeNull();
  });
});
