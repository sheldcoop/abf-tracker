import { useEffect, useRef, useState, type ReactNode } from "react";
import { CONDITION_LABEL, formatDurationH } from "./format";
import { Icon } from "./Legacy";

interface DialogProps {
  title: string;
  onClose: () => void;
  /** Return an error message to keep the dialog open, or nothing on success. May be async. */
  onSubmit?: () => Promise<string | void> | string | void;
  submitLabel?: string;
  danger?: boolean;
  wide?: boolean;
  children: ReactNode;
}

/** Modal dialog on the native <dialog> element: focus trap, Esc to close, one error line. */
export function Dialog({ title, onClose, onSubmit, submitLabel = "Save", danger, wide, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dlg = ref.current;
    if (dlg && !dlg.open) dlg.showModal?.();
    return () => dlg?.close?.();
  }, []);
  async function submit() {
    if (!onSubmit) return onClose();
    setBusy(true);
    setError(null);
    try {
      const msg = await onSubmit();
      if (msg) setError(msg); else onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return <dialog ref={ref} className={`modal ${wide ? "wide" : ""}`} aria-label={title}
    onCancel={(e) => { e.preventDefault(); onClose(); }}>
    <form method="dialog" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="modal-head"><h2>{title}</h2><button type="button" className="btn-icon" aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></button></div>
      <div className="modal-body">{children}{error ? <div className="form-error" role="alert">{error}</div> : null}</div>
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        {onSubmit ? <button type="submit" className={danger ? "btn-danger" : "btn-primary"} disabled={busy}>{busy ? "Saving…" : submitLabel}</button> : null}
      </div>
    </form>
  </dialog>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{hint ? <span className="hint">{hint}</span> : null}</label>;
}

const CONDS = ["freezer", "fridge", "room"] as const;
export type Condition = (typeof CONDS)[number];

/** Freezer / Fridge / Room radio buttons, optionally with hours left at each and the current one marked. */
export function CondPicker({ value, onChange, hours, current }: {
  value: Condition; onChange: (c: Condition) => void; hours?: Partial<Record<Condition, number | null>>; current?: string | null;
}) {
  return <div className="cond-picker" role="radiogroup" aria-label="Condition">
    {CONDS.map((c) => {
      const h = hours?.[c];
      return <button key={c} type="button" role="radio" aria-checked={value === c} className={`cond-opt ${c}${value === c ? " selected" : ""}`}
        onClick={() => onChange(c)}
        onKeyDown={(e) => {
          const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          onChange(CONDS[(CONDS.indexOf(value) + d + CONDS.length) % CONDS.length]);
        }}>
        <span className="cond-opt-icon" aria-hidden="true"><Icon name={c === "freezer" ? "snowflake" : c === "fridge" ? "thermometer" : "home"} size={22} /></span>
        <span className="cond-opt-name">{CONDITION_LABEL[c]}</span>
        {h !== undefined && h !== null && Number.isFinite(h) ? <span className="cond-opt-h num">{formatDurationH(h)} left there</span> : null}
        {current === c ? <span className="cond-opt-now">now</span> : null}
      </button>;
    })}
  </div>;
}

/** Local date-time string for <input type="datetime-local">. */
export function toLocalIso(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
