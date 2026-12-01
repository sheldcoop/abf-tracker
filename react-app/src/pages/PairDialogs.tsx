/**
 * Pair dialogs, ported from legacy js/views/pairs.js: move, correct period, restore,
 * slot, edit pair, pairing (swap / unpair / re-pair), and the shared reason prompt.
 * Every write goes through the legacy store rules (useStore().run).
 */
import { useState } from "react";
import type { AbfConditionPeriod, AbfData, AbfRoll, AbfRollPair } from "../types/abf";
import { profileForGrade, settingsObject } from "../domain/insights";
import { CONDITIONS, timeLeftAtConditionH } from "../domain/abf-domain";
import { useStore } from "../store/StoreContext";
import { CondPicker, Dialog, Field, toLocalIso, type Condition } from "../ui/Dialog";
import { CONDITION_LABEL, formatTs, gradeLabel, pairLotLabel, POSITION_LABEL } from "../ui/format";
import { CondBadge } from "./RollPairs";

const periodsOf = (data: AbfData, rollId: string) => data.condition_periods.filter((p) => p.roll_id === rollId);
const openPeriodOf = (data: AbfData, rollId: string) => periodsOf(data, rollId).find((p) => !p.end_ts && !p.voided) ?? null;
/** "Nothing was changed" from one part of a multi-part save is not an error. */
const soft = async <T,>(p: Promise<T> | T) => { try { return await p; } catch (e) { if (e instanceof Error && /Nothing was changed/.test(e.message)) return null; throw e; } };

