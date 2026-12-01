// @vitest-environment jsdom
import { expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { HelpPage } from "../src/pages/Help";

it("help lists every guide, rewritten for Power Apps", () => {
  const html = renderToString(<HelpPage />);
  for (const t of ["Getting started", "Reading the status", "Register a roll pair", "Edge Offset", "Keyboard shortcuts", "Microsoft account"]) expect(html).toContain(t);
  expect(html).not.toContain("Choose data folder");
  expect(html).not.toContain("admin PIN");
});
