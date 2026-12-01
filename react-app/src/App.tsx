/**
 * App shell: top bar (save lamp, undo, user, search, theme), status strip, navigation and the
 * page for the current address. Every write goes through the legacy store rules (StoreContext).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { AbfData } from "./types/abf";
import type { AbfDataService } from "./services/abf-service";
import { actorIdFor, isAdmin, type CurrentUser } from "./identity/current-user";
import { settingsObject } from "./domain/insights";
import { ToastHost, useToasts } from "./components/toast";
import { PageErrorBoundary } from "./components/ErrorBoundary";
import { DashboardPage } from "./pages/Dashboard";
import { RollPairsList } from "./pages/RollPairs";
import { PairDetail } from "./pages/PairDetail";
import { LotDetail, LotsList } from "./pages/Lots";
import { Pet2EdgePage } from "./pages/Pet2Edge";
import { AnalyticsPage } from "./pages/Analytics";
import { SettingsPage } from "./pages/Settings";
import { HelpPage } from "./pages/Help";
import { HomePage } from "./pages/Home";
import { legacyStore } from "./store/abf-store";
import { StoreContext, type StoreApi } from "./store/StoreContext";
import { applyTheme, personalTheme, resolveTheme, setPersonalTheme, THEMES } from "./ui/themes";
import { parseShellHash, searchRecords, shellHash, statusSummary, type ShellView } from "./shell";

const VIEWS: Array<{ key: ShellView; label: string }> = [
  { key: "home", label: "Home" }, { key: "dashboard", label: "Dashboard" }, { key: "roll_pairs", label: "Roll Pairs" }, { key: "substrate_lots", label: "Substrate Lots" },
  { key: "pet2edge", label: "Edge Offset" }, { key: "analytics", label: "Analytics" }, { key: "settings", label: "Settings" }, { key: "help", label: "Help" },
];
/** "g" then a letter jumps to a page (legacy shortcut). */
const GO_KEYS: Record<string, ShellView> = { o: "home", d: "dashboard", p: "roll_pairs", l: "substrate_lots", e: "pet2edge", a: "analytics", s: "settings", h: "help" };
const readLS = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeLS = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Each person's start page, kept on this PC (legacy "abf.home.<user>"). Default: Home. */
const startKey = (email: string) => `abf.home.${email.toLowerCase()}`;
function startPage(email: string): ShellView {
  const v = readLS(startKey(email));
  return v && VIEWS.some((x) => x.key === v) ? (v as ShellView) : "home";
}

/** How often the app looks for saves made on other PCs (also when the window gets focus). */
const REFRESH_MS = 60000;
const isConflict = (e: unknown) => e instanceof Error && /changed by|another session|revision/i.test(e.message);

type SaveState = "idle" | "saving" | "saved" | "conflict" | "error";
const SAVE_LABEL: Record<SaveState, string> = { idle: "Saved", saving: "Saving…", saved: "Saved", conflict: "Changed elsewhere - reload", error: "Not saved" };

interface AppProps { appName: string; dataService: AbfDataService; currentUser: CurrentUser }