/** A required reason, then `onConfirm(reason)`. */
export function ReasonDialog({ title, message, confirmLabel, danger, onConfirm, onClose }: {
  title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: (reason: string) => Promise<void>; onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  return <Dialog title={title} submitLabel={confirmLabel} danger={danger} onClose={onClose}
    onSubmit={async () => { if (!reason.trim()) return "A reason is required."; await onConfirm(reason.trim()); }}>
    <p>{message}</p>
    <Field label="Reason"><textarea rows={3} autoFocus placeholder="Why is this change needed?" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;
}

export function MoveDialog({ data, pair, rollId, onClose }: { data: AbfData; pair: AbfRollPair; rollId?: string; onClose: () => void }) {
  const { run, toast } = useStore();
  const rolls = data.rolls.filter((r) => r.pair_id === pair.id);
  const openP = rollId ? openPeriodOf(data, rollId) : rolls.length ? openPeriodOf(data, rolls[0].id) : null;
  const fromCond = (openP?.condition as Condition | undefined) ?? null;
  const profile = profileForGrade(data, pair.grade_id);
  const moving = rollId ? rolls.filter((r) => r.id === rollId) : rolls;
  const hours: Partial<Record<Condition, number>> = {};
  if (profile) for (const c of CONDITIONS as Condition[]) hours[c] = Math.min(...moving.map((r) => timeLeftAtConditionH(periodsOf(data, r.id), profile, c, Date.now())));
  const [cond, setCond] = useState<Condition>(fromCond === "freezer" ? "room" : fromCond === "room" ? "freezer" : "room");
  const [ts, setTs] = useState(toLocalIso(new Date()));
  const [note, setNote] = useState("");
  const [thaw, setThaw] = useState(false);   // spec §4: manual, never on by default
  const showThaw = fromCond === "freezer";
  const what = rollId ? `${POSITION_LABEL[String(moving[0]?.position)] ?? ""} roll ${moving[0]?.supplier_lot_no ?? ""}` : pairLotLabel(data, pair);

  async function submit() {
    if (!ts) return "Enter the move time";
    if (new Date(ts) > new Date()) return "The move time cannot be in the future";
    if (openP && new Date(ts) < new Date(String(openP.start_ts))) return `The move time is before the current period started (${formatTs(openP.start_ts)})`;
    if (cond === fromCond) return `The rolls are already in the ${CONDITION_LABEL[fromCond]}`;
    await run((s) => s.movePair({ pair_id: pair.id, roll_id: rollId || null, condition: cond, ts: new Date(ts).toISOString(), thaw_penalty: showThaw && thaw, note: note.trim() }));
    toast("success", "Condition moved.");
  }
  return <Dialog title={rollId ? "Move one roll" : `Move pair ${pair.id}`} submitLabel="Move" onClose={onClose} onSubmit={submit}>
    <div className="move-what"><strong>{what}</strong><span className="move-from"><span className="fact-k">Now in</span> {fromCond ? <CondBadge condition={fromCond} /> : <span className="hint">no condition</span>}</span></div>
    <div className="field"><span className="field-label">Move to</span><CondPicker value={cond} onChange={setCond} hours={hours} current={fromCond} /></div>
    <Field label="Move time"><input type="datetime-local" value={ts} onChange={(e) => setTs(e.target.value)} /></Field>
    {showThaw ? <label className="check"><input type="checkbox" checked={thaw} onChange={(e) => setThaw(e.target.checked)} />
      Apply thaw penalty ({Number(profile?.thaw_penalty_room_h) || 4} h room)</label> : null}
    <Field label="Note"><textarea rows={2} placeholder="Optional" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
  </Dialog>;
}

export function CorrectPeriodDialog({ period, onClose }: { period: AbfConditionPeriod; onClose: () => void }) {
  const { run, toast } = useStore();
  const [f, setF] = useState({
    condition: String(period.condition), thaw: String(period.thaw_penalty || 0), start: toLocalIso(new Date(String(period.start_ts))),
    end: period.end_ts ? toLocalIso(new Date(String(period.end_ts))) : "", note: String(period.note || ""), reason: "",
  });
  const set = (patch: Partial<typeof f>) => setF((o) => ({ ...o, ...patch }));
  async function submit() {
    if (!f.start) return "Enter a start time";
    if (f.end && new Date(f.end) < new Date(f.start)) return "The end time is before the start time";
    if (!f.reason.trim()) return "A reason is required for every correction";
    await run((s) => s.correctPeriod({ period_id: period.id, version: period.version, reason: f.reason.trim(), fields: {
      condition: f.condition, start_ts: new Date(f.start).toISOString(), end_ts: f.end ? new Date(f.end).toISOString() : null,
      thaw_penalty: parseInt(f.thaw, 10) || 0, note: f.note.trim() } }));
    toast("success", "Period corrected.");
  }
  return <Dialog title="Correct period" submitLabel="Save correction" onClose={onClose} onSubmit={submit}>
    <p className="hint">Period {CONDITION_LABEL[String(period.condition)]} starting {formatTs(period.start_ts)}</p>
    <div className="form-row">
      <Field label="Condition"><select value={f.condition} onChange={(e) => set({ condition: e.target.value })}>{CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}</select></Field>
      <Field label="Thaw penalty count"><input type="number" min="0" step="1" value={f.thaw} onChange={(e) => set({ thaw: e.target.value })} /></Field>
    </div>
    <div className="form-row">
      <Field label="Start time"><input type="datetime-local" value={f.start} onChange={(e) => set({ start: e.target.value })} /></Field>
      <Field label="End time (blank = open)"><input type="datetime-local" value={f.end} onChange={(e) => set({ end: e.target.value })} /></Field>
    </div>
    <Field label="Note"><textarea rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
    <Field label="Reason (required)"><textarea rows={2} placeholder="Why is this change needed?" value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></Field>
  </Dialog>;
}

export function RestoreDialog({ pair, onClose }: { pair: AbfRollPair; onClose: () => void }) {
  const { run, toast } = useStore();
  const [cond, setCond] = useState<Condition>("fridge");
  const [reason, setReason] = useState("");
  return <Dialog title={`Restore pair ${pair.id}`} submitLabel="Restore" onClose={onClose} onSubmit={async () => {
    if (!reason.trim()) return "A reason is required";
    await run((s) => s.restorePair({ pair_id: pair.id, condition: cond, reason: reason.trim() }));
    toast("success", `${pair.id} restored.`);
  }}>
    <p>Pick the condition to restore into. A new period opens from now.</p>
    <div className="field"><span className="field-label">Condition</span><CondPicker value={cond} onChange={setCond} /></div>
    <Field label="Reason (required)"><textarea rows={2} placeholder="Why is this pair coming back?" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;
}

export function SlotDialog({ data, pair, onClose }: { data: AbfData; pair: AbfRollPair; onClose: () => void }) {
  const { run, toast } = useStore();
  const settings = settingsObject(data);
  const locations = data.locations.filter((l) => l.active !== false);
  const [loc, setLoc] = useState(String(pair.location_id || locations[0]?.id || ""));
  const [slot, setSlot] = useState<number | null>((pair.slot_no as number | null) || null);
  if (settings.slots_enabled === false) return <Dialog title="Storage slot" onClose={onClose}><p>Storage slots are switched off in Settings.</p></Dialog>;
  if (!locations.length) return <Dialog title="Storage slot" onClose={onClose}><p>No storage location exists yet. Add one in Settings.</p></Dialog>;
  const location = locations.find((l) => l.id === loc)!;
  const total = (Number(location.rows) || 0) * (Number(location.cols) || 0);
  return <Dialog title={`Storage slot for ${pair.id}`} onClose={onClose} onSubmit={async () => {
    try {
      await run((s) => s.assignSlot({ pair_id: pair.id, location_id: loc, slot_no: slot, reason: "Slot changed from the pair page" }));
    } catch (e) { if (e instanceof Error && /Nothing was changed/.test(e.message)) return; throw e; }
    toast("success", slot ? `Now in slot ${slot}.` : "Slot freed.");
  }}>
    <p className="hint">Click a free slot to take it, or click the one you hold to free it. A slot is released automatically when the pair leaves this condition or is archived.</p>
    <Field label="Location"><select value={loc} onChange={(e) => { setLoc(e.target.value); setSlot(null); }}>
      {locations.map((l) => <option key={l.id} value={l.id}>{String(l.name)} ({CONDITION_LABEL[String(l.condition)]})</option>)}</select></Field>
    <div className="slot-grid" style={{ gridTemplateColumns: `repeat(${Number(location.cols) || 1}, 1fr)` }}>
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
        const occupant = data.roll_pairs.find((p) => !p.archived && p.location_id === loc && p.slot_no === n && p.id !== pair.id);
        const mine = slot === n;
        return <button key={n} type="button" disabled={!!occupant} title={occupant ? `Taken by ${occupant.id}` : `Slot ${n}`}
          className={`slot ${occupant ? "slot-taken" : mine ? "slot-mine" : "slot-free"}`} onClick={() => setSlot(mine ? null : n)}>
          <span className="slot-no">{n}</span>{occupant ? <span className="slot-pair">{occupant.id.replace(/^ABF-/, "")}</span> : mine ? <span className="slot-pair">here</span> : null}
        </button>;
      })}
    </div>
  </Dialog>;
}

