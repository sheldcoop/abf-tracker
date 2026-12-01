/**
 * Substrate-lot dialogs, ported from legacy js/views/lots.js: create (live name builder),
 * edit, add project / build-up, usage run (link lot and pair), length calculator, and
 * the admin-defined extra-field inputs. Writes go through the legacy store rules.
 */
import { useState } from "react";
import type { AbfData, AbfRoll, AbfRollPair, AbfSubstrateLot } from "../types/abf";
import { settingsObject } from "../domain/insights";
import { calcRollLengthM, lengthUsedForRunM } from "../domain/abf-domain";
import { legacyExtraFields } from "../store/abf-store";
import { useStore } from "../store/StoreContext";
import { shellHash } from "../shell";
import { Dialog, Field, toLocalIso } from "../ui/Dialog";
import { formatMetres, formatNumber, gradeLabel, pairLotLabel } from "../ui/format";
import { Icon } from "../ui/kit";

type Row = { id: string; code?: string; name?: string; active?: boolean };
const listLabel = (r: Row) => (r.name ? `${r.code} - ${r.name}` : String(r.code));

/* ------------------------------------------------------------------ extra fields */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LotField = Record<string, any> & { id: string; label: string; type: string };

/** Inputs for the admin-defined lot fields. `values` holds raw answers keyed by field id. */
function ExtraInputs({ fields, values, onChange }: { fields: LotField[]; values: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void }) {
  const XF = legacyExtraFields();
  const shown: LotField[] = XF.shownFields(fields, values);
  if (!shown.length) return null;
  const set = (id: string, v: unknown) => onChange({ ...values, [id]: v });
  return <div className="extra-fields"><h3>Extra fields</h3>{shown.map((f) => {
    const label = f.label + (f.required ? " *" : "");
    const v = values[f.id];
    switch (f.type) {
      case "longtext": return <Field key={f.id} label={label} hint={f.help}><textarea rows={2} value={String(v ?? "")} onChange={(e) => set(f.id, e.target.value)} /></Field>;
      case "number": return <Field key={f.id} label={label + (f.unit ? ` (${f.unit})` : "")} hint={f.help}><input type="number" min={f.min ?? undefined} max={f.max ?? undefined}
        value={v === null || v === undefined ? "" : String(v)} onChange={(e) => set(f.id, e.target.value === "" ? null : Number(e.target.value))} /></Field>;
      case "choice": return <Field key={f.id} label={label} hint={f.help}><select value={String(v ?? "")} onChange={(e) => set(f.id, e.target.value)}>
        <option value="">- none -</option>{XF.liveChoices(f, v).map((c: Row & { label: string }) => <option key={c.id} value={c.id}>{c.label}{c.active === false ? " (hidden)" : ""}</option>)}</select></Field>;
      case "multichoice": {
        const list = Array.isArray(v) ? (v as string[]) : [];
        return <div key={f.id} className="field"><span className="field-label">{label}</span><div className="check-list">
          {XF.liveChoices(f, v).map((c: Row & { label: string }) => <label key={c.id} className="check"><input type="checkbox" checked={list.includes(c.id)}
            onChange={(e) => set(f.id, e.target.checked ? [...list, c.id] : list.filter((x) => x !== c.id))} />{c.label}{c.active === false ? " (hidden)" : ""}</label>)}
        </div>{f.help ? <span className="hint">{f.help}</span> : null}</div>;
      }
      case "yesno": return <Field key={f.id} label={label} hint={f.help}><select value={v === true ? "yes" : v === false ? "no" : ""} onChange={(e) => set(f.id, e.target.value)}>
        <option value="">- none -</option><option value="yes">Yes</option><option value="no">No</option></select></Field>;
      case "date": return <Field key={f.id} label={label} hint={f.help}><input type="date" value={String(v ?? "")} onChange={(e) => set(f.id, e.target.value || null)} /></Field>;
      default: return <Field key={f.id} label={label} hint={f.help}><input value={String(v ?? "")} onChange={(e) => set(f.id, e.target.value)} /></Field>;
    }
  })}</div>;
}

/** Raw dialog answers → stored answers; throws the first validation message (legacy XF.normalizeExtra). */
function normalizeExtra(fields: LotField[], raw: Record<string, unknown>) {
  return legacyExtraFields().normalizeExtra(fields, raw);
}

/* ------------------------------------------------------------------ project / build-up */

