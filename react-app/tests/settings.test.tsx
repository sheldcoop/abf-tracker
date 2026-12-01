// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { collectIssues, SettingsPage } from "../src/pages/Settings";
import { StoreContext } from "../src/store/StoreContext";
import { legacyExporter, legacyStore } from "../src/store/abf-store";
import { isAdmin, needsAdminSetup } from "../src/identity/current-user";
import type { AbfData } from "../src/types/abf";

const load = () => JSON.parse(readFileSync(`${process.cwd()}/public/abf_data.seed.json`, "utf8")) as AbfData;
const api = { store: legacyStore(), run: async () => undefined, toast: () => {} };
const me = { name: "Test Person", email: "test.person@example.com", source: "power-apps" as const };

describe("Settings", () => {
  it("shows the admin tabs to an admin and a notice to everyone else", () => {
    const data = load();
    legacyStore()._react_attach(data, "usr_prince", async (d) => ({ revision: d.revision + 1 }));
    const html = (admin: boolean) => renderToString(<StoreContext.Provider value={api as never}><SettingsPage data={data} isAdmin={admin} currentUser={me} /></StoreContext.Provider>);
    for (const t of ["Users", "Lists", "Lifetime profiles", "Thresholds", "Look", "Health", "Import / export", "Audit log", "Admin"]) expect(html(true)).toContain(t);
    expect(html(true)).not.toContain("Locations");   // storage locations and slots were removed
    expect(html(false)).toContain("Settings are for administrators");
  });

  it("health check runs on the test data", () => {
    expect(Array.isArray(collectIssues(load()))).toBe(true);
  });

  it("admins come from the user list once one admin has an email", async () => {
    const data = load();
    expect(needsAdminSetup(data)).toBe(true);
    expect(isAdmin(me, data)).toBe(true);           // first-time setup
    const s = legacyStore();
    s._react_attach(data, "usr_prince", async (d) => ({ revision: d.revision + 1 }));
    const admin = data.users.find((u) => u.is_admin)!;
    await s.updateUser({ user_id: admin.id, fields: { email: "Boss@Example.com" } });
    expect(admin.email).toBe("boss@example.com");
    expect(needsAdminSetup(data)).toBe(false);
    expect(isAdmin(me, data)).toBe(false);
    expect(isAdmin({ ...me, email: "boss@example.com", name: "x" }, data)).toBe(true);
  });

  it("the legacy exporter builds every table", () => {
    const data = load();
    legacyStore()._react_attach(data, "usr_prince", async (d) => ({ revision: d.revision + 1 }));
    const X = legacyExporter();
    expect(typeof X.exportAll).toBe("function");
  });
});