export function EditPairDialog({ data, pair, rolls, onClose }: { data: AbfData; pair: AbfRollPair; rolls: AbfRoll[]; onClose: () => void }) {
  const { run, store, toast } = useStore();
  const settings = settingsObject(data);
  const widths = (settings.film_widths_mm as number[] | undefined) ?? [488, 484];
  const t = store.thicknessesForPair(pair);
  const [f, setF] = useState({ grade: String(pair.grade_id), width: String(pair.film_width_mm), abf: String(t.abf_um), pet: String(t.pet_um), note: String(pair.note || ""), reason: "" });
  const [rf, setRf] = useState(rolls.map((r) => ({ id: r.id, version: r.version, position: String(r.position), lot: String(r.supplier_lot_no || ""), len: String(r.initial_length_m) })));
  const set = (patch: Partial<typeof f>) => setF((o) => ({ ...o, ...patch }));
  async function submit() {
    if (!(parseFloat(f.abf) > 0) || !(parseFloat(f.pet) > 0)) return "Thicknesses must be positive";
    if (rf.some((r) => !r.lot.trim() || !(parseFloat(r.len) > 0))) return "Every roll needs a supplier lot and a positive length";
    if (!f.reason.trim()) return "A reason is required";
    const reason = f.reason.trim();
    await run(async (s) => {
      await soft(s.updatePair({ pair_id: pair.id, version: pair.version, reason, fields: {
        grade_id: f.grade, film_width_mm: parseFloat(f.width), abf_thickness_um: parseFloat(f.abf), pet_thickness_um: parseFloat(f.pet), note: f.note.trim() } }));
      for (const r of rf) await soft(s.updateRoll({ roll_id: r.id, version: r.version, reason, fields: { supplier_lot_no: r.lot.trim(), initial_length_m: parseFloat(r.len) } }));
    });
    toast("success", "Pair updated.");
  }
  return <Dialog title={`Edit ${pair.id}`} onClose={onClose} onSubmit={submit} wide>
    <p className="hint">Corrects what the pair IS. To change where it has been, use the Condition History tab; to change how much is left, use the calculator.</p>
    <div className="form-row">
      <Field label="ABF grade"><select value={f.grade} onChange={(e) => set({ grade: e.target.value })}>
        {data.abf_grades.filter((g) => g.active !== false || g.id === pair.grade_id).map((g) => <option key={g.id} value={g.id}>{String(g.name)}</option>)}</select></Field>
      <Field label="Film width"><select value={f.width} onChange={(e) => set({ width: e.target.value })}>{widths.map((w) => <option key={w} value={w}>{w} mm</option>)}</select></Field>
    </div>
    <div className="form-row">
      <Field label="ABF thickness (um)"><input type="number" min="0.1" step="0.1" value={f.abf} onChange={(e) => set({ abf: e.target.value })} /></Field>
      <Field label="PET thickness (um)"><input type="number" min="0.1" step="0.01" value={f.pet} onChange={(e) => set({ pet: e.target.value })} /></Field>
    </div>
    {rf.map((r, i) => <div className="form-row" key={r.id}>
      <Field label={`${POSITION_LABEL[r.position]} roll supplier lot`}><input value={r.lot} onChange={(e) => setRf(rf.map((x, j) => (j === i ? { ...x, lot: e.target.value } : x)))} /></Field>
      <Field label={`${POSITION_LABEL[r.position]} roll initial length (m)`}><input type="number" min="0.1" step="0.1" value={r.len} onChange={(e) => setRf(rf.map((x, j) => (j === i ? { ...x, len: e.target.value } : x)))} /></Field>
    </div>)}
    <Field label="Note"><textarea rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
    <Field label="Reason (required)"><textarea rows={2} placeholder="Why is this being corrected?" value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></Field>
  </Dialog>;
}

