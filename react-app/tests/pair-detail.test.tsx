// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { PairDetail } from "../src/pages/PairDetail";
import { StoreContext } from "../src/store/StoreContext";
import { legacyStore } from "../src/store/abf-store";
import type { AbfData } from "../src/types/abf";

const data = JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")) as AbfData;
const api = { store: legacyStore(), run: async (w: (s: never) => unknown) => w(legacyStore() as never), toast: () => {} };

function render(id: string) {
  legacyStore()._react_attach(data, "usr_prince", async (d) => ({ revision: d.revision + 1 }));
  return renderToString(<StoreContext.Provider value={api as never}><PairDetail data={data} pairId={id} /></StoreContext.Provider>);
}

describe("Pair detail", () => {
  it("renders every section for every pair without crashing", () => {
    for (const pair of data.roll_pairs) {
      const html = render(pair.id);
      for (const text of ["All pairs", "Linked substrate lots", "Condition timeline", "Condition History", "Usage &amp; Length", "Changes"]) expect(html).toContain(text);
      expect(html).toContain(pair.archived ? "Restore" : "Move");
    }
  });
  it("shows not found for an unknown id", () => {
    expect(render("ABF-000000-99")).toContain("Pair not found");
  });
});
