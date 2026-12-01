/**
 * Roll Pairs list and Register dialog, ported from legacy js/views/pairs.js (renderList, showRegisterDialog).
 * Writes go through the legacy store rules (useStore).
 */
import { useMemo, useState } from "react";
import type { AbfData, AbfRollPair } from "../types/abf";
import { pairInsights, settingsObject, type PairInsight } from "../domain/insights";
import { STATUS_ORDER } from "../domain/abf-domain";
import { shellHash } from "../shell";
import { useStore } from "../store/StoreContext";
import { CondPicker, Dialog, Field, toLocalIso, type Condition } from "../ui/Dialog";
import { CreateLotDialog } from "./LotDialogs";
import { CONDITION_LABEL, displayStatus, formatDurationH, gradeLabel, pairLotLabel, STATUS_LABEL, type DisplayStatus } from "../ui/format";

const PAGE = 100;

export function StatusChip({ status }: { status: DisplayStatus }) {
  return <span className={`chip chip-${status}`}>{status === "blocked" ? "🔒 " : ""}{STATUS_LABEL[status]}</span>;
}

export function CondBadge({ condition }: { condition?: string | null }) {
  if (!condition) return <span>-</span>;
  return <span className={`cond-badge cond-${condition}`}>{CONDITION_LABEL[condition] ?? condition}</span>;
}

/** The lots a pair has been used on, short enough for a table cell. */
function LinkedLots({ data, pair }: { data: AbfData; pair: AbfRollPair }) {
  const names: string[] = [];
  for (const run of data.usage_runs) {
    if (run.voided || run.pair_id !== pair.id) continue;
    const lot = data.substrate_lots.find((l) => l.id === run.lot_id);
    const name = String(lot ? lot.name : run.lot_id);
    if (!names.includes(name)) names.push(name);
  }
  if (!names.length) return <span className="hint">-</span>;
  return <div className="linked-lots" title={names.join(", ")}>
    {names.slice(0, 2).map((n) => <span key={n} className="linked-lot">{n}</span>)}
    {names.length > 2 ? <span className="hint">+{names.length - 2}</span> : null}
  </div>;
}

