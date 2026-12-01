import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { AbfData } from "../types/abf";
import type { AbfDataService } from "../services/abf-service";
import { filterAuditRows, parseLocalData, serializeLocalData } from "../domain/settings-admin";
import type { SnapshotCounts } from "../domain/abf-domain";
import { analyticsSnapshot, pairInsights } from "../domain/insights";
import { lotDetailRows, pairDetailRows, rollPositionLabel } from "../domain/detail-view";
import { shellHash } from "../shell";
import { ABF_PA_TestService } from "../generated/services/ABF_PA_TestService";
import type { ABF_PA_TestRead } from "../generated/models/ABF_PA_TestModel";

export type WorkflowAction = "create-pair" | "edit-pair" | "move-pair" | "archive-pair" | "restore-pair" | "create-lot" | "edit-lot" | "archive-lot" | "restore-lot" | "usage" | "measurement" | "pet2edge" | "void" | "void-pair" | "void-lot" | "edit-period" | "void-period";
export interface Pet2EdgeDraft {
  lotId: string;
  stage: "dummy" | "output";
  side: "front" | "back";
  values: Array<{ corner: "TL" | "TR" | "BL" | "BR"; edge: "tb" | "lr"; valueMm: number | null }>;
}

type PageProps = { data: AbfData; counts: SnapshotCounts; onAction?: (action: WorkflowAction, id?: string, pet2edgeDraft?: Pet2EdgeDraft, reason?: string) => void; selectedId?: string; statusFilter?: string };

function PageTitle({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-title"><div>{eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}<h2>{title}</h2><p className="muted">{description}</p></div>{action}</div>;
}

function StatusBadge({ value }: { value: string }) {
  const status = value.toLowerCase().replace(/\s+/g, "-");
  return <span className={`status-badge status-${status}`}>{value}</span>;
}

function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon">◌</span><strong>{title}</strong><p>{children}</p></div>;
}

export function DashboardPage({ data, counts }: PageProps) {
  const insights = pairInsights(data);
  const activeInsights = insights.filter(({ pair }) => !pair.archived);
  const activePairs = activeInsights.map(({ pair }) => pair);
  const archivedPairs = data.roll_pairs.length - activePairs.length;
  const attention = activeInsights.filter((item) => item.status !== "ok" || item.low_length).sort((a, b) => a.time_left_h - b.time_left_h);
  const floorLife = activeInsights.length ? activeInsights.reduce((sum, item) => sum + item.pct, 0) / activeInsights.length : 0;
  const kpis = [["Active pairs", activePairs.length, "ok"], ["Needs attention", attention.length, attention.length ? "warning" : "ok"], ["Avg floor life", `${floorLife.toFixed(0)}%`, floorLife < 25 ? "warning" : "ok"], ["Substrate lots", counts.lots, "info"]];
  return <main className="page-stack">
    <PageTitle eyebrow="Mission control" title="Dashboard" description="A live view of ABF stock, floor life and production readiness." action={<span className="save-led"><i /> Revision {data.revision}</span>} />
    <section className="kpi-grid">{kpis.map(([label, value, status]) => <div className="kpi-card" key={String(label)}><span className="kpi-label">{label}</span><strong>{value}</strong><StatusBadge value={String(status === "info" ? "Tracked" : status === "ok" ? "All clear" : "Review")} /></div>)}</section>
    <div className="dashboard-grid">
      <section className="panel"><div className="panel-heading"><div><h3>Needs attention</h3><p className="muted">Computed from floor-life, length and the configured domain thresholds.</p></div><span className="count-pill">{attention.length}</span></div>
        {attention.length ? <div className="urgent-list">{attention.slice(0, 8).map((item) => <div className="urgent-row" key={item.pair.id}><div><strong>{item.pair.id}</strong><span>{item.pair.top_lot ?? "Top"} / {item.pair.bottom_lot ?? "Bottom"} · {item.pct.toFixed(0)}% life · {item.length_m.toFixed(1)} m</span></div><StatusBadge value={item.expired ? "Expired" : item.status === "blocked" ? "Blocked" : item.low_length ? "Low length" : item.status} /></div>)}</div> : <EmptyState title="No urgent pairs">All active pairs are above the configured floor-life and length thresholds.</EmptyState>}
      </section>
      <section className="panel"><div className="panel-heading"><div><h3>Floor-life and storage</h3><p className="muted">Live condition periods and pair lifecycle from the typed snapshot.</p></div></div><div className="overview-list"><div><span>Open condition periods</span><strong>{data.condition_periods.filter((p) => !p.end_ts && !p.voided).length}</strong></div><div><span>Archived pairs</span><strong>{archivedPairs}</strong></div><div><span>Expired / blocked</span><strong>{activeInsights.filter((item) => item.expired || item.status === "blocked").length}</strong></div><div><span>Usage runs</span><strong>{counts.usageRuns}</strong></div></div></section>
    </div>
    <section className="panel"><div className="panel-heading"><div><h3>Recent activity</h3><p className="muted">Latest saved audit events from the repository.</p></div></div>{data.audit_log.length ? <div className="activity-list">{data.audit_log.slice(-6).reverse().map((entry) => <div className="activity-row" key={entry.id}><span className="activity-dot" /><div><strong>{entry.action}</strong><span>{entry.entity} {entry.entity_id ?? ""}</span></div><time>{String(entry.ts)}</time></div>)}</div> : <EmptyState title="No activity yet">Mutations will appear here after the first workflow action.</EmptyState>}</section>
    <SharePointConnectionTestPanel />
  </main>;
}