function ListSelect({ collection, data, value, onChange, empty, disabled, onAdd }: {
  collection: "projects" | "buildups"; data: AbfData; value: string; onChange: (v: string) => void; empty: string; disabled?: boolean; onAdd: () => void;
}) {
  const rows = (data[collection] as Row[]).filter((r) => r.active !== false);
  return <div className="input-row"><select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
    <option value="">{empty}</option>{rows.map((r) => <option key={r.id} value={r.id}>{listLabel(r)}</option>)}</select>
    <button type="button" className="btn" disabled={disabled} title={`Add ${collection === "projects" ? "project" : "build-up"}`} onClick={onAdd}><Icon name="plus" size={15} /></button></div>;
}

function AddListEntryDialog({ collection, onAdded, onClose }: { collection: "projects" | "buildups"; onAdded: (id: string) => void; onClose: () => void }) {
  const { run, toast } = useStore();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const label = collection === "projects" ? "project" : "build-up";
  return <Dialog title={`Add ${label}`} submitLabel="Add" onClose={onClose} onSubmit={async () => {
    if (!code.trim()) return "Enter a code";
    const row = await run((s) => s.createListEntry(collection, { code: code.trim(), name: name.trim() }));
    toast("success", `${row.code} added.`);
    onAdded(row.id);
  }}>
    <Field label="Code" hint="Becomes part of every lot name. Letters, numbers and dashes."><input autoFocus placeholder="e.g. PRJ" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
    {collection === "projects" ? <Field label="Name"><input placeholder="Optional long name" value={name} onChange={(e) => setName(e.target.value)} /></Field> : null}
  </Dialog>;
}

/* ------------------------------------------------------------------ create / edit lot */

export function CreateLotDialog({ data, onClose, onCreated }: { data: AbfData; onClose: () => void; onCreated?: (lot: AbfSubstrateLot) => void }) {
  const { run, store, toast } = useStore();
  const settings = settingsObject(data);
  const fields: LotField[] = store.listLotFields();
  const [f, setF] = useState({ project: "", buildup: "", date: store._pure.viennaDate(), legacy: false, legacyName: "", panels: "0", setups: "0",
    size: "", material: "", doe: "", description: "", tol: String(settings.pet_default_tol_mm ?? "") });
  const [extra, setExtra] = useState<Record<string, unknown>>({});
  const [adding, setAdding] = useState<"projects" | "buildups" | null>(null);
  const set = (patch: Partial<typeof f>) => setF((o) => ({ ...o, ...patch }));
  const seq = f.date ? store.nextLotSeq(f.date) : null;
  const p = store.byId("projects", f.project), b = store.byId("buildups", f.buildup);
  const preview = f.legacy ? f.legacyName.trim() || "-" : p && b && f.date ? store._pure.buildLotName(p.code, b.code, f.date, seq) : "-";

  async function submit() {
    if (f.legacy) { if (!f.legacyName.trim()) return "Enter the legacy lot name"; }
    else if (!f.project || !f.buildup) return 'Pick a project and a build-up, or tick "legacy lot" to type a name';
    if (!f.date) return "Pick the lot date";
    if (parseFloat(f.panels) < 0 || parseFloat(f.setups) < 0) return "Panels and setups cannot be negative";
    const ex = normalizeExtra(fields, extra);
    const lot = await run((s) => s.createLot({
      name: preview, project_id: f.legacy ? null : f.project, buildup_id: f.legacy ? null : f.buildup, lot_date: f.date, seq_no: f.legacy ? null : seq,
      panels_planned: parseFloat(f.panels) || 0, setups_planned: parseFloat(f.setups) || 0, panel_size: f.size.trim(), panel_material: f.material.trim(),
      customer_doe_id: f.doe.trim(), description: f.description.trim(), pet_tolerance_mm: parseFloat(f.tol), legacy_name: f.legacy, extra: ex,
    }));
    toast("success", `Lot ${lot.name} created.`);
    if (onCreated) onCreated(lot); else window.location.hash = shellHash("substrate_lots", lot.id);
  }

  return <>
    <Dialog title="New substrate lot" submitLabel="Create lot" onClose={onClose} onSubmit={submit} wide>
      <div className="form-row">
        <div className="field"><span className="field-label">Project</span><ListSelect collection="projects" data={data} value={f.project} disabled={f.legacy} empty="-- pick project --" onChange={(v) => set({ project: v })} onAdd={() => setAdding("projects")} /></div>
        <div className="field"><span className="field-label">Build-up</span><ListSelect collection="buildups" data={data} value={f.buildup} disabled={f.legacy} empty="-- pick build-up --" onChange={(v) => set({ buildup: v })} onAdd={() => setAdding("buildups")} /></div>
      </div>
      <div className="form-row">
        <Field label="Lot date"><input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <div className="field"><span className="field-label">Lot name</span><div className="name-preview num">{preview}</div></div>
      </div>
      <div className="field"><label className="check"><input type="checkbox" checked={f.legacy} onChange={(e) => set({ legacy: e.target.checked })} /> Legacy or imported lot - type the name by hand</label>
        <input placeholder="e.g. 607000019448 BU3" disabled={!f.legacy} value={f.legacyName} onChange={(e) => set({ legacyName: e.target.value })} aria-label="Legacy lot name" /></div>
      <LotCommonFields f={f} set={set} tolLabel="Allowed Edge Offset deviation (mm)" />
      <ExtraInputs fields={fields} values={extra} onChange={setExtra} />
    </Dialog>
    {adding ? <AddListEntryDialog collection={adding} onClose={() => setAdding(null)} onAdded={(id) => { set(adding === "projects" ? { project: id } : { buildup: id }); setAdding(null); }} /> : null}
  </>;
}

