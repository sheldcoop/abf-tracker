// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { Pet2EdgePage } from "../src/pages/Pet2Edge";
import { StoreContext } from "../src/store/StoreContext";
import { legacyStore } from "../src/store/abf-store";
import type { AbfData } from "../src/types/abf";

const load = () => JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")) as AbfData;
const api = { store: legacyStore(), run: async (w: (s: never) => unknown) => w(legacyStore() as never), toast: () => {} };
const wrap = (el: JSX.Element) => renderToString(<StoreContext.Provider value={api as never}>{el}</StoreContext.Provider>);

describe("Edge Offset", () => {
  it("renders the measure tab for every lot and the trend tab", () => {
    const data = load();
    legacyStore()._react_attach(data, "usr_prince", async (d) => ({ revision: d.revision + 1 }));
    for (const lot of data.substrate_lots.filter((l) => !l.archived)) {
      const html = wrap(<Pet2EdgePage data={data} selectedId={lot.id} />);
      for (const t of ["Front side", "Back side", "Metrics", "Comparisons"]) expect(html).toContain(t);
    }
    const trend = wrap(<Pet2EdgePage data={data} selectedId="trend" />);
    for (const t of ["Shift per lot", "Pass rate by build-up and project", "Offset per edge", "Skew per lot", "Worst lots"]) expect(trend).toContain(t);
  });

  it("saves and changes a value through the legacy rules (reason on change)", async () => {
    const data = load();
    const s = legacyStore();
    s._react_attach(data, "usr_prince", async (d) => ({ revision: d.revision + 1 }));
    const lot = data.substrate_lots[0];
    await s.setPet2Edge({ lot_id: lot.id, stage: "dummy", side: "front", corner: "TL", edge: "tb", value_mm: 13.1 });
    await s.setPet2Edge({ lot_id: lot.id, stage: "dummy", side: "front", corner: "TL", edge: "tb", value_mm: 13.2, reason: "re-measured" });
    const live = data.pet2edge_values.filter((v) => !v.voided && v.lot_id === lot.id && v.stage === "dummy" && v.side === "front" && v.corner === "TL" && v.edge === "tb");
    expect(live).toHaveLength(1);
    expect(live[0].value_mm).toBe(13.2);
  });
});
