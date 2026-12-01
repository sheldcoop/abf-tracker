/**
 * App shell: top bar (save lamp, undo, user, search, theme), status strip, navigation and the
 * page for the current address. Every write goes through the legacy store rules (StoreContext).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { AbfData } from "./types/abf";
import type { AbfDataService } from "./services/abf-service";
import { actorIdFor, isAdmin, type CurrentUser } from "./identity/current-user";
import { settingsObject } from "./domain/insights";
import { PageErrorBoundary } from "./components/ErrorBoundary";
import { formatTs } from "./ui/format";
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
import { ui } from "./legacy/ui";
import { Icon, Led } from "./ui/Legacy";
import { parseShellHash, searchRecords, shellHash, statusSummary, type ShellView } from "./shell";

/** Left menu, as in the original: Help is the "?" icon in the top bar. */
const NAV_ICON: Record<ShellView, string> = { home: "home", dashboard: "dashboard", roll_pairs: "pairs", substrate_lots: "lots", pet2edge: "pet2edge", analytics: "analytics", settings: "settings", help: "help" };
const VIEWS: Array<{ key: ShellView; label: string }> = [
  { key: "home", label: "Home" }, { key: "dashboard", label: "Dashboard" }, { key: "roll_pairs", label: "Roll Pairs" }, { key: "substrate_lots", label: "Substrate Lots" },
  { key: "pet2edge", label: "Edge Offset" }, { key: "analytics", label: "Analytics" }, { key: "settings", label: "Settings" }, { key: "help", label: "Help" },
];
/** "g" then a letter jumps to a page (legacy shortcut). */
const GO_KEYS: Record<string, ShellView> = { o: "home", d: "dashboard", p: "roll_pairs", l: "substrate_lots", e: "pet2edge", a: "analytics", s: "settings", h: "help" };
const readLS = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeLS = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const motionKey = (email: string) => `abf.motion.${email.toLowerCase()}`;
function applyMotion(reduce: boolean) {
  if (reduce) document.documentElement.setAttribute("data-motion", "reduce"); else document.documentElement.removeAttribute("data-motion");
}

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
  /** Toasts are the original ones (bottom right, with a progress bar). */
  const pushToast = (kind: "success" | "error" | "info" | "warning", message: string) => { ui.toast({ kind, message }); };
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(() => readLS("abf-nav-collapsed") === "1");
  const [clock, setClock] = useState(() => clockText());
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

  useEffect(() => {
    writeLS("abf-nav-collapsed", navCollapsed ? "1" : "0");
    if (navCollapsed) document.documentElement.setAttribute("data-nav", "collapsed"); else document.documentElement.removeAttribute("data-nav");
  }, [navCollapsed]);
  // the live clock in the status strip, and a repaint each second so countdowns and counts stay current
  useEffect(() => { const t = window.setInterval(() => setClock(clockText()), 1000); return () => window.clearInterval(t); }, []);
  useEffect(() => { applyTheme(theme); }, [theme]);
  // Reduce motion (per person, kept on this PC; the OS setting is honoured by the CSS on its own)
  useEffect(() => { applyMotion(readLS(motionKey(currentUser.email)) === "reduce"); }, [currentUser.email]);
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
      if (event.key === "/") { event.preventDefault(); setSearchOpen(true); document.getElementById("search")?.focus(); }
      else if (event.key === "?") { event.preventDefault(); showKeys(); }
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

  const lastSaved = data?.saved_ts ? formatTs(data.saved_ts).slice(11) : "";
  const led = saveState === "error" ? "failed" : saveState === "saving" ? "saving" : "saved";
  const ledText = saveState === "error" ? "Not saved · retry" : saveState === "saving" ? "Saving…" : saveState === "conflict" ? "Changed elsewhere" : `Saved${lastSaved ? ` ${lastSaved}` : ""}`;
  const urgent = summary ? summary.warning + summary.critical + summary.blocked + summary.lowLength : 0;
  const blockedOnly = summary ? Math.max(0, summary.blocked - summary.expired) : 0;
  const nextTheme = THEMES[(THEMES.findIndex((t) => t.key === theme) + 1) % THEMES.length];
  const themeIcon: Record<string, string> = { dark: "moon", light: "sun", hc: "contrast" };
  const pickTheme = (k: string) => { setPersonalTheme(currentUser.email, k); setPersonal(k); };

  function openUserMenu(anchor: HTMLElement) {
    const seg = ui.segmented({ label: "Theme", value: theme, onChange: (k: string) => pickTheme(k),
      options: THEMES.map((t) => ({ value: t.key, label: t.name === "High contrast" ? "HC" : t.name, icon: themeIcon[t.key] || null })) });
    const home = ui.el("select", { class: "input menu-select", "aria-label": "Start page" },
      VIEWS.filter((v) => v.key !== "settings" && v.key !== "help").map((v) => ui.el("option", { value: v.key, text: v.label, selected: v.key === start })));
    home.addEventListener("change", () => { writeLS(startKey(currentUser.email), home.value); setStart(home.value as ShellView); ui.toast({ message: `Start page: ${VIEWS.find((v) => v.key === home.value)?.label}`, timeout_ms: 1800 }); });
    const roll = ui.filmRoll({ position: initials(currentUser.name).slice(0, 1), remaining_m: 1, initial_m: 1, size: "sm" });
    ui.menu(anchor, [
      { node: [ui.el("span", { text: "Theme" }), seg.node] },
      { node: ui.toggle({ kind: "switch", label: "Reduce motion", checked: document.documentElement.getAttribute("data-motion") === "reduce",
        onChange: (on: boolean) => { applyMotion(on); writeLS(motionKey(currentUser.email), on ? "reduce" : "full"); } }).node },
      { node: [ui.el("span", { text: "Start page" }), home] },
      { sep: true },
      { label: "Keyboard shortcuts", icon: "keyboard", aside: "?", onClick: showKeys },
      { label: "Reload the data", icon: "refresh", onClick: () => void reload() },
      { sep: true },
      { node: ui.el("div", { class: "menu-folder" }, [
        ui.el("div", {}, [ui.icon("folder", 12), " ", dataService.backend === "local" ? "Test data in this browser" : `SharePoint (${dataService.backend})`]),
        ui.el("div", { class: "num", text: `Revision ${data?.revision ?? 0}  ·  saved ${data?.saved_ts ? formatTs(data.saved_ts) : "-"}` })]) },
    ], [ui.el("div", { class: "menu-who" }, [roll.node, ui.el("div", {}, [ui.el("b", { text: currentUser.name }), ui.el("span", { text: `${admin ? "Admin" : "User"} · ${currentUser.email}` })])])]);
  }

  return <StoreContext.Provider value={storeApi}>
    <div className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark"><Icon name="logo" size={20} /></span><span className="brand-name">{appName}</span><span className="brand-ver">v2</span></div>
        <button type="button" className={`save-led ${led}`} aria-live="polite"
          title={saveState === "error" ? "The last change is not saved. Click to retry." : dataService.backend === "local" ? "Saved in this browser only (test data)" : `Last saved ${data?.saved_ts ? formatTs(data.saved_ts) : "-"}`}
          onClick={() => { if (saveState === "error") void storeApi.run((s) => s.retrySave()); else if (saveState === "conflict") void reload(); }}>
          <Led status={led === "failed" ? "expired" : led === "saving" ? "warning" : "ok"} /><span className="num">{ledText}</span></button>
        {undo ? <button type="button" className="undo-btn" title={`Undo: ${undo.label}  (Ctrl+Z)`} aria-label={`Undo the last change: ${undo.label}`} onClick={() => void doUndo()}>
          <Icon name="refresh" size={14} /><span>Undo</span></button> : null}
        <div className="search">
          <span className="search-icon"><Icon name="search" size={16} /></span>
          <input id="search" type="search" placeholder="Search pairs, lots, supplier lots…" aria-label="Search" autoComplete="off" value={search}
            onFocus={() => setSearchOpen(true)} onChange={(e) => { setSearch(e.target.value); setSearchOpen(true); }}
            onKeyDown={(e) => { if (e.key === "Escape") setSearchOpen(false); if (e.key === "Enter" && results[0]) navigate(results[0].view, results[0].id); }}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)} />
          <kbd className="search-kbd">/</kbd>
          {searchOpen && search.trim().length >= 2 ? <div className="search-results">{results.length ? results.map((r) =>
            <a key={`${r.kind}-${r.id}-${r.label}`} className="search-hit" href={shellHash(r.view, r.id)} onClick={() => setSearchOpen(false)}>
              <span className="search-kind"><span>{r.kind === "PET2EDGE" ? "Edge Offset" : r.kind}</span></span>
              <span className="search-label mono">{r.label}</span><span className="search-sub">{r.sub}</span></a>)
            : <div className="search-empty">Nothing matches &quot;{search.trim()}&quot;</div>}</div> : null}
        </div>
        <div className="topbar-right">
          <a className="btn-icon" href={shellHash("help")} title="Help (g h)" aria-label="Help"><Icon name="help" size={18} /></a>
          <button type="button" className="btn-icon" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={showKeys}><Icon name="keyboard" size={18} /></button>
          <button type="button" className="btn-icon" title={`Next theme: ${nextTheme.name}`} aria-label={`Next theme: ${nextTheme.name}`} onClick={() => pickTheme(nextTheme.key)}><Icon name={themeIcon[nextTheme.key] || "contrast"} size={18} /></button>
          <button type="button" className="user-btn" aria-haspopup="menu" aria-expanded="false" aria-label="User menu" title={currentUser.email} onClick={(e) => openUserMenu(e.currentTarget)}>
            <span className="user-avatar">{initials(currentUser.name)}</span><span className="user-name">{currentUser.name}{currentUser.source === "local" ? " (local)" : ""}</span>
            <span className="user-caret"><Icon name="chevron_down" size={14} /></span></button>
        </div>
      </header>

      {summary && summary.active ? <div className="alert-banner" role="status">
        <span className={`strip-state ${urgent ? "alert" : "ok"}`}><Led status={urgent ? (summary.expired ? "expired" : summary.critical ? "critical" : "warning") : "ok"} />{urgent ? "Attention" : "All OK"}</span>
        <div className="strip-segs">
          {([["ok", summary.ok, "OK", "ok"], ["warning", summary.warning, "Warning", "warning"], ["critical", summary.critical, "Critical", "critical"],
             ["expired", summary.expired, "Expired", "blocked"], ["blocked", blockedOnly, "Blocked", "blocked"], ["warning", summary.lowLength, "Low length", "low_length"]] as const).map(([st, n, label, filter]) =>
            <a key={label} className={`strip-seg ${st}${n ? "" : " zero"}`} href={shellHash("roll_pairs", undefined, { status: filter })}><Led status={n ? st : "neutral"} /><b className="num">{n}</b><span>{label}</span></a>)}
        </div>
        <div className="spacer" />
        <span className="strip-active"><b className="num">{summary.active}</b> active</span>
        <span className="strip-clock num" aria-hidden="true">{clock}</span>
      </div> : null}
      {error ? <p className="error" role="alert">Could not load the data: {error} <button type="button" className="btn btn-sm" onClick={() => void reload()}>Try again</button></p> : null}

      <div className="body">
        <nav className="nav" aria-label="Main">
          {VIEWS.filter((v) => v.key !== "help").map((v) => <a key={v.key} className={`nav-item${view === v.key ? " active" : ""}`} href={shellHash(v.key)} aria-current={view === v.key ? "page" : undefined}
            title={`${v.label}  (g ${Object.keys(GO_KEYS).find((k) => GO_KEYS[k] === v.key)})`} onClick={() => setSearchOpen(false)}>
            <Icon name={NAV_ICON[v.key]} size={18} /><span className="nav-label">{v.label}</span>
            {v.key === "roll_pairs" && summary && summary.critical + summary.blocked ? <span className={`nav-badge ${summary.expired ? "expired" : "critical"}`}>{summary.critical + summary.blocked}</span> : null}</a>)}
          <div className="nav-foot">
            <div className="nav-folder"><Icon name="folder" size={12} />{dataService.backend === "local" ? "Test data (this browser)" : "SharePoint connected"}</div>
            <div className="nav-rev">Revision {data?.revision ?? 0}</div>
          </div>
          <button type="button" className="nav-collapse" aria-expanded={!navCollapsed} aria-label={navCollapsed ? "Expand the menu" : "Collapse the menu"} title={`${navCollapsed ? "Expand" : "Collapse"} the menu  ([)`} onClick={() => setNavCollapsed((v) => !v)}>
            <Icon name={navCollapsed ? "chevron_right" : "chevron_left"} size={16} /><span className="nav-label">Collapse</span></button>
        </nav>
        <main className="main page-enter" id="main" tabIndex={-1} aria-label="Main content">
          {busy && !data ? <div className="skeleton" aria-busy="true" aria-label="Loading">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton-row" style={{ width: `${60 + (i % 4) * 12}%` }} />)}</div> : null}
          {route.invalidRoute ? <p className="error" role="alert">Unknown route &quot;{route.invalidRoute}&quot;. Showing dashboard.</p> : null}
          {data ? <PageErrorBoundary page={`${view}/${selectedId ?? ""}`}>{page(data)}</PageErrorBoundary> : null}
        </main>
      </div>
    </div>
    <div id="toasts" className="toasts" role="status" aria-live="polite" />
    <div id="dialogHost" />
  </StoreContext.Provider>;
}

