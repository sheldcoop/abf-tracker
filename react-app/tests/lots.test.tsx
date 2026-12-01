// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { LotDetail, LotsList } from "../src/pages/Lots";
import { StoreContext } from "../src/store/StoreContext";
import { legacyStore } from "../src/store/abf-store";
import type { AbfData } from "../src/types/abf";

const load = () => JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")) as AbfData;
const api = { store: legacyStore(), run: async (w: (s: never) => unknown) => w(legacyStore() as never), toast: () => {} };
const wrap = (el: JSX.Element) => renderToString(<StoreContext.Provider value={api as never}>{el}</StoreContext.Provider>);

describe("Substrate Lots", () => {
  it("lists the active lots and renders every lot detail", () => {
    const data = load();
    legacyStore()._react_attach(data, "usr_prince", async (d) => ({ revision: d.revision + 1 }));
    expect(wrap(<LotsList data={data} />)).toContain(`${data.substrate_lots.filter((l) => !l.archived).length}<!-- --> shown`);
    for (const lot of data.substrate_lots) {
      const html = wrap(<LotDetail data={data} lotId={lot.id} />);
      for (const t of ["Usage runs", "Edge Offset", "History of changes", "Planned panels"]) expect(html).toContain(t);
    }
  });

  it("creates a lot, links a pair and measures a roll with the dialog arguments", async () => {
    const data = load();
    const s = legacyStore();
    s._react_attach(data, "usr_prince", async (d) => ({ revision: d.revision + 1 }));
    const project = await s.createListEntry("projects", { code: "TST", name: "Test" });
    const buildup = data.buildups[0];
    const date = s._pure.viennaDate();
    const seq = s.nextLotSeq(date);
    const lot = await s.createLot({ name: s._pure.buildLotName(project.code, buildup.code, date, seq), project_id: project.id, buildup_id: buildup.id,
      lot_date: date, seq_no: seq, panels_planned: 4, setups_planned: 1, panel_size: "", panel_material: "", customer_doe_id: "", description: "",
      pet_tolerance_mm: 2, legacy_name: false, extra: {} });
    expect(lot.name).toContain("TST");
    const pair = data.roll_pairs.find((p) => !p.archived)!;
    const run = await s.addUsageRun({ pair_id: pair.id, lot_id: lot.id, rolls_affected: "both", panels: 4, setups: 1, run_ts: new Date().toISOString(), note: "" });
    expect(run.length_used_m).toBeGreaterThan(0);
    const roll = data.rolls.find((r) => r.pair_id === pair.id)!;
    const m = await s.addMeasurement({ roll_id: roll.id, radial_thickness_mm: 10, core_id_mm: 76.2, abf_um: 20, pet_um: 38, expected_length_m: 20, note: "" });
    expect(m.measured_length_m).toBeGreaterThan(0);
    await s.updateLot({ lot_id: lot.id, version: lot.version, fields: { archived: true }, reason: "test" });
    expect(lot.archived).toBe(true);
  });
});