function SharePointConnectionTestPanel() {
  const [rows, setRows] = useState<ABF_PA_TestRead[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const loadRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await ABF_PA_TestService.getAll({ top: 20 });
      setRows(result.data ?? []);
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "SharePoint read failed.");
      setRows([]);
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRows();
  }, []);

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h3>SharePoint Connection Test</h3>
          <p className="muted">Temporary read-only verification against ABF_PA_Test list.</p>
        </div>
        <button type="button" className="secondary" onClick={() => void loadRows()} disabled={loading}>Refresh</button>
      </div>
      {loading ? <p className="small">Loading SharePoint test records…</p> : null}
      {!loading && error ? <p className="error" role="alert">Error: {error}</p> : null}
      {!loading && !error && loaded ? <p className="success" role="status">Success: loaded {rows.length} record(s).</p> : null}
      {!loading && !error && loaded ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>AppId</th>
                <th>Status</th>
                <th>Quantity</th>
                <th>EventDate</th>
                <th>IsActive</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.ID ?? `${row.Title}-${row.AppId}`)}>
                  <td>{row.Title}</td>
                  <td>{row.AppId}</td>
                  <td>{row.Status?.Value ?? "—"}</td>
                  <td>{row.Quantity ?? "—"}</td>
                  <td>{row.EventDate ?? "—"}</td>
                  <td>{row.IsActive ? "Yes" : "No"}</td>
                  <td>{row.Notes ?? "—"}</td>
                </tr>
              ))}
              {!rows.length ? (
                <tr>
                  <td colSpan={7}>No records returned.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

export function RollPairsPage({ data, onAction, selectedId, statusFilter }: PageProps) {
  const selectedPair = selectedId ? data.roll_pairs.find((pair) => pair.id === selectedId) : undefined;
  if (selectedPair) return <PairDetailPage data={data} pair={selectedPair} onAction={onAction} />;
  const [query, setQuery] = useState(""); const [filter, setFilter] = useState("all"); const [status, setStatus] = useState(statusFilter ?? "all");
  useEffect(() => { setStatus(statusFilter ?? "all"); }, [statusFilter]);
  const insightByPair = useMemo(() => new Map(pairInsights(data).map((item) => [item.pair.id, item])), [data]);
  const rows = useMemo(() => data.roll_pairs.filter((pair) => {
    const insight = insightByPair.get(pair.id);
    const pairStatus = insight?.expired ? "blocked" : insight?.low_length ? "low_length" : (insight?.status ?? "ok");
    const text = `${pair.id} ${pair.top_lot ?? ""} ${pair.bottom_lot ?? ""} ${pair.grade_id ?? ""}`.toLowerCase();
    const gradeOrArchiveMatch = filter === "all" || filter === "archived" ? Boolean(pair.archived) === (filter === "archived") : String(pair.grade_id ?? "") === filter;
    const statusMatch = status === "all" ? true : pairStatus === status;
    return text.includes(query.toLowerCase()) && gradeOrArchiveMatch && statusMatch;
  }), [data.roll_pairs, query, filter, status, insightByPair]);
  const grades = Array.from(new Set(data.roll_pairs.map((pair) => pair.grade_id).filter(Boolean))) as string[];
  return <main className="page-stack"><PageTitle eyebrow="Inventory" title="Roll Pairs" description="Register, locate and monitor paired ABF film rolls." action={<button type="button" className="primary" onClick={() => onAction?.("create-pair")}>＋ Register pair</button>} />
    <section className="panel filter-bar"><label>Search<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Pair ID, supplier lot, grade…" /></label><label>Pair set<select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All pairs</option><option value="archived">Archived</option>{grades.map((grade) => <option key={grade} value={grade}>{grade}</option>)}</select></label><label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All status</option><option value="ok">OK</option><option value="warning">Warning</option><option value="critical">Critical</option><option value="blocked">Blocked</option><option value="low_length">Low length</option></select></label><span className="filter-result">{rows.length} pairs</span></section>
    {rows.length ? <section className="roll-card-grid">{rows.map((pair) => { const rolls = data.rolls.filter((roll) => roll.pair_id === pair.id); const archived = Boolean(pair.archived); return <article className={`roll-card ${selectedId === pair.id ? "selected-record" : ""}`} id={`pair-${pair.id}`} key={pair.id}><div className="roll-card-head"><div><span className="record-kicker">{pair.grade_id ?? "Unassigned"}</span><h3>{pair.id}</h3></div><StatusBadge value={archived ? "Archived" : "Available"} /></div><div className="film-rolls">{rolls.map((roll) => <div className="film-roll" key={roll.id}><span className="roll-spool">◉</span><div><strong>{roll.position === "T" ? "Top" : roll.position === "B" ? "Bottom" : roll.position ?? "Roll"}</strong><span>{roll.supplier_lot_no ?? "No supplier lot"}</span></div><b>{roll.initial_length_m ?? "—"} m</b></div>)}</div><div className="roll-card-meta"><span>Width {pair.film_width_mm ?? "—"} mm</span><span>{pair.location_id ? `Slot ${pair.slot_no ?? "?"}` : "Unassigned"}</span></div><div className="button-row"><button type="button" className="text-button" onClick={() => onAction?.("edit-pair", pair.id)}>Edit</button><button type="button" className="text-button" onClick={() => onAction?.("move-pair", pair.id)}>Move</button>{archived ? <button type="button" className="text-button" onClick={() => onAction?.("restore-pair", pair.id)}>Restore</button> : <button type="button" className="text-button" onClick={() => { if (!window.confirm(`Archive roll pair ${pair.id}?`)) return; const reason = window.prompt("Reason for archiving this pair:"); if (reason) onAction?.("archive-pair", pair.id, undefined, reason); }}>Archive</button>}<button type="button" className="text-button" onClick={() => { if (!window.confirm(`Void record for roll pair ${pair.id}?`)) return; const reason = window.prompt("Reason for voiding this pair record:"); if (reason) onAction?.("void-pair", pair.id, undefined, reason); }}>Void record</button></div></article>; })}</section> : <section className="panel"><EmptyState title="No roll pairs found">Try a different search or register the first pair.</EmptyState></section>}
  </main>;
}

export function SubstrateLotsPage({ data, onAction, selectedId }: PageProps) {
  const selectedLot = selectedId ? data.substrate_lots.find((lot) => lot.id === selectedId) : undefined;
  if (selectedLot) return <LotDetailPage data={data} lot={selectedLot} onAction={onAction} />;
  const [query, setQuery] = useState(""); const [archived, setArchived] = useState("active");
  const rows = data.substrate_lots.filter((lot) => String(lot.name ?? lot.id).toLowerCase().includes(query.toLowerCase()) && (archived === "all" || Boolean(lot.archived) === (archived === "archived")));
  return <main className="page-stack"><PageTitle eyebrow="Production planning" title="Substrate Lots" description="Plan substrate demand, link ABF pairs and review material usage." action={<button type="button" className="primary" onClick={() => onAction?.("create-lot")}>＋ Create lot</button>} />
    <section className="panel filter-bar"><label>Search<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Lot name or ID…" /></label><label>Show<select value={archived} onChange={(e) => setArchived(e.target.value)}><option value="active">Active lots</option><option value="archived">Archived lots</option><option value="all">All lots</option></select></label><span className="filter-result">{rows.length} lots</span></section>
    {rows.length ? <section className="lot-grid">{rows.map((lot) => { const runs = data.usage_runs.filter((run) => run.lot_id === lot.id && !run.voided); return <article className={`lot-card ${selectedId === lot.id ? "selected-record" : ""}`} id={`lot-${lot.id}`} key={lot.id}><div className="lot-card-head"><div><span className="record-kicker">Substrate lot</span><h3>{String(lot.name ?? lot.id)}</h3><span className="muted">{lot.id}</span></div><StatusBadge value={lot.archived ? "Archived" : "Active"} /></div><div className="lot-facts"><div><span>Panels planned</span><strong>{String(lot.panels_planned ?? "—")}</strong></div><div><span>Setups planned</span><strong>{String(lot.setups_planned ?? "—")}</strong></div><div><span>Usage runs</span><strong>{runs.length}</strong></div><div><span>Project</span><strong>{String(lot.project_id ?? "—")}</strong></div></div><div className="lot-actions"><button type="button" className="secondary" onClick={() => onAction?.("edit-lot", lot.id)}>Edit lot</button><button type="button" className="text-button" onClick={() => onAction?.("usage", lot.id)}>Add usage</button><button type="button" className="text-button" onClick={() => onAction?.("measurement")}>Measure roll</button>{lot.archived ? <button type="button" className="text-button" onClick={() => { const reason = window.prompt("Reason for restoring this lot:"); if (reason) onAction?.("restore-lot", lot.id, undefined, reason); }}>Restore</button> : <button type="button" className="text-button" onClick={() => { if (!window.confirm(`Archive lot ${String(lot.name ?? lot.id)}?`)) return; const reason = window.prompt("Reason for archiving this lot:"); if (reason) onAction?.("archive-lot", lot.id, undefined, reason); }}>Archive</button>}<button type="button" className="text-button" onClick={() => { if (!window.confirm(`Void record for substrate lot ${String(lot.name ?? lot.id)}?`)) return; const reason = window.prompt("Reason for voiding this lot record:"); if (reason) onAction?.("void-lot", lot.id, undefined, reason); }}>Void record</button></div></article>; })}</section> : <section className="panel"><EmptyState title="No substrate lots found">Create a lot to begin planning production material.</EmptyState></section>}
  </main>;
}

function DetailBack({ kind }: { kind: "pairs" | "lots" }) {
  return <button type="button" className="secondary" onClick={() => { window.location.hash = `#/${kind}`; }}>← All {kind}</button>;
}

export function PairDetailPage({ data, pair, onAction }: { data: AbfData; pair: AbfData["roll_pairs"][number]; onAction?: PageProps["onAction"] }) {
  const model = pairDetailRows(data, pair);
  const insight = model.insight;
  return <main className="page-stack detail-page">
    <PageTitle eyebrow="Roll pair detail" title={pair.id} description={`${pair.grade_id ?? "Unassigned"} · ${pair.archived ? "Archived" : "Active"}`} action={<div className="button-row"><DetailBack kind="pairs" />{pair.archived ? <button type="button" onClick={() => onAction?.("restore-pair", pair.id)}>Restore</button> : <><button type="button" onClick={() => onAction?.("move-pair", pair.id)}>Move</button><button type="button" onClick={() => onAction?.("edit-pair", pair.id)}>Edit</button><button type="button" className="danger" onClick={() => { if (!window.confirm(`Archive roll pair ${pair.id}?`)) return; const reason = window.prompt("Reason for archiving this pair:"); if (reason) onAction?.("archive-pair", pair.id, undefined, reason); }}>Archive</button></>}</div>} />
    <section className="detail-hero"><div><span className="record-kicker">Top / bottom roll presentation</span><h3>{pair.top_lot ?? "Top"} <span className="muted">paired with</span> {pair.bottom_lot ?? "Bottom"}</h3><p className="muted">Width {pair.film_width_mm ?? "—"} mm · Location {String(pair.location_id ?? "Unassigned")}{pair.slot_no != null ? ` · Slot ${pair.slot_no}` : ""}</p></div><div className="detail-status"><StatusBadge value={insight?.status ?? "No profile"} /><strong>{insight ? `${insight.pct.toFixed(0)}%` : "—"}</strong><span>floor life remaining</span></div></section>
    <section className="roll-presentation">{model.rolls.map((roll) => { const length = model.lengths.find((item: { roll: AbfData["rolls"][number] }) => item.roll.id === roll.id); const rollInsight = insight?.rolls.find((item: { roll_id: string }) => item.roll_id === roll.id); return <article className="detail-roll" key={roll.id}><div className="detail-roll-title"><h3>{rollPositionLabel(roll)}</h3><StatusBadge value={rollInsight?.condition ?? "Unknown"} /></div><div className="film-roll large"><span className="roll-spool">◉</span><div><strong>{roll.supplier_lot_no ?? "No supplier lot"}</strong><span>{roll.initial_length_m ?? "—"} m nominal</span></div><b>{length?.remaining_m.toFixed(1) ?? "—"} m left</b></div><div className="life-bar"><i style={{ width: `${Math.max(0, Math.min(100, rollInsight?.pct ?? 0))}%` }} /></div><div className="roll-card-meta"><span>{rollInsight?.time_left_h != null ? `${rollInsight.time_left_h.toFixed(1)} h time left` : "Floor-life unavailable"}</span><span>{roll.id}</span></div></article>; })}</section>
    <section className="panel"><div className="panel-heading"><div><h3>Condition history</h3><p className="muted">Storage periods for both rolls, newest first.</p></div></div><div className="table-wrap"><table><thead><tr><th>Roll</th><th>Condition</th><th>Start</th><th>End</th><th>Thaw</th><th>Actions</th></tr></thead><tbody>{model.periods.map((period) => <tr key={period.id}><td>{rollPositionLabel(model.rolls.find((roll) => roll.id === period.roll_id) ?? { id: "", position: "S" })}</td><td><StatusBadge value={String(period.condition ?? "—")} /></td><td>{String(period.start_ts ?? "—")}</td><td>{period.end_ts == null ? "Open" : String(period.end_ts)}</td><td>{period.thaw_penalty ?? 0}</td><td><div className="button-row"><button type="button" className="text-button" onClick={() => { const reason = window.prompt("Reason for correcting this period:"); if (reason) onAction?.("edit-period", period.id, undefined, reason); }}>Correct</button><button type="button" className="text-button" onClick={() => { if (!window.confirm("Void this condition period?")) return; const reason = window.prompt("Reason for voiding this period:"); if (reason) onAction?.("void-period", period.id, undefined, reason); }}>Void</button></div></td></tr>)}</tbody></table></div></section>
    <section className="panel"><div className="panel-heading"><div><h3>Usage & length history</h3><p className="muted">Usage runs and latest measured length by roll.</p></div><button type="button" onClick={() => onAction?.("usage", pair.id)}>Link lot / add usage</button></div><div className="metric-grid">{model.lengths.map((item) => <div className="metric" key={item.roll.id}><span>{rollPositionLabel(item.roll)} remaining</span><strong>{item.remaining_m.toFixed(1)} m</strong><small>Base {item.base_m.toFixed(1)} m · used {item.used_since_base_m.toFixed(1)} m</small><button type="button" className="secondary" onClick={() => onAction?.("measurement", item.roll.id)}>Measure roll</button></div>)}</div><div className="table-wrap"><table><thead><tr><th>When</th><th>Substrate lot</th><th>Panels</th><th>Setups</th><th>Used</th><th>Rolls</th></tr></thead><tbody>{model.runs.map((run) => <tr key={run.id}><td>{String(run.run_ts)}</td><td>{run.lot_id ?? "—"}</td><td>{run.panels ?? 0}</td><td>{run.setups ?? 0}</td><td>{(run.length_used_m ?? 0).toFixed(1)} m</td><td>{run.rolls_affected ?? "both"}</td></tr>)}</tbody></table></div></section>
    <section className="panel"><h3>Slot / location</h3><p className="muted">Current location: {String(pair.location_id ?? "Unassigned")} · Slot {String(pair.slot_no ?? "Unassigned")}</p><button type="button" onClick={() => onAction?.("edit-pair", pair.id)}>Edit slot and pair fields</button></section>
  </main>;
}

export function LotDetailPage({ data, lot, onAction }: { data: AbfData; lot: AbfData["substrate_lots"][number]; onAction?: PageProps["onAction"] }) {
  const model = lotDetailRows(data, lot);
  const project = data.projects.find((item) => item.id === lot.project_id);
  const buildup = data.buildups.find((item) => item.id === lot.buildup_id);
  return <main className="page-stack detail-page"><PageTitle eyebrow="Substrate lot detail" title={String(lot.name ?? lot.id)} description={lot.description ? String(lot.description) : "Production planning and linked ABF runs."} action={<div className="button-row"><DetailBack kind="lots" /><button type="button" onClick={() => onAction?.("edit-lot", lot.id)}>Edit lot</button>{lot.archived ? <button type="button" onClick={() => { const reason = window.prompt("Reason for restoring this lot:"); if (reason) onAction?.("restore-lot", lot.id, undefined, reason); }}>Restore</button> : <button type="button" className="danger" onClick={() => { if (!window.confirm(`Archive lot ${String(lot.name ?? lot.id)}?`)) return; const reason = window.prompt("Reason for archiving this lot:"); if (reason) onAction?.("archive-lot", lot.id, undefined, reason); }}>Archive</button>}</div>} />
    <section className="kpi-grid"><div className="kpi-card"><span className="kpi-label">Planned panels</span><strong>{String(lot.panels_planned ?? 0)}</strong></div><div className="kpi-card"><span className="kpi-label">Planned setups</span><strong>{String(lot.setups_planned ?? 0)}</strong></div><div className="kpi-card"><span className="kpi-label">ABF used</span><strong>{model.usedM.toFixed(1)} m</strong></div><div className="kpi-card"><span className="kpi-label">Linked runs</span><strong>{model.runs.length}</strong></div></section>
    <section className="panel"><h3>Project, build-up & material</h3><div className="fact-grid"><div><span>Project</span><strong>{project ? String(project.name ?? project.id) : "Not set"}</strong></div><div><span>Build-up</span><strong>{buildup ? String(buildup.name ?? buildup.id) : "Not set"}</strong></div><div><span>Lot date</span><strong>{String(lot.lot_date ?? lot.created_ts ?? "—")}</strong></div><div><span>Panel size</span><strong>{String(lot.panel_size ?? "—")}</strong></div><div><span>Panel material</span><strong>{String(lot.panel_material ?? "—")}</strong></div><div><span>Customer / DOE</span><strong>{String(lot.customer_doe_id ?? "—")}</strong></div><div><span>Edge offset tolerance</span><strong>{String(lot.pet_tolerance_mm ?? "—")} mm</strong></div><div><span>Lot ID</span><strong>{lot.id}</strong></div></div></section>
    <section className="panel"><div className="panel-heading"><h3>Planned panels & setups</h3><button type="button" onClick={() => onAction?.("usage", lot.id)}>Add usage run</button></div><p className="muted">Planning baseline is retained while linked runs record actual consumption.</p></section>
    <section className="panel"><div className="panel-heading"><h3>Linked runs / pairs</h3><span className="count-pill">{model.runs.length}</span></div><div className="table-wrap"><table><thead><tr><th>Date</th><th>Pair</th><th>Panels</th><th>Setups</th><th>Used</th><th>Rolls</th></tr></thead><tbody>{model.runs.map((run) => <tr key={run.id}><td>{String(run.run_ts)}</td><td>{run.pair_id ?? "—"}</td><td>{run.panels ?? 0}</td><td>{run.setups ?? 0}</td><td>{(run.length_used_m ?? 0).toFixed(1)} m</td><td>{run.rolls_affected ?? "both"}</td></tr>)}</tbody></table></div></section>
    <section className="panel"><div className="panel-heading"><h3>Edge Offset readings</h3><button type="button" onClick={() => onAction?.("pet2edge", lot.id)}>Open Edge Offset</button></div><p className="muted">{model.petValues.length} active readings recorded for this lot.</p></section>
  </main>;
}

export function Pet2EdgePage({ data, onAction, selectedId }: PageProps) {
  const [lotId, setLotId] = useState(selectedId ?? data.substrate_lots[0]?.id ?? ""); const [stage, setStage] = useState<"dummy" | "output">("output"); const [side, setSide] = useState<"front" | "back">("front"); const [tab, setTab] = useState<"measure" | "trend">("measure");
  useEffect(() => { if (selectedId) setLotId(selectedId); }, [selectedId]);
  const values = data.pet2edge_values.filter((value) => value.lot_id === lotId && value.stage === stage && value.side === side && !value.voided);
  const corners = ["TL", "TR", "BL", "BR"] as const;
  const valuesKey = values.map((item) => `${item.corner}-${item.edge}-${item.value_mm ?? ""}`).sort().join("|");
  const readValue = (corner: typeof corners[number], edge: "tb" | "lr") => {
    const found = values.find((item) => item.corner === corner && item.edge === edge);
    return found?.value_mm == null ? "" : String(found.value_mm);
  };
  const [inputs, setInputs] = useState<Record<string, string>>(() => {
    const next: Record<string, string> = {};
    for (const corner of corners) {
      next[`${corner}-tb`] = readValue(corner, "tb");
      next[`${corner}-lr`] = readValue(corner, "lr");
    }
    return next;
  });
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const corner of corners) {
      next[`${corner}-tb`] = readValue(corner, "tb");
      next[`${corner}-lr`] = readValue(corner, "lr");
    }
    setInputs(next);
  }, [lotId, side, stage, valuesKey]);
  const setInput = (corner: typeof corners[number], edge: "tb" | "lr", value: string) =>
    setInputs((previous) => ({ ...previous, [`${corner}-${edge}`]: value }));
  const draft: Pet2EdgeDraft = {
    lotId,
    stage,
    side,
    values: corners.flatMap((corner) =>
      (["tb", "lr"] as const).map((edge) => ({
        corner,
        edge,
        valueMm: inputs[`${corner}-${edge}`] === "" ? null : Number(inputs[`${corner}-${edge}`]),
      })),
    ),
  };
  return <main className="page-stack"><PageTitle eyebrow="Quality control" title="Edge Offset" description="Measure PET2EDGE offsets and monitor tolerance trends." action={<button type="button" className="primary" onClick={() => onAction?.("pet2edge", lotId, draft)}>＋ Save correction</button>} /><section className="panel"><div className="segmented-tabs"><button className={tab === "measure" ? "selected" : ""} onClick={() => setTab("measure")} type="button">Measure</button><button className={tab === "trend" ? "selected" : ""} onClick={() => setTab("trend")} type="button">Trend</button></div>{tab === "measure" ? <><div className="p2e-controls"><label>Lot<select value={lotId} onChange={(e) => setLotId(e.target.value)}>{data.substrate_lots.map((lot) => <option key={lot.id} value={lot.id}>{String(lot.name ?? lot.id)}</option>)}</select></label><label>Stage<select value={stage} onChange={(e) => setStage(e.target.value as "dummy" | "output")}><option value="output">Lot output</option><option value="dummy">Dummy panel</option></select></label><label>Side<select value={side} onChange={(e) => setSide(e.target.value as "front" | "back")}><option value="front">Front side</option><option value="back">Back side</option></select></label></div><div className="offset-layout"><div className="fixture-card"><div className="fixture-panel"><span>TOP</span><div className="fixture-corners">{corners.map((corner) => { const value = values.find((item) => item.corner === corner && item.edge === "tb"); return <div key={corner} className="fixture-point"><b>{corner}</b><span>{value?.value_mm ?? "—"} mm</span></div>; })}</div><span>BOTTOM</span></div><p className="muted">Enter T/B and L/R readings for each corner. Save writes all entered values for the selected lot, stage and side.</p></div><div className="offset-form"><h3>Readings</h3>{corners.map((corner) => <div key={corner} className="p2e-row"><label>{corner} · T/B<input type="number" step="0.01" placeholder="mm" value={inputs[`${corner}-tb`] ?? ""} onChange={(event) => setInput(corner, "tb", event.target.value)} /></label><label>{corner} · L/R<input type="number" step="0.01" placeholder="mm" value={inputs[`${corner}-lr`] ?? ""} onChange={(event) => setInput(corner, "lr", event.target.value)} /></label></div>)}  <button type="button" className="primary" onClick={() => onAction?.("pet2edge", lotId, draft)}>Save measurements</button></div></div></> : <div className="trend-content"><div className="metric-grid"><div className="metric"><strong>{values.length}</strong><span>Current readings</span></div><div className="metric"><strong>{values.length ? "Pass" : "—"}</strong><span>Tolerance status</span></div><div className="metric"><strong>{data.pet2edge_values.filter((v) => v.lot_id === lotId).length}</strong><span>Lot readings</span></div></div><EmptyState title="Trend view">Historical offset charts will populate as measurements are saved.</EmptyState></div>}</section></main>;
}