type Common = { panels: string; setups: string; size: string; material: string; doe: string; description: string; tol: string };
function LotCommonFields({ f, set, tolLabel }: { f: Common; set: (p: Partial<Common>) => void; tolLabel: string }) {
  return <>
    <div className="form-row">
      <Field label="Planned panels"><input type="number" min="0" step="1" value={f.panels} onChange={(e) => set({ panels: e.target.value })} /></Field>
      <Field label="Planned setups"><input type="number" min="0" step="1" value={f.setups} onChange={(e) => set({ setups: e.target.value })} /></Field>
    </div>
    <div className="form-row">
      <Field label="Panel size"><input placeholder="e.g. 510 x 515 mm" value={f.size} onChange={(e) => set({ size: e.target.value })} /></Field>
      <Field label="Panel material"><input value={f.material} onChange={(e) => set({ material: e.target.value })} /></Field>
    </div>
    <div className="form-row">
      <Field label="Customer / DOE ID"><input placeholder="Customer / DOE ID" value={f.doe} onChange={(e) => set({ doe: e.target.value })} /></Field>
      <Field label={tolLabel}><input type="number" min="0" step="0.1" value={f.tol} onChange={(e) => set({ tol: e.target.value })} /></Field>
    </div>
    <Field label="Description"><textarea rows={2} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
  </>;
}

export function EditLotDialog({ data, lot, onClose }: { data: AbfData; lot: AbfSubstrateLot; onClose: () => void }) {
  const { run, store, toast } = useStore();
  const fields: LotField[] = store.listLotFields(true);
  const [f, setF] = useState({ project: String(lot.project_id ?? ""), buildup: String(lot.buildup_id ?? ""), panels: String(lot.panels_planned ?? 0), setups: String(lot.setups_planned ?? 0),
    size: String(lot.panel_size ?? ""), material: String(lot.panel_material ?? ""), doe: String(lot.customer_doe_id ?? ""), description: String(lot.description ?? ""), tol: String(lot.pet_tolerance_mm ?? "") });
  const [extra, setExtra] = useState<Record<string, unknown>>(() => {
    const stored = (lot.extra as Record<string, unknown>) || {};
    const out: Record<string, unknown> = { ...stored };
    for (const fl of fields) if (fl.type === "yesno" && typeof stored[fl.id] === "boolean") out[fl.id] = stored[fl.id] ? "yes" : "no";
    return out;
  });
  const [adding, setAdding] = useState<"projects" | "buildups" | null>(null);
  const set = (patch: Partial<typeof f>) => setF((o) => ({ ...o, ...patch }));
  async function submit() {
    if (!(parseFloat(f.tol) >= 0)) return "Tolerance must be 0 or more";
    const ex = normalizeExtra(fields, extra);
    try {
      await run((s) => s.updateLot({ lot_id: lot.id, version: lot.version, fields: {
        project_id: f.project || null, buildup_id: f.buildup || null, panels_planned: parseFloat(f.panels) || 0, setups_planned: parseFloat(f.setups) || 0,
        panel_size: f.size.trim(), panel_material: f.material.trim(), customer_doe_id: f.doe.trim(), description: f.description.trim(),
        pet_tolerance_mm: parseFloat(f.tol), extra: ex } }));
      toast("success", "Lot updated.");
    } catch (e) {
      if (e instanceof Error && /Nothing was changed/.test(e.message)) { toast("info", "Nothing was changed."); return; }
      throw e;
    }
  }
  return <>
    <Dialog title={`Edit ${lot.name}`} onClose={onClose} onSubmit={submit} wide>
      {lot.legacy_name ? <p className="hint">This lot was imported with a legacy name. The name stays as it is; setting a project and build-up makes it sort and report with the others.</p> : null}
      <div className="form-row">
        <div className="field"><span className="field-label">Project</span><ListSelect collection="projects" data={data} value={f.project} empty="-- none --" onChange={(v) => set({ project: v })} onAdd={() => setAdding("projects")} /></div>
        <div className="field"><span className="field-label">Build-up</span><ListSelect collection="buildups" data={data} value={f.buildup} empty="-- none --" onChange={(v) => set({ buildup: v })} onAdd={() => setAdding("buildups")} /></div>
      </div>
      <LotCommonFields f={f} set={set} tolLabel="Edge Offset tolerance (mm)" />
      <ExtraInputs fields={fields} values={extra} onChange={setExtra} />
    </Dialog>
    {adding ? <AddListEntryDialog collection={adding} onClose={() => setAdding(null)} onAdded={(id) => { set(adding === "projects" ? { project: id } : { buildup: id }); setAdding(null); }} /> : null}
  </>;
}