export function RollPairsList({ data, statusFilter, query }: { data: AbfData; statusFilter?: string; query?: string }) {
  const initialStatus = statusFilter === "expired" ? "blocked" : statusFilter ?? "";
  const [status, setStatus] = useState(initialStatus);
  const [grade, setGrade] = useState("");
  const [cond, setCond] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [registering, setRegistering] = useState(false);
  const q = (query ?? "").toLowerCase();

  const summaries = useMemo(() => new Map(pairInsights(data).map((s) => [s.pair.id, s])), [data]);
  const rows = useMemo(() => {
    const out: PairInsight[] = [];
    for (const pair of data.roll_pairs) {
      if (!showArchived && pair.archived) continue;
      if (grade && pair.grade_id !== grade) continue;
      const s = summaries.get(pair.id);
      if (!s || !s.has_profile) continue;
      if (status === "low_length" ? !s.low_length : status && s.status !== status) continue;
      if (cond && !s.conditions.includes(cond)) continue;
      if (q) {
        const lots = data.rolls.filter((r) => r.pair_id === pair.id).map((r) => r.supplier_lot_no).join(" ");
        if (!`${pair.id} ${lots} ${gradeLabel(data, pair)}`.toLowerCase().includes(q)) continue;
      }
      out.push(s);
    }
    // worst status first, then least time left
    return out.sort((a, b) => STATUS_ORDER.indexOf(b.status) - STATUS_ORDER.indexOf(a.status) || a.time_left_h - b.time_left_h);
  }, [data, summaries, showArchived, grade, status, cond, q]);

  const grades = data.abf_grades.filter((g) => g.active !== false);
  return <main className="page-stack pairs">
    <div className="page-title"><div><h2>Roll Pairs</h2><p className="muted">{data.roll_pairs.length} pair{data.roll_pairs.length === 1 ? "" : "s"} registered</p></div>
      <div className="head-actions"><button type="button" className="btn-primary" onClick={() => setRegistering(true)}>＋ Register pair</button></div></div>

    <div className="filter-bar">
      <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">All statuses</option><option value="ok">OK</option><option value="warning">Warning</option>
        <option value="critical">Critical</option><option value="blocked">Blocked / Expired</option><option value="low_length">Low length</option>
      </select>
      <select aria-label="Filter by grade" value={grade} onChange={(e) => setGrade(e.target.value)}>
        <option value="">All grades</option>{grades.map((g) => <option key={g.id} value={g.id}>{String(g.name)}</option>)}
      </select>
      <select aria-label="Filter by condition" value={cond} onChange={(e) => setCond(e.target.value)}>
        <option value="">All conditions</option><option value="freezer">Freezer</option><option value="fridge">Fridge</option><option value="room">Room</option>
      </select>
      <label className="check"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>
      <span className="spacer" />
      <span className="filter-count">{rows.length} shown</span>
    </div>

    <div className="card table-card">
      {rows.length ? <table className="grid">
        <thead><tr><th>Supplier lot</th><th>Status</th><th>Grade</th><th>Condition</th><th>Time left</th><th>Substrate lots</th></tr></thead>
        <tbody>{rows.slice(0, shown).map((s) => {
          const st = displayStatus(s);
          const href = shellHash("roll_pairs", s.pair.id);
          const lot = pairLotLabel(data, s.pair);
          return <tr key={s.pair.id} className={`pair-row ${s.pair.archived ? "archived" : ""}`} onClick={() => { window.location.hash = href; }}>
            <td><div className="pair-lot-main"><span className={`led led-${st}`} aria-hidden="true" />
              <a className="pair-link" href={href} aria-label={`${lot}, ${STATUS_LABEL[st]}`} onClick={(e) => e.stopPropagation()}>{lot}</a>
              {s.split ? <span className="split-badge">SPLIT</span> : null}{s.pair.archived ? <span className="archived-badge">ARCHIVED</span> : null}</div>
              <span className="pair-id">{s.pair.id}</span></td>
            <td><StatusChip status={st} /></td>
            <td className="pair-grade">{gradeLabel(data, s.pair)}</td>
            <td><CondBadge condition={s.conditions[0]} /></td>
            <td className="pair-time num">{formatDurationH(s.time_left_h)}</td>
            <td><LinkedLots data={data} pair={s.pair} /></td>
          </tr>;
        })}</tbody>
      </table> : <div className="dempty"><strong>No pairs found</strong>
        <p>{data.roll_pairs.length ? "No pairs match these filters." : "Register your first roll pair to get started."}</p>
        {data.roll_pairs.length ? null : <button type="button" className="btn-primary" onClick={() => setRegistering(true)}>Register pair</button>}</div>}
      {shown < rows.length ? <div className="list-more"><button type="button" className="btn" onClick={() => setShown(shown + PAGE)}>
        Show {Math.min(PAGE, rows.length - shown)} more ({rows.length - shown} not shown)</button></div> : null}
    </div>
    {registering ? <RegisterPairDialog data={data} onClose={() => setRegistering(false)} /> : null}
  </main>;
}

