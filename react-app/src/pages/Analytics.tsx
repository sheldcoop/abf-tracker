/**
 * Analytics, ported from legacy js/views/analytics.js + js/analytics.js.
 * Floor life · Material · Logistics, each panel with a CSV export. All maths in domain/abf-domain.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import type { AbfData } from "../types/abf";
import * as AN from "../domain/abf-domain";
import { pairInsights, profileForGrade, settingsObject } from "../domain/insights";
import { shellHash } from "../shell";
import { Chart, cssColor, SERIES } from "../ui/Chart";
import { ExportButton, type Cell } from "../ui/export";
import { useTheme } from "../ui/hooks";
import { formatDate, formatDurationH, formatMetres, formatNumber, formatTs } from "../ui/format";

const DAY_MS = 86400000;
const FILTER_KEY = "abf.analytics.filter";
type Filter = { days: number; from: string | null; to: string | null; grade_id: string; project_id: string; include_archived: boolean; include_legacy: boolean };
const DEFAULT_FILTER: Filter = { days: 90, from: null, to: null, grade_id: "", project_id: "", include_archived: true, include_legacy: false };
type Tab = "floor" | "material" | "logistics";
const TABS: Array<[Tab, string]> = [["floor", "Floor life"], ["material", "Material"], ["logistics", "Logistics"]];
const r1 = (v: any) => (v === null || v === undefined || !Number.isFinite(v) ? "" : Math.round(v * 10) / 10);
const r2 = (v: any) => (v === null || v === undefined || !Number.isFinite(v) ? "" : Math.round(v * 100) / 100);
const ts = (v: any) => (v ? formatTs(v) : "");

/** Builds every metric for a filter once (legacy analytics.js memo), with "now" fixed so a chart and its export agree. */
function useMetrics(data: AbfData, f: Filter) {
  const bundles = useMemo(() => {
    const out: any[] = [];
    const settings = settingsObject(data);
    for (const pair of data.roll_pairs) {
      const profile = profileForGrade(data, pair.grade_id, settings);
      const runs = data.usage_runs.filter((r) => r.pair_id === pair.id);
      for (const roll of data.rolls.filter((r) => r.pair_id === pair.id)) {
        out.push({ roll, pair, profile, periods: data.condition_periods.filter((p) => p.roll_id === roll.id), runs,
          measurements: data.length_measurements.filter((m) => m.roll_id === roll.id) });
      }
    }
    return out;
  }, [data]);
  return useMemo(() => {
    const now = Date.now();
    const s = settingsObject(data);
    const df = {
      now_ts: now, from_ts: f.days ? now - f.days * DAY_MS : f.from ? Date.parse(f.from) : null, to_ts: f.days ? now : f.to ? Date.parse(f.to) + DAY_MS - 1 : now,
      grade_id: f.grade_id || null, project_id: f.project_id || null, include_archived: f.include_archived !== false, include_legacy: !!f.include_legacy,
      warning_pct: s.status_warning_pct, max_room_h_per_thaw: s.max_room_h_per_thaw, settings: s,
    };
    const stock: any[] = [];
    for (const p of pairInsights(data, now)) {
      if (p.pair.archived || !p.has_profile) continue;
      for (const r of p.rolls) stock.push({ grade_id: p.pair.grade_id, pair_id: p.pair.id, roll_id: r.roll_id, remaining_m: r.remaining_m, blocked: r.status.blocked, time_left_h: r.time_left_h === null ? 0 : r.time_left_h });
    }
    const lazy = <T,>(fn: () => T) => { let v: T | undefined; return () => (v ??= fn()); };
    return {
      lifeLost: lazy(() => AN.lifeLostBySource(bundles, df) as any),
      thawCycles: lazy(() => AN.thawCycles(bundles, df) as any),
      lifeAtUse: lazy(() => AN.lifeAtUse(bundles, df) as any),
      expiredWaste: lazy(() => AN.expiredWaste(bundles, df) as any),
      material: lazy(() => AN.materialUse({ runs: data.usage_runs, lots: data.substrate_lots, pairs: data.roll_pairs }, df) as any),
      forecast: lazy(() => AN.stockForecast({ stock, runs: data.usage_runs, pairs: data.roll_pairs }, df) as any),
      bias: lazy(() => AN.calculatorBias(data.length_measurements, df) as any),
      thawToUse: lazy(() => AN.thawToUse(bundles, df) as any),
      roomPerThaw: lazy(() => AN.roomHoursPerThaw(bundles, df) as any),
      slots: lazy(() => AN.slotOccupancy({ pairs: data.roll_pairs, locations: data.locations, audit: data.audit_log }, df) as any),
      activity: lazy(() => AN.activityHeatmap({ periods: data.condition_periods, runs: data.usage_runs }, df) as any),
    };
  }, [data, f, bundles]);
}

