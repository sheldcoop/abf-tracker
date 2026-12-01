/**
 * The original app's building blocks (legacy ui/components.js and ui/core.js) as React
 * components with the same markup and class names, so app.css styles them exactly as before.
 * The animated pieces (hourglass, film roll, lot tags, empty-state art) are the original DOM
 * components, mounted through <Legacy>.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon, Led, Legacy } from "./Legacy";
import { CONDITION_LABEL, STATUS_LABEL, type DisplayStatus } from "./format";

export { Icon, Led, Legacy };

const LIVE = (s?: string | null) => s === "critical" || s === "expired";

/** Console panel: title bar (icon, uppercase label, LED, actions) and a body. */
export function Panel({ title, icon, status, glow, actions, cls, flush, children, tag = "section" }: {
  title?: string; icon?: string; status?: DisplayStatus | null; glow?: boolean; actions?: ReactNode; cls?: string;
  flush?: boolean; children?: ReactNode; tag?: "section" | "div";
}) {
  const Tag = tag;
  return <Tag className={`panel${cls ? ` ${cls}` : ""}`} aria-label={title} data-status={glow && LIVE(status) ? status! : undefined}>
    {title || actions ? <div className="panel-head">
      {icon ? <span className="panel-icon"><Icon name={icon} size={16} /></span> : null}
      {title ? <h2 className="panel-title">{title}</h2> : null}
      <span className="panel-led">{status ? <Led status={status} label={STATUS_LABEL[status]} /> : null}</span>
      {actions ? <div className="panel-actions">{actions}</div> : null}
    </div> : null}
    <div className={`panel-body${flush ? " flush" : ""}`}>{children}</div>
  </Tag>;
}

/** Page header: title, subtitle, right-aligned actions. */
export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return <div className="page-head">
    <div><h1>{title}</h1>{sub ? <div className="page-sub">{sub}</div> : null}</div>
    <div className="spacer" />{children}
  </div>;
}