export function AnalyticsPage({ data, counts, selectedId }: PageProps) {
  const initialTab = selectedId === "material" || selectedId === "logistics" || selectedId === "floor-life" ? selectedId : "floor-life";
  const [tab, setTab] = useState(initialTab); const [range, setRange] = useState("90 d");
  const tabs = [["floor-life", "Floor life", "floorLife"], ["material", "Material", "material"], ["logistics", "Logistics", "logistics"]] as const;
  useEffect(() => { if (selectedId === "material" || selectedId === "logistics" || selectedId === "floor-life") setTab(selectedId); }, [selectedId]);
  const days = range === "30 d" ? 30 : range === "1 y" ? 365 : range === "All" ? undefined : 90;
  const snapshot = analyticsSnapshot(data, days === undefined ? undefined : Date.now() - days * 86400000);
  const points = snapshot[tabs.find(([id]) => id === tab)?.[2] ?? "floorLife"];
  const max = Math.max(1, ...points.map((point) => point.value));
  const tabLabel = tabs.find(([id]) => id === tab)?.[1] ?? "Floor life";
  return <main className="page-stack"><PageTitle eyebrow="Insights" title="Analytics" description="Computed floor-life status, material usage and logistics from the typed domain functions." /><section className="panel analytics-toolbar"><div className="segmented-tabs">{tabs.map(([id, label]) => <button key={id} type="button" className={tab === id ? "selected" : ""} onClick={() => { setTab(id); window.location.hash = shellHash("analytics", id); }}>{label}</button>)}</div><div className="range-tabs">{["30 d", "90 d", "1 y", "All"].map((item) => <button key={item} className={range === item ? "selected" : ""} type="button" onClick={() => setRange(item)}>{item}</button>)}</div></section><section className="ready-strip" role="status"><strong>Data readiness</strong><span>{snapshot.readiness.periods_normal + snapshot.readiness.periods_legacy} condition moves</span><span>{snapshot.readiness.runs_normal + snapshot.readiness.runs_legacy} usage runs</span><span>{snapshot.readiness.measurements} measured lengths</span><span>{snapshot.readiness.lots_with_project}/{snapshot.readiness.lots} lots linked to projects</span></section><section className="kpi-grid analytics-kpis"><div className="kpi-card"><span className="kpi-label">Active pairs</span><strong>{snapshot.totals.activePairs}</strong><span className="muted">{snapshot.totals.averageFloorLife.toFixed(0)}% average floor life</span></div><div className="kpi-card"><span className="kpi-label">Material used</span><strong>{snapshot.totals.usageM.toFixed(1)} m</strong><span className="muted">{snapshot.totals.panels} panels · {snapshot.totals.setups} setups</span></div><div className="kpi-card"><span className="kpi-label">Measurements</span><strong>{data.length_measurements.filter((item) => !item.voided).length}</strong><span className="muted">{counts.usageRuns} total runs</span></div></section><section className="panel chart-placeholder"><div className="panel-heading"><div><h3>{tabLabel} overview</h3><p className="muted">Values are calculated for {range.toLowerCase()} and update with the loaded snapshot.</p></div></div>{points.length ? <div className="chart-bars computed-bars">{points.map((point) => <span key={point.label} style={{ height: `${Math.max(8, point.value / max * 100)}%` }} title={`${point.label}: ${point.value.toFixed(1)}`}><b>{point.value.toFixed(point.value % 1 ? 1 : 0)}</b></span>)}</div> : <EmptyState title="Not enough data">Add non-voided records in the selected range to populate this view.</EmptyState>}<div className="chart-axis">{points.map((point) => <span key={point.label}>{point.label}</span>)}</div></section></main>;
}

