/**
 * Edge Offset (was PET2EDGE), ported from legacy js/views/pet2edge.js.
 * Measure: one lot, both sides drawn to scale with 8 inputs each, metrics and comparisons.
 * Trend: every measured lot, filtered (domain edgeOffset).
 * Dummy Panel and Lot Output are separate stages and never share values.
 */
import { useMemo, useState } from "react";
import type { AbfData, AbfSubstrateLot } from "../types/abf";
import { settingsObject } from "../domain/insights";
import { deriveTargetLrMm, edgeOffset, pet2edgeDelta, pet2edgeMetrics } from "../domain/abf-domain";
import { useStore } from "../store/StoreContext";
import { shellHash } from "../shell";
import { Chart, cssColor } from "../ui/Chart";
import { useTheme } from "../ui/hooks";
import { formatNumber, formatTs, shortLotLabels, signed } from "../ui/format";
import { ReasonDialog } from "./PairDialogs";

type Stage = "dummy" | "output";
type Side = "front" | "back";
type Corner = "TL" | "TR" | "BL" | "BR";
type Edge = "tb" | "lr";
type Values = Record<Corner, { tb?: number; lr?: number }>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Metrics = any;
type Settings = Record<string, unknown>;

const STAGES: Array<[Stage, string]> = [["dummy", "Dummy Panel"], ["output", "Lot Output"]];
const SIDES: Array<[Side, string]> = [["front", "Front"], ["back", "Back"]];
const CORNERS: Corner[] = ["TL", "TR", "BL", "BR"];
const CORNER_LABEL: Record<Corner, string> = { TL: "Top left", TR: "Top right", BL: "Bottom left", BR: "Bottom right" };
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const mm = (v: number) => `${signed(v)} mm`;
const n = (s: Settings, k: string, d = 0) => (isNum(s[k]) ? (s[k] as number) : d);
const QUARTER_KEY = "abf.p2e.quarters", STAGE_KEY = "abf.p2e.stage", FILTER_KEY = "abf.edge.filter";
const readLS = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeLS = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

function readValues(data: AbfData, lotId: string, stage: Stage, side: Side): Values {
  const out = { TL: {}, TR: {}, BL: {}, BR: {} } as Values;
  for (const v of data.pet2edge_values) {
    if (v.voided || v.lot_id !== lotId || v.stage !== stage || v.side !== side) continue;
    const c = out[v.corner as Corner];
    if (c) c[v.edge as Edge] = isNum(v.value_mm) ? v.value_mm : undefined;
  }
  return out;
}

/** Settings for a lot, with the L/R target derived from the film width of the first pair that ran it, when switched on. */
function effectiveSettings(data: AbfData, lot: AbfSubstrateLot): Settings {
  const settings = settingsObject(data);
  if (!settings.pet_derive_lr_from_width) return settings;
  let width: number | null = null;
  for (const r of data.usage_runs) {
    if (r.voided || r.lot_id !== lot.id) continue;
    const p = data.roll_pairs.find((x) => x.id === r.pair_id);
    if (p && isNum(p.film_width_mm)) { width = p.film_width_mm; break; }
  }
  const derived = deriveTargetLrMm(settings.pet_panel_width_mm, width);
  return isNum(derived) ? { ...settings, pet_target_lr_mm: derived, _derived_from_width_mm: width } : settings;
}

export function Pet2EdgePage({ data, selectedId }: { data: AbfData; selectedId?: string }) {
  const lots = data.substrate_lots.filter((l) => !l.archived).sort((a, b) => String(b.created_ts || "").localeCompare(String(a.created_ts || "")));
  const trend = selectedId === "trend";
  const [lastLot, setLastLot] = useState<string | undefined>();
  if (!lots.length) {
    return <main className="page-stack"><div className="page-title"><div><h2>Edge Offset</h2><p className="muted">Film centering per substrate lot</p></div></div>
      <div className="dempty"><strong>No substrate lots yet</strong><p>Edge Offset values belong to a lot. Create a lot first, then measure its panels here.</p>
        <a className="btn" href={shellHash("substrate_lots")}>Go to Substrate Lots</a></div></main>;
  }
  const lot = trend ? undefined : data.substrate_lots.find((l) => l.id === selectedId) ?? lots[0];
  if (lot && lot.id !== lastLot) setLastLot(lot.id);
  const tabs = <div className="tabs" role="tablist">
    <a role="tab" aria-selected={!trend} className={`tab ${!trend ? "active" : ""}`} href={shellHash("pet2edge", lastLot)}>Measure</a>
    <a role="tab" aria-selected={trend} className={`tab ${trend ? "active" : ""}`} href={shellHash("pet2edge", "trend")}>Trend</a></div>;
  return trend ? <main className="page-stack p2e"><div className="page-title"><div><h2>Edge Offset</h2><p className="muted">Film centering across lots</p></div></div>{tabs}<Trend data={data} /></main>
    : <Measure data={data} lot={lot!} lots={lots} tabs={tabs} />;
}

/* ================================================================== measure */

