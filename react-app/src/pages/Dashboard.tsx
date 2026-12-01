/**
 * Dashboard ("Mission Control"), ported from legacy js/views/dashboard.js:
 * KPI tiles · needs-attention list + storage map · stock, usage and edge-offset charts.
 */
import { useMemo } from "react";
import type { AbfData } from "../types/abf";
import { pairInsights, profileForGrade, settingsObject, type PairInsight } from "../domain/insights";
import { pet2edgeMetrics, STATUS_ORDER } from "../domain/abf-domain";
import { shellHash } from "../shell";
import { Chart, cssColor, SERIES } from "../ui/Chart";
import { useNow, useTheme } from "../ui/hooks";
import {
  CONDITION_LABEL, displayStatus, formatDurationH, formatMetres, formatNumber, formatPct, getSetting,
  gradeLabel, pairLotLabel, shortLotLabels, signed, STATUS_LABEL, type DisplayStatus,
} from "../ui/format";

const URGENT_MAX = 8;
const STOCK_STATUSES: DisplayStatus[] = ["ok", "warning", "critical", "expired", "blocked"];
const pairHref = (id: string) => shellHash("roll_pairs", id);

function StatusChip({ status }: { status: DisplayStatus }) {
  return <span className={`chip chip-${status}`}>{status === "blocked" ? "🔒 " : ""}{STATUS_LABEL[status]}</span>;
}

function LifeBar({ pct, status, label }: { pct: number; status: DisplayStatus; label: string }) {
  const w = Math.max(0, Math.min(100, pct));
  return <div className="life-bar" role="meter" aria-label={label} aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100}>
    <i className={`fill-${status}`} style={{ width: `${w}%` }} />
  </div>;
}

function Panel({ title, icon, status, actions, className, children }: {
  title: string; icon: string; status?: DisplayStatus | null; actions?: React.ReactNode; className?: string; children: React.ReactNode;
}) {
  return <section className={`dpanel ${className ?? ""} ${status ? `edge-${status}` : ""}`}>
    <header className="dpanel-head"><h3><span aria-hidden="true">{icon}</span> {title}</h3>{actions}</header>
    <div className="dpanel-body">{children}</div>
  </section>;
}

