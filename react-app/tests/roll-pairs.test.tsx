// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { RollPairsList } from "../src/pages/RollPairs";
import { pairInsights } from "../src/domain/insights";
import type { AbfData } from "../src/types/abf";

const data = JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")) as AbfData;

describe("Roll Pairs list", () => {
  it("lists active pairs with a profile, like the legacy list", () => {
    const html = renderToString(<RollPairsList data={data} />);
    const expected = pairInsights(data).filter((s) => !s.pair.archived && s.has_profile).length;
    expect(html).toContain(`${expected}<!-- --> shown`);
  });
  it("filters by status", () => {
    const html = renderToString(<RollPairsList data={data} statusFilter="blocked" />);
    const expected = pairInsights(data).filter((s) => !s.pair.archived && s.has_profile && s.status === "blocked").length;
    expect(html).toContain(`${expected}<!-- --> shown`);
  });
});