function Measure({ data, lot, lots, tabs }: { data: AbfData; lot: AbfSubstrateLot; lots: AbfSubstrateLot[]; tabs: React.ReactNode }) {
  const [stage, setStageState] = useState<Stage>(() => (readLS(STAGE_KEY) === "dummy" ? "dummy" : "output"));
  const [quarters, setQuarters] = useState(() => readLS(QUARTER_KEY) !== "0");
  const setStage = (s: Stage) => { setStageState(s); writeLS(STAGE_KEY, s); };
  const settings = effectiveSettings(data, lot);
  const tol = isNum(lot.pet_tolerance_mm) ? lot.pet_tolerance_mm : n(settings, "pet_default_tol_mm", 2);
  const results = Object.fromEntries(SIDES.map(([side]) => {
    const values = readValues(data, lot.id, stage, side);
    return [side, { values, metrics: pet2edgeMetrics({ values, side, settings, tolerance_mm: tol }) }];
  })) as Record<Side, { values: Values; metrics: Metrics }>;

  return <main className="page-stack p2e">
    <div className="page-title"><div><h2>Edge Offset</h2><p className="muted">Film centering on {String(lot.name)}</p></div>
      <div className="head-actions">
        <label className="check"><input type="checkbox" role="switch" checked={quarters} onChange={(e) => { setQuarters(e.target.checked); writeLS(QUARTER_KEY, e.target.checked ? "1" : "0"); }} /> Quarters</label>
        <label className="inline-label">Lot <select aria-label="Lot" value={lot.id} onChange={(e) => { window.location.hash = shellHash("pet2edge", e.target.value); }}>
          {lots.map((l) => <option key={l.id} value={l.id}>{String(l.name)}</option>)}</select></label>
        <a className="btn" href={shellHash("substrate_lots", lot.id)}>Open lot</a></div></div>
    {tabs}
    <div className="p2e-stage"><span className="fact-k">Stage</span><div className="segmented" role="radiogroup" aria-label="Stage">
      {STAGES.map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={stage === k} className={stage === k ? "on" : ""} onClick={() => setStage(k)}>{label}</button>)}</div></div>
    <div className="p2e-sides">{SIDES.map(([side, label]) =>
      <SideCard key={side} data={data} lot={lot} stage={stage} side={side} label={label} r={results[side]} settings={settings} tol={tol} quarters={quarters} />)}</div>
    <MetricsCard results={results} settings={settings} tol={tol} />
    <DeltaCard data={data} lot={lot} stage={stage} results={results} settings={settings} tol={tol} />
  </main>;
}

function SideCard({ data, lot, stage, side, label, r, settings, tol, quarters }: {
  data: AbfData; lot: AbfSubstrateLot; stage: Stage; side: Side; label: string; r: { values: Values; metrics: Metrics }; settings: Settings; tol: number; quarters: boolean;
}) {
  const m = r.metrics;
  const cluster = (c: Corner) => <div className={`p2e-cluster c-${c.toLowerCase()}`}>
    <div className="p2e-cluster-head"><span className="p2e-corner-id mono">{c}</span> {CORNER_LABEL[c]}</div>
    <CornerDetail corner={c} val={r.values[c]} settings={settings} tol={tol} />
    <EdgeField data={data} lot={lot} stage={stage} side={side} corner={c} edge="tb" value={r.values[c].tb} target={n(settings, "pet_target_tb_mm", 13)} tol={tol} />
    <EdgeField data={data} lot={lot} stage={stage} side={side} corner={c} edge="lr" value={r.values[c].lr} target={n(settings, "pet_target_lr_mm", 11)} tol={tol} />
  </div>;
  return <section className={`dpanel p2e-side ${m.complete && !m.pass ? "edge-expired" : ""}`}>
    <header className="dpanel-head"><h3>{`⌖ ${label} side`}</h3><div className="head-actions">
      {side === "back" && settings.pet_back_mirrored ? <span className="chip chip-neutral">L/R mirrored</span> : null}
      {m.complete ? <span className={`chip chip-${m.pass ? "ok" : "expired"}`}>{m.pass ? "Pass" : "Fail"}</span> : <span className="chip chip-neutral">Incomplete</span>}</div></header>
    <div className="dpanel-body p2e-fixture">
      {cluster("TL")}{cluster("TR")}
      <div className="p2e-drawing"><PanelSvg metrics={m} settings={settings} tol={tol} quarters={quarters} /></div>
      {cluster("BL")}{cluster("BR")}
    </div>
  </section>;
}

