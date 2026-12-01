/**
 * Substrate Lots list and lot detail, ported from legacy js/views/lots.js (renderList, renderDetail).
 */
import { useMemo, useState } from "react";
import type { AbfData, AbfSubstrateLot } from "../types/abf";
import { legacyExtraFields } from "../store/abf-store";
import { useStore } from "../store/StoreContext";
import { shellHash } from "../shell";
import { formatDate, formatMetres, formatNumber, formatTs, pairLotLabel, rollsLabel } from "../ui/format";
import { CreateLotDialog, EditLotDialog, RunDialog } from "./LotDialogs";
import { ReasonDialog } from "./PairDialogs";

type Row = { id: string; code?: string; name?: string };
const shortLabel = (rows: Row[], id?: string | null) => (id ? rows.find((r) => r.id === id)?.code ?? "-" : "-");
const labelOf = (rows: Row[], id?: string | null) => {
  if (!id) return "not set";
  const r = rows.find((x) => x.id === id);
  return r ? (r.name ? `${r.code} - ${r.name}` : String(r.code)) : "unknown";
};
const activeRuns = (data: AbfData, f: { lot_id?: string; pair_id?: string }) =>
  data.usage_runs.filter((r) => !r.voided && (!f.lot_id || r.lot_id === f.lot_id) && (!f.pair_id || r.pair_id === f.pair_id))
    .sort((a, b) => String(b.run_ts).localeCompare(String(a.run_ts)));

