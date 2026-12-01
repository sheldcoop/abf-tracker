// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { DashboardPage } from "../src/pages/Dashboard";
import { statusCounts } from "../src/domain/insights";
import type { AbfData } from "../src/types/abf";

const data = JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")) as AbfData;

describe("Dashboard", () => {
  it("renders every section with the test data", () => {
    const html = renderToString(<DashboardPage data={data} />);
    for (const text of ["Active pairs", "Needs attention", "Stock by grade", "Usage, last 12 weeks", "Edge Offset trend"]) {
      expect(html).toContain(text);
    }
    const c = statusCounts(data);
    expect(html).toContain(`${c.active} active pair`);
    expect(html).not.toContain("Storage map");   // the fridge slot feature was removed
  });
  it("renders the empty state without pairs", () => {
    const html = renderToString(<DashboardPage data={{ ...data, roll_pairs: [] }} />);
    expect(html).toContain("Nothing to show yet");
  });
});
