import { useEffect, useMemo, useRef, useState } from "react";
import type { AbfData } from "./types/abf";
import type { AbfDataService } from "./services/abf-service";
import type { AdminAuthService } from "./services/admin-auth-service";
import type { MutationOptions } from "./services/abf-mutation-service";
import type { AbfCondition } from "./services/roll-pair-workflow-service";
import { snapshotCounts } from "./domain/abf-domain";
import {
  AnalyticsPage,
  DashboardPage,
  HelpPage,
  type Pet2EdgeDraft,
  Pet2EdgePage,
  RollPairsPage,
  SettingsPage,
  SubstrateLotsPage,
  type WorkflowAction,
} from "./components/pages";
import { ToastHost, useToasts } from "./components/toast";
import { parseShellHash, searchRecords, shellHash, statusSummary, type ShellView } from "./shell";

type ViewKey = ShellView;

const views: Array<{ key: ViewKey; label: string }> = [
  { key: "dashboard", label: "Dashboard" },
  { key: "roll_pairs", label: "Roll Pairs" },
  { key: "substrate_lots", label: "Substrate Lots" },
  { key: "pet2edge", label: "Edge Offset" },
  { key: "analytics", label: "Analytics" },
  { key: "settings", label: "Settings" },
  { key: "help", label: "Help" },
];

interface AppProps {
  appName: string;
  dataService: AbfDataService;
  adminAuthService: AdminAuthService;
}

