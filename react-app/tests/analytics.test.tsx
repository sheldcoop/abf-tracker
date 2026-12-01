// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { AnalyticsPage } from "../src/pages/Analytics";
import { StoreContext } from "../src/store/StoreContext";
import { legacyStore } from "../src/store/abf-store";
import type { AbfData } from "../src/types/abf";

const data = JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")) as AbfData;
const api = { store: legacyStore(), run: async () => undefined, toast: () => {} };

describe("Analytics", () => {
  it("renders all three tabs with the test data, for every date range", () => {
    for (const days of [30, 90, 365, 3650]) {
      localStorage.setItem("abf.analytics.filter", JSON.stringify({ days, include_legacy: true }));
      const html = (tab: string) => renderToString(<StoreContext.Provider value={api as never}><AnalyticsPage data={data} selectedId={tab} /></StoreContext.Provider>);
      expect(html("floor")).toContain("Life lost by source");
      expect(html("floor")).toContain("Metres lost to expiry");
      expect(html("material")).toContain("Stock run-out forecast");
      expect(html("material")).toContain("Calculator vs expected length");
      expect(html("logistics")).not.toContain("Slot occupancy");   // slots were removed
      expect(html("logistics")).toContain("Activity by hour and weekday");
    }
  });
});