export function App({ appName, dataService, currentUser }: AppProps) {
  const [data, setData] = useState<AbfData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [route, setRoute] = useState(() => {
    // no page in the address: open this person's start page
    if (!window.location.hash.replace(/^#\/?/, "")) history.replaceState(null, "", shellHash(startPage(currentUser.email)));
    return parseShellHash(window.location.hash);
  });
  const [start, setStart] = useState<ShellView>(() => startPage(currentUser.email));
  const { toasts, pushToast, dismissToast } = useToasts();
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(() => readLS("abf-nav-collapsed") === "1");
  const [personal, setPersonal] = useState<string | null>(() => personalTheme(currentUser.email));
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [undo, setUndo] = useState<{ label: string; ms_left: number } | null>(null);
  const saving = useRef(false);
  const theme = personal ?? resolveTheme(currentUser.email, data ? settingsObject(data).office_theme : null);

  useEffect(() => { void reload(); }, [dataService]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onHash = () => {
      const parsed = parseShellHash(window.location.hash);
      setRoute(parsed);
      if (parsed.invalidRoute) pushToast("error", `Unknown route "${parsed.invalidRoute}". Redirected to dashboard.`);
      if (parsed.query !== undefined) setSearch(parsed.query);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { writeLS("abf-nav-collapsed", navCollapsed ? "1" : "0"); }, [navCollapsed]);
  useEffect(() => { applyTheme(theme); }, [theme]);
  useEffect(() => {
    if (saveState !== "saved") return;
    const t = window.setTimeout(() => setSaveState("idle"), 2000);
    return () => window.clearTimeout(t);
  }, [saveState]);
  // the undo button counts down and disappears after 10 s
  useEffect(() => {
    if (!undo) return;
    const t = window.setInterval(() => setUndo(legacyStore().undoInfo()), 500);
    return () => window.clearInterval(t);
  }, [undo]);

  // every minute and when the window gets focus: pick up saves made on other PCs. Waits while a
  // dialog is open, a save runs or a change is unsaved, so nobody loses what they are typing.
  useEffect(() => {
    if (dataService.backend === "local") return;
    let checking = false;
    const tick = async () => {
      const cur = legacyStore().data();
      if (checking || !cur || document.hidden || saving.current || legacyStore().status().pendingSave || document.querySelector("dialog[open]")) return;
      checking = true;
      try {
        if (await dataService.hasNewer(cur.revision)) {
          await reload({ quiet: true });
          const by = legacyStore().data().saved_by;
          pushToast("info", `Updated with the latest changes${by ? ` (saved by ${userName(legacyStore().data(), by)})` : ""}.`);
        }
      } catch { /* SharePoint briefly unreachable: try again next time */ }
      finally { checking = false; }
    };
    const t = window.setInterval(() => void tick(), REFRESH_MS);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(t); window.removeEventListener("focus", tick); };
  }, [dataService]);   // eslint-disable-line react-hooks/exhaustive-deps

  const storeApi = useMemo<StoreApi>(() => ({
    store: legacyStore(),
    toast: (kind, message) => pushToast(kind, message),
    async run(write) {
      setSaveState("saving"); saving.current = true;
      try {
        const result = await write(legacyStore());
        setSaveState("saved");
        return result;
      } catch (e) {
        if (isConflict(e)) {
          // someone else saved first: load their version so the person can redo the change on it
          await reload({ quiet: true });
          setSaveState("idle");
          throw new Error("Someone else saved first, so your change was not saved. The latest data is now shown: please do it again.");
        }
        setSaveState(legacyStore().status().pendingSave ? "error" : "idle");
        throw e;
      } finally {
        saving.current = false;
        setData({ ...legacyStore().data() });
        setUndo(legacyStore().undoInfo());
      }
    },
    async replaceAll(next) {
      setSaveState("saving");
      try {
        const cur = legacyStore().data();
        await dataService.save({ ...next, revision: cur.revision, saved_by: actorIdFor(currentUser, cur) });
        setSaveState("saved");
      } catch (e) {
        setSaveState(isConflict(e) ? "conflict" : "error");
        throw e;
      }
      await reload();
    },
    dataService,
  }), []);   // eslint-disable-line react-hooks/exhaustive-deps

  async function reload(opts: { quiet?: boolean } = {}) {
    if (!opts.quiet) setBusy(true);
    try {
      const loaded = await dataService.load();
      legacyStore()._react_attach(loaded, actorIdFor(currentUser, loaded), (doc) => dataService.save(doc));
      setData({ ...legacyStore().data() });
      setSaveState("idle");
      setError(null);
    } catch (e) {
      if (!opts.quiet) setError(e instanceof Error ? e.message : "Failed to load ABF data.");
    } finally {
      setBusy(false);
    }
  }

  async function doUndo() {
    try { const label = await storeApi.run((s) => s.undoLast()); pushToast("success", `Undone: ${label}.`); }
    catch (e) { pushToast("error", e instanceof Error ? e.message : String(e)); }
  }

  useEffect(() => {
    let goPending = false;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.matches("input, textarea, select") || !!target.closest("dialog");
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !typing) { event.preventDefault(); void doUndo(); return; }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (goPending) { goPending = false; const v = GO_KEYS[event.key]; if (v) { event.preventDefault(); window.location.hash = shellHash(v); } return; }
      if (event.key === "/") { event.preventDefault(); setSearchOpen(true); document.getElementById("global-search")?.focus(); }
      else if (event.key === "?") { event.preventDefault(); window.location.hash = shellHash("help", "keys"); }
      else if (event.key === "Escape") setSearchOpen(false);
      else if (event.key === "g") goPending = true;
      else if (event.key === "[") setNavCollapsed((v) => !v);
      else if (event.key === "m") window.dispatchEvent(new CustomEvent("abf:shortcut-move"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const admin = isAdmin(currentUser, data);
  const navigate = (view: ShellView, id?: string, params?: Record<string, string>) => { window.location.hash = shellHash(view, id, params); setSearchOpen(false); };
  const summary = data ? statusSummary(data) : null;
  const results = data ? searchRecords(data, search) : [];
  const { view, selectedId, status } = route;

  function page(d: AbfData) {
    switch (view) {
      case "home": return <HomePage />;
      case "dashboard": return <DashboardPage data={d} />;
      case "roll_pairs": return selectedId ? <PairDetail data={d} pairId={selectedId} /> : <RollPairsList key={status ?? ""} data={d} statusFilter={status} query={search} />;
      case "substrate_lots": return selectedId ? <LotDetail data={d} lotId={selectedId} /> : <LotsList data={d} query={search} />;
      case "pet2edge": return <Pet2EdgePage data={d} selectedId={selectedId} />;
      case "analytics": return <AnalyticsPage data={d} selectedId={selectedId} />;
      case "settings": return <SettingsPage data={d} isAdmin={admin} currentUser={currentUser} />;
      case "help": return <HelpPage topic={selectedId} />;
    }
  }

  return <StoreContext.Provider value={storeApi}>
    <div className={`abf-app ${navCollapsed ? "nav-collapsed" : ""}`}>
      <header className="abf-header topbar">
        <div className="brand"><span className="brand-mark">ABF</span><div><p className="eyebrow">Mission control · v2</p><h1>{appName}</h1></div></div>
        <div className="abf-badges">
          <span className={`save-led save-${saveState}`} role="status" title={dataService.backend === "local" ? "Saved in this browser only" : `Saved to ${dataService.backend}`}><i /> {SAVE_LABEL[saveState]}</span>
          {saveState === "conflict" ? <button type="button" className="btn btn-sm" onClick={() => void reload()}>Reload</button> : null}
          {saveState === "error" ? <button type="button" className="btn btn-sm" onClick={() => void storeApi.run((s) => s.retrySave())}>Retry save</button> : null}
          {undo ? <button type="button" className="btn btn-sm undo-btn" title={`Undo: ${undo.label}`} onClick={() => void doUndo()}>↶ Undo ({Math.ceil(undo.ms_left / 1000)} s)</button> : null}
          <span className="badge actor-badge" title={currentUser.email}>{currentUser.name}{currentUser.source === "local" ? " (local)" : ""}{admin ? " · Admin" : ""}</span>
        </div>
      </header>

      <div className="global-tools">
        <div className="global-search-wrap">
          <input id="global-search" aria-label="Search pairs, lots, suppliers and Edge Offset" placeholder="Search pairs, lots, suppliers…" value={search}
            onFocus={() => setSearchOpen(true)} onChange={(e) => { setSearch(e.target.value); setSearchOpen(true); }} /><kbd>/</kbd>
          {searchOpen && search.trim() ? <div className="search-results" role="listbox">{results.length ? results.map((r) =>
            <button key={`${r.kind}-${r.id}-${r.label}`} type="button" onClick={() => navigate(r.view, r.id)}><b>{r.kind}</b><span>{r.label}</span><small>{r.sub}</small></button>)
            : <span className="small">No matching records</span>}</div> : null}
        </div>
        <select className="theme-picker" aria-label="Theme (kept on this PC)" value={personal ?? ""} onChange={(e) => { const k = e.target.value || null; setPersonalTheme(currentUser.email, k); setPersonal(k); }}>
          <option value="">Theme: office default</option>{THEMES.map((t) => <option key={t.key} value={t.key}>Theme: {t.name}</option>)}</select>
        <select className="theme-picker" aria-label="Start page (kept on this PC)" value={start} onChange={(e) => { const v = e.target.value as ShellView; writeLS(startKey(currentUser.email), v); setStart(v); }}>
          {VIEWS.map((v) => <option key={v.key} value={v.key}>Start: {v.label}</option>)}</select>
        <button type="button" className="secondary" onClick={() => setNavCollapsed((v) => !v)} aria-label="Collapse navigation" aria-pressed={navCollapsed}>[</button>
      </div>

      {summary ? <div className={`alert-strip ${summary.warning + summary.critical + summary.blocked ? "attention" : ""}`} role="status">
        <strong>{summary.warning + summary.critical + summary.blocked ? "Attention" : "All OK"}</strong>
        {([["ok", "OK", summary.ok], ["warning", "Warning", summary.warning], ["critical", "Critical", summary.critical], ["blocked", "Blocked", summary.blocked], ["low_length", "Low length", summary.lowLength]] as const).map(([k, l, n]) =>
          <button key={k} type="button" className="text-button" onClick={() => navigate("roll_pairs", undefined, { status: k })}>{l} {n}</button>)}
        <button type="button" className="text-button strip-active" onClick={() => navigate("roll_pairs")}>{summary.active} active</button>
      </div> : null}
      {busy ? <p>Loading…</p> : null}
      {dataService.backend === "local" ? <div className="mode-notice" role="note"><strong>Local mode</strong><span>Data is stored in this browser only (test data). In Power Apps it is stored in SharePoint.</span></div> : null}
      {error ? <p className="error" role="alert">Could not load the data: {error} <button type="button" className="btn btn-sm" onClick={() => void reload()}>Try again</button></p> : null}
      {route.invalidRoute ? <p className="error" role="alert">Unknown route "{route.invalidRoute}". Showing dashboard.</p> : null}
      <ToastHost toasts={toasts} onDismiss={dismissToast} />

      <nav className="app-nav sidebar" aria-label="ABF sections">
        {VIEWS.map((v) => <button key={v.key} type="button" className={view === v.key ? "nav-button active" : "nav-button"} aria-current={view === v.key ? "page" : undefined} onClick={() => navigate(v.key)}>
          {navCollapsed ? v.label.slice(0, 1) : v.label}</button>)}
      </nav>

      {data ? <PageErrorBoundary page={`${view}/${selectedId ?? ""}`}>{page(data)}</PageErrorBoundary> : null}
    </div>
  </StoreContext.Provider>;
}

function userName(d: AbfData, id: string) {
  return (d.users ?? []).find((x) => x.id === id)?.name || id;
}