/** KPI tile; Critical and Expired glow while above zero. */
export function KpiTile({ label, value, status = "neutral", icon, sub, href }: {
  label: string; value: number; status?: string; icon?: string; sub?: string; href?: string;
}) {
  const cls = `kpi-tile ${status}${value === 0 ? " is-zero" : ""}${value > 0 && LIVE(status) ? " is-live" : ""}`;
  const body = <>
    <div className="kpi-tile-head"><span className="kpi-tile-label">{label}</span>{icon ? <span className="kpi-tile-icon"><Icon name={icon} size={18} /></span> : null}</div>
    <div className="kpi-tile-value">{String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")}</div>
    {sub !== undefined ? <div className="kpi-tile-sub">{sub}</div> : null}
  </>;
  return href ? <a className={cls} href={href}>{body}</a> : <div className={cls}>{body}</div>;
}

/** Status chip; Blocked gets a lock. */
export function StatusChip({ status }: { status: DisplayStatus | string }) {
  const s = (STATUS_LABEL as Record<string, string>)[status] ? status : "neutral";
  return <span className={`chip ${s}${s === "blocked" ? " has-icon" : ""}`}>{s === "blocked" ? <Icon name="lock" size={11} /> : null}{(STATUS_LABEL as Record<string, string>)[s] ?? "Unknown"}</span>;
}

const COND_ICON: Record<string, string> = { freezer: "snowflake", fridge: "thermometer", room: "home" };
/** Coloured badge for a storage condition. */
export function CondBadge({ condition, size }: { condition?: string | null; size?: "lg" }) {
  if (!condition) return <span className="muted">-</span>;
  return <span className={`cond-badge ${condition}${size ? ` ${size}` : ""}`}><Icon name={COND_ICON[condition] || "alert"} size={size === "lg" ? 16 : 13} /><span>{CONDITION_LABEL[condition] ?? condition}</span></span>;
}

/** Floor-life (or length) bar; the fill scales on X. */
export function LifeBar({ pct, status, size, label = "Floor life left" }: { pct: number; status: string; size?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  return <div className={`lifebar ${status}${size ? ` ${size}` : ""}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label}>
    <div className="lifebar-fill" style={{ transform: `scaleX(${(v / 100).toFixed(4)})` }} />
  </div>;
}

/** Empty state with the original scope illustration. */
export function Empty({ icon = "inbox", title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) {
  return <div className="empty">
    <Legacy make={(u) => { const n = u.emptyState({ icon, title: "" }) as HTMLElement; return n.querySelector("svg"); }} deps={[icon]} />
    <h2>{title}</h2>{text ? <p>{text}</p> : null}{action}
  </div>;
}

/** Segmented control (radio group that looks like a switch bank). */
export function Seg<T extends string>({ label, options, value, onChange }: {
  label?: string; options: Array<{ value: T; label: ReactNode; icon?: string; disabled?: boolean }>; value: T; onChange: (v: T) => void;
}) {
  return <div className="seg" role="radiogroup" aria-label={label}>{options.map((o) =>
    <label key={o.value} className="seg-opt"><input type="radio" checked={o.value === value} disabled={o.disabled} onChange={() => onChange(o.value)} />
      <span>{o.icon ? <Icon name={o.icon} size={14} /> : null}{o.label}</span></label>)}
  </div>;
}

/** A labelled switch (kind "switch") or checkbox. */
export function Toggle({ label, checked, onChange, kind = "switch", disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; kind?: "switch" | "check"; disabled?: boolean }) {
  return <label className={kind === "switch" ? "switch" : "check"}>
    <input type="checkbox" role={kind === "switch" ? "switch" : undefined} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span>
  </label>;
}

/** Tab bar with the sliding underline. */
export function Tabs<T extends string>({ items, active, onChange }: { items: Array<{ key: T; label: string; icon?: string }>; active: T; onChange: (k: T) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  const place = () => {
    const b = bar.current?.querySelector<HTMLElement>(".tab-btn.active");
    if (b && ink.current && b.offsetWidth) ink.current.style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`;
  };
  useLayoutEffect(() => {
    place();
    if (first.current) { first.current = false; requestAnimationFrame(() => bar.current?.classList.remove("no-ink")); }
  });
  useEffect(() => {
    if (!bar.current || !("ResizeObserver" in window)) return;
    const ro = new ResizeObserver(place); ro.observe(bar.current); return () => ro.disconnect();
  }, []);
  return <div ref={bar} className="tab-bar no-ink" role="tablist" onKeyDown={(e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = items.findIndex((t) => t.key === active);
    const next = items[(i + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length];
    e.preventDefault(); onChange(next.key);
    requestAnimationFrame(() => bar.current?.querySelector<HTMLElement>(".tab-btn.active")?.focus());
  }}>
    {items.map((t) => <button key={t.key} type="button" role="tab" className={`tab-btn${t.key === active ? " active" : ""}`} aria-selected={t.key === active}
      tabIndex={t.key === active ? 0 : -1} onClick={() => { if (t.key !== active) onChange(t.key); }}>{t.icon ? <Icon name={t.icon} size={14} /> : null}<span>{t.label}</span></button>)}
    <span ref={ink} className="tab-ink" aria-hidden="true" />
  </div>;
}

/** Button with an optional icon, in the original classes. */
export function Btn({ kind, size, icon, children, cls, ...rest }: {
  kind?: "primary" | "danger" | "ghost"; size?: "sm" | "lg"; icon?: string; children?: ReactNode; cls?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className">) {
  const base = kind ? `btn-${kind}` : "btn";
  return <button type="button" className={`${base}${size ? ` btn-${size}` : ""}${cls ? ` ${cls}` : ""}`} {...rest}>{icon ? <Icon name={icon} size={16} /> : null}{children !== undefined && children !== null ? <span>{children}</span> : null}</button>;
}

/** The animated hourglass (sizes: hero, card, mini). */
export function Hourglass({ pct, status, condition, size = "mini" }: { pct: number; status: string; condition?: string | null; size?: "hero" | "card" | "mini" }) {
  return <Legacy make={(u) => u.hourglass(pct, status, { condition, size })} deps={[Math.round(pct * 10), status, condition, size]} />;
}

/** A film-roll lot tag (roll glyph + label with the supplier lot). */
export function LotTag(o: { position?: string; lot?: string | null; remaining_m?: number; initial_m?: number; status?: string; condition?: string | null; size?: "mini" | "sm" }) {
  return <Legacy make={(u) => u.lotTag(o)} deps={[o.position, o.lot, Math.round(o.remaining_m ?? 0), o.initial_m, o.status, o.condition, o.size]} />;
}

/** The copper-panel glyph used for substrate lots. */
export function PanelGlyph({ status, size }: { status?: string | null; size?: string }) {
  return <Legacy make={(u) => u.panelGlyph({ status, size })} deps={[status, size]} />;
}

/** Both rolls of a pair as lot tags, Top above Bottom. `summary` is a pairInsights() row. */
export function PairPlate({ summary, size = "mini" }: { summary: { rolls: unknown[]; roll_records: unknown[]; split?: boolean; status?: string; pct?: number }; size?: "mini" | "sm" | "lg" }) {
  return <Legacy make={(u) => u.pairPlate(summary, { size })} deps={[summary, size]} />;
}

/** The original Export button (Excel workbook, or CSV): `keys` are the exporter's tables, e.g. ["pairs", "history"]. */
export function ExportBtn({ keys, label = "Export" }: { keys: string[]; label?: string }) {
  return <Legacy make={() => (window as unknown as { ABF: { exporter: { button(k: string[], l: string): Node } } }).ABF.exporter.button(keys, label)} deps={[keys.join(), label]} />;
}

/**
 * An original component that is built once (per `key` values) and then updated in place, so its
 * animation keeps running while the numbers tick every second.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Live = { node: Node; update: (arg: any) => void };
function LiveLegacy({ make, update, rebuild }: { make: (u: typeof import("../legacy/ui").ui) => Live; update: (t: Live) => void; rebuild: unknown[] }) {
  const inst = useRef<Live | null>(null);
  return <>
    <Legacy make={(u) => { inst.current = make(u); return inst.current.node; }} deps={rebuild} />
    <LiveTick fn={() => { if (inst.current) update(inst.current); }} />
  </>;
}
function LiveTick({ fn }: { fn: () => void }) { useEffect(() => { fn(); }); return null; }

/** Hourglass that keeps running and only refills its sand as `pct` changes. */
export function HourglassLive({ pct, status, condition, size }: { pct: number; status: string; condition?: string | null; size: "hero" | "card" | "mini" }) {
  return <LiveLegacy rebuild={[status, condition, size]} make={(u) => u.hourglass(pct, status, { condition, size })}
    update={(g) => g.update(pct)} />;
}

/** "1 254 h :12:05 / left in FRIDGE / 63.2 % / room-equivalent" readout, ticking in place. */
export function LifeReadoutLive({ hours, pct, roomEqH, condition, status, size }: { hours: number; pct: number; roomEqH: number; condition?: string | null; status: string; size?: "sm" }) {
  return <LiveLegacy rebuild={[condition, status, size]} make={(u) => u.lifeReadout({ hours, pct, roomEqH, condition, status, size })}
    update={(r) => r.update({ hours, pct, roomEqH })} />;
}

/** The film roll seen end-on (sizes: mini, sm, card). */
export function FilmRoll(o: { position?: string; remaining_m?: number; initial_m?: number; status?: string; condition?: string | null; size: "mini" | "sm" | "card"; enter?: boolean }) {
  return <Legacy make={(u) => { const r = u.filmRoll(o); if (o.enter && !u.reducedMotion()) r.node.classList.add("enter"); return r.node; }}
    deps={[o.position, Math.round((o.remaining_m ?? 0) * 10), o.initial_m, o.status, o.condition, o.size]} />;
}

/** The original small "Export" button above a table or chart: downloads `rows()` as Excel or CSV. */
export function RowsExport({ name, rows }: { name: string; rows: () => unknown[][] }) {
  const get = useRef(rows); get.current = rows;
  return <Legacy make={() => (window as unknown as { ABF: { exporter: { rowsButton(n: string, g: () => unknown[][]): Node } } }).ABF.exporter.rowsButton(name, () => get.current())} deps={[name]} />;
}