/** Register a roll pair (spec §5). Optionally links a substrate lot by recording a usage run. */
export function RegisterPairDialog({ data, onClose }: { data: AbfData; onClose: () => void }) {
  const { run, store, toast } = useStore();
  const settings = settingsObject(data);
  const widths = (settings.film_widths_mm as number[] | undefined) ?? [488, 484];
  const grades = data.abf_grades.filter((g) => g.active !== false);
  const lots = data.substrate_lots.filter((l) => !l.archived).sort((a, b) => String(b.created_ts || "").localeCompare(String(a.created_ts || "")));
  const [f, setF] = useState({
    grade: "", width: String(widths[0] ?? ""), abf: String(settings.calc_abf_um ?? ""), pet: String(settings.calc_pet_um ?? ""),
    top: "", bottom: "", bottomEdited: false, length: "25", custom: "", start: toLocalIso(new Date()), note: "", lot: "",
    cond: "freezer" as Condition,
  });
  const [newLot, setNewLot] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((old) => ({ ...old, ...patch }));

  function pickGrade(id: string) {
    const g = data.abf_grades.find((x) => x.id === id);
    set({ grade: id,
      ...(g && Number.isFinite(g.abf_thickness_um) ? { abf: String(g.abf_thickness_um) } : {}),
      ...(g && Number.isFinite(g.pet_thickness_um) ? { pet: String(g.pet_thickness_um) } : {}) });
  }

  async function submit() {
    if (!f.grade) return "Pick an ABF grade";
    if (!f.top.trim()) return "Enter the Top supplier lot";
    if (!f.bottom.trim()) return "Enter the Bottom supplier lot";
    const len = f.length === "custom" ? parseFloat(f.custom) : parseFloat(f.length);
    if (!Number.isFinite(len) || len <= 0) return "Enter a valid length";
    if (!(parseFloat(f.abf) > 0)) return "Enter the ABF thickness in um";
    if (!(parseFloat(f.pet) > 0)) return "Enter the PET thickness in um";
    const pair = await run(async (s) => {
      const created = await s.createPair({
        grade_id: f.grade, film_width_mm: parseInt(f.width, 10), abf_thickness_um: parseFloat(f.abf), pet_thickness_um: parseFloat(f.pet),
        top_lot: f.top.trim(), bottom_lot: f.bottom.trim(), initial_length_m: len, condition: f.cond,
        start_ts: new Date(f.start).toISOString(), note: f.note.trim(),
      });
      if (f.lot) {
        const lot = s.byId("substrate_lots", f.lot);
        await s.addUsageRun({ pair_id: created.id, lot_id: f.lot, rolls_affected: "both",
          panels: (lot && lot.panels_planned) || 0, setups: (lot && lot.setups_planned) || 0, note: "Linked when the pair was registered" });
      }
      return created;
    });
    toast("success", `Pair ${store.pairLotLabel(pair)} registered.`);
    window.location.hash = shellHash("roll_pairs", pair.id);
  }

  return <>{newLot ? <CreateLotDialog data={data} onClose={() => setNewLot(false)} onCreated={(lot) => { set({ lot: lot.id }); setNewLot(false); }} /> : null}
  <Dialog title="Register a roll pair" submitLabel="Register" onClose={onClose} onSubmit={submit} wide>
    <div className="form-row">
      <Field label="ABF Grade" hint="Family only, e.g. GL102"><select value={f.grade} onChange={(e) => pickGrade(e.target.value)}>
        <option value="">-- pick grade --</option>{grades.map((g) => <option key={g.id} value={g.id}>{String(g.name)}</option>)}</select></Field>
      <Field label="Film width"><select value={f.width} onChange={(e) => set({ width: e.target.value })}>{widths.map((w) => <option key={w} value={w}>{w} mm</option>)}</select></Field>
    </div>
    <div className="form-row">
      <Field label="ABF thickness (um)"><input type="number" min="0.1" step="0.1" value={f.abf} onChange={(e) => set({ abf: e.target.value })} /></Field>
      <Field label="PET thickness (um)"><input type="number" min="0.1" step="0.01" value={f.pet} onChange={(e) => set({ pet: e.target.value })} /></Field>
    </div>
    <div className="form-row">
      <Field label="Top supplier lot"><input value={f.top} placeholder="e.g. 6123-316-A38"
        onChange={(e) => set({ top: e.target.value, ...(f.bottomEdited ? {} : { bottom: store._pure.guessBottomLot(e.target.value) }) })} /></Field>
      <Field label="Bottom supplier lot"><input value={f.bottom} placeholder="auto-filled from Top, A/B flipped" onChange={(e) => set({ bottom: e.target.value, bottomEdited: true })} /></Field>
    </div>
    <div className="form-row">
      <Field label="Nominal length"><select value={f.length} onChange={(e) => set({ length: e.target.value })}>
        <option value="25">25 m</option><option value="50">50 m</option><option value="custom">Custom…</option></select>
        {f.length === "custom" ? <input type="number" min="0.1" step="0.1" placeholder="metres" aria-label="Custom length in metres" value={f.custom} onChange={(e) => set({ custom: e.target.value })} /> : null}</Field>
      <Field label="Start time"><input type="datetime-local" value={f.start} onChange={(e) => set({ start: e.target.value })} /></Field>
    </div>
    <div className="field"><span className="field-label">Start condition</span><CondPicker value={f.cond} onChange={(c) => set({ cond: c })} /></div>
    <Field label="Linked substrate lot (optional)" hint="Picking a lot records a usage run for it as soon as the pair is registered.">
      <div className="input-row"><select value={f.lot} onChange={(e) => set({ lot: e.target.value })}><option value="">None for now</option>
        {lots.map((l) => <option key={l.id} value={l.id}>{String(l.name)}</option>)}</select>
        <button type="button" className="btn" title="Create a new substrate lot" onClick={() => setNewLot(true)}>＋</button></div></Field>
    <Field label="Note"><textarea rows={2} placeholder="Optional" value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
  </Dialog></>;
}
