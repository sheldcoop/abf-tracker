// @vitest-environment jsdom
import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { App } from "../src/App";
import { SharePointJsonRepository } from "../src/repositories/sharepoint-json-repository";
import { MemoryListClient } from "../src/repositories/sharepoint/list-client";
import { RepositoryAbfDataService } from "../src/services/abf-service";
import { legacyStore } from "../src/store/abf-store";
import type { AbfData } from "../src/types/abf";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const testData = () => { const s = legacyStore()._pure; return s.migrate(s.validateAndFill(JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")))) as AbfData; };
const seed = () => { const s = legacyStore()._pure; return s.migrate(s.validateAndFill(s.seedData())) as AbfData; };
const flush = async () => { for (let i = 0; i < 10; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

it("picks up a save made on another PC when the window gets focus", async () => {
  const client = new MemoryListClient();
  const first = new SharePointJsonRepository(client, "ABF_Document", seed);
  await first.loadData();
  await first.saveData(testData());

  window.location.hash = "#/help";
  const host = document.createElement("div"); document.body.appendChild(host);
  const root = createRoot(host);
  const user = { name: "Prince", email: "prince@example.com", source: "power-apps" as const };
  await act(async () => { root.render(<App appName="ABF" dataService={new RepositoryAbfDataService(new SharePointJsonRepository(client, "ABF_Document", seed))} currentUser={user} />); });
  await flush();
  const before = legacyStore().data().revision;

  // nothing new: focus does not reload
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await flush();
  expect(host.textContent).not.toContain("Updated with the latest changes");

  // another PC saves
  const other = new SharePointJsonRepository(client, "ABF_Document", seed);
  const d = await other.loadData();
  await other.saveData({ ...d, projects: [...d.projects, { id: "p_other", code: "OTHER" }], saved_by: "usr_marco" });

  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await flush();
  expect(host.textContent).toContain("Updated with the latest changes");
  expect(legacyStore().data().revision).toBeGreaterThan(before);
  expect(legacyStore().data().projects.some((p) => p.id === "p_other")).toBe(true);
  act(() => root.unmount());
});