/* ------------------------------------------------------------------ usage run */

/** A link between a lot and a pair IS a usage run: the metres it used. Either side may be fixed. */
export function RunDialog({ data, lot, pair, onClose }: { data: AbfData; lot?: AbfSubstrateLot; pair?: AbfRollPair; onClose: () => void }) {
  const { run, toast } = useStore();
  const settings = settingsObject(data);
  const [f, setF] = useState({ pair: pair?.id ?? "", lot: lot?.id ?? "", rolls: "both", panels: String(lot?.panels_planned ?? 0), setups: String(lot?.setups_planned ?? 0),
    ts: toLocalIso(new Date()), note: "" });
  const set = (patch: Partial<typeof f>) => setF((o) => ({ ...o, ...patch }));
  const used = lengthUsedForRunM({ panels: parseFloat(f.panels) || 0, setups: parseFloat(f.setups) || 0, m_per_panel: settings.m_per_panel, m_per_setup: settings.m_per_setup });
  const title = pair && !lot ? `Link lot to ${pairLotLabel(data, pair)}` : lot && !pair ? `Link ABF pair to ${lot.name}` : "Link lot and ABF pair";
  async function submit() {
    if (!f.pair) return "Pick a roll pair";
    if (!f.lot) return "Pick a substrate lot";
    if (!f.ts) return "Enter the run time";
    if (new Date(f.ts) > new Date()) return "The run time cannot be in the future";
    if ((parseFloat(f.panels) || 0) <= 0 && (parseFloat(f.setups) || 0) <= 0) return "Enter panels or setups - a run with no consumption changes nothing";
    const r = await run((s) => s.addUsageRun({ pair_id: f.pair, lot_id: f.lot, rolls_affected: f.rolls, panels: parseFloat(f.panels) || 0,
      setups: parseFloat(f.setups) || 0, run_ts: new Date(f.ts).toISOString(), note: f.note.trim() }));
    toast("success", `Run added: ${formatMetres(r.length_used_m)} consumed.`);
  }
  return <Dialog title={title} submitLabel="Add run" onClose={onClose} onSubmit={submit}>
    <div className="form-row">
      <Field label="Roll pair"><select value={f.pair} disabled={!!pair} onChange={(e) => set({ pair: e.target.value })}><option value="">-- pick pair --</option>
        {data.roll_pairs.filter((p) => !p.archived || p.id === pair?.id).map((p) => <option key={p.id} value={p.id}>{pairLotLabel(data, p)}  -  {gradeLabel(data, p)}  ({p.id})</option>)}</select></Field>
      <Field label="Substrate lot"><select value={f.lot} disabled={!!lot} onChange={(e) => {
        const l = data.substrate_lots.find((x) => x.id === e.target.value);
        set({ lot: e.target.value, ...(l ? { panels: String(l.panels_planned ?? 0), setups: String(l.setups_planned ?? 0) } : {}) });
      }}><option value="">-- pick lot --</option>{data.substrate_lots.filter((l) => !l.archived || l.id === lot?.id).map((l) => <option key={l.id} value={l.id}>{String(l.name)}</option>)}</select></Field>
    </div>
    <div className="form-row">
      <Field label="Rolls affected"><select value={f.rolls} onChange={(e) => set({ rolls: e.target.value })}><option value="both">Both rolls (normal)</option><option value="T">Top only</option><option value="B">Bottom only</option></select></Field>
      <Field label="Run time"><input type="datetime-local" value={f.ts} onChange={(e) => set({ ts: e.target.value })} /></Field>
    </div>
    <div className="form-row">
      <Field label="Panels"><input type="number" min="0" step="1" value={f.panels} onChange={(e) => set({ panels: e.target.value })} /></Field>
      <Field label="Setups"><input type="number" min="0" step="1" value={f.setups} onChange={(e) => set({ setups: e.target.value })} /></Field>
    </div>
    <div className="field"><span className="field-label">ABF consumed</span><div className="name-preview num">
      {formatMetres(used)}  ({formatNumber(Number(settings.m_per_panel), 2)} m/panel, {formatNumber(Number(settings.m_per_setup), 2)} m/setup)</div></div>
    <Field label="Note"><textarea rows={2} placeholder="Optional" value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
  </Dialog>;
}