/** One measurement: green inside tolerance, red outside; saves on change, asks for a reason when a value changes. */
function EdgeField({ data, lot, stage, side, corner, edge, value, target, tol }: {
  data: AbfData; lot: AbfSubstrateLot; stage: Stage; side: Side; corner: Corner; edge: Edge; value?: number; target: number; tol: number;
}) {
  const { run, toast } = useStore();
  const [text, setText] = useState(isNum(value) ? String(value) : "");
  const [prev, setPrev] = useState(value);
  const [pending, setPending] = useState<number | null | undefined>(undefined);
  if (prev !== value) { setPrev(value); setText(isNum(value) ? String(value) : ""); }
  const parsed = text.trim() === "" ? null : parseFloat(text);
  const bad = text.trim() !== "" && !isNum(parsed);
  const dev = isNum(parsed) ? parsed - target : null;
  const state = bad ? "invalid" : dev === null ? "" : Math.abs(dev) <= tol ? "valid" : "invalid";
  const msg = bad ? `"${text.trim()}" is not a number` : dev === null ? "" : `${signed(dev)} mm ${Math.abs(dev) <= tol ? "in tolerance" : `out of ±${formatNumber(tol, 2)}`}`;
  const existing = data.pet2edge_values.find((v) => !v.voided && v.lot_id === lot.id && v.stage === stage && v.side === side && v.corner === corner && v.edge === edge);

  async function save(next: number | null, reason?: string) {
    try {
      await run((s) => s.setPet2Edge({ lot_id: lot.id, stage, side, corner, edge, value_mm: next, ...(reason ? { reason } : {}) }));
    } catch (e) { toast("error", `Could not save the value: ${e instanceof Error ? e.message : e}`); setText(isNum(value) ? String(value) : ""); }
  }
  function commit() {
    if (bad) return;
    const next = parsed as number | null;
    if ((existing?.value_mm ?? null) === next || (!existing && next === null)) return;
    if (existing && existing.value_mm !== next) setPending(next); else void save(next);
  }
  const id = `p2e-${side}-${corner}-${edge}`;
  return <div className={`p2e-if ${state}`}>
    <label htmlFor={id}>{edge === "tb" ? "T/B" : "L/R"}  target {formatNumber(target, 2)}</label>
    <div className="p2e-if-input"><input id={id} type="number" inputMode="decimal" step="0.01" min="0" placeholder={formatNumber(target, 2)} value={text}
      onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} aria-invalid={state === "invalid"} /><span>mm</span></div>
    {msg ? <div className="p2e-if-msg">{msg}</div> : null}
    {pending !== undefined ? <ReasonDialog title="Change a measured value" confirmLabel="Save"
      message={`${CORNER_LABEL[corner]} ${edge === "tb" ? "T/B" : "L/R"} changes from ${existing?.value_mm} mm to ${pending === null ? "empty" : `${pending} mm`}.`}
      onClose={() => { setPending(undefined); setText(isNum(value) ? String(value) : ""); }}
      onConfirm={async (reason) => { const v = pending; setPending(undefined); await save(v, reason); }} /> : null}
  </div>;
}

/* ------------------------------------------------------------------ drawings */

const QUARTER_GAP_MM = 10, PANEL_RADIUS_MM = 14, ARROW_SCALE = 12;