export function App({ appName, dataService, adminAuthService }: AppProps) {
  const [data, setData] = useState<AbfData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [adminUnlocked, setAdminUnlocked] = useState(adminAuthService.isUnlocked());
  const [pin, setPin] = useState("");
  const [activeView, setActiveView] = useState<ViewKey>("dashboard");
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [routeError, setRouteError] = useState<string | null>(null);
  const { toasts, pushToast, dismissToast } = useToasts();
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(() => localStorage.getItem("abf-nav-collapsed") === "1");
  const [theme, setTheme] = useState<"dark" | "light">(() => localStorage.getItem("abf-theme") === "light" ? "light" : "dark");
  const [workflowFocus, setWorkflowFocus] = useState<WorkflowAction | null>(null);
  const [workflowId, setWorkflowId] = useState<string | undefined>();
  const [workflowPet2EdgeDraft, setWorkflowPet2EdgeDraft] = useState<Pet2EdgeDraft | undefined>();
  const [workflowReason, setWorkflowReason] = useState<string | undefined>();
  const [actorId, setActorId] = useState("system_operator");
  const [backendState, setBackendState] = useState<"loading" | "ready" | "error">("loading");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "conflict" | "error">("idle");

  useEffect(() => {
    void reload();
  }, [dataService]);

  useEffect(() => {
    const applyHash = () => {
      const parsed = parseShellHash(window.location.hash);
      setActiveView(parsed.view); setSelectedId(parsed.selectedId); setStatusFilter(parsed.status); setRouteError(parsed.invalidRoute ? `Unknown route "${parsed.invalidRoute}". Showing dashboard.` : null); if (parsed.invalidRoute) pushToast("error", `Unknown route "${parsed.invalidRoute}". Redirected to dashboard.`); if (parsed.query !== undefined) setSearch(parsed.query);
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  useEffect(() => {
    localStorage.setItem("abf-nav-collapsed", navCollapsed ? "1" : "0");
    localStorage.setItem("abf-theme", theme);
    document.documentElement.dataset.theme = theme;
  }, [navCollapsed, theme]);

  useEffect(() => {
    if (saveState !== "saved") return;
    const timer = window.setTimeout(() => setSaveState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [saveState]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.matches("input, textarea, select");
      if (event.key === "/" && !typing) { event.preventDefault(); setSearchOpen(true); document.getElementById("global-search")?.focus(); }
      else if (event.key === "?" && !typing) { event.preventDefault(); window.location.hash = shellHash("help"); }
      else if (event.key === "Escape") setSearchOpen(false);
      else if (!typing && /^[ghpleas]$/.test(event.key)) {
        const map: Record<string, ViewKey> = { g: "dashboard", h: "help", p: "roll_pairs", l: "substrate_lots", e: "pet2edge", a: "analytics", s: "settings" };
        window.location.hash = shellHash(map[event.key]);
      } else if (event.key === "[" && !typing) setNavCollapsed((value) => !value);
      else if (event.key.toLowerCase() === "m" && !typing && activeView === "roll_pairs" && selectedId) focusWorkflow("move-pair", selectedId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeView, selectedId]);

  async function reload() {
      setBusy(true);
      try {
        const loaded = await dataService.load();
        setData(loaded);
        setBackendState("ready");
        setError(null);
      } catch (e) {
        setBackendState("error");
        setError(e instanceof Error ? e.message : "Failed to load ABF data.");
      } finally {
        setBusy(false);
      }
  }

  const counts = useMemo(() => (data ? snapshotCounts(data) : null), [data]);

  async function unlockAdmin() {
    try {
      const ok = await adminAuthService.unlock(pin);
      if (!ok) {
        setError("Wrong admin PIN.");
        return;
      }
      setAdminUnlocked(true);
      setPin("");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not unlock admin.");
    }
  }

  function lockAdmin() {
    adminAuthService.lock();
    setAdminUnlocked(false);
  }

  function focusWorkflow(action: WorkflowAction, id?: string, pet2edgeDraft?: Pet2EdgeDraft, reason?: string) {
    setWorkflowFocus(action);
    setWorkflowId(id);
    setWorkflowPet2EdgeDraft(pet2edgeDraft);
    setWorkflowReason(reason);
    window.setTimeout(() => document.getElementById("workflow-actions")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  function navigate(view: ViewKey, id?: string, params?: Record<string, string>) {
    window.location.hash = shellHash(view, id, params);
    setSearchOpen(false);
  }

  const summary = data ? statusSummary(data) : null;
  const results = data ? searchRecords(data, search) : [];

  return (
    <div className={`abf-app ${navCollapsed ? "nav-collapsed" : ""}`}>
      <header className="abf-header topbar">
        <div className="brand"><span className="brand-mark">ABF</span><div><p className="eyebrow">Mission control · v2</p><h1>{appName}</h1></div></div>
        <div className="abf-badges"><span className={`save-led backend-${backendState} save-${saveState}`}><i /> Backend {backendState} · Save {saveState}</span><span className="badge">Backend: {dataService.backend}</span><label className="actor-picker">Actor<select aria-label="Active actor" value={actorId} onChange={(event) => setActorId(event.target.value)}><option value="system_operator">System Operator</option>{data?.users.filter((user) => user.active).map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select></label></div>
      </header>

      <div className="global-tools"><div className="global-search-wrap"><input id="global-search" aria-label="Search pairs, lots, suppliers and PET2EDGE" placeholder="Search pairs, lots, suppliers…" value={search} onFocus={() => setSearchOpen(true)} onChange={(e) => { setSearch(e.target.value); setSearchOpen(true); }} /><kbd>/</kbd>{searchOpen && search.trim() ? <div className="search-results" role="listbox">{results.length ? results.map((result) => <button key={`${result.kind}-${result.id}-${result.label}`} type="button" onClick={() => navigate(result.view, result.id)}><b>{result.kind}</b><span>{result.label}</span><small>{result.sub}</small></button>) : <span className="small">No matching records</span>}</div> : null}</div><button type="button" className="secondary" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Toggle theme">{theme === "dark" ? "☀ Light" : "☾ Dark"}</button><button type="button" className="secondary" onClick={() => setNavCollapsed((value) => !value)} aria-label="Collapse navigation">[</button></div>
      {summary ? <div className={`alert-strip ${summary.warning + summary.critical + summary.blocked ? "attention" : ""}`} role="status"><strong>{summary.warning + summary.critical + summary.blocked ? "Attention" : "All OK"}</strong><button type="button" className="text-button" onClick={() => navigate("roll_pairs", undefined, { status: "ok" })}>OK {summary.ok}</button><button type="button" className="text-button" onClick={() => navigate("roll_pairs", undefined, { status: "warning" })}>Warning {summary.warning}</button><button type="button" className="text-button" onClick={() => navigate("roll_pairs", undefined, { status: "critical" })}>Critical {summary.critical}</button><button type="button" className="text-button" onClick={() => navigate("roll_pairs", undefined, { status: "blocked" })}>Blocked {summary.blocked}</button><button type="button" className="text-button" onClick={() => navigate("roll_pairs", undefined, { status: "low_length" })}>Low length {summary.lowLength}</button><button type="button" className="text-button strip-active" onClick={() => navigate("roll_pairs")}>{summary.active} active</button></div> : null}
      {busy ? <p>Loading…</p> : null}
      {dataService.backend === "local" ? <div className="mode-notice" role="note"><strong>Local mode</strong><span>Data is stored in this browser only. Configure SharePoint or Dataverse for shared persistence.</span></div> : null}
      {error ? <p className="error" role="alert">Backend is not ready: {error}</p> : null}
      {routeError ? <p className="error" role="alert">{routeError}</p> : null}
      <ToastHost toasts={toasts} onDismiss={dismissToast} />

      <nav className="app-nav sidebar" aria-label="ABF sections">
        {views.map((view) => (
          <button
            className={activeView === view.key ? "nav-button active" : "nav-button"}
            key={view.key}
            type="button"
            onClick={() => navigate(view.key)}
          >
            {navCollapsed ? view.label.slice(0, 1) : view.label}
          </button>
        ))}
      </nav>

      {data && counts ? (
        <>
          {renderView(activeView, data, counts, focusWorkflow, selectedId, statusFilter, dataService, reload, adminUnlocked, actorId)}
          <WorkflowActions data={data} dataService={dataService} onRefresh={reload} focus={workflowFocus} focusId={workflowId} focusReason={workflowReason} actorId={actorId} pet2edgeDraft={workflowPet2EdgeDraft} onSaveStateChange={setSaveState} pushToast={pushToast} />
        </>
      ) : null}

      {activeView === "settings" ? <section className="card admin-card">
        <div className="section-heading">
          <div>
            <h2>Administration</h2>
            <p className="small">Administrative actions remain session-scoped and are not required for normal use.</p>
          </div>
          <span className="badge">{adminAuthService.backend}</span>
        </div>
        {!adminUnlocked ? (
          <div className="admin-lock">
            <input
              type="password"
              value={pin}
              placeholder="Admin PIN"
              aria-label="Admin PIN"
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void unlockAdmin();
              }}
            />
            <button type="button" onClick={() => void unlockAdmin()}>
              Unlock
            </button>
          </div>
        ) : (
          <div className="admin-unlocked">
            <p>Admin is unlocked for this browser session only.</p>
            <button type="button" onClick={lockAdmin}>
              Lock
            </button>
          </div>
        )}
      </section> : null}
    </div>
  );
}

function WorkflowActions({
  data,
  dataService,
  onRefresh,
  focus,
  focusId,
  focusReason,
  actorId,
  pet2edgeDraft,
  onSaveStateChange,
  pushToast,
}: {
  data: AbfData;
  dataService: AbfDataService;
  onRefresh: () => Promise<void>;
  focus: WorkflowAction | null;
  focusId?: string;
  focusReason?: string;
  actorId: string;
  pet2edgeDraft?: Pet2EdgeDraft;
  onSaveStateChange: (state: "idle" | "saving" | "saved" | "conflict" | "error") => void;
  pushToast: (tone: "success" | "error" | "info", text: string, ttlMs?: number) => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [hasConflict, setHasConflict] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<AbfData | null>(null);
  const [undoLabel, setUndoLabel] = useState<string | null>(null);
  const lastFailedActionRef = useRef<{ label: string; operation: (mutation: MutationOptions) => Promise<unknown> } | null>(null);
  const [pairId, setPairId] = useState(data.roll_pairs[0]?.id ?? "");
  const [condition, setCondition] = useState<AbfCondition>("room");
  const [topLot, setTopLot] = useState("");
  const [bottomLot, setBottomLot] = useState("");
  const [gradeId, setGradeId] = useState(data.abf_grades[0]?.id ?? "");
  const [width, setWidth] = useState("1000");
  const [length, setLength] = useState("1000");
  const [lotName, setLotName] = useState("");
  const [panels, setPanels] = useState("0");
  const [setups, setSetups] = useState("0");
  const [substrateLotId, setSubstrateLotId] = useState(data.substrate_lots[0]?.id ?? "");
  const [rollId, setRollId] = useState(data.rolls[0]?.id ?? "");
  const [runPanels, setRunPanels] = useState("0");
  const [runSetups, setRunSetups] = useState("0");
  const [radial, setRadial] = useState("1");
  const [core, setCore] = useState("76");
  const [abfUm, setAbfUm] = useState("25");
  const [petUm, setPetUm] = useState("50");
  const [edgeValue, setEdgeValue] = useState("");
  const [edgeStage, setEdgeStage] = useState<"output" | "dummy">("output");
  const [edgeSide, setEdgeSide] = useState<"front" | "back">("front");
  const [edgeCorner, setEdgeCorner] = useState<"TL" | "TR" | "BL" | "BR">("TL");
  const [edgeAxis, setEdgeAxis] = useState<"tb" | "lr">("tb");
  const [voidCollection, setVoidCollection] = useState<"usage_runs" | "length_measurements" | "pet2edge_values" | "roll_pairs" | "substrate_lots">("usage_runs");
  const [voidId, setVoidId] = useState("");
  const [periodId, setPeriodId] = useState(data.condition_periods.find((period) => !period.voided)?.id ?? "");
  const [periodCondition, setPeriodCondition] = useState<AbfCondition>("room");
  const [periodStartTs, setPeriodStartTs] = useState("");
  const [periodEndTs, setPeriodEndTs] = useState("");
  const [periodThawPenalty, setPeriodThawPenalty] = useState("0");
  const [reason, setReason] = useState("");
  const [pairEditId, setPairEditId] = useState(data.roll_pairs[0]?.id ?? "");
  const [pairEditGrade, setPairEditGrade] = useState(data.roll_pairs[0]?.grade_id ?? data.abf_grades[0]?.id ?? "");
  const [lotEditId, setLotEditId] = useState(data.substrate_lots[0]?.id ?? "");
  const [lotEditName, setLotEditName] = useState("");

  useEffect(() => {
    if (!focus) return;
    const pair = focusId ? data.roll_pairs.find((item) => item.id === focusId) : undefined;
    const lot = focusId ? data.substrate_lots.find((item) => item.id === focusId) : undefined;
    if (pair) { setPairId(pair.id); setPairEditId(pair.id); setPairEditGrade(pair.grade_id ?? ""); }
    if (lot) { setSubstrateLotId(lot.id); setLotEditId(lot.id); setLotEditName(String(lot.name ?? "")); }
    if (pet2edgeDraft) {
      setSubstrateLotId(pet2edgeDraft.lotId);
      setEdgeStage(pet2edgeDraft.stage);
      setEdgeSide(pet2edgeDraft.side);
      const first = pet2edgeDraft.values[0];
      if (first) {
        setEdgeCorner(first.corner);
        setEdgeAxis(first.edge);
        setEdgeValue(first.valueMm == null ? "" : String(first.valueMm));
      }
    }
    if (focus === "void-pair") setVoidCollection("roll_pairs");
    if (focus === "void-lot") setVoidCollection("substrate_lots");
    if (focus === "void-pair" || focus === "void-lot") setVoidId(focusId ?? "");
    if ((focus === "edit-lot" || focus === "archive-lot" || focus === "restore-lot") && focusId) {
      setLotEditId(focusId);
      const found = data.substrate_lots.find((item) => item.id === focusId);
      if (found) setLotEditName(String(found.name ?? found.id));
    }
    if ((focus === "edit-period" || focus === "void-period") && focusId) {
      const period = data.condition_periods.find((row) => row.id === focusId);
      if (period) {
        setPeriodId(period.id ?? "");
        setPeriodCondition((period.condition as AbfCondition) ?? "room");
        setPeriodStartTs(period.start_ts ? toLocalInput(period.start_ts) : "");
        setPeriodEndTs(period.end_ts ? toLocalInput(period.end_ts) : "");
        setPeriodThawPenalty(String(period.thaw_penalty ?? 0));
      }
    }
    const target = focus === "archive-pair" || focus === "restore-pair" ? "workflow-move-pair"
      : focus === "archive-lot" || focus === "restore-lot" ? "workflow-edit-lot"
      : `workflow-${focus}`;
    document.getElementById(target)?.focus();
    if (focusReason) setReason(focusReason);
  }, [focus, focusId, focusReason, data.roll_pairs, data.substrate_lots, data.condition_periods, pet2edgeDraft]);

  const options = (): MutationOptions => ({ expectedRevision: data.revision, actorId });
  async function run(label: string, operation: (mutation: MutationOptions) => Promise<unknown>) {
    setMessage(null);
    setActionError(null);
    setHasConflict(false);
    onSaveStateChange("saving");
    try {
      const before = await dataService.load();
      await operation(options());
      await onRefresh();
      setMessage(`${label} completed.`);
      pushToast("success", `${label} completed.`);
      setUndoSnapshot(before);
      setUndoLabel(label);
      lastFailedActionRef.current = null;
      onSaveStateChange("saved");
    } catch (e) {
      const text = e instanceof Error ? e.message : `${label} failed.`;
      lastFailedActionRef.current = { label, operation };
      if (typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "revision_conflict") {
        onSaveStateChange("conflict");
        setHasConflict(true);
        pushToast("error", `Conflict while running "${label}". Reload and retry.`);
      } else onSaveStateChange("error");
      setActionError(text);
      pushToast("error", text);
    }
  }
  const number = (value: string) => Number(value);
  const selectedPair = data.roll_pairs.find((pair) => pair.id === pairId);
  const voidRows = data[voidCollection] as Array<{ id?: string; voided?: boolean }>;
  const editablePeriods = data.condition_periods.filter((period) => !period.voided);
  function downloadFailureReport() {
    const report = {
      ts: new Date().toISOString(),
      backend: dataService.backend,
      actorId,
      revision: data.revision,
      error: actionError,
      lastFailedAction: lastFailedActionRef.current?.label ?? null,
      focus,
      focusId,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `abf_workflow_failure_${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
  async function undoLastAction() {
    if (!undoSnapshot) return;
    setMessage(null);
    setActionError(null);
    setHasConflict(false);
    onSaveStateChange("saving");
    try {
      const latest = await dataService.load();
      await dataService.save({ ...undoSnapshot, revision: latest.revision });
      await onRefresh();
      setMessage(`Undid: ${undoLabel ?? "last action"}.`);
      pushToast("info", `Undid: ${undoLabel ?? "last action"}.`);
      setUndoSnapshot(null);
      setUndoLabel(null);
      onSaveStateChange("saved");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Undo failed.");
      onSaveStateChange("error");
      pushToast("error", e instanceof Error ? e.message : "Undo failed.");
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!undoSnapshot || dataService.backend !== "local") return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        void undoLastAction();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoSnapshot, dataService.backend, undoLabel]);

  return (
    <section className="card workflow-card" id="workflow-actions">
      <div className="section-heading">
        <div><h2>Workflow actions</h2><p className="small">Writes use the loaded revision and refresh the snapshot after each mutation.</p></div>
        <span className="badge">{dataService.backend === "local" ? "Local repository" : "Read-only adapter"}</span>
      </div>
      {message ? <p className="success" role="status">{message}</p> : null}
      {hasConflict ? <p className="error" role="alert">This snapshot is stale. Reload latest data and retry the action. <button type="button" className="text-button" onClick={() => { void onRefresh(); setHasConflict(false); setActionError(null); onSaveStateChange("idle"); }}>Reload latest snapshot</button></p> : null}
      {actionError ? <p className="error" role="alert">{actionError}</p> : null}
      {actionError && lastFailedActionRef.current ? <div className="button-row"><button type="button" onClick={() => void run(lastFailedActionRef.current!.label, lastFailedActionRef.current!.operation)}>Retry last action</button><button type="button" className="secondary" onClick={downloadFailureReport}>Download failure report</button></div> : null}
      {undoSnapshot && dataService.backend === "local" ? <div className="button-row"><button type="button" className="secondary" onClick={() => void undoLastAction()}>Undo last action{undoLabel ? ` (${undoLabel})` : ""}</button></div> : null}
      <div className="action-grid">
        <form id="workflow-create-pair" onSubmit={(e) => { e.preventDefault(); void run("Create roll pair", (o) => dataService.rollPairWorkflow.createPair({ grade_id: gradeId, film_width_mm: number(width), top_lot: topLot, bottom_lot: bottomLot, initial_length_m: number(length), condition }, o)); }}>
          <h3>Create roll pair</h3>
          <select aria-label="Grade" value={gradeId} onChange={(e) => setGradeId(e.target.value)}>{data.abf_grades.map((g) => <option key={g.id} value={g.id}>{g.id}</option>)}</select>
          <input required placeholder="Top supplier lot" value={topLot} onChange={(e) => setTopLot(e.target.value)} />
          <input required placeholder="Bottom supplier lot" value={bottomLot} onChange={(e) => setBottomLot(e.target.value)} />
          <input required type="number" min="1" placeholder="Width (mm)" value={width} onChange={(e) => setWidth(e.target.value)} />
          <input required type="number" min="1" placeholder="Initial length (m)" value={length} onChange={(e) => setLength(e.target.value)} />
          <select aria-label="Start condition" value={condition} onChange={(e) => setCondition(e.target.value as AbfCondition)}><option value="room">Room</option><option value="fridge">Fridge</option><option value="freezer">Freezer</option></select>
          <button type="submit">Create pair</button>
        </form>
        <form id="workflow-edit-pair" onSubmit={(e) => { e.preventDefault(); void run("Edit roll pair", (o) => dataService.legacyWorkflow.updatePair({ id: pairEditId, fields: { grade_id: pairEditGrade, film_width_mm: number(width) } }, { ...o, reason })); }}>
          <h3>Edit roll pair</h3><select aria-label="Pair to edit" value={pairEditId} onChange={(e) => setPairEditId(e.target.value)}>{data.roll_pairs.map((p) => <option key={p.id} value={p.id}>{p.id}</option>)}</select><select aria-label="Edited grade" value={pairEditGrade} onChange={(e) => setPairEditGrade(e.target.value)}>{data.abf_grades.map((g) => <option key={g.id} value={g.id}>{g.id}</option>)}</select><input required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} /><button type="submit">Save pair changes</button>
        </form>
        <form id="workflow-move-pair" onSubmit={(e) => { e.preventDefault(); void run("Move pair", (o) => dataService.rollPairWorkflow.movePair({ pair_id: pairId, condition }, o)); }}>
          <h3>Move / archive / restore pair</h3>
          <select aria-label="Pair" value={pairId} onChange={(e) => setPairId(e.target.value)}>{data.roll_pairs.map((p) => <option key={p.id} value={p.id}>{p.id}{p.archived ? " (archived)" : ""}</option>)}</select>
          <select aria-label="Target condition" value={condition} onChange={(e) => setCondition(e.target.value as AbfCondition)}><option value="room">Room</option><option value="fridge">Fridge</option><option value="freezer">Freezer</option></select>
          <input required placeholder="Reason for archive/restore" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="button-row"><button type="submit" disabled={!selectedPair || selectedPair.archived}>Move</button><button type="button" onClick={() => void run("Archive pair", (o) => dataService.legacyWorkflow.archivePair(pairId, reason, o))} disabled={!selectedPair || selectedPair.archived}>Archive</button><button type="button" onClick={() => void run("Restore pair", (o) => dataService.legacyWorkflow.restorePair(pairId, condition, reason, o))} disabled={!selectedPair || !selectedPair.archived}>Restore</button></div>
        </form>
        <form id="workflow-create-lot" onSubmit={(e) => { e.preventDefault(); void run("Create substrate lot", (o) => dataService.legacyWorkflow.createSubstrateLot({ name: lotName, panels_planned: number(panels), setups_planned: number(setups) }, o)); }}>
          <h3>Create substrate lot</h3><input required placeholder="Lot name" value={lotName} onChange={(e) => setLotName(e.target.value)} /><input required type="number" min="0" placeholder="Panels planned" value={panels} onChange={(e) => setPanels(e.target.value)} /><input required type="number" min="0" placeholder="Setups planned" value={setups} onChange={(e) => setSetups(e.target.value)} /><button type="submit">Create lot</button>
        </form>
        <form id="workflow-edit-lot" onSubmit={(e) => { e.preventDefault(); void run("Edit substrate lot", (o) => dataService.legacyWorkflow.updateLot({ id: lotEditId, fields: { name: lotEditName } }, { ...o, reason })); }}>
          <h3>Edit substrate lot</h3><select aria-label="Lot to edit" value={lotEditId} onChange={(e) => { setLotEditId(e.target.value); setLotEditName(String(data.substrate_lots.find((lot) => lot.id === e.target.value)?.name ?? "")); }}>{data.substrate_lots.map((lot) => <option key={lot.id} value={lot.id}>{String(lot.name ?? lot.id)}{lot.archived ? " (archived)" : ""}</option>)}</select><input required placeholder="Lot name" value={lotEditName} onChange={(e) => setLotEditName(e.target.value)} /><input required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} /><div className="button-row"><button type="submit">Save lot changes</button><button type="button" onClick={() => void run("Archive lot", (o) => dataService.legacyWorkflow.updateLot({ id: lotEditId, fields: { archived: true } }, { ...o, reason }))}>Archive lot</button><button type="button" onClick={() => void run("Restore lot", (o) => dataService.legacyWorkflow.updateLot({ id: lotEditId, fields: { archived: false } }, { ...o, reason }))}>Restore lot</button></div>
        </form>
        <form id="workflow-usage" onSubmit={(e) => { e.preventDefault(); void run("Add usage run", (o) => dataService.legacyWorkflow.createUsageRun({ pair_id: pairId, lot_id: substrateLotId, run_ts: new Date().toISOString(), panels: number(runPanels), setups: number(runSetups) }, o)); }}>
          <h3>Add usage run</h3><select aria-label="Usage pair" value={pairId} onChange={(e) => setPairId(e.target.value)}>{data.roll_pairs.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.id}</option>)}</select><select aria-label="Usage lot" value={substrateLotId} onChange={(e) => setSubstrateLotId(e.target.value)}>{data.substrate_lots.map((l) => <option key={l.id} value={l.id}>{String(l.name ?? l.id)}</option>)}</select><input required type="number" min="0" placeholder="Panels" value={runPanels} onChange={(e) => setRunPanels(e.target.value)} /><input required type="number" min="0" placeholder="Setups" value={runSetups} onChange={(e) => setSetups(e.target.value)} /><button type="submit">Add run</button>
        </form>
        <form id="workflow-measurement" onSubmit={(e) => { e.preventDefault(); void run("Add length measurement", (o) => dataService.legacyWorkflow.createLengthMeasurement({ roll_id: rollId, radial_thickness_mm: number(radial), core_id_mm: number(core), abf_um: number(abfUm), pet_um: number(petUm) }, o)); }}>
          <h3>Add length measurement</h3><select aria-label="Roll" value={rollId} onChange={(e) => setRollId(e.target.value)}>{data.rolls.map((r) => <option key={r.id} value={r.id}>{r.id}</option>)}</select><input required type="number" min="0.01" placeholder="Radial thickness (mm)" value={radial} onChange={(e) => setRadial(e.target.value)} /><input required type="number" min="0" placeholder="Core ID (mm)" value={core} onChange={(e) => setCore(e.target.value)} /><input required type="number" min="0" placeholder="ABF (µm)" value={abfUm} onChange={(e) => setAbfUm(e.target.value)} /><input required type="number" min="0" placeholder="PET (µm)" value={petUm} onChange={(e) => setPetUm(e.target.value)} /><button type="submit">Add measurement</button>
        </form>
        <form id="workflow-pet2edge" onSubmit={(e) => { e.preventDefault(); void run("Set PET2EDGE", (o) => dataService.legacyWorkflow.setPet2Edge({ lot_id: substrateLotId, stage: edgeStage, side: edgeSide, corner: edgeCorner, edge: edgeAxis, value_mm: edgeValue === "" ? null : number(edgeValue) }, o)); }}>
          <h3>Set PET2EDGE</h3>
          <select aria-label="PET2EDGE lot" value={substrateLotId} onChange={(e) => setSubstrateLotId(e.target.value)}>{data.substrate_lots.map((l) => <option key={l.id} value={l.id}>{String(l.name ?? l.id)}</option>)}</select>
          <select aria-label="PET2EDGE stage" value={edgeStage} onChange={(e) => setEdgeStage(e.target.value as "output" | "dummy")}><option value="output">Lot output</option><option value="dummy">Dummy panel</option></select>
          <select aria-label="PET2EDGE side" value={edgeSide} onChange={(e) => setEdgeSide(e.target.value as "front" | "back")}><option value="front">Front</option><option value="back">Back</option></select>
          <select aria-label="PET2EDGE corner" value={edgeCorner} onChange={(e) => setEdgeCorner(e.target.value as "TL" | "TR" | "BL" | "BR")}><option value="TL">TL</option><option value="TR">TR</option><option value="BL">BL</option><option value="BR">BR</option></select>
          <select aria-label="PET2EDGE edge axis" value={edgeAxis} onChange={(e) => setEdgeAxis(e.target.value as "tb" | "lr")}><option value="tb">T/B</option><option value="lr">L/R</option></select>
          <input type="number" min="0" step="0.01" placeholder="Value (mm; blank clears)" value={edgeValue} onChange={(e) => setEdgeValue(e.target.value)} />
          <div className="button-row">
            <button type="submit">Save PET2EDGE</button>
            {pet2edgeDraft?.values.length ? <button type="button" onClick={() => void run("Save PET2EDGE readings", async (o) => {
              let revision = o.expectedRevision;
              for (const row of pet2edgeDraft.values) {
                const result = await dataService.legacyWorkflow.setPet2Edge({
                  lot_id: pet2edgeDraft.lotId,
                  stage: pet2edgeDraft.stage,
                  side: pet2edgeDraft.side,
                  corner: row.corner,
                  edge: row.edge,
                  value_mm: row.valueMm,
                }, { ...o, expectedRevision: revision });
                revision = result.revision;
              }
            })}>Save page draft ({pet2edgeDraft.values.length})</button> : null}
          </div>
        </form>
        <form id="workflow-void" onSubmit={(e) => { e.preventDefault(); void run("Void record", (o) => dataService.legacyWorkflow.voidRecord({ collection: voidCollection, id: voidId, reason }, o)); }}>
          <h3>Void a record</h3><select aria-label="Void collection" value={voidCollection} onChange={(e) => { const collection = e.target.value as typeof voidCollection; setVoidCollection(collection); setVoidId((data[collection] as Array<{ id?: string }>)[0]?.id ?? ""); }}><option value="usage_runs">Usage runs</option><option value="length_measurements">Measurements</option><option value="pet2edge_values">PET2EDGE</option></select><select aria-label="Record to void" value={voidId} onChange={(e) => setVoidId(e.target.value)}>{voidRows.map((row) => row.id ? <option key={row.id} value={row.id}>{row.id}{row.voided ? " (voided)" : ""}</option> : null)}</select><input required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} /><button type="submit">Void record</button>
        </form>
        <form id="workflow-edit-period" onSubmit={(e) => { e.preventDefault(); void run("Correct condition period", (o) => dataService.legacyWorkflow.updatePeriod({ period_id: periodId, fields: { condition: periodCondition, start_ts: periodStartTs || undefined, end_ts: periodEndTs || undefined, thaw_penalty: number(periodThawPenalty) } }, { ...o, reason })); }}>
          <h3>Correct condition period</h3>
          <select aria-label="Period to correct" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>{editablePeriods.map((period) => <option key={period.id} value={period.id}>{period.id} · {String(period.condition ?? "—")}</option>)}</select>
          <select aria-label="Period condition" value={periodCondition} onChange={(e) => setPeriodCondition(e.target.value as AbfCondition)}><option value="room">Room</option><option value="fridge">Fridge</option><option value="freezer">Freezer</option></select>
          <input type="datetime-local" aria-label="Period start" value={periodStartTs} onChange={(e) => setPeriodStartTs(e.target.value)} />
          <input type="datetime-local" aria-label="Period end" value={periodEndTs} onChange={(e) => setPeriodEndTs(e.target.value)} />
          <input type="number" min="0" step="1" placeholder="Thaw penalty" value={periodThawPenalty} onChange={(e) => setPeriodThawPenalty(e.target.value)} />
          <input required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="submit" disabled={!periodId}>Save period correction</button>
        </form>
        <form id="workflow-void-period" onSubmit={(e) => { e.preventDefault(); void run("Void condition period", (o) => dataService.legacyWorkflow.voidPeriod(periodId, reason, o)); }}>
          <h3>Void condition period</h3>
          <select aria-label="Period to void" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>{editablePeriods.map((period) => <option key={period.id} value={period.id}>{period.id} · {String(period.condition ?? "—")}</option>)}</select>
          <input required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="submit" disabled={!periodId}>Void period</button>
        </form>
      </div>
    </section>
  );
}

function toLocalInput(value: string | number): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function renderView(view: ViewKey, data: AbfData, counts: ReturnType<typeof snapshotCounts>, onAction: (action: WorkflowAction, id?: string, pet2edgeDraft?: Pet2EdgeDraft, reason?: string) => void, selectedId: string | undefined, statusFilter: string | undefined, dataService: AbfDataService, onRefresh: () => Promise<void>, adminUnlocked: boolean, actorId: string) {
  switch (view) {
    case "dashboard": return <DashboardPage data={data} counts={counts} onAction={onAction} selectedId={selectedId} />;
    case "roll_pairs": return <RollPairsPage data={data} counts={counts} onAction={onAction} selectedId={selectedId} statusFilter={statusFilter} />;
    case "substrate_lots": return <SubstrateLotsPage data={data} counts={counts} onAction={onAction} selectedId={selectedId} />;
    case "pet2edge": return <Pet2EdgePage data={data} counts={counts} onAction={onAction} selectedId={selectedId} />;
    case "analytics": return <AnalyticsPage data={data} counts={counts} selectedId={selectedId} />;
    case "settings": return <SettingsPage data={data} counts={counts} dataService={dataService} onRefresh={onRefresh} adminUnlocked={adminUnlocked} actorId={actorId} />;
    case "help": return <HelpPage />;
  }
}
