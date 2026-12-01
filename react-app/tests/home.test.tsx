// @vitest-environment jsdom
import { expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { HomePage } from "../src/pages/Home";
import { loadScenes } from "../src/legacy/scenes";
import { parseShellHash, shellHash } from "../src/shell";

it("home shows one door per page", () => {
  const html = renderToString(<HomePage />);
  for (const t of ["Dashboard", "Roll Pairs", "Substrate Lots", "Edge Offset", "Analytics", "Settings", "Help"]) expect(html).toContain(t);
  expect(html.match(/data-scene=/g)).toHaveLength(6);
});

it("the legacy scene engine loads with all seven scenes", async () => {
  const engine = await loadScenes() as unknown as { debug(): { scenes: string[] } };
  expect(engine.debug().scenes).toEqual(["bars", "gauge", "gear", "hourglass", "roll", "stack", "welcome"]);
});

it("home has its own address", () => {
  expect(parseShellHash(shellHash("home")).view).toBe("home");
});