export function AnalyticsPage({ data, selectedId }: { data: AbfData; selectedId?: string }) {
  const theme = useTheme();
  const [tab, setTab] = useState<Tab>(TABS.some(([k]) => k === selectedId) ? (selectedId as Tab) : "floor");
  const [f, setF] = useState<Filter>(() => { try { return { ...DEFAULT_FILTER, ...JSON.parse(localStorage.getItem(FILTER_KEY) || "{}") }; } catch { return DEFAULT_FILTER; } });
  const set = (patch: Partial<Filter>) => setF((o) => { const next = { ...o, ...patch }; try { localStorage.setItem(FILTER_KEY, JSON.stringify(next)); } catch { /* */ } return next; });
  const m = useMetrics(data, f);
  const ctx: Ctx = { data, m, theme, f, set };
  return <main className="page-stack analytics">
    <div className="page-title"><div><h2>Analytics</h2><p className="muted">Where floor life goes, how material is used, how the logistics run</p></div></div>
    <Readiness data={data} />
    <FilterBar data={data} f={f} set={set} />
    <div className="tabs" role="tablist">{TABS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "active" : ""}`}
      onClick={() => { setTab(k); history.replaceState(null, "", shellHash("analytics", k)); }}>{label}</button>)}</div>
    <div className="an-grid">
      {tab === "floor" ? <><LifeLost {...ctx} /><Thaw {...ctx} /><LifeAtUse {...ctx} /><Waste {...ctx} /></> : null}
      {tab === "material" ? <><Weekly {...ctx} /><Efficiency {...ctx} /><Forecast {...ctx} /><Bias {...ctx} /></> : null}
      {tab === "logistics" ? <><ThawToUse {...ctx} /><RoomPerThaw {...ctx} /><Slots {...ctx} /><Activity {...ctx} /></> : null}
    </div>
  </main>;
}

type Ctx = { data: AbfData; m: ReturnType<typeof useMetrics>; theme: string; f: Filter; set: (p: Partial<Filter>) => void };

/* ------------------------------------------------------------------ chrome */

function Readiness({ data }: { data: AbfData }) {
  const r: any = AN.dataReadiness(data);
  const item = (ok: boolean, label: string, value: string, hint: string) =>
    <span className={`ready-item ${ok ? "ok" : "low"}`} title={hint}><span className={`led led-${ok ? "ok" : "warning"}`} /> <b className="num">{value}</b> {label}</span>;
  return <div className="ready-strip" role="status" aria-label="What the charts have to work with"><span className="fact-k">Data</span>
    {item(r.periods_normal + r.periods_legacy > 0, "condition moves", String(r.periods_normal + r.periods_legacy), "Real moves, imported ones included. They feed Floor life.")}
    {item(r.runs_normal > 0, "usage runs logged in v2", String(r.runs_normal), `${r.runs_legacy} imported runs carry the lot creation date, not a real time, so time-based charts leave them out.`)}
    {item(r.measurements >= 3, "length measurements", String(r.measurements), "Calculator bias needs measurements with an expected length.")}
    {item(r.lots_with_project > 0, "lots with a project", `${r.lots_with_project}/${r.lots}`, "Set the project with Edit lot to see per-project charts.")}
    {item(r.slot_changes > 0, "slot changes", String(r.slot_changes), "Occupancy over time is rebuilt from these.")}
  </div>;
}

function FilterBar({ data, f, set }: { data: AbfData; f: Filter; set: (p: Partial<Filter>) => void }) {
  const range = f.days ? String(f.days) : "custom";
  return <div className="filter-bar an-filters" role="group" aria-label="Filters">
    <div className="segmented" role="radiogroup" aria-label="Date range">{[["30", "30 d"], ["90", "90 d"], ["365", "1 y"], ["3650", "All"], ["custom", "Custom"]].map(([v, l]) =>
      <button key={v} type="button" role="radio" aria-checked={range === v} className={range === v ? "on" : ""} onClick={() => set({ days: v === "custom" ? 0 : +v })}>{l}</button>)}</div>
    {!f.days ? <span className="an-custom"><input type="date" aria-label="From" value={f.from || ""} onChange={(e) => set({ from: e.target.value || null })} /> <span className="hint">to</span>
      <input type="date" aria-label="To" value={f.to || ""} onChange={(e) => set({ to: e.target.value || null })} /></span> : null}
    <select aria-label="Grade" value={f.grade_id} onChange={(e) => set({ grade_id: e.target.value })}><option value="">All grades</option>{data.abf_grades.map((g) => <option key={g.id} value={g.id}>{String(g.name)}</option>)}</select>
    <select aria-label="Project" value={f.project_id} onChange={(e) => set({ project_id: e.target.value })}><option value="">All projects</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{String(p.code)}</option>)}</select>
    <label className="check"><input type="checkbox" role="switch" checked={f.include_archived} onChange={(e) => set({ include_archived: e.target.checked })} /> Include archived</label>
    <label className="check"><input type="checkbox" role="switch" checked={f.include_legacy} onChange={(e) => set({ include_legacy: e.target.checked })} /> Include legacy data</label>
    <span className="spacer" /><span className="hint">Europe/Vienna</span>
  </div>;
}

function Panel({ title, kpi, sub, wide, empty, exportName, exportRows, children }: {
  title: string; kpi?: string; sub?: string; wide?: boolean; empty?: { title: string; text: string } | null; exportName?: string; exportRows?: () => Cell[][]; children?: React.ReactNode;
}) {
  return <section className={`dpanel an-panel ${wide ? "wide" : ""}`}><header className="dpanel-head"><h3>{title}</h3>{exportRows && !empty ? <ExportButton name={exportName || title} getRows={exportRows} /> : null}</header>
    <div className="dpanel-body">{kpi ? <div className="chart-kpi num">{kpi}</div> : null}{sub ? <p className="an-sub hint">{sub}</p> : null}
      {empty ? <div className="dempty"><strong>{empty.title}</strong><p>{empty.text}</p></div> : children}</div></section>;
}

const names = (data: AbfData) => ({
  grade: (id: any) => String(data.abf_grades.find((g) => g.id === id)?.name ?? (id || "-")),
  project: (id: any) => (!id || id === "none" ? "No project" : String(data.projects.find((p) => p.id === id)?.code ?? id)),
  lot: (id: any) => { const l = data.substrate_lots.find((x) => x.id === id); if (!l) return String(id); const b = l.buildup_id && data.buildups.find((x) => x.id === l.buildup_id); return b ? `${l.name} ${b.code}` : String(l.name); },
});
const needRuns = (data: AbfData) => { const r: any = AN.dataReadiness(data); return { title: "Needs usage runs logged in v2",
  text: `${r.runs_normal} real runs in this range so far. ${r.runs_legacy ? `${r.runs_legacy} imported runs are left out because their dates are the lot creation date; switch on "Include legacy data" to see them anyway.` : ""}` }; };
const histLabels = (h: any[], unit = "") => h.map((b) => (b.to === null ? `≥ ${b.from}${unit}` : b.to - b.from === 1 ? `${b.from}${unit}` : `${b.from}–${b.to - (unit ? 0 : 1)}${unit}`));
const weekLabel = (w: string) => w.slice(5).split("-").reverse().join(".");
const tip = (fmt: (v: number) => string) => ({ tooltip: { callbacks: { label: (c: any) => `${c.dataset.label}: ${fmt(Number(c.raw))}` } } });

/* ------------------------------------------------------------------ floor life */

const SOURCES: Array<[string, string, string]> = [["room_pct", "Room", "room"], ["fridge_pct", "Fridge", "fridge"], ["freezer_pct", "Freezer", "freezer"], ["thaw_pct", "Thaw penalty", "warning"]];

function LifeLost({ data, m, theme, set }: Ctx) {
  const r = m.lifeLost(), s = r.summary, N = names(data);
  if (!r.rows.length) return <Panel wide title="Life lost by source" empty={{ title: "No roll in this range", text: "Widen the date range: a roll counts when it had a condition period in it." }} />;
  const grades = [...r.by_grade].sort((a: any, b: any) => b.total_pct - a.total_pct);
  const top = [...r.rows].sort((a: any, b: any) => b.total_pct - a.total_pct).slice(0, 8);
  return <Panel wide title="Life lost by source"
    kpi={`${s.rolls} rolls  ·  ${formatNumber(s.avg_consumed_pct, 1)} % used on average  ·  biggest: ${s.biggest_source}  ·  thaw penalties ${formatNumber(s.thaw_share_pct, 1)} % of all`}
    sub="Same terms as the floor-life formula, so the four parts add up to each roll's used %. Click a grade to filter by it."
    exportRows={() => [["Pair", "Roll", "Grade", "Room %", "Fridge %", "Freezer %", "Thaw %", "Used %"], ...r.rows.map((x: any) => [x.pair_id, x.position, N.grade(x.grade_id), r2(x.room_pct), r2(x.fridge_pct), r2(x.freezer_pct), r2(x.thaw_pct), r2(x.total_pct)])]}>
    <div className="an-split">
      <Chart height={Math.max(180, 70 + grades.length * 38)} label="Average floor life lost per roll, by grade and source" deps={[r, theme]} onPick={(i) => set({ grade_id: grades[i].grade_id })}
        config={() => ({ type: "bar", data: { labels: grades.map((g: any) => N.grade(g.grade_id)), datasets: SOURCES.map(([k, l, c]) => ({ label: l, stack: "s", data: grades.map((g: any) => g[k]), backgroundColor: cssColor(c) })) },
          options: { indexAxis: "y", plugins: tip((v) => `${formatNumber(v, 1)} %`), scales: { x: { stacked: true, beginAtZero: true, title: { display: true, text: "% of floor life, average per roll" } }, y: { stacked: true, grid: { display: false } } } } })} />
      <Chart height={240} label="Share of all floor life lost, by source" deps={[r, theme]} config={() => ({ type: "doughnut", data: { labels: SOURCES.map(([, l]) => l),
        datasets: [{ label: "Share of all life lost", data: SOURCES.map(([k]) => r.totals[k]), backgroundColor: SOURCES.map(([, , c]) => cssColor(c)) }] },
        options: { plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c: any) => `${c.label}: ${formatNumber((Number(c.raw) / r.totals.total_pct) * 100, 1)} % of all` } } } } })} />
    </div>
    <div className="an-subhead">Rolls that used the most (all rolls in the export)</div>
    <div className="table-card"><table className="grid an-table"><thead><tr>{["Roll", "Grade", "Room", "Fridge", "Freezer", "Thaw", "Used"].map((h, i) => <th key={h} className={i > 1 ? "num" : ""}>{h}</th>)}</tr></thead>
      <tbody>{top.map((x: any) => <tr key={`${x.pair_id}${x.position}`}><td><a className="mono" href={shellHash("roll_pairs", x.pair_id)}>{x.pair_id} {x.position}</a></td><td>{N.grade(x.grade_id)}</td>
        <td className="num">{formatNumber(x.room_pct, 1)}</td><td className="num">{formatNumber(x.fridge_pct, 1)}</td><td className="num">{formatNumber(x.freezer_pct, 1)}</td><td className="num">{formatNumber(x.thaw_pct, 1)}</td>
        <td className="num"><strong>{formatNumber(x.total_pct, 1)} %</strong></td></tr>)}</tbody></table></div>
  </Panel>;
}

function Thaw({ data, m, theme }: Ctx) {
  const r = m.thawCycles(), s = r.summary, N = names(data);
  if (!s.exits) return <Panel title="Thaw cycles per roll" empty={{ title: "No freezer exits in this range", text: "A cycle is a move out of the freezer. Widen the range to see older ones." }} />;
  const max = s.max || 1;
  return <Panel title="Thaw cycles per roll" kpi={`${s.exits} exits  ·  ${formatNumber(s.mean_per_roll, 2)} per roll  ·  most: ${s.max}`}
    exportRows={() => [["Pair", "Roll", "Grade", "Freezer exits", "Thaw penalties"], ...r.rows.map((x: any) => [x.pair_id, x.position, N.grade(x.grade_id), x.exits, x.penalties])]} exportName="Thaw cycles">
    <Chart height={220} label="Rolls by number of freezer exits" deps={[r, theme]} config={() => ({ type: "bar", data: { labels: histLabels(r.histogram), datasets: [{ label: "Rolls", data: r.histogram.map((b: any) => b.count), backgroundColor: cssColor("freezer") }] },
      options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, title: { display: true, text: "freezer exits in the range" } }, y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: "rolls" } } } } })} />
    <div className="an-subhead">Top 10</div>
    <ol className="an-top">{r.top.map((x: any) => <li key={`${x.pair_id}${x.position}`}><a href={shellHash("roll_pairs", x.pair_id)}><span className="mono">{x.pair_id} {x.position}</span>
      <span className="an-top-bar"><i style={{ transform: `scaleX(${x.exits / max})` }} /></span><b className="num">{x.exits}</b>
      <span className="hint">{x.penalties ? `${x.penalties} ${x.penalties === 1 ? "penalty" : "penalties"}` : ""}</span></a></li>)}</ol>
  </Panel>;
}

function LifeAtUse({ data, m, theme }: Ctx) {
  const r = m.lifeAtUse(), s = r.summary, N = names(data);
  if (!s.uses) return <Panel title="Floor life left at use" empty={needRuns(data)} />;
  const labels = r.histogram.map((b: any) => (b.to === null ? "≥ 90 %" : `${b.from}–${b.to} %`));
  return <Panel title="Floor life left at use" kpi={`${s.uses} uses  ·  median ${formatNumber(s.median_pct, 1)} %  ·  ${s.below_warning} at or under the warning threshold (${s.warning_pct} %)`} exportName="Life at use"
    exportRows={() => [["Run time", "Pair", "Roll", "Lot", "Floor life %", "Under warning"], ...r.rows.map((x: any) => [ts(x.run_ts), x.pair_id, x.roll_id, N.lot(x.lot_id), r2(x.pct), x.below_warning ? "yes" : "no"])]}>
    <Chart height={220} label="Floor life left at each use" deps={[r, theme]} config={() => ({ type: "bar", data: { labels, datasets: [{ label: "Rolls used", data: r.histogram.map((b: any) => b.count),
      backgroundColor: r.histogram.map((b: any) => cssColor(b.from < s.warning_pct ? "warning" : "ok")) }] },
      options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, title: { display: true, text: "floor life left when the run started" } }, y: { beginAtZero: true, ticks: { precision: 0 } } } } })} />
  </Panel>;
}

function Waste({ data, m, theme }: Ctx) {
  const r = m.expiredWaste(), s = r.summary, N = names(data);
  if (!s.rolls) return <Panel title="Metres lost to expiry" empty={{ title: "Nothing expired unused", text: "No roll ran out of floor life in this range. Metres lost this way are counted here when it happens." }} />;
  const worst = [...r.by_grade].sort((a: any, b: any) => b.wasted_m - a.wasted_m)[0];
  return <Panel title="Metres lost to expiry" kpi={`${formatMetres(s.wasted_m)} lost  ·  ${s.rolls} rolls ran out of life  ·  worst grade: ${N.grade(worst.grade_id)}`}
    exportRows={() => [["Pair", "Roll", "Grade", "Expired at", "Month", "Metres left then"], ...r.rows.map((x: any) => [x.pair_id, x.roll_id, N.grade(x.grade_id), ts(x.expired_ts), x.month, r1(x.wasted_m)])]}>
    <Chart height={200} label="Metres lost to expiry per month" deps={[r, theme]} config={() => ({ type: "bar", data: { labels: r.by_month.map((x: any) => x.month), datasets: [{ label: "Metres", data: r.by_month.map((x: any) => x.wasted_m), backgroundColor: cssColor("expired") }] },
      options: { plugins: { legend: { display: false }, ...tip(formatMetres) }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, title: { display: true, text: "m" } } } } })} />
    <div className="an-chips">{r.by_grade.map((g: any) => <span key={g.grade_id} className="chip chip-neutral">{N.grade(g.grade_id)}  {formatMetres(g.wasted_m)}</span>)}</div>
  </Panel>;
}

/* ------------------------------------------------------------------ material */

function Weekly({ data, m, theme }: Ctx) {
  const r = m.material(), N = names(data);
  if (!r.summary.runs) return <Panel wide title="Metres per week by project" empty={needRuns(data)} />;
  const projects: string[] = [];
  for (const w of r.weeks) for (const p of Object.keys(w.by_project)) if (!projects.includes(p)) projects.push(p);
  return <Panel wide title="Metres per week by project" kpi={`${formatNumber(r.summary.roll_m, 1)} roll-m  ·  ${r.summary.runs} runs  ·  ${r.by_lot.length} lots`}
    sub="Roll-metres: a run on both rolls uses its length on each, so it counts twice." exportName="Material per lot"
    exportRows={() => [["Lot", "Project", "Runs", "Panels", "Setups", "Film m", "Roll-m", "Panels per m", "Setup overhead %"], ...r.by_lot.map((l: any) => [N.lot(l.lot_id), N.project(l.project_id), l.runs, l.panels, l.setups, r2(l.length_m), r2(l.roll_m), r2(l.panels_per_m), r1(l.setup_overhead_pct)])]}>
    <Chart height={250} label="Roll-metres used per week by project" deps={[r, theme]} onPick={() => { window.location.hash = shellHash("substrate_lots"); }}
      config={() => ({ type: "bar", data: { labels: r.weeks.map((w: any) => weekLabel(w.week)), datasets: projects.map((p, i) => ({ label: N.project(p), stack: "m", data: r.weeks.map((w: any) => w.by_project[p] || 0), backgroundColor: cssColor(SERIES[i % SERIES.length]) })) },
        options: { plugins: tip(formatMetres), scales: { x: { stacked: true, grid: { display: false }, title: { display: true, text: "week starting (Monday)" } }, y: { stacked: true, beginAtZero: true, title: { display: true, text: "roll-metres" } } } } })} />
    <div className="an-subhead">Per lot (top 10; all in the export)</div>
    <div className="table-card"><table className="grid an-table"><thead><tr>{["Lot", "Project", "Runs", "Panels", "Roll-m", "Panels / m", "Setup overhead"].map((h, i) => <th key={h} className={i > 1 ? "num" : ""}>{h}</th>)}</tr></thead>
      <tbody>{r.by_lot.slice(0, 10).map((l: any) => <tr key={l.lot_id}><td><a className="mono" href={shellHash("substrate_lots", l.lot_id)}>{N.lot(l.lot_id)}</a></td><td>{N.project(l.project_id)}</td>
        <td className="num">{l.runs}</td><td className="num">{l.panels}</td><td className="num">{formatNumber(l.roll_m, 1)}</td><td className="num">{l.panels_per_m === null ? "-" : formatNumber(l.panels_per_m, 2)}</td>
        <td className="num">{l.setup_overhead_pct === null ? "-" : `${formatNumber(l.setup_overhead_pct, 1)} %`}</td></tr>)}</tbody></table></div>
  </Panel>;
}

function Efficiency({ data, m, theme }: Ctx) {
  const r = m.material(), N = names(data);
  if (!r.summary.runs) return <Panel title="Panels per metre and setup overhead" empty={needRuns(data)} />;
  const weeks = r.weeks.filter((w: any) => w.length_m > 0);
  return <Panel title="Panels per metre and setup overhead" kpi={`${formatNumber(r.summary.panels_per_m, 2)} panels / m  ·  setup overhead ${formatNumber(r.summary.setup_overhead_pct, 1)} %`} exportName="Efficiency per project"
    exportRows={() => [["Project", "Runs", "Panels", "Film m", "Panels per m", "Setup overhead %"], ...r.by_project.map((p: any) => [N.project(p.project_id), p.runs, p.panels, r2(p.length_m), r2(p.panels_per_m), r1(p.setup_overhead_pct)])]}>
    <Chart height={230} label="Weekly setup overhead and panels per metre" deps={[r, theme]} config={() => ({ type: "line", data: { labels: weeks.map((w: any) => weekLabel(w.week)), datasets: [
      { label: "Setup overhead %", data: weeks.map((w: any) => w.setup_overhead_pct), borderColor: cssColor("warning"), pointBackgroundColor: cssColor("warning"), yAxisID: "y" },
      { label: "Panels per metre", data: weeks.map((w: any) => w.panels_per_m), borderColor: cssColor("accent"), pointBackgroundColor: cssColor("accent"), yAxisID: "y2" }] },
      options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true, title: { display: true, text: "%" } }, y2: { position: "right", beginAtZero: true, grid: { display: false }, title: { display: true, text: "panels / m" } } } } })} />
    <div className="an-chips">{r.by_project.map((p: any) => <span key={p.project_id ?? "none"} className="chip chip-neutral">{N.project(p.project_id)}  {p.panels_per_m === null ? "-" : formatNumber(p.panels_per_m, 2)} panels/m</span>)}</div>
  </Panel>;
}

function Forecast({ data, m }: Ctx) {
  const r = m.forecast(), N = names(data);
  if (!r.rows.length) return <Panel title="Stock run-out forecast" empty={{ title: "No stock", text: "No active roll with a lifetime profile." }} />;
  const rows = [...r.rows].sort((a: any, b: any) => Number(a.weeks_left === null) - Number(b.weeks_left === null) || a.weeks_left - b.weeks_left);
  return <Panel title="Stock run-out forecast" kpi={`${formatMetres(r.summary.usable_m)} usable  ·  ${r.summary.has_usage ? `${formatMetres(r.summary.at_risk_m)} at risk of expiring before use` : "no usage in the last 8 weeks, so no forecast"}`}
    sub="Use = roll-metres per week over the last 8 weeks. At risk: rolls used first-expiring-first at that rate; what is left when a roll's life runs out." exportName="Stock forecast"
    exportRows={() => [["Grade", "Rolls", "Usable m", "Use per week m", "Weeks left", "At risk m"], ...r.rows.map((x: any) => [N.grade(x.grade_id), x.rolls, r1(x.usable_m), r1(x.weekly_m), r1(x.weeks_left), r1(x.at_risk_m)])]}>
    <div className="table-card"><table className="grid an-table"><thead><tr>{["Grade", "Usable m", "Use / week", "Weeks left", "At risk"].map((h, i) => <th key={h} className={i ? "num" : ""}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((x: any) => <tr key={x.grade_id}><td>{N.grade(x.grade_id)}</td><td className="num">{formatNumber(x.usable_m, 1)}</td><td className="num">{x.weekly_m ? `${formatNumber(x.weekly_m, 1)} m` : "no use"}</td>
        <td className="num"><strong>{x.weeks_left === null ? "-" : formatNumber(x.weeks_left, 1)}</strong></td><td className={`num ${x.at_risk_m > 0 ? "an-risk" : ""}`}>{x.at_risk_m === null ? "-" : formatMetres(x.at_risk_m)}</td></tr>)}</tbody></table></div>
  </Panel>;
}

function Bias({ m, theme }: Ctx) {
  const r = m.bias(), s = r.summary;
  if (s.n < 3) return <Panel title="Calculator vs expected length" empty={{ title: "Needs 3 or more measurements", text: `${s.n} measurement${s.n === 1 ? "" : "s"} with an expected length in this range. Each roll-length calculation adds one.` }} />;
  return <Panel title="Calculator vs expected length" kpi={`bias ${s.mean_m >= 0 ? "+" : ""}${formatNumber(s.mean_m, 2)} m  ·  σ ${formatNumber(s.sd_m, 2)} m  ·  n = ${s.n}`} exportName="Calculator bias"
    exportRows={() => [["Time", "Roll", "Measured m", "Expected m", "Difference m"], ...r.rows.map((x: any) => [ts(x.ts), x.roll_id, r2(x.measured_m), r2(x.expected_m), r2(x.delta_m)])]}>
    <Chart height={230} label="Measured minus expected length over time" deps={[r, theme]} config={() => ({ type: "scatter", data: { datasets: [
      { label: "Measured − expected", data: r.rows.map((x: any) => ({ x: Date.parse(x.ts), y: x.delta_m })), backgroundColor: cssColor("accent"), pointRadius: 4 },
      { label: "Mean", type: "line" as const, data: [{ x: Date.parse(r.rows[0].ts), y: s.mean_m }, { x: Date.parse(r.rows[r.rows.length - 1].ts), y: s.mean_m }], borderColor: cssColor("warning"), borderDash: [6, 4], pointRadius: 0 }] },
      options: { scales: { x: { type: "linear", ticks: { callback: (v: any) => formatDate(Number(v)).slice(0, 5) } }, y: { title: { display: true, text: "m" } } } } })} />
  </Panel>;
}

/* ------------------------------------------------------------------ logistics */

function ThawToUse({ data, m, theme }: Ctx) {
  const r = m.thawToUse(), s = r.summary, N = names(data);
  if (!s.exits_used) return <Panel title="Thaw to use" empty={needRuns(data)} />;
  return <Panel title="Thaw to use" kpi={`median ${formatDurationH(s.median_h)}  ·  ${s.exits_used} exits used  ·  ${s.exits_not_used_yet} not used yet`}
    exportRows={() => [["Pair", "Grade", "Freezer exit", "First run", "Hours"], ...r.rows.map((x: any) => [x.pair_id, N.grade(x.grade_id), ts(x.exit_ts), ts(x.run_ts), r1(x.hours)])]}>
    <Chart height={220} label="Hours from freezer exit to first use" deps={[r, theme]} config={() => ({ type: "bar", data: { labels: histLabels(r.histogram, " h"), datasets: [{ label: "Exits", data: r.histogram.map((b: any) => b.count), backgroundColor: cssColor("accent") }] },
      options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, title: { display: true, text: "hours from freezer exit to first run" } }, y: { beginAtZero: true, ticks: { precision: 0 } } } } })} />
  </Panel>;
}

function RoomPerThaw({ data, m, theme }: Ctx) {
  const r = m.roomPerThaw(), s = r.summary, N = names(data);
  if (!s.cycles) return <Panel title="Room hours per thaw" empty={{ title: "No thaw cycles in this range", text: "A cycle runs from a freezer exit to the next freezer entry." }} />;
  const seen = new Set<string>();
  const over = r.rows.filter((x: any) => x.over).sort((a: any, b: any) => b.room_h - a.room_h).filter((x: any) => { const k = `${x.pair_id}|${x.exit_ts}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return <Panel title="Room hours per thaw" kpi={`median ${formatNumber(s.median_h, 1)} h  ·  ${s.over} of ${s.cycles} cycles over ${s.max_h} h`} sub={'The limit is "max room hours per thaw" in Settings > Thresholds.'}
    exportRows={() => [["Pair", "Roll", "Grade", "Freezer exit", "Room h", "Over the limit"], ...r.rows.map((x: any) => [x.pair_id, x.roll_id, N.grade(x.grade_id), ts(x.exit_ts), r1(x.room_h), x.over ? "yes" : "no"])]}>
    <Chart height={220} label="Room hours per thaw cycle" deps={[r, theme]} config={() => ({ type: "bar", data: { labels: histLabels(r.histogram, " h"), datasets: [{ label: "Cycles", data: r.histogram.map((b: any) => b.count),
      backgroundColor: r.histogram.map((b: any) => cssColor(b.from >= s.max_h ? "expired" : "room")) }] },
      options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, title: { display: true, text: "hours in the room per thaw cycle" } }, y: { beginAtZero: true, ticks: { precision: 0 } } } } })} />
    {over.length ? <ul className="an-over">{over.slice(0, 6).map((x: any) => <li key={`${x.pair_id}${x.exit_ts}`}><a href={shellHash("roll_pairs", x.pair_id)}><span className="led led-critical" />
      <span className="mono">{x.pair_id}</span><span className="hint">from {ts(x.exit_ts)}</span><b className="num">{formatNumber(x.room_h, 1)} h</b></a></li>)}</ul> : null}
  </Panel>;
}