function Empty({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return <div className="dempty"><strong>{title}</strong>{text ? <p>{text}</p> : null}{action}</div>;
}

/** Floor-life % and time left of the worst roll, moved forward to `now` (legacy summaries.livePct / liveTimeLeftH). */
function live(s: PairInsight & { profile: Record<string, number> | null; computedAt: number }, now: number) {
  const elapsedH = Math.max(0, (now - s.computedAt) / 3600000);
  const time = Math.max(0, s.time_left_h - elapsedH);
  const roll = s.rolls.find((r: { roll_id: string }) => r.roll_id === s.worst_roll_id);
  const max = s.profile && roll?.condition ? s.profile[`${roll.condition}_max_h`] : 0;
  const pct = max > 0 ? Math.max(0, s.pct - (elapsedH / max) * 100) : s.pct;
  return { time, pct };
}

function whyText(s: PairInsight): string {
  const why: string[] = [];
  if (s.expired) why.push("floor life used up");
  else if (s.status === "warning" || s.status === "critical") why.push(`${formatPct(s.pct)} floor life`);
  if (s.blocked_by_length) why.push("too short to use");
  if (s.negative) why.push("negative length");
  else if (s.low_length) why.push(`${formatMetres(s.length_m)} left`);
  return why.join(" · ");
}

function worstOf(list: PairInsight[]): DisplayStatus {
  if (list.some((s) => s.expired)) return "expired";
  let worst = "ok";
  for (const s of list) if (STATUS_ORDER.indexOf(s.status) > STATUS_ORDER.indexOf(worst)) worst = s.status;
  return worst as DisplayStatus;
}

export function DashboardPage({ data }: { data: AbfData }) {
  const now = useNow(1000);
  const theme = useTheme();
  // Summaries are rebuilt once a minute (status changes); the countdowns move every second.
  const minute = Math.floor(now / 60000);
  const list = useMemo(() => {
    const at = Date.now();
    const settings = settingsObject(data);
    return pairInsights(data, at).filter((s) => !s.pair.archived).map((s) => ({
      ...s, computedAt: at, profile: profileForGrade(data, s.pair.grade_id, settings) as Record<string, number> | null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, minute]);

  if (!data.roll_pairs.length) {
    return <main className="page-stack dash">
      <PageHead sub="Floor life, stock and centering at a glance" />
      <Panel title="Getting started" icon="▦">
        <Empty title="Nothing to show yet" text="Register a roll pair, and its floor life, stock and alerts appear here."
          action={<a className="btn" href={shellHash("roll_pairs")}>Go to Roll Pairs</a>} />
      </Panel>
    </main>;
  }

  return <main className="page-stack dash">
    <PageHead sub={`${list.length} active pair${list.length === 1 ? "" : "s"}  ·  live`} />
    <Kpis data={data} list={list} />
    <div className="dash-row dash-row-main">
      <Urgent data={data} list={list} now={now} />
      <StorageMap data={data} list={list} now={now} />
    </div>
    <div className="dash-row dash-row-charts">
      <StockChart data={data} list={list} theme={theme} />
      <UsageChart data={data} theme={theme} />
      <TrendChart data={data} theme={theme} />
    </div>
  </main>;
}

function PageHead({ sub }: { sub: string }) {
  return <div className="page-title"><div><h2>Dashboard</h2><p className="muted">{sub}</p></div></div>;
}

function Kpis({ data, list }: { data: AbfData; list: PairInsight[] }) {
  const c = { active: list.length, ok: 0, warning: 0, critical: 0, blocked: 0, expired: 0, low: 0 };
  for (const s of list) {
    if (s.status === "ok") c.ok++;
    if (s.status === "warning") c.warning++;
    if (s.status === "critical") c.critical++;
    if (s.status === "blocked") c.blocked++;
    if (s.expired) c.expired++;
    if (s.low_length) c.low++;
  }
  const tiles: Array<{ label: string; value: number; status?: DisplayStatus; icon: string; href: string; sub: string }> = [
    { label: "Active pairs", value: c.active, icon: "◫", href: shellHash("roll_pairs"), sub: `${c.ok} OK` },
    { label: "Warning", value: c.warning, status: "warning", icon: "⚠", href: shellHash("roll_pairs", undefined, { status: "warning" }), sub: `at or under ${getSetting(data, "status_warning_pct", 25)} %` },
    { label: "Critical", value: c.critical, status: "critical", icon: "⚠", href: shellHash("roll_pairs", undefined, { status: "critical" }), sub: `at or under ${getSetting(data, "status_critical_pct", 10)} %` },
    { label: "Expired", value: c.expired, status: "expired", icon: "⏱", href: shellHash("roll_pairs", undefined, { status: "blocked" }), sub: "floor life used up" },
    { label: "Blocked", value: c.blocked - c.expired, status: "blocked", icon: "🔒", href: shellHash("roll_pairs", undefined, { status: "blocked" }), sub: "too short to use" },
    { label: "Low length", value: c.low, status: "warning", icon: "📏", href: shellHash("roll_pairs", undefined, { status: "low_length" }), sub: `under ${getSetting(data, "low_length_warning_m", 5)} m` },
  ];
  return <div className="dash-kpis">{tiles.map((t) =>
    <a key={t.label} href={t.href} className={`kpi-tile ${t.status ? `kpi-${t.status}` : ""} ${t.value === 0 ? "is-zero" : ""}`}>
      <span className="kpi-icon" aria-hidden="true">{t.icon}</span>
      <span className="kpi-label">{t.label}</span>
      <strong className="kpi-value num">{t.value}</strong>
      <span className="kpi-sub">{t.sub}</span>
    </a>)}
  </div>;
}

type LiveInsight = PairInsight & { profile: Record<string, number> | null; computedAt: number };

function Urgent({ data, list, now }: { data: AbfData; list: LiveInsight[]; now: number }) {
  const urgent = list.filter((s) => s.has_profile && (s.status !== "ok" || s.low_length))
    .sort((a, b) => (a.expired !== b.expired ? (a.expired ? -1 : 1) : a.time_left_h - b.time_left_h));
  return <Panel title="Needs attention" icon="⏱" className="dash-urgent" status={urgent.length ? worstOf(urgent) : null}
    actions={<a className="btn btn-sm" href={shellHash("roll_pairs")}>All pairs</a>}>
    {!urgent.length ? <Empty title="Everything is fine" text="No pair is in warning, critical, expired, blocked or low on length." /> : <>
      <div className="urgent-list" role="list">{urgent.slice(0, URGENT_MAX).map((s) => {
        const st = displayStatus(s);
        const l = live(s, now);
        const lot = pairLotLabel(data, s.pair);
        return <a key={s.pair.id} className={`urgent-row row-${st}`} href={pairHref(s.pair.id)} role="listitem">
          <span className={`led led-${st}`} aria-hidden="true" />
          <div className="urgent-who"><div className="urgent-lot">{lot}</div><div className="urgent-sub">{gradeLabel(data, s.pair)}  ·  {s.pair.id}</div></div>
          <div className="urgent-life"><LifeBar pct={l.pct} status={st} label={`Floor life of ${lot}`} /><div className="urgent-why">{whyText(s)}</div></div>
          <div className="urgent-right"><span className="urgent-time num">{formatDurationH(l.time)}</span>
            {s.condition ? <span className={`urgent-cond cond-${s.condition}`}>in {CONDITION_LABEL[s.condition].toLowerCase()}</span> : null}</div>
          <StatusChip status={st} />
        </a>;
      })}</div>
      {urgent.length > URGENT_MAX ? <a className="urgent-more" href={shellHash("roll_pairs")}>and {urgent.length - URGENT_MAX} more on Roll Pairs</a> : null}
    </>}
  </Panel>;
}

function StorageMap({ data, list, now }: { data: AbfData; list: LiveInsight[]; now: number }) {
  if (!getSetting(data, "slots_enabled", true)) {
    return <Panel title="Storage map" icon="▦" className="dash-map"><Empty title="Slots are switched off" text="Turn storage locations back on in Settings to see the map." /></Panel>;
  }
  const locations = data.locations.filter((l) => l.active !== false);
  if (!locations.length) {
    return <Panel title="Storage map" icon="▦" className="dash-map"><Empty title="No storage location yet" text="Add a location with its slot grid in Settings." /></Panel>;
  }
  const bySlot = new Map<string, LiveInsight>();
  for (const s of list) if (s.pair.location_id && s.pair.slot_no) bySlot.set(`${s.pair.location_id}#${s.pair.slot_no}`, s);
  return <Panel title="Storage map" icon="▦" className="dash-map">
    {locations.map((loc) => {
      const rows = Number(loc.rows) || 0, cols = Number(loc.cols) || 1, total = rows * cols;
      const cells = Array.from({ length: total }, (_, i) => i + 1);
      const used = cells.filter((n) => bySlot.has(`${loc.id}#${n}`)).length;
      return <div className="map-loc" key={loc.id}>
        <div className="map-head"><b>{String(loc.name ?? loc.id)}</b>
          {loc.condition ? <span className={`cond-badge cond-${loc.condition}`}>{CONDITION_LABEL[String(loc.condition)]}</span> : null}
          <span className="map-occ num">{used} / {total} used</span></div>
        <div className="map-grid" role="grid" aria-label={String(loc.name ?? loc.id)} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {cells.map((n) => {
            const s = bySlot.get(`${loc.id}#${n}`);
            if (!s) return <div key={n} className="map-slot empty" aria-label={`Slot ${n}, empty`}><span className="map-no">{n}</span></div>;
            const st = displayStatus(s);
            const l = live(s, now);
            const lot = pairLotLabel(data, s.pair);
            const tip = [`Slot ${n}: ${lot}`, `Pair ${s.pair.id}`, `Grade ${gradeLabel(data, s.pair)}`,
              `Time left ${formatDurationH(l.time)}${s.condition ? ` in ${CONDITION_LABEL[s.condition].toLowerCase()}` : ""}`,
              `Floor life ${formatPct(l.pct)}`, `Length ${formatMetres(s.length_m)}`].join("\n");
            return <a key={n} className={`map-slot slot-${st}`} href={pairHref(s.pair.id)} title={tip} aria-label={`Slot ${n}, ${lot}, ${STATUS_LABEL[st]}`}>
              <span className="map-no">{n}</span><span className="map-pair">{s.pair.id.replace(/^ABF-/, "")}</span><span className="map-pct num">{Math.round(l.pct)}%</span>
            </a>;
          })}
        </div>
      </div>;
    })}
    {!bySlot.size ? <p className="map-note">No pair is assigned to a slot yet. Slots are set on the pair page.</p> : null}
  </Panel>;
}

function ChartPanel({ title, icon, summary, actions, children }: { title: string; icon: string; summary: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return <Panel title={title} icon={icon} className="dash-chart" actions={actions}><div className="chart-kpi num">{summary}</div>{children}</Panel>;
}

function StockChart({ data, list, theme }: { data: AbfData; list: PairInsight[]; theme: string }) {
  const byGrade: Record<string, Record<string, number>> = {};
  for (const s of list) {
    const name = String(data.abf_grades.find((g) => g.id === s.pair.grade_id)?.name ?? "Unknown");
    const g = (byGrade[name] ??= { total: 0 });
    const st = displayStatus(s);
    g[st] = (g[st] || 0) + s.length_m;
    g.total += s.length_m;
  }
  const names = Object.keys(byGrade).sort((a, b) => byGrade[b].total - byGrade[a].total);
  const total = names.reduce((t, n) => t + byGrade[n].total, 0);
  return <ChartPanel title="Stock by grade" icon="▤" summary={`${formatNumber(total, 1)} m in ${list.length} pairs`}>
    {!names.length || total <= 0 ? <Empty title="No stock to show" /> :
      <Chart height={Math.max(180, 56 + names.length * 34)} label="Remaining metres by grade and status" deps={[data, list.length, theme]}
        onPick={() => { window.location.hash = shellHash("roll_pairs"); }}
        config={() => ({
          type: "bar",
          data: { labels: names, datasets: STOCK_STATUSES.map((st) => ({
            label: STATUS_LABEL[st], stack: "m", data: names.map((n) => byGrade[n][st] || 0), backgroundColor: cssColor(st),
          })).filter((d) => d.data.some((v) => v > 0)) },
          options: { indexAxis: "y", scales: { x: { stacked: true, beginAtZero: true, title: { display: true, text: "metres remaining" } }, y: { stacked: true, grid: { display: false } } },
            plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${formatMetres(Number(c.raw))}` } } } },
        })} />}
  </ChartPanel>;
}

/** Monday 00:00 local time of the week holding d. */
function startOfWeek(d: Date) {
  const day = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
}

function UsageChart({ data, theme }: { data: AbfData; theme: string }) {
  const monday = startOfWeek(new Date());
  const weeks = Array.from({ length: 12 }, (_, k) => {
    const from = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - (11 - k) * 7);
    return { from: from.getTime(), to: from.getTime() + 7 * 86400000,
      label: `${String(from.getDate()).padStart(2, "0")}.${String(from.getMonth() + 1).padStart(2, "0")}` };
  });
  const projects: Record<string, number[]> = {};
  let total = 0;
  for (const run of data.usage_runs) {
    if (run.voided || !run.run_ts) continue;
    const ts = Date.parse(String(run.run_ts));
    const w = weeks.findIndex((wk) => ts >= wk.from && ts < wk.to);
    if (w === -1) continue;
    const lot = data.substrate_lots.find((l) => l.id === run.lot_id);
    const project = lot?.project_id ? data.projects.find((p) => p.id === lot.project_id) : undefined;
    const key = project ? String(project.code ?? project.name ?? project.id) : "No project";
    (projects[key] ??= weeks.map(() => 0))[w] += Number(run.length_used_m) || 0;
    total += Number(run.length_used_m) || 0;
  }
  const keys = Object.keys(projects).sort();
  return <ChartPanel title="Usage, last 12 weeks" icon="▥" summary={`${formatNumber(total, 1)} m used`}>
    {!keys.length ? <Empty title="No usage in the last 12 weeks" text="Usage runs are added from a lot or from a pair." /> :
      <Chart height={240} label="Metres used per week by project" deps={[data, theme]}
        onPick={() => { window.location.hash = shellHash("substrate_lots"); }}
        config={() => ({
          type: "bar",
          data: { labels: weeks.map((w) => w.label), datasets: keys.map((k, i) => ({ label: k, data: projects[k], stack: "m", backgroundColor: cssColor(SERIES[i % SERIES.length]) })) },
          options: { scales: { x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 10 } },
            y: { stacked: true, beginAtZero: true, title: { display: true, text: "m per week" } } },
            plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${formatMetres(Number(c.raw))}` } } } },
        })} />}
  </ChartPanel>;
}

function TrendChart({ data, theme }: { data: AbfData; theme: string }) {
  const settings = settingsObject(data);
  const points = [...data.substrate_lots].sort((a, b) => String(a.created_ts || "").localeCompare(String(b.created_ts || ""))).map((lot) => {
    const tol = typeof lot.pet_tolerance_mm === "number" ? lot.pet_tolerance_mm : settings.pet_default_tol_mm;
    const values: Record<string, Record<string, number>> = { TL: {}, TR: {}, BL: {}, BR: {} };
    for (const v of data.pet2edge_values) {
      if (v.voided || v.lot_id !== lot.id || v.stage !== "output" || v.side !== "front") continue;
      if (values[String(v.corner)]) values[String(v.corner)][String(v.edge)] = Number(v.value_mm);
    }
    const m = pet2edgeMetrics({ values, side: "front", settings, tolerance_mm: tol });
    return m.complete ? { lot, x: m.x_shift_mm as number, y: m.y_shift_mm as number, pass: m.pass as boolean } : null;
  }).filter((p): p is NonNullable<typeof p> => p !== null).slice(-12);
  const fails = points.filter((p) => !p.pass).length;
  const short = shortLotLabels(data);
  return <ChartPanel title="Edge Offset trend" icon="⌖"
    summary={points.length ? `${points.length} lots  ·  ${fails ? `${fails} failed` : "all passed"}` : "no data"}
    actions={<a className="btn btn-sm" href={shellHash("pet2edge")}>Open trend</a>}>
    {points.length < 2 ? <Empty title="Not enough centering data" text={`The trend needs at least 2 measured lots (front, lot output). ${points.length ? "1 so far." : "None yet."}`} /> :
      <Chart height={240} label="Edge Offset X and Y shift of the latest lots" deps={[data, theme]}
        onPick={(i) => { window.location.hash = shellHash("pet2edge", points[i].lot.id); }}
        config={() => {
          const danger = cssColor("expired");
          const dots = (ok: string) => points.map((p) => (p.pass ? cssColor(ok) : danger));
          return {
            type: "line",
            data: { labels: points.map((p) => short[p.lot.id]), datasets: [
              { label: "X shift", data: points.map((p) => p.x), borderColor: cssColor("accent"), pointBackgroundColor: dots("accent"), pointBorderColor: dots("accent") },
              { label: "Y shift", data: points.map((p) => p.y), borderColor: cssColor("fridge"), pointBackgroundColor: dots("fridge"), pointBorderColor: dots("fridge") },
            ] },
            options: { scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 10 } }, y: { title: { display: true, text: "mm" } } },
              plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${signed(Number(c.raw))} mm` } } } },
          };
        }} />}
  </ChartPanel>;
}
