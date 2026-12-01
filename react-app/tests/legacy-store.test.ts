// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { legacyStore } from "../src/store/abf-store";
import type { AbfData } from "../src/types/abf";

const seed = () => JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")) as AbfData;

describe("legacy write rules in React", () => {
  it("registers a pair exactly like the HTML app and saves through persist", async () => {
    const data = seed();
    const saves: number[] = [];
    const store = legacyStore();
    store._react_attach(data, "usr_prince", async (doc) => { saves.push(doc.revision); return { revision: doc.revision + 1, saved_ts: "now" }; });
    const before = data.audit_log.length;
    const pair = await store.createPair({
      grade_id: data.abf_grades[0].id, film_width_mm: 488, abf_thickness_um: 25, pet_thickness_um: 38,
      top_lot: "6123-316-A38", bottom_lot: "6123-316-B38", initial_length_m: 50, condition: "freezer",
      start_ts: new Date(Date.now() - 60000).toISOString(), note: "",
    });
    expect(pair.id).toMatch(/^ABF-\d{6}-\d{2}$/);
    expect(pair.abf_thickness_um).toBe(25);
    const rolls = data.rolls.filter((r) => r.pair_id === pair.id);
    expect(rolls.map((r) => r.id).sort()).toEqual([`${pair.id}-B`, `${pair.id}-T`]);
    expect(data.condition_periods.filter((p) => rolls.some((r) => r.id === p.roll_id))).toHaveLength(2);
    expect(data.audit_log.length).toBeGreaterThan(before);
    expect(data.audit_log.at(-1)?.user_id).toBe("usr_prince");
    expect(saves).toHaveLength(1);
    expect(data.revision).toBe(saves[0] + 1);
  });

  it("rejects bad input with the legacy message", async () => {
    const store = legacyStore();
    store._react_attach(seed(), "usr_prince", async (doc) => ({ revision: doc.revision + 1 }));
    expect(() => store.createPair({ grade_id: "" })).toThrow("Pick an ABF grade");
  });
});

describe("pair detail writes (same arguments the dialogs send)", () => {
  it("move, correct, void, archive, restore, swap, unpair", async () => {
    const data = seed();
    const store = legacyStore();
    store._react_attach(data, "usr_prince", async (doc) => ({ revision: doc.revision + 1 }));
    const pair = data.roll_pairs.find((p) => !p.archived && data.rolls.filter((r) => r.pair_id === p.id).length === 2)!;
    const roll = data.rolls.find((r) => r.pair_id === pair.id)!;
    const open = () => data.condition_periods.find((p) => p.roll_id === roll.id && !p.end_ts && !p.voided)!;
    const target = open().condition === "room" ? "fridge" : "room";

    await store.movePair({ pair_id: pair.id, roll_id: null, condition: target, ts: new Date().toISOString(), thaw_penalty: false, note: "" });
    expect(open().condition).toBe(target);

    const p = open();
    await store.correctPeriod({ period_id: p.id, version: p.version, reason: "test", fields: { condition: p.condition, start_ts: p.start_ts, end_ts: null, thaw_penalty: 0, note: "fixed" } });
    expect(open().note).toBe("fixed");

    const closed = data.condition_periods.find((x) => x.roll_id === roll.id && x.end_ts && !x.voided)!;
    await store.voidPeriod({ period_id: closed.id, reason: "test" });
    expect(closed.voided).toBe(true);

    await store.swapPositions({ pair_id: pair.id, reason: "test" });
    await store.archivePair({ pair_id: pair.id, reason: "test" });
    expect(pair.archived).toBe(true);
    await store.restorePair({ pair_id: pair.id, condition: "fridge", reason: "test" });
    expect(pair.archived).toBe(false);

    const out = await store.unpairPair({ pair_id: pair.id, reason: "test" });
    expect(data.rolls.filter((r) => r.pair_id === out.created.id)).toHaveLength(1);
    expect(data.audit_log.filter((a) => a.reason === "test").length).toBeGreaterThan(5);
  });
});