function Slots({ data, m, theme }: Ctx) {
  const r = m.slots();
  const locs = data.locations.filter((l) => l.active !== false);
  if (!locs.length) return <Panel title="Slot occupancy" empty={{ title: "No storage location", text: "Add one in Settings > Locations." }} />;
  const locName = (id: string) => String(data.locations.find((l) => l.id === id)?.name ?? id);
  const nowLine = r.current.map((c: any) => `${locName(c.location_id)} ${c.used}/${c.total} (${formatNumber(c.pct, 0)} %)`).join("  ·  ");
  return <Panel title="Slot occupancy" kpi={`now: ${nowLine}`}
    exportRows={() => [["Location", "Slot", "Days occupied"], ...r.slots.map((s: any) => [locName(s.location_id), s.slot_no, s.days_occupied])]}>
    {r.summary.slot_changes ? <Chart height={200} label="Slot occupancy per day" deps={[r, theme]} config={() => ({ type: "line", data: { labels: r.daily.map((d: any) => weekLabel(d.date)),
      datasets: locs.map((l, i) => ({ label: String(l.name), data: r.daily.map((d: any) => d[l.id]), borderColor: cssColor(SERIES[i % SERIES.length]), pointRadius: 0 })) },
      options: { plugins: tip((v) => `${formatNumber(v, 0)} %`), scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 10 } }, y: { beginAtZero: true, max: 100, title: { display: true, text: "% of slots" } } } } })} /> : null}
    {locs.map((l) => {
      const slots = r.slots.filter((s: any) => s.location_id === l.id);
      const max = Math.max(1, ...slots.map((s: any) => s.days_occupied));
      return <div key={l.id}><div className="an-subhead">{String(l.name)}: days occupied per slot (of {r.days})</div>
        <div className="map-grid an-slots" style={{ gridTemplateColumns: `repeat(${Number(l.cols) || 1}, minmax(0, 1fr))` }}>{slots.map((s: any) =>
          <span key={s.slot_no} className={`map-slot an-slot ${s.days_occupied ? "" : "empty"}`} aria-label={`Slot ${s.slot_no}: occupied on ${s.days_occupied} days`}
            style={s.days_occupied ? { ["--heat" as string]: (0.15 + (0.85 * s.days_occupied) / max).toFixed(3) } : undefined}>
            <span className="map-no">{s.slot_no}</span><b className="num">{s.days_occupied}</b></span>)}</div></div>;
    })}
    {!r.summary.slot_changes ? <p className="an-sub hint">Occupancy over time is rebuilt from slot changes in the audit log, and none are recorded yet. Assign slots on the pair page and this fills in.</p> : null}
  </Panel>;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));