type SettingsProps = PageProps & { dataService: AbfDataService; onRefresh: () => Promise<void>; adminUnlocked: boolean; actorId: string };
type ReferenceCollection = "abf_grades" | "projects" | "buildups" | "lifetime_profiles" | "locations";

export function SettingsPage({ data, dataService, onRefresh, adminUnlocked, actorId }: SettingsProps) {
  const [tab, setTab] = useState("lists");
  const [query, setQuery] = useState("");
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const tabs = [["lists", "Reference data"], ["profiles", "Lifetime profiles"], ["locations", "Locations"], ["thresholds", "Thresholds"], ["users", "Users"], ["audit", "Audit log"], ["import", "Import / export"]];
  const run = async (label: string, operation: () => Promise<unknown>) => {
    setMessage(null); setActionError(null);
    if (!adminUnlocked) { setActionError("Unlock the admin area before changing settings."); return; }
    try { await operation(); await onRefresh(); setMessage(`${label} completed.`); setDraft({}); }
    catch (e) { setActionError(e instanceof Error ? e.message : `${label} failed.`); }
  };
  const set = (key: string, value: string) => setDraft((old) => ({ ...old, [key]: value }));
  const create = (collection: ReferenceCollection) => {
    const id = (draft.id || draft.code || draft.name || "").trim();
    if (!id) { setActionError("An id or name is required."); return; }
    const record: Record<string, unknown> = { id, name: draft.name || id, code: draft.code || id };
    if (collection === "locations") Object.assign(record, { condition: draft.condition || "room", rows: Number(draft.rows || 4), cols: Number(draft.cols || 4), active: true });
    if (collection === "lifetime_profiles") Object.assign(record, { room_max_h: Number(draft.room_max_h || 0), fridge_max_h: Number(draft.fridge_max_h || 0), freezer_max_h: Number(draft.freezer_max_h || 0) });
    void run(`Create ${collection}`, () => dataService.mutations.create(collection, record, { expectedRevision: data.revision, actorId }));
  };
  const rowsFor = (collection: ReferenceCollection): Array<Record<string, unknown>> => data[collection] as unknown as Array<Record<string, unknown>>;
  const referenceForm = (collection: ReferenceCollection, title: string) => <section className="panel"><div className="panel-heading"><div><h3>{title}</h3><p className="muted">Changes are audited through the repository mutation boundary.</p></div></div><form className="form-grid" onSubmit={(e) => { e.preventDefault(); create(collection); }}><input placeholder="Code or id" value={draft.id ?? ""} onChange={(e) => set("id", e.target.value)} /><input placeholder="Name" value={draft.name ?? ""} onChange={(e) => set("name", e.target.value)} />{collection === "locations" ? <><select value={draft.condition ?? "room"} onChange={(e) => set("condition", e.target.value)}><option value="room">Room</option><option value="fridge">Fridge</option><option value="freezer">Freezer</option></select><input type="number" min="1" placeholder="Rows" value={draft.rows ?? "4"} onChange={(e) => set("rows", e.target.value)} /><input type="number" min="1" placeholder="Columns" value={draft.cols ?? "4"} onChange={(e) => set("cols", e.target.value)} /></> : null}{collection === "lifetime_profiles" ? <><input type="number" placeholder="Room max hours" value={draft.room_max_h ?? ""} onChange={(e) => set("room_max_h", e.target.value)} /><input type="number" placeholder="Fridge max hours" value={draft.fridge_max_h ?? ""} onChange={(e) => set("fridge_max_h", e.target.value)} /><input type="number" placeholder="Freezer max hours" value={draft.freezer_max_h ?? ""} onChange={(e) => set("freezer_max_h", e.target.value)} /></> : null}<button className="primary" type="submit" disabled={!adminUnlocked}>Add</button></form><div className="table-wrap"><table><thead><tr><th>Id</th><th>Name</th><th>Details</th></tr></thead><tbody>{rowsFor(collection).map((row) => <tr key={String(row.id)}><td>{String(row.id)}</td><td>{String(row.name ?? row.code ?? "")}</td><td>{collection === "locations" ? `${row.condition ?? "room"} · ${row.rows ?? 0} × ${row.cols ?? 0}` : collection === "lifetime_profiles" ? `${row.room_max_h ?? 0}h / ${row.fridge_max_h ?? 0}h / ${row.freezer_max_h ?? 0}h` : String(row.active === false ? "Hidden" : "Active")}</td></tr>)}</tbody></table></div></section>;
  const filteredAudit = filterAuditRows(data.audit_log, { query, entity, action }).slice(0, 300);
  const download = () => { const url = URL.createObjectURL(new Blob([serializeLocalData(data)], { type: "application/json" })); const link = document.createElement("a"); link.href = url; link.download = `abf_data_${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(url); };
  if (!adminUnlocked) return <main className="page-stack"><PageTitle eyebrow="Administration" title="Settings" description="Configure reference data, storage, audit history and local backups." /><section className="panel admin-card"><h3>Admin area is locked</h3><p className="muted">Unlock this browser session below to view and change administrative settings.</p></section></main>;
  return <main className="page-stack"><PageTitle eyebrow="Administration" title="Settings" description="Configure reference data, storage, audit history and local backups." />{message ? <p className="success" role="status">{message}</p> : null}{actionError ? <p className="error" role="alert">{actionError}</p> : null}<section className="panel settings-shell"><div className="settings-tabs">{tabs.map(([id, label]) => <button key={id} type="button" className={tab === id ? "selected" : ""} onClick={() => setTab(id)}>{label}</button>)}</div><div className="settings-content">{tab === "lists" ? <>{referenceForm("abf_grades", "ABF grades")}{referenceForm("projects", "Projects")}{referenceForm("buildups", "Build-ups")}</> : tab === "profiles" ? referenceForm("lifetime_profiles", "Lifetime profiles") : tab === "locations" ? referenceForm("locations", "Storage locations") : tab === "thresholds" ? <section className="panel"><h3>Operational thresholds</h3><p className="muted">Threshold settings are stored as JSON settings and remain backend-neutral.</p><form className="form-grid" onSubmit={(e) => { e.preventDefault(); const row = data.settings.find((setting) => setting.key === "thresholds"); const value_json = JSON.stringify({ warning_pct: Number(draft.warning_pct || 25), critical_pct: Number(draft.critical_pct || 10), low_length_m: Number(draft.low_length_m || 5) }); void run("Save thresholds", () => row ? dataService.mutations.update("settings", row.key, { value_json, version: row.version + 1 }, { expectedRevision: data.revision, actorId, reason: "Edited in Settings" }) : dataService.mutations.create("settings", { key: "thresholds", value_json, version: 1 }, { expectedRevision: data.revision, actorId, reason: "Created in Settings" })); }}><input type="number" placeholder="Warning floor life %" value={draft.warning_pct ?? ""} onChange={(e) => set("warning_pct", e.target.value)} /><input type="number" placeholder="Critical floor life %" value={draft.critical_pct ?? ""} onChange={(e) => set("critical_pct", e.target.value)} /><input type="number" placeholder="Low length warning (m)" value={draft.low_length_m ?? ""} onChange={(e) => set("low_length_m", e.target.value)} /><button className="primary" type="submit">Save thresholds</button></form></section> : tab === "users" ? <section className="panel"><h3>Users and access</h3><ul className="settings-list">{data.users.map((user) => <li key={user.id}><strong>{user.name}</strong><span>{user.is_admin ? "Admin" : "Operator"} · {user.active ? "Active" : "Inactive"}</span></li>)}</ul></section> : tab === "audit" ? <section className="panel"><h3>Audit log</h3><div className="filter-bar"><input placeholder="Filter entity, id, field, actor, old/new or reason" value={query} onChange={(e) => setQuery(e.target.value)} /><select value={entity} onChange={(e) => setEntity(e.target.value)}><option value="">All entities</option>{Array.from(new Set(data.audit_log.map((row) => row.entity))).map((item) => <option key={item} value={item}>{item}</option>)}</select><select value={action} onChange={(e) => setAction(e.target.value)}><option value="">All actions</option>{Array.from(new Set(data.audit_log.map((row) => row.action))).map((item) => <option key={item} value={item}>{item}</option>)}</select></div><div className="table-wrap"><table><thead><tr><th>When</th><th>User</th><th>Entity / id</th><th>Action</th><th>Field</th><th>Old → new</th><th>Reason</th></tr></thead><tbody>{filteredAudit.map((row) => <tr key={row.id}><td>{String(row.ts)}</td><td>{row.user_id ?? "System"}</td><td>{row.entity}<br />{row.entity_id ?? ""}</td><td>{row.action}</td><td>{row.field ?? "—"}</td><td>{JSON.stringify(row.old_value)} → {JSON.stringify(row.new_value)}</td><td>{row.reason ?? ""}</td></tr>)}</tbody></table></div></section> : <section className="panel"><h3>Local JSON import / export</h3><p className="muted">Import replaces the current local snapshot only after validation and confirmation. Shared backends remain behind their repository adapter.</p><button className="secondary" type="button" onClick={download}>Export JSON backup</button><label>Import JSON backup<input type="file" accept="application/json,.json" onChange={(e) => { const file = e.target.files?.[0]; if (!file) return; void file.text().then((text) => { const imported = parseLocalData(text); if (!window.confirm("Replace the current snapshot with this JSON backup?")) return; void run("Import JSON backup", () => dataService.save({ ...imported, revision: data.revision })); }).catch((e) => setActionError(e instanceof Error ? e.message : "Import failed.")); }} /></label></section>}</div></section></main>;
}

export function HelpPage() {
  const [query, setQuery] = useState("");
  const guides = [
    { title: "Getting started", text: "Connect a data source, choose an actor and use the sidebar to navigate the tracker." },
    { title: "Register a roll pair", text: "Use Roll Pairs to register top and bottom supplier lots, width and nominal length." },
    { title: "Link a lot and an ABF pair", text: "Open a substrate lot, review planned panels and link the pair used for production." },
    { title: "Measure Edge Offset", text: "Choose a lot, stage and side, enter corner T/B and L/R readings, then save the draft to workflow actions." },
    { title: "Analytics and exports", text: "Use the date range and tabs to review floor life, material and logistics trends." },
    { title: "Admin settings", text: "Unlock Settings with the session PIN to review lists, thresholds, locations and audit history." },
  ];
  const shortcuts = [
    ["/", "Focus global search"],
    ["?", "Open Help"],
    ["g / p / l / e / a / s / h", "Navigate to Dashboard, Pairs, Lots, Edge Offset, Analytics, Settings, Help"],
    ["m", "On selected pair, focus Move pair workflow action"],
    ["[", "Collapse or expand navigation rail"],
    ["Esc", "Close search results"],
  ];
  const matches = guides.filter((guide) => `${guide.title} ${guide.text}`.toLowerCase().includes(query.toLowerCase()));
  return <main className="page-stack"><PageTitle eyebrow="Documentation" title="Help & shortcuts" description="Guides for the ABF Tracker workflow." action={<div className="button-row"><input className="help-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search help…" aria-label="Search help" /><button type="button" className="secondary" onClick={() => window.print()}>Print</button></div>} /><section className="help-layout"><aside className="panel help-toc"><strong>On this page</strong>{matches.map((guide) => <a href={`#${guide.title.replace(/\W+/g, "-").toLowerCase()}`} key={guide.title}>{guide.title}</a>)}</aside><div className="help-body">{matches.length ? matches.map((guide, index) => <article className="panel help-guide" id={guide.title.replace(/\W+/g, "-").toLowerCase()} key={guide.title}><span className="help-number">{String(index + 1).padStart(2, "0")}</span><div><h3>{guide.title}</h3><p>{guide.text}</p><p className="help-tip"><strong>Tip:</strong> Use <kbd>/</kbd> to focus search and <kbd>?</kbd> to open this guide.</p></div></article>) : <section className="panel"><EmptyState title="Nothing found">Try another word.</EmptyState></section>}<section className="panel"><h3>Keyboard shortcuts</h3><div className="table-wrap"><table><thead><tr><th>Shortcut</th><th>Action</th></tr></thead><tbody>{shortcuts.map(([key, description]) => <tr key={key}><td><kbd>{key}</kbd></td><td>{description}</td></tr>)}</tbody></table></div></section></div></section></main>;
}
