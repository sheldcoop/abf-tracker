// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SharePointJsonRepository, PART_CHARS, KEEP_VERSIONS } from "../src/repositories/sharepoint-json-repository";
import { MemoryListClient } from "../src/repositories/sharepoint/list-client";
import { legacyStore } from "../src/store/abf-store";
import type { AbfData } from "../src/types/abf";

const testData = () => { const s = legacyStore()._pure; return s.migrate(s.validateAndFill(JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")))) as AbfData; };
const seed = () => { const s = legacyStore()._pure; return s.migrate(s.validateAndFill(s.seedData())) as AbfData; };
const strip = (d: AbfData) => { const { revision, saved_ts, ...rest } = d; void revision; void saved_ts; return rest; };
const LIST = "ABF_Document";

describe("SharePoint single-document mode (in-memory list)", () => {
  it("empty list -> seed; save -> parts of at most 60,000 characters; load -> same data", async () => {
    const client = new MemoryListClient();
    const repo = new SharePointJsonRepository(client, LIST, seed);
    expect((await repo.loadData()).revision).toBe(0);
    const data = testData();
    await repo.saveData(data);
    const items = await client.readAll(LIST);
    expect(items.length).toBe(Math.ceil((JSON.stringify(data).length + 40) / PART_CHARS));
    expect(items.every((i) => String(i.content).length <= PART_CHARS)).toBe(true);
    const back = await new SharePointJsonRepository(client, LIST, seed).loadData();
    expect(strip(back)).toEqual(strip(data));
    expect(back.revision).toBe(1);
  });

  it("each save adds a revision and keeps the previous one for restoring", async () => {
    const client = new MemoryListClient();
    const repo = new SharePointJsonRepository(client, LIST, seed);
    await repo.loadData();
    await repo.saveData(testData());
    const n = (await client.readAll(LIST)).length;
    const again = await repo.loadData();
    again.projects = [...again.projects, { id: "p_new", code: "NEW" }];
    await repo.saveData(again);
    const items = await client.readAll(LIST);
    expect(items.length).toBe(2 * n);
    expect(new Set(items.map((i) => i.doc_rev))).toEqual(new Set([1, 2]));
  });

  it("a save that stops half way leaves the previous revision readable, and the next save cleans up", async () => {
    const client = new MemoryListClient();
    const repo = new SharePointJsonRepository(client, LIST, seed);
    await repo.loadData();
    await repo.saveData(testData());
    const d = await repo.loadData();
    const create = client.create.bind(client);
    let left = 1;
    client.create = async (l, f) => { if (left-- <= 0) throw new Error("network"); return create(l, f); };
    d.buildups = [...d.buildups, { id: "b_new", code: "NEWB" }];
    await expect(repo.saveData(d)).rejects.toThrow("network");
    expect((await new SharePointJsonRepository(client, LIST, seed).loadData()).revision).toBe(1);   // still the old complete one
    client.create = create;
    await repo.saveData(d);
    const back = await new SharePointJsonRepository(client, LIST, seed).loadData();
    expect(back.buildups.some((b) => b.id === "b_new")).toBe(true);
    // the half-written revision 2 is gone; complete revisions 1 and 3 are kept
    expect(new Set((await client.readAll(LIST)).map((i) => i.doc_rev))).toEqual(new Set([1, 3]));
  });

  it(`keeps the last ${KEEP_VERSIONS} complete saves; any of them can be loaded to restore`, async () => {
    const client = new MemoryListClient();
    const repo = new SharePointJsonRepository(client, LIST, seed);
    await repo.loadData();
    for (let i = 0; i < KEEP_VERSIONS + 4; i++) {
      const d = await repo.loadData();
      await repo.saveData({ ...d, saved_by: `save${i}` });
    }
    const versions = await repo.versions();
    expect(versions).toHaveLength(KEEP_VERSIONS);
    expect(versions[0].saved_by).toBe(`save${KEEP_VERSIONS + 3}`);
    expect(new Set((await client.readAll(LIST)).map((i) => i.doc_rev)).size).toBe(KEEP_VERSIONS);
    const old = await repo.loadVersion(versions[4].revision);
    expect(old?.saved_by).toBe(versions[4].saved_by);
    expect((await repo.loadData()).saved_by).toBe(`save${KEEP_VERSIONS + 3}`);
  });

  it("refuses to overwrite a newer save by someone else", async () => {
    const client = new MemoryListClient();
    const a = new SharePointJsonRepository(client, LIST, seed);
    await a.loadData();
    await a.saveData(testData());
    const mine = await a.loadData();
    const b = new SharePointJsonRepository(client, LIST, seed);
    const theirs = await b.loadData();
    theirs.saved_by = "usr_marco";
    await b.saveData(theirs);
    await expect(a.saveData(mine)).rejects.toThrow(/changed by usr_marco/);
  });

  it("works with the legacy store rules end to end", async () => {
    const client = new MemoryListClient();
    const repo = new SharePointJsonRepository(client, LIST, seed);
    await repo.loadData();
    await repo.saveData(testData());
    const loaded = await repo.loadData();
    const store = legacyStore();
    store._react_attach(loaded, "usr_prince", (doc: AbfData) => repo.saveData(doc));
    const pair = loaded.roll_pairs.find((p) => !p.archived)!;
    await store.updatePair({ pair_id: pair.id, version: pair.version, fields: { note: "json mode" }, reason: "test" });
    expect((await new SharePointJsonRepository(client, LIST, seed).loadData()).roll_pairs.find((p) => p.id === pair.id)?.note).toBe("json mode");
  });
});