/* ------------------------------------------------------------------ calculator */

/** Measure a roll; saved as a measurement, never as an overwrite. Optionally the paired roll too. */
export function CalculatorDialog({ data, roll, pair, expected, onClose }: { data: AbfData; roll: AbfRoll; pair: AbfRollPair; expected: number; onClose: () => void }) {
  const { run, store, toast } = useStore();
  const settings = settingsObject(data);
  const t = store.thicknessesForPair(pair);
  const [f, setF] = useState({ radial: "", core: String(settings.calc_core_id_mm ?? ""), abf: String(t.abf_um), pet: String(t.pet_um), note: "", both: false });
  const set = (patch: Partial<typeof f>) => setF((o) => ({ ...o, ...patch }));
  const other = data.rolls.find((r) => r.pair_id === pair.id && r.id !== roll.id);
  const values = { radial_thickness_mm: parseFloat(f.radial), core_id_mm: parseFloat(f.core), abf_um: parseFloat(f.abf), pet_um: parseFloat(f.pet) };
  let measured: number | null = null;
  try { measured = calcRollLengthM(values); } catch { measured = null; }
  async function submit() {
    if (measured === null) return "Fill in all four numbers with positive values";
    const first = { roll_id: roll.id, ...values, expected_length_m: Number.isFinite(expected) ? expected : null, note: f.note.trim() };
    const m = await run(async (s) => {
      const saved = await s.addMeasurement(first);
      if (f.both && other) await s.addMeasurement({ ...first, roll_id: other.id, expected_length_m: null });
      return saved;
    });
    toast("success", `Measured ${formatNumber(m.measured_length_m, 2)} m.`);
  }
  return <Dialog title={`Measure roll ${roll.id}`} submitLabel="Save measurement" onClose={onClose} onSubmit={submit}>
    <p className="hint">{gradeLabel(data, pair)}  -  L = π (R_out² − R_core²) / (ABF + PET). Saved as a measurement, not as an overwrite of the remaining length.</p>
    <div className="form-row">
      <Field label="Radial thickness (mm)"><input type="number" min="0.1" step="0.1" placeholder="mm" autoFocus value={f.radial} onChange={(e) => set({ radial: e.target.value })} /></Field>
      <Field label="Core ID (mm)"><input type="number" min="1" step="0.1" value={f.core} onChange={(e) => set({ core: e.target.value })} /></Field>
    </div>
    <div className="form-row">
      <Field label="ABF thickness (um)"><input type="number" min="1" step="0.1" value={f.abf} onChange={(e) => set({ abf: e.target.value })} /></Field>
      <Field label="PET thickness (um)"><input type="number" min="1" step="0.01" value={f.pet} onChange={(e) => set({ pet: e.target.value })} /></Field>
    </div>
    <div className="field"><span className="field-label">Measured length</span><div className="calc-result num">{measured === null ? "-" : `${formatNumber(measured, 2)} m`}</div>
      {measured !== null && Number.isFinite(expected) ? <span className="hint">Expected now: {formatNumber(expected, 2)} m   ·   difference {measured - expected >= 0 ? "+" : ""}{formatNumber(measured - expected, 2)} m</span> : null}</div>
    {other ? <label className="check"><input type="checkbox" checked={f.both} onChange={(e) => set({ both: e.target.checked })} /> Apply the same measurement to {other.id}</label> : null}
    <Field label="Note"><textarea rows={2} placeholder="Optional" value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
  </Dialog>;
}
