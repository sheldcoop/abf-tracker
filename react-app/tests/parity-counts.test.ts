import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { statusCounts } from "../src/domain/insights";

it("status counts on the test data match the legacy app at a fixed time", () => {
  const data = JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8"));
  const c = statusCounts(data, Date.parse("2026-12-01T15:00:00Z"));
  // Expected values computed by the legacy js/domain.js on the same file at the same time.
  expect(c).toEqual({ active: 11, ok: 6, warning: 1, critical: 0, blocked: 4, expired: 4, lowLength: 0 });
});