export function PairingDialog({ data, pair, rolls, onClose }: { data: AbfData; pair: AbfRollPair; rolls: AbfRoll[]; onClose: () => void }) {
  const { run, toast } = useStore();
  const [step, setStep] = useState<"menu" | "swap" | "unpair" | "repair">("menu");
  const singles = data.roll_pairs.filter((p) => !p.archived && p.id !== pair.id && data.rolls.filter((r) => r.pair_id === p.id).length === 1);
  const isSingle = rolls.length === 1;
  const top = rolls.find((r) => r.position === "T"), bottom = rolls.find((r) => r.position === "B");
  const [partner, setPartner] = useState(singles[0]?.id ?? "");
  const [reason, setReason] = useState("");

  if (step === "swap") return <ReasonDialog title="Swap Top and Bottom" confirmLabel="Swap" onClose={onClose}
    message="The labels swap; each roll keeps its own history, measurements and usage."
    onConfirm={async (r) => { await run((s) => s.swapPositions({ pair_id: pair.id, reason: r })); toast("success", "Top and Bottom swapped."); }} />;
  if (step === "unpair") return <ReasonDialog title={`Unpair ${pair.id}`} confirmLabel="Unpair" onClose={onClose}
    message="The Bottom roll moves to a new single-roll pair. Usage that consumed both rolls is mirrored, so neither roll changes length."
    onConfirm={async (r) => { const out = await run((s) => s.unpairPair({ pair_id: pair.id, reason: r })); toast("success", `Unpaired. The Bottom roll is now ${out.created.id}.`); }} />;
  if (step === "repair") return <Dialog title={`Re-pair ${pair.id}`} submitLabel="Re-pair" onClose={onClose} onSubmit={async () => {
    if (!reason.trim()) return "A reason is required";
    await run((s) => s.repairPairs({ pair_a: pair.id, pair_b: partner, reason: reason.trim() }));
    toast("success", "Re-paired.");
  }}>
    <p className="hint">This pair keeps its ID and becomes the Top. The roll you pick becomes the Bottom, and its old pair is archived as an empty shell so its history stays readable.</p>
    <Field label="Bottom roll"><select value={partner} onChange={(e) => setPartner(e.target.value)}>
      {singles.map((p) => <option key={p.id} value={p.id}>{pairLotLabel(data, p)}  -  {gradeLabel(data, p)}  ({p.id})</option>)}</select></Field>
    <Field label="Reason (required)"><textarea rows={2} placeholder="Why do these belong together?" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;

  return <Dialog title={`Pairing for ${pair.id}`} onClose={onClose}>
    <p className="hint">{isSingle ? "This is a single roll. It can be joined to another single roll of the same grade."
      : `Top is ${top?.supplier_lot_no ?? "?"}, Bottom is ${bottom?.supplier_lot_no ?? "?"}.`}</p>
    {isSingle && !singles.length ? <p className="hint">There is no other single roll to join.</p> : null}
    <div className="gate-note">History follows the physical roll, so periods and measurements move with it. Every change is audited and needs a reason.</div>
    <div className="row-actions">
      {!isSingle ? <><button type="button" className="btn" onClick={() => setStep("swap")}>Swap Top and Bottom</button>
        <button type="button" className="btn" onClick={() => setStep("unpair")}>Unpair</button></> : null}
      {isSingle && singles.length ? <button type="button" className="btn-primary" onClick={() => setStep("repair")}>Re-pair with another roll</button> : null}
    </div>
  </Dialog>;
}