/** The copper panel to scale, the target outline, and the film through the four measured corners. */
function PanelSvg({ metrics, settings, tol, quarters }: { metrics: Metrics; settings: Settings; tol: number; quarters: boolean }) {
  const W = n(settings, "pet_panel_width_mm", 510), H = n(settings, "pet_panel_height_mm", 515), pad = 44, g = QUARTER_GAP_MM / 2;
  const id = useMemo(() => `p2e${Math.random().toString(36).slice(2, 8)}`, []);
  const shapes = quarters ? [[0, 0, W / 2 - g, H / 2 - g], [W / 2 + g, 0, W / 2 - g, H / 2 - g], [0, H / 2 + g, W / 2 - g, H / 2 - g], [W / 2 + g, H / 2 + g, W / 2 - g, H / 2 - g]] : [[0, 0, W, H]];
  const tTb = n(settings, "pet_target_tb_mm", 13), tLr = n(settings, "pet_target_lr_mm", 11);
  const r = shapes.length > 1 ? 6 : PANEL_RADIUS_MM;
  let film: React.ReactNode = <><rect x={W / 2 - 150} y={H / 2 - 28} width={300} height={56} rx={8} className="p2e-hint-box" />
    <text x={W / 2} y={H / 2 + 8} className="p2e-hint" textAnchor="middle">Enter all 8 values</text></>;
  if (metrics.complete) {
    const v = metrics.values;
    const pts: Record<Corner, [number, number]> = { TL: [v.TL.lr, v.TL.tb], TR: [W - v.TR.lr, v.TR.tb], BR: [W - v.BR.lr, H - v.BR.tb], BL: [v.BL.lr, H - v.BL.tb] };
    const cx = W / 2, cy = H / 2, ax = metrics.x_shift_mm * ARROW_SCALE, ay = metrics.y_shift_mm * ARROW_SCALE, len = Math.hypot(ax, ay);
    film = <>
      <polygon points={(["TL", "TR", "BR", "BL"] as Corner[]).map((c) => pts[c].join(",")).join(" ")} className={`p2e-film ${metrics.pass ? "" : "bad"}`} />
      {CORNERS.map((c) => {
        const ok = Math.abs(v[c].tb - tTb) <= tol && Math.abs(v[c].lr - tLr) <= tol;
        return <g key={c}><circle cx={pts[c][0]} cy={pts[c][1]} r={7} className={`p2e-corner-pt ${ok ? "" : "bad"}`} />
          <text x={pts[c][0] + (c[1] === "L" ? 14 : -14)} y={pts[c][1] + (c[0] === "T" ? 30 : -18)} textAnchor={c[1] === "L" ? "start" : "end"} className="p2e-cid">{c}</text></g>;
      })}
      <path d={`M${cx - 16} ${cy} H${cx + 16} M${cx} ${cy - 16} V${cy + 16}`} className="p2e-cross" /><circle cx={cx} cy={cy} r={9} className="p2e-cross-ring" />
      {len > 1 ? <><line x1={cx} y1={cy} x2={cx + ax} y2={cy + ay} className={`p2e-arrow ${metrics.pass ? "" : "bad"}`} markerEnd={`url(#${id}ah)`} />
        <text x={cx + ax + (ax >= 0 ? 12 : -12)} y={cy + ay + (ay >= 0 ? 22 : -10)} textAnchor={ax >= 0 ? "start" : "end"} className="p2e-arrow-t">
          Δ {signed(metrics.x_shift_mm)} / {signed(metrics.y_shift_mm)} mm  ×{ARROW_SCALE}</text></> : null}
    </>;
  }
  return <svg viewBox={`${-pad} ${-pad} ${W + pad * 2} ${H + pad * 2}`} className="p2e-svg" role="img" aria-label={`Copper panel ${W} by ${H} mm with the film outline drawn to scale`}>
    <defs>
      <linearGradient id={`${id}cu`} x1="0" y1="0" x2="1" y2="1">{[["0", "#E3A06B"], [".35", "#C97A45"], [".6", "#B06534"], ["1", "#8E4C24"]].map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}</linearGradient>
      <marker id={`${id}ah`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" className="p2e-dim-head" /></marker>
    </defs>
    <rect x={-6} y={-6} width={W + 12} height={H + 12} rx={PANEL_RADIUS_MM + 4} className="p2e-frame" />
    {shapes.map((s, i) => <rect key={i} x={s[0]} y={s[1]} width={s[2]} height={s[3]} rx={r} className="p2e-cu" fill={`url(#${id}cu)`} />)}
    {[[18, 18], [W - 18, 18], [18, H - 18], [W - 18, H - 18]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r={5} className="p2e-fid" /><circle cx={x} cy={y} r={2} className="p2e-fid-dot" /></g>)}
    {shapes.length > 1 ? [[W / 2, -1], [W / 2, H + 1], [-1, H / 2], [W + 1, H / 2]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={7} className="p2e-hole" />) : null}
    <line x1={0} y1={H + 30} x2={100} y2={H + 30} className="p2e-scale" /><line x1={0} y1={H + 25} x2={0} y2={H + 35} className="p2e-scale" /><line x1={100} y1={H + 25} x2={100} y2={H + 35} className="p2e-scale" />
    <text x={108} y={H + 34} className="p2e-scale-t">100 mm</text><text x={W} y={H + 34} textAnchor="end" className="p2e-scale-t">{W} × {H} mm</text>
    <rect x={tLr} y={tTb} width={W - 2 * tLr} height={H - 2 * tTb} className="p2e-target" />
    {film}
  </svg>;
}

/** One corner magnified: copper edge, film corner, dashed target and the two dimension lines. */
function CornerDetail({ corner, val, settings, tol }: { corner: Corner; val: { tb?: number; lr?: number }; settings: Settings; tol: number }) {
  const D = 40, left = corner[1] === "L", top = corner[0] === "T";
  const X = (x: number) => (left ? x : D - x), Y = (y: number) => (top ? y : D - y);
  const r = 6, far = D + 8, sweep = left === top ? 1 : 0;
  const tTb = n(settings, "pet_target_tb_mm", 13), tLr = n(settings, "pet_target_lr_mm", 11);
  const hasTb = isNum(val.tb), hasLr = isNum(val.lr);
  const tb = hasTb ? val.tb! : tTb, lr = hasLr ? val.lr! : tLr;
  const tbOk = hasTb && Math.abs(val.tb! - tTb) <= tol, lrOk = hasLr && Math.abs(val.lr! - tLr) <= tol;
  const cls = (known: boolean, ok: boolean) => `p2e-d-dim ${!known ? "none" : ok ? "good" : "bad"}`;
  const dim = (x1: number, y1: number, x2: number, y2: number, ok: boolean, known: boolean) => {
    const vert = x1 === x2;
    return <g className={cls(known, ok)}><line x1={X(x1)} y1={Y(y1)} x2={X(x2)} y2={Y(y2)} />
      {[[x1, y1], [x2, y2]].map(([ex, ey], i) => <line key={i} x1={X(ex - (vert ? 1.6 : 0))} y1={Y(ey - (vert ? 0 : 1.6))} x2={X(ex + (vert ? 1.6 : 0))} y2={Y(ey + (vert ? 0 : 1.6))} />)}</g>;
  };
  const dx = lr + 8, dy = tb + 12;
  return <svg viewBox={`-6 -6 ${D + 12} ${D + 12}`} className="p2e-detail" role="img"
    aria-label={`${CORNER_LABEL[corner]} detail: T/B ${hasTb ? `${val.tb} mm` : "not measured"}, L/R ${hasLr ? `${val.lr} mm` : "not measured"}`}>
    <path className="p2e-d-cu" d={`M${X(0)} ${Y(r)} A${r} ${r} 0 0 ${sweep} ${X(r)} ${Y(0)} L${X(far)} ${Y(0)} L${X(far)} ${Y(far)} L${X(0)} ${Y(far)} Z`} />
    <path className="p2e-d-target" d={`M${X(tLr)} ${Y(far)} L${X(tLr)} ${Y(tTb)} L${X(far)} ${Y(tTb)}`} />
    {hasTb || hasLr ? <path className={`p2e-d-film ${tbOk && lrOk ? "" : "bad"}`} d={`M${X(lr)} ${Y(tb)} L${X(far)} ${Y(tb)} L${X(far)} ${Y(far)} L${X(lr)} ${Y(far)} Z`} /> : null}
    {dim(dx, 0, dx, tb, tbOk, hasTb)}{dim(0, dy, lr, dy, lrOk, hasLr)}
    <text x={X(dx + 1.8)} y={Y(tb / 2) + 1.6} textAnchor={left ? "start" : "end"} className={`p2e-d-val ${!hasTb ? "none" : tbOk ? "good" : "bad"}`}>{hasTb ? val.tb!.toFixed(2) : "T/B"}</text>
    <text x={X(lr + 1.5)} y={Y(dy) + 1.6} textAnchor={left ? "start" : "end"} className={`p2e-d-val ${!hasLr ? "none" : lrOk ? "good" : "bad"}`}>{hasLr ? val.lr!.toFixed(2) : "L/R"}</text>
    {hasTb && hasLr ? <circle cx={X(lr)} cy={Y(tb)} r={1.3} className={`p2e-d-pt ${tbOk && lrOk ? "" : "bad"}`} /> : null}
  </svg>;
}

/* ------------------------------------------------------------------ metrics */

function MetricsCard({ results, settings, tol }: { results: Record<Side, { metrics: Metrics }>; settings: Settings; tol: number }) {
  const bad: string[] = [];
  for (const [side, label] of SIDES) {
    const m = results[side].metrics;
    if (!m.complete) continue;
    for (const c of m.checks.filter((x: { pass: boolean }) => !x.pass)) bad.push(`${label} ${c.corner} ${c.edge === "tb" ? "T/B" : "L/R"}: ${formatNumber(c.value_mm, 2)} mm (${signed(c.deviation_mm)} off target)`);
  }
  return <section className="dpanel"><header className="dpanel-head"><h3>Metrics</h3>
    <span className="hint">targets T/B {formatNumber(n(settings, "pet_target_tb_mm"), 1)} mm, L/R {formatNumber(n(settings, "pet_target_lr_mm"), 1)} mm
      {settings._derived_from_width_mm ? ` (derived from ${settings._derived_from_width_mm} mm film)` : ""}  ·  tolerance {formatNumber(tol, 2)} mm</span></header>
    <div className="dpanel-body"><div className="table-card"><table className="grid"><thead><tr><th>Side</th><th>X-shift (+ right)</th><th>Y-shift (+ down)</th><th>Skew (+ clockwise)</th><th>Result</th></tr></thead>
      <tbody>{SIDES.map(([side, label]) => {
        const m = results[side].metrics;
        return m.complete ? <tr key={side}><td>{label}</td><td className="num">{mm(m.x_shift_mm)}</td><td className="num">{mm(m.y_shift_mm)}</td><td className="num">{signed(m.skew_mrad)} mrad</td>
          <td><span className={`chip chip-${m.pass ? "ok" : "expired"}`}>{m.pass ? "Pass" : "Fail"}</span></td></tr>
          : <tr key={side}><td>{label}</td><td>-</td><td>-</td><td>-</td><td><span className="chip chip-neutral">Incomplete</span></td></tr>;
      })}</tbody></table></div>
      {bad.length ? <div className="p2e-fails">{bad.map((t) => <div key={t} className="p2e-fail">{t}</div>)}</div> : null}</div>
  </section>;
}

function DeltaCard({ data, lot, stage, results, settings, tol }: { data: AbfData; lot: AbfSubstrateLot; stage: Stage; results: Record<Side, { metrics: Metrics }>; settings: Settings; tol: number }) {
  const other: Stage = stage === "output" ? "dummy" : "output";
  const label = (s: Stage) => (s === "output" ? "Lot Output" : "Dummy Panel");
  const rows: Array<[string, Metrics]> = [["Front vs Back (this stage)", pet2edgeDelta(results.front.metrics, results.back.metrics)]];
  for (const [side, sLabel] of SIDES) {
    const om = pet2edgeMetrics({ values: readValues(data, lot.id, other, side), side, settings, tolerance_mm: tol });
    rows.push([`${label(stage)} vs ${label(other)} (${sLabel})`, pet2edgeDelta(results[side].metrics, om)]);
  }
  return <section className="dpanel"><header className="dpanel-head"><h3>Comparisons</h3></header><div className="dpanel-body"><div className="table-card"><table className="grid">
    <thead><tr><th>Comparison</th><th>ΔX</th><th>ΔY</th><th>ΔSkew</th></tr></thead>
    <tbody>{rows.map(([l, d]) => <tr key={l}><td>{l}</td>{d ? <><td className="num">{mm(d.x_shift_mm)}</td><td className="num">{mm(d.y_shift_mm)}</td><td className="num">{signed(d.skew_mrad)} mrad</td></> : <><td>-</td><td>-</td><td>-</td></>}</tr>)}</tbody>
  </table></div></div></section>;
}

/* ================================================================== trend */

type Filter = { days: number; stage: Stage; side: string; project_id: string; buildup_id: string; lot_id: string; include_archived: boolean };
const DEFAULT_FILTER: Filter = { days: 0, stage: "output", side: "", project_id: "", buildup_id: "", lot_id: "", include_archived: true };
const EDGES: Array<[string, string]> = [["T", "Top"], ["B", "Bottom"], ["L", "Left"], ["R", "Right"]];

function Trend({ data }: { data: AbfData }) {
  const theme = useTheme();
  const [f, setF] = useState<Filter>(() => {
    try { return { ...DEFAULT_FILTER, ...JSON.parse(readLS(FILTER_KEY) || "{}") }; } catch { return DEFAULT_FILTER; }
  });
  const set = (patch: Partial<Filter>) => setF((o) => { const next = { ...o, ...patch }; writeLS(FILTER_KEY, JSON.stringify(next)); return next; });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r: any = useMemo(() => {
    const now = Date.now();
    return edgeOffset({ lots: data.substrate_lots, values: data.pet2edge_values, runs: data.usage_runs, pairs: data.roll_pairs, settings: settingsObject(data) }, {
      from_ts: f.days ? now - f.days * 86400000 : null, to_ts: null, stage: f.stage || "output", side: f.side || null,
      project_id: f.project_id || null, buildup_id: f.buildup_id || null, lot_id: f.lot_id || null, include_archived: f.include_archived !== false,
    });
  }, [data, f]);
  const labels = shortLotLabels(data);
  const code = (coll: "projects" | "buildups", id?: string) => (!id || id === "none" ? (coll === "projects" ? "No project" : "No build-up") : String(data[coll].find((x) => x.id === id)?.code ?? id));
  const open = (id: string) => { window.location.hash = shellHash("pet2edge", id); };
  const both = !f.side;
  const sideL = (s: string) => (s === "back" ? "B" : "F");
  const stageLabel = f.stage === "dummy" ? "Dummy Panel" : "Lot Output";
  const pm = (mu: number | null, sd: number | null) => (mu === null ? "-" : `${signed(mu)}${sd === null ? "" : ` ± ${formatNumber(sd, 2)}`} mm`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = r.rows;
  const tol = rows.length ? Math.max(...rows.map((x) => x.tol_mm)) : 0;
  const deps = [r, theme];
  const seg = (label: string, value: string, opts: Array<[string, string]>, on: (v: string) => void) =>
    <div className="segmented" role="radiogroup" aria-label={label}>{opts.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => on(v)}>{l}</button>)}</div>;

  return <>
    <div className="filter-bar an-filters" role="group" aria-label="Filters">
      {seg("Stage", f.stage, STAGES, (v) => set({ stage: v as Stage }))}
      {seg("Side", f.side || "both", [["both", "Both sides"], ...SIDES], (v) => set({ side: v === "both" ? "" : v }))}
      {seg("Date range", String(f.days), [["0", "All"], ["365", "1 y"], ["90", "90 d"]], (v) => set({ days: +v }))}
      <select aria-label="Project" value={f.project_id} onChange={(e) => set({ project_id: e.target.value })}><option value="">All projects</option><option value="none">No project</option>
        {data.projects.map((p) => <option key={p.id} value={p.id}>{String(p.code)}</option>)}</select>
      <select aria-label="Build-up" value={f.buildup_id} onChange={(e) => set({ buildup_id: e.target.value })}><option value="">All build-ups</option><option value="none">No build-up</option>
        {data.buildups.map((b) => <option key={b.id} value={b.id}>{String(b.code)}</option>)}</select>
      <select aria-label="Lot" value={f.lot_id} onChange={(e) => set({ lot_id: e.target.value })}><option value="">All lots</option>
        {[...data.substrate_lots].sort((a, b) => String(b.created_ts || "").localeCompare(String(a.created_ts || ""))).map((l) => <option key={l.id} value={l.id}>{labels[l.id]}</option>)}</select>
      <label className="check"><input type="checkbox" role="switch" checked={f.include_archived} onChange={(e) => set({ include_archived: e.target.checked })} /> Include archived</label>
    </div>
    {!rows.length ? <div className="dempty"><strong>No measured lot matches</strong><p>A lot counts when all 8 values of a side are in for the chosen stage. Widen the filter, or measure a lot on the Measure tab.</p></div> :
      <div className="an-grid">
        <TrendPanel wide title="Shift per lot" kpi={`${r.summary.lots} lots  ·  ${r.summary.n} sides  ·  pass ${formatNumber(r.summary.pass_pct, 0)} %  ·  X ${pm(r.summary.mean_x_mm, r.summary.sd_x_mm)}  ·  Y ${pm(r.summary.mean_y_mm, r.summary.sd_y_mm)}`}
          sub={`${stageLabel}, oldest to newest. Red dots failed. Band: ±${formatNumber(tol, 1)} mm tolerance. Click a point to open that lot.${both ? " F = Front, B = Back." : ""}`}>
          <Chart height={280} label="X and Y shift per lot with the tolerance band" deps={deps} onPick={(i) => open(rows[i].lot_id)} config={() => {
            const dots = (c: string) => rows.map((x) => cssColor(x.pass ? c : "expired"));
            return { type: "line", data: { labels: rows.map((x) => labels[x.lot_id] + (both ? ` ${sideL(x.side)}` : "")), datasets: [
              { label: "+ tolerance", data: rows.map(() => tol), borderColor: cssColor("ok"), borderDash: [5, 5], borderWidth: 1, pointRadius: 0 },
              { label: "- tolerance", data: rows.map(() => -tol), borderColor: cssColor("ok"), borderDash: [5, 5], borderWidth: 1, pointRadius: 0, fill: "-1", backgroundColor: "rgba(47,191,113,.08)" },
              { label: "X shift (+ right)", data: rows.map((x) => x.x_mm), borderColor: cssColor("accent"), pointBackgroundColor: dots("accent"), pointBorderColor: dots("accent"), pointRadius: 4 },
              { label: "Y shift (+ down)", data: rows.map((x) => x.y_mm), borderColor: cssColor("fridge"), pointBackgroundColor: dots("fridge"), pointBorderColor: dots("fridge"), pointRadius: 4 },
            ] }, options: { plugins: { legend: { labels: { filter: (it) => !it.text.includes("tolerance") } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${signed(Number(c.raw))} mm` } } },
              scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } }, y: { title: { display: true, text: "mm" } } } } };
          }} />
        </TrendPanel>

        <TrendPanel title="Pass rate by build-up and project" kpi={`pass ${formatNumber(r.summary.pass_pct, 0)} %  ·  lowest build-up: ${code("buildups", r.by_buildup[0].id)} (${formatNumber(r.by_buildup[0].pass_pct, 0)} %, ${r.by_buildup[0].n} sides)`}>
          {([["By build-up", r.by_buildup, "buildups"], ["By project", r.by_project, "projects"]] as const).map(([title, list, coll]) => <div key={title}><div className="an-subhead">{title}</div>
            <Chart height={200} label={`Pass rate ${title.toLowerCase()}`} deps={deps} config={() => {
              const tone = (p: number) => cssColor(p >= 90 ? "ok" : p >= 70 ? "warning" : "critical");
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              return { type: "bar", data: { labels: list.map((b: any) => code(coll, b.id)), datasets: [{ label: "Pass rate", data: list.map((b: any) => b.pass_pct), backgroundColor: list.map((b: any) => tone(b.pass_pct)) }] },
                options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${formatNumber(Number(c.raw), 0)} %` } } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, max: 100, title: { display: true, text: "% passed" } } } } };
            }} /></div>)}
        </TrendPanel>

        <TrendPanel title="Offset per edge" kpi={(() => { const st = EDGES.filter(([k]) => r.edges[k].offset);
          return st.length ? `steady offset on ${st.map(([k, l]) => `${l.toLowerCase()} ${signed(r.edges[k].mean_mm)} mm`).join(", ")}` : "no steady offset: the deviations scatter around the target"; })()}
          sub="Value minus target at each corner. A mean larger than its σ is a steady offset (adjust the set-up); a wide σ is random placement.">
          <Chart height={220} label="Deviation from target per edge: mean and spread" deps={deps} config={() => ({ type: "bar", data: { labels: EDGES.map(([, l]) => l), datasets: [
            { label: "Spread (mean ± σ)", data: EDGES.map(([k]) => { const s = r.edges[k]; return s.mean_mm === null ? null : [s.mean_mm - (s.sd_mm || 0), s.mean_mm + (s.sd_mm || 0)]; }) as never,
              backgroundColor: EDGES.map(([k]) => cssColor(r.edges[k].offset ? "warning" : "accent")), barPercentage: 0.5 },
            { type: "line" as const, label: "Mean", data: EDGES.map(([k]) => r.edges[k].mean_mm), showLine: false, pointStyle: "rectRot", pointRadius: 6, pointBackgroundColor: cssColor("text"), borderColor: cssColor("text") },
          ] }, options: { scales: { x: { grid: { display: false } }, y: { suggestedMin: -tol, suggestedMax: tol, title: { display: true, text: "mm off target" } } } } })} />
          <div className="table-card"><table className="grid"><thead><tr><th>Edge</th><th className="num">Mean</th><th className="num">σ</th><th className="num">Max |dev|</th><th>Reads as</th></tr></thead>
            <tbody>{EDGES.map(([k, l]) => { const s = r.edges[k]; return <tr key={k}><td>{l}</td><td className="num">{s.mean_mm === null ? "-" : signed(s.mean_mm)}</td>
              <td className="num">{s.sd_mm === null ? "-" : formatNumber(s.sd_mm, 2)}</td><td className="num">{formatNumber(s.max_abs_mm, 2)}</td>
              <td><span className={`chip chip-${s.offset ? "warning" : "neutral"}`}>{s.offset ? "Steady offset" : "Random"}</span></td></tr>; })}</tbody></table></div>
        </TrendPanel>

        <TrendPanel title="Skew per lot" kpi={`mean |skew| ${formatNumber(r.summary.mean_abs_skew_mrad, 2)} mrad`}>
          <Chart height={220} label="Skew per lot" deps={deps} onPick={(i) => open(rows[i].lot_id)} config={() => ({ type: "bar", data: { labels: rows.map((x) => labels[x.lot_id] + (both ? ` ${sideL(x.side)}` : "")),
            datasets: [{ label: "Skew", data: rows.map((x) => x.skew_mrad), backgroundColor: rows.map((x) => cssColor(x.pass ? "accent" : "expired")) }] },
            options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${signed(Number(c.raw))} mrad` } } }, scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } }, y: { title: { display: true, text: "mrad (+ clockwise)" } } } } })} />
        </TrendPanel>

        <DummyPanel r={r} deps={deps} onOpen={open} />

        <TrendPanel wide title="Worst lots" kpi={`${r.summary.n - r.summary.passed} of ${r.summary.n} sides failed`} sub="Largest single corner deviation from target, worst first. Click a lot to open it.">
          <div className="table-card"><table className="grid"><thead><tr><th>Lot</th><th>Build-up</th><th>Side</th><th className="num">Worst</th><th className="num">X</th><th className="num">Y</th><th className="num">Skew</th><th>Result</th></tr></thead>
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            <tbody>{r.worst.map((x: any) => <tr key={`${x.lot_id}-${x.side}`}><td><a className="mono" href={shellHash("pet2edge", x.lot_id)}>{labels[x.lot_id]}</a></td><td>{code("buildups", x.buildup_id)}</td>
              <td>{x.side === "back" ? "Back" : "Front"}</td><td className="num"><strong>{signed(x.worst_dev_mm)}</strong></td><td className="num">{signed(x.x_mm)}</td><td className="num">{signed(x.y_mm)}</td>
              <td className="num">{signed(x.skew_mrad)}</td><td><span className={`chip chip-${x.pass ? "ok" : "expired"}`}>{x.pass ? "Pass" : "Fail"}</span></td></tr>)}</tbody></table></div>
        </TrendPanel>
      </div>}
    <p className="hint">Last measured: {rows.length ? formatTs(rows[rows.length - 1].ts) : "-"}</p>
  </>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function DummyPanel({ r, deps, onOpen }: { r: any; deps: unknown[]; onOpen: (id: string) => void }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d: any[] = r.dummy_vs_output, s = r.summary;
  if (d.length < 2) return <TrendPanel title="Dummy Panel vs Lot Output"><div className="dempty"><strong>Needs lots with both stages measured</strong>
    <p>{d.length} lot side{d.length === 1 ? "" : "s"} so far with both Dummy Panel and Lot Output. Measure both stages on the Measure tab.</p></div></TrendPanel>;
  const lim = Math.max(0.5, Math.max(...d.map((p) => Math.max(Math.abs(p.dummy_x_mm), Math.abs(p.output_x_mm), Math.abs(p.dummy_y_mm), Math.abs(p.output_y_mm)))) * 1.15);
  return <TrendPanel title="Dummy Panel vs Lot Output" kpi={`same pass/fail on ${formatNumber(s.agree_pct, 0)} %  ·  mean |ΔX| ${formatNumber(s.mean_abs_dx_mm, 2)} mm  ·  |ΔY| ${formatNumber(s.mean_abs_dy_mm, 2)} mm  ·  n = ${s.pairs}`}
    sub="On the dashed line the dummy panel predicted the lot exactly. Ignores the stage filter.">
    <Chart height={260} label="Dummy Panel shift against Lot Output shift" deps={deps} onPick={(i) => onOpen(d[i].lot_id)} config={() => ({ type: "scatter", data: { datasets: [
      { label: "X", data: d.map((p) => ({ x: p.dummy_x_mm, y: p.output_x_mm })), backgroundColor: cssColor("accent"), pointRadius: 5 },
      { label: "Y", data: d.map((p) => ({ x: p.dummy_y_mm, y: p.output_y_mm })), backgroundColor: cssColor("fridge"), pointRadius: 5, pointStyle: "rect" },
      { label: "Same result", type: "line" as const, data: [{ x: -lim, y: -lim }, { x: lim, y: lim }], borderColor: cssColor("text-muted"), borderDash: [6, 4], borderWidth: 1, pointRadius: 0 },
    ] }, options: { scales: { x: { type: "linear", min: -lim, max: lim, title: { display: true, text: "Dummy Panel shift, mm" } }, y: { min: -lim, max: lim, title: { display: true, text: "Lot Output shift, mm" } } } } })} />
  </TrendPanel>;
}

function TrendPanel({ title, kpi, sub, wide, children }: { title: string; kpi?: string; sub?: string; wide?: boolean; children: React.ReactNode }) {
  return <section className={`dpanel an-panel ${wide ? "wide" : ""}`}><header className="dpanel-head"><h3>{title}</h3></header>
    <div className="dpanel-body">{kpi ? <div className="chart-kpi num">{kpi}</div> : null}{sub ? <p className="an-sub hint">{sub}</p> : null}{children}</div></section>;
}