function Activity({ m }: Ctx) {
  const r = m.activity(), s = r.summary;
  const [mode, setMode] = useState<"total" | "moves" | "runs">("total");
  if (!s.moves && !s.runs) return <Panel wide title="Activity by hour and weekday" empty={{ title: "No activity logged in v2 in this range", text: "Moves and usage runs recorded in this app appear here (imported history is left out: its times are not real)." }} />;
  const values: number[][] = r[mode];
  let max = 0, peak: [number, number] | null = null;
  values.forEach((row, i) => row.forEach((v, j) => { if (v > max) { max = v; peak = [i, j]; } }));
  const unit = mode === "moves" ? "Moves" : mode === "runs" ? "Runs" : "Events";
  return <Panel wide title="Activity by hour and weekday" kpi={`${s.moves} condition moves  ·  ${s.runs} usage runs  ·  Vienna time`}
    exportRows={() => { const rows: Cell[][] = [["Weekday", "Hour", "Moves", "Runs"]]; DAYS.forEach((d, i) => HOURS.forEach((h, j) => rows.push([d, h, r.moves[i][j], r.runs[i][j]]))); return rows; }}>
    <div className="segmented" role="radiogroup" aria-label="Show">{([["total", "All"], ["moves", "Moves"], ["runs", "Runs"]] as const).map(([v, l]) =>
      <button key={v} type="button" role="radio" aria-checked={mode === v} className={mode === v ? "on" : ""} onClick={() => setMode(v)}>{l}</button>)}</div>
    <div className={`heat ${mode === "runs" ? "c-fridge" : ""}`} role="img" style={{ gridTemplateColumns: `auto repeat(24, minmax(0, 1fr))` }}
      aria-label={`Activity by weekday and hour (Vienna time). ${peak ? `Highest: ${DAYS[peak[0]]} ${HOURS[peak[1]]}, ${max}.` : "No values."}`}>
      <span className="heat-corner" />{HOURS.map((h, i) => <span key={h} className="heat-col">{i % 3 === 0 ? h : ""}</span>)}
      {DAYS.map((d, i) => <span key={d} style={{ display: "contents" }}><span className="heat-row">{d}</span>
        {HOURS.map((h, j) => { const v = values[i][j] || 0; return <span key={h} className={`heat-cell ${v ? "" : "zero"}`} title={`${d} ${h}:00 · ${unit}: ${v}`}
          style={v ? { ["--heat" as string]: (0.18 + (0.82 * v) / max).toFixed(3) } : undefined} />; })}</span>)}
    </div>
  </Panel>;
}