function userName(d: AbfData, id: string) {
  return (d.users ?? []).find((x) => x.id === id)?.name || id;
}

const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
function clockText() { return clockFmt.format(new Date()); }
function initials(name: string) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?"; }

const KEYS: Array<[string, Array<[string, string]>]> = [
  ["Go to", [["g o", "Home"], ["g d", "Dashboard"], ["g p", "Roll Pairs"], ["g l", "Substrate Lots"], ["g e", "Edge Offset"], ["g a", "Analytics"], ["g s", "Settings"], ["g h", "Help"]]],
  ["Anywhere", [["/", "Search pairs, lots and Edge Offset"], ["?", "This list"], ["Ctrl+Z", "Undo the last change (for 10 s)"], ["[", "Collapse or expand the side menu"], ["Esc", "Close a dialog or menu, clear the search"]]],
  ["On a pair", [["m", "Move the pair"]]],
  ["In lists and tabs", [["Tab", "Next control"], ["← →", "Switch tab or option"], ["Enter", "Open"]]],
];
/** The original keyboard-shortcuts dialog. */
function showKeys() {
  ui.dialog({ title: "Keyboard shortcuts", icon: "keyboard", body: ui.el("div", { class: "keys" }, KEYS.map(([group, rows]) =>
    ui.el("section", { class: "keys-group" }, [ui.el("h3", { text: group }), ui.el("dl", {}, rows.map(([k, label]) =>
      [ui.el("dt", {}, k.split(" ").map((p) => ui.el("kbd", { text: p }))), ui.el("dd", { text: label })]))]))) });
}
