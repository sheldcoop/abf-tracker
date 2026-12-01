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