export function LotsList({ data, query }: { data: AbfData; query?: string }) {
  const { store } = useStore();
  const [project, setProject] = useState("");
  const [buildup, setBuildup] = useState("");
  const [archived, setArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const q = (query ?? "").toLowerCase();
  const projects = data.projects as Row[], buildups = data.buildups as Row[];

  const lots = useMemo(() => {
    const XF = legacyExtraFields();
    const fields = store.listLotFields(true);
    return data.substrate_lots.filter((lot) => {
      if (!archived && lot.archived) return false;
      if (project === "__none__" ? lot.project_id : project && lot.project_id !== project) return false;
      if (buildup === "__none__" ? lot.buildup_id : buildup && lot.buildup_id !== buildup) return false;
      if (!q) return true;
      const hay = [lot.name, lot.description, shortLabel(projects, lot.project_id), shortLabel(buildups, lot.buildup_id),
        ...fields.map((f: { id: string }) => XF.answerText(f, ((lot.extra as Record<string, unknown>) || {})[f.id]))].join(" ").toLowerCase();
      return hay.includes(q);
    }).sort((a, b) => shortLabel(projects, a.project_id).localeCompare(shortLabel(projects, b.project_id))
      || shortLabel(buildups, a.buildup_id).localeCompare(shortLabel(buildups, b.buildup_id))
      || String(b.created_ts || "").localeCompare(String(a.created_ts || "")));
  }, [data, archived, project, buildup, q, store, projects, buildups]);

  return <main className="page-stack lots">
    <div className="page-title"><div><h2>Substrate Lots</h2><p className="muted">Panels processed with ABF. Each lot records its usage runs and Edge Offset values.</p></div>
      <div className="head-actions"><button type="button" className="btn-primary" onClick={() => setCreating(true)}>＋ New lot</button></div></div>
    <div className="filter-bar">
      <select aria-label="Filter by project" value={project} onChange={(e) => setProject(e.target.value)}><option value="">All projects</option>
        {projects.map((p) => <option key={p.id} value={p.id}>{p.name ? `${p.code} - ${p.name}` : p.code}</option>)}<option value="__none__">No project set</option></select>
      <select aria-label="Filter by build-up" value={buildup} onChange={(e) => setBuildup(e.target.value)}><option value="">All build-ups</option>
        {buildups.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}<option value="__none__">No build-up set</option></select>
      <label className="check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived</label>
      <span className="spacer" /><span className="filter-count">{lots.length} shown</span>
    </div>
    <div className="card table-card">
      {lots.length ? <table className="grid"><thead><tr><th>Project</th><th>Build-up</th><th>Lot</th><th>Description</th><th>Panels / setups</th><th>Pairs</th><th>ABF used</th><th>Created</th></tr></thead>
        <tbody>{lots.map((lot) => {
          const runs = activeRuns(data, { lot_id: lot.id });
          const used = runs.reduce((s, r) => s + (Number(r.length_used_m) || 0), 0);
          const pairs = new Set(runs.map((r) => r.pair_id)).size;
          const href = shellHash("substrate_lots", lot.id);
          return <tr key={lot.id} className={`pair-row ${lot.archived ? "archived" : ""}`} onClick={() => { window.location.hash = href; }}>
            <td><strong>{shortLabel(projects, lot.project_id)}</strong></td><td>{shortLabel(buildups, lot.buildup_id)}</td>
            <td><a className="pair-link mono" href={href} onClick={(e) => e.stopPropagation()}>{String(lot.name)}</a>
              {lot.legacy_name ? <span className="chip chip-neutral">legacy</span> : null}{lot.archived ? <span className="chip chip-neutral">archived</span> : null}</td>
            <td>{String(lot.description || "-")}</td><td className="num">{formatNumber(Number(lot.panels_planned))} / {formatNumber(Number(lot.setups_planned))}</td>
            <td className="num">{pairs || "-"}</td><td className="num">{used ? formatMetres(used) : "-"}</td><td>{formatDate(String(lot.created_ts))}</td>
          </tr>;
        })}</tbody></table>
        : <div className="dempty"><strong>{data.substrate_lots.length ? "No lot matches these filters" : "No substrate lots yet"}</strong>
          <p>{data.substrate_lots.length ? "Clear the filters to see all lots." : "Create a lot to record which panels were laminated with which roll pair."}</p>
          {data.substrate_lots.length ? null : <button type="button" className="btn-primary" onClick={() => setCreating(true)}>New lot</button>}</div>}
    </div>
    {creating ? <CreateLotDialog data={data} onClose={() => setCreating(false)} /> : null}
  </main>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="fact"><div className="fact-label">{label}</div><div className="fact-value num">{value}</div></div>;
}

const short = (v: unknown) => {
  if (v === null || v === undefined) return "-";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 36 ? `${s.slice(0, 35)}…` : s;
};

function petSummary(lot: AbfSubstrateLot, data: AbfData) {
  const c = { dummy: 0, output: 0 };
  for (const v of data.pet2edge_values) if (!v.voided && v.lot_id === lot.id && (v.stage === "dummy" || v.stage === "output")) c[v.stage]++;
  if (!c.dummy && !c.output) return "No centering values yet. A full stage is 16 values: front and back, four corners, two edges.";
  return `Dummy Panel: ${c.dummy} of 16 values   ·   Lot Output: ${c.output} of 16 values.`;
}

type Open = { kind: "edit" } | { kind: "archive" } | { kind: "run" } | { kind: "voidRun"; runId: string } | null;

export function LotDetail({ data, lotId }: { data: AbfData; lotId: string }) {
  const { run, store, toast } = useStore();
  const [open, setOpen] = useState<Open>(null);
  const lot = data.substrate_lots.find((l) => l.id === lotId);
  if (!lot) return <main className="page-stack"><div className="dempty"><strong>Lot not found</strong><p>No substrate lot with that ID.</p><a className="btn" href={shellHash("substrate_lots")}>Back to list</a></div></main>;
  const close = () => setOpen(null);
  const runs = activeRuns(data, { lot_id: lot.id });
  const used = runs.reduce((s, r) => s + (Number(r.length_used_m) || 0), 0);
  const XF = legacyExtraFields();
  const extra = (lot.extra as Record<string, unknown>) || {};
  const extraFacts = (XF.shownFields(store.listLotFields(true), extra) as Array<{ id: string; label: string }>)
    .filter((f) => !XF.isEmptyAnswer(extra[f.id])).map((f) => <Fact key={f.id} label={f.label} value={XF.answerText(f, extra[f.id])} />);
  const ids = new Set<string>([lot.id, ...data.usage_runs.filter((r) => r.lot_id === lot.id).map((r) => r.id), ...data.pet2edge_values.filter((v) => v.lot_id === lot.id).map((v) => v.id)]);
  const entries = data.audit_log.filter((e) => ids.has(String(e.entity_id))).slice().reverse();
  const projects = data.projects as Row[], buildups = data.buildups as Row[];

  return <main className="page-stack lot-detail">
    <div className="page-title"><div><h2 className="lot-title mono">{String(lot.name)}{lot.archived ? "  (archived)" : ""}</h2><p className="muted">{String(lot.description || "Substrate lot")}</p></div>
      <div className="head-actions"><a className="btn" href={shellHash("substrate_lots")}>All lots</a>
        <button type="button" className="btn" onClick={() => setOpen({ kind: "edit" })}>✎ Edit lot</button>
        <button type="button" className={lot.archived ? "btn" : "btn-danger"} onClick={() => setOpen({ kind: "archive" })}>{lot.archived ? "Restore" : "Archive"}</button>
        {!lot.archived ? <button type="button" className="btn-primary" onClick={() => setOpen({ kind: "run" })}>＋ Link ABF pair</button> : null}</div></div>

    <section className="dpanel"><div className="dpanel-body fact-grid">
      <Fact label="Planned panels" value={formatNumber(Number(lot.panels_planned))} /><Fact label="Planned setups" value={formatNumber(Number(lot.setups_planned))} />
      <Fact label="ABF used" value={formatMetres(used)} /><Fact label="Runs" value={String(runs.length)} />
      <Fact label="Panel size" value={String(lot.panel_size || "-")} /><Fact label="Panel material" value={String(lot.panel_material || "-")} />
      <Fact label="Customer / DOE" value={String(lot.customer_doe_id || "-")} /><Fact label="Edge Offset tolerance" value={`${formatNumber(Number(lot.pet_tolerance_mm), 1)} mm`} />
      <Fact label="Project" value={labelOf(projects, lot.project_id)} /><Fact label="Build-up" value={labelOf(buildups, lot.buildup_id)} />
      <Fact label="Created" value={formatTs(lot.created_ts as string)} />{extraFacts}
    </div></section>

    <section className="dpanel"><header className="dpanel-head"><h3>Usage runs</h3></header><div className="dpanel-body">
      {!runs.length ? <div className="dempty"><strong>No usage runs yet</strong><p>Link the ABF pair that laminated this lot. The link records the metres used; both rolls are consumed equally.</p>
        {!lot.archived ? <button type="button" className="btn-primary" onClick={() => setOpen({ kind: "run" })}>Link ABF pair</button> : null}</div> :
        <div className="table-card"><table className="grid"><thead><tr><th>When</th><th>Pair</th><th>Rolls</th><th>Panels</th><th>Setups</th><th>Used</th><th>Note</th><th /></tr></thead>
          <tbody>{runs.map((r) => {
            const pair = data.roll_pairs.find((p) => p.id === r.pair_id);
            return <tr key={r.id}><td>{formatTs(r.run_ts)}</td><td><a href={shellHash("roll_pairs", String(r.pair_id))} title={String(r.pair_id)}>{pair ? pairLotLabel(data, pair) : String(r.pair_id)}</a></td>
              <td>{rollsLabel(r.rolls_affected as string)}</td><td className="num">{formatNumber(Number(r.panels))}</td><td className="num">{formatNumber(Number(r.setups))}</td>
              <td className="num">{formatMetres(Number(r.length_used_m))}</td><td>{String(r.note || (r.kind === "legacy" ? "imported" : "-"))}</td>
              <td><button type="button" className="btn-icon" title="Void this run" aria-label="Void this run" onClick={() => setOpen({ kind: "voidRun", runId: r.id })}>🗑</button></td></tr>;
          })}</tbody></table></div>}
    </div></section>

    <section className="dpanel"><header className="dpanel-head"><h3>Edge Offset</h3><a className="btn btn-sm" href={shellHash("pet2edge", lot.id)}>Open centering check</a></header>
      <div className="dpanel-body"><p className="hint">{petSummary(lot, data)}</p></div></section>

    <section className="dpanel"><header className="dpanel-head"><h3>History of changes</h3><span className="hint">{entries.length} entries</span></header><div className="dpanel-body">
      {!entries.length ? <div className="dempty"><strong>No changes yet</strong><p>Every edit, usage run and Edge Offset value shows up here with its reason.</p></div> :
        <div className="table-card"><table className="grid"><thead><tr><th>When</th><th>User</th><th>What</th><th>Old → new</th><th>Reason</th></tr></thead>
          <tbody>{entries.slice(0, 100).map((e) => <tr key={e.id}><td>{formatTs(e.ts)}</td><td>{store.userDisplayName(e.user_id)}</td>
            <td>{e.entity} {e.action}{e.field ? ` (${e.field})` : ""}</td><td className="hint">{short(e.old_value)} → {short(e.new_value)}</td><td>{String(e.reason || "")}</td></tr>)}</tbody></table></div>}
    </div></section>

    {open?.kind === "edit" ? <EditLotDialog data={data} lot={lot} onClose={close} /> : null}
    {open?.kind === "run" ? <RunDialog data={data} lot={lot} onClose={close} /> : null}
    {open?.kind === "archive" ? <ReasonDialog title={`${lot.archived ? "Restore" : "Archive"} ${lot.name}`} confirmLabel={lot.archived ? "Restore" : "Archive"} danger={!lot.archived} onClose={close}
      message={lot.archived ? "The lot goes back into the active list." : "The lot is hidden from the default list. Its usage runs and Edge Offset values stay exactly as they are."}
      onConfirm={async (reason) => { const archiving = !lot.archived; await run((s) => s.updateLot({ lot_id: lot.id, version: lot.version, fields: { archived: archiving }, reason }));
        toast("success", archiving ? "Lot archived." : "Lot restored."); }} /> : null}
    {open?.kind === "voidRun" ? (() => {
      const r = data.usage_runs.find((x) => x.id === open.runId)!;
      return <ReasonDialog title="Void usage run" confirmLabel="Void run" danger onClose={close}
        message={`The ${formatMetres(Number(r.length_used_m))} will be given back to the rolls. The run is hidden, never deleted.`}
        onConfirm={async (reason) => { await run((s) => s.voidRecord("usage_runs", r.id, reason)); toast("success", "Run voided."); }} />;
    })() : null}
  </main>;
}
