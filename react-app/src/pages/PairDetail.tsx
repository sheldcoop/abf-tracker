/**
 * Pair detail, ported from legacy js/views/pairs.js (renderDetail and its tabs).
 * Rail of all pairs · header actions · floor-life card · roll cards · timeline ·
 * Condition History / Usage & Length / Changes tabs. Dialogs live in PairDialogs.tsx.
 */
import { useEffect, useMemo, useState } from "react";
import type { AbfData, AbfRoll, AbfRollPair } from "../types/abf";
import { pairInsights, profileForGrade, settingsObject, type PairInsight } from "../domain/insights";
import { consumedFraction, floorLifePct, hoursBetween, openPeriod, periodImpactRoomH, remainingLengthM, toMs } from "../domain/abf-domain";
import { shellHash } from "../shell";
import { useStore } from "../store/StoreContext";
import { useNow } from "../ui/hooks";
import {
  CONDITION_LABEL, countdownParts, displayStatus, formatDate, formatDurationH, formatMetres, formatNumber, formatPct, formatTs,
  gradeLabel, pairLotLabel, POSITION_LABEL, rollsLabel, STATUS_LABEL, type DisplayStatus,
} from "../ui/format";
import { CondBadge, StatusChip } from "./RollPairs";
import { CalculatorDialog, RunDialog } from "./LotDialogs";
import { CorrectPeriodDialog, EditPairDialog, MoveDialog, PairingDialog, ReasonDialog, RestoreDialog, SlotDialog } from "./PairDialogs";

type Profile = Record<string, number | string | boolean | null> & { id: string; name: string };
type Summary = PairInsight & { computedAt: number; profile: Profile | null };
type RollSummary = Summary["rolls"][number];

const RAIL_KEY = "abf.rail_hidden";
const readRailHidden = () => { try { return localStorage.getItem(RAIL_KEY) === "1"; } catch { return false; } };

/** One roll's figures moved forward to `now` (legacy summaries.liveRoll). */
function liveRoll(s: Summary, rollId: string, now: number) {
  const r = s.rolls.find((x: RollSummary) => x.roll_id === rollId);
  if (!r) return null;
  const p = s.profile;
  const dt = Math.max(0, (now - s.computedAt) / 3600000);
  const max = p && r.condition ? Number(p[`${r.condition}_max_h`]) : 0;
  if (!(max > 0)) return { time_left_h: r.time_left_h || 0, pct: r.pct, room_eq_h: r.room_eq_h || 0 };
  return {
    time_left_h: Math.max(0, (r.time_left_h || 0) - dt),
    pct: Math.max(0, r.pct - (dt / max) * 100),
    room_eq_h: Math.max(0, (r.room_eq_h || 0) - (dt * Number(p!.room_max_h)) / max),
  };
}

function useSummaries(data: AbfData, now: number) {
  const minute = Math.floor(now / 60000);
  return useMemo(() => {
    const at = Date.now();
    const settings = settingsObject(data);
    return new Map(pairInsights(data, at).map((s) => [s.pair.id, {
      ...s, computedAt: at, profile: profileForGrade(data, s.pair.grade_id, settings) as Profile | null,
    } as Summary]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, minute]);
}

const periodsOf = (data: AbfData, rollId: string) => data.condition_periods.filter((p) => p.roll_id === rollId);

type Open =
  | { kind: "move"; rollId?: string } | { kind: "edit" } | { kind: "slot" } | { kind: "pairing" } | { kind: "archive" } | { kind: "restore" }
  | { kind: "run" } | { kind: "calc"; rollId: string; expected: number }
  | { kind: "correct"; periodId: string } | { kind: "voidPeriod"; periodId: string } | { kind: "voidRun"; runId: string } | null;

export function PairDetail({ data, pairId }: { data: AbfData; pairId: string }) {
  const now = useNow(1000);
  const summaries = useSummaries(data, now);
  const { run, toast } = useStore();
  const [open, setOpen] = useState<Open>(null);
  const [tab, setTab] = useState<"history" | "usage" | "changes">("history");
  const [railHidden, setRailHidden] = useState(readRailHidden);
  const [drawer, setDrawer] = useState(false);

  const pair = data.roll_pairs.find((p) => p.id === pairId);
  // "m" anywhere on the page opens Move (legacy shortcut)
  useEffect(() => {
    const onMove = () => { if (pair && !pair.archived) setOpen((o) => o ?? { kind: "move" }); };
    window.addEventListener("abf:shortcut-move", onMove);
    return () => window.removeEventListener("abf:shortcut-move", onMove);
  }, [pair]);
  if (!pair) {
    return <main className="page-stack"><div className="dempty"><strong>Pair not found</strong>
      <p>No roll pair with ID "{pairId}". It may have been deleted.</p><a className="btn" href={shellHash("roll_pairs")}>Back to list</a></div></main>;
  }
  const rolls = data.rolls.filter((r) => r.pair_id === pair.id);
  const s = summaries.get(pair.id)!;
  const profile = s.profile;
  const status: DisplayStatus = profile ? displayStatus(s) : "neutral";
  const close = () => setOpen(null);
  const toggleRail = () => {
    if (window.matchMedia?.("(max-width: 1100px)").matches) return setDrawer(!drawer);
    const next = !railHidden;
    setRailHidden(next);
    try { localStorage.setItem(RAIL_KEY, next ? "1" : "0"); } catch { /* private mode */ }
  };
  const railShown = drawer || !railHidden;

  return <div className={`pair-layout ${railHidden ? "rail-hidden" : ""} ${drawer ? "drawer-open" : ""}`}>
    <Rail data={data} current={pair} summaries={summaries} now={now} onClose={() => setDrawer(false)} />
    <div className="drawer-scrim" onClick={() => setDrawer(false)} />
    <main className="pair-detail page-stack">
      <div className="detail-topbar"><a className="back-link" href={shellHash("roll_pairs")}>‹ All pairs</a><span className="spacer" />
        <button type="button" className="btn btn-sm rail-toggle" aria-pressed={railShown} onClick={toggleRail}>{railShown ? "✕ Hide list" : "☰ Show list"}</button></div>

      <div className="pair-detail-head">
        <h1 className="pair-title">{pairLotLabel(data, pair)}</h1>
        <span className="pair-id-chip" title="The pair ID used in the audit trail">{pair.id}</span>
        <StatusChip status={status} />
        {pair.archived ? <span className="archived-badge">ARCHIVED</span> : null}
        {s.split ? <span className="split-badge" title="The two rolls are in different conditions">SPLIT</span> : null}
        <span className="spacer" />
        <div className="head-actions">{!pair.archived ? <>
          <button type="button" className="btn-primary" title="Move the pair (m)" onClick={() => setOpen({ kind: "move" })}>⇄ Move</button>
          <button type="button" className="btn" onClick={() => setOpen({ kind: "edit" })}>✎ Edit pair</button>
          <button type="button" className="btn" onClick={() => setOpen({ kind: "slot" })}>▦ {pair.slot_no ? `Slot ${pair.slot_no}` : "Slot"}</button>
          <button type="button" className="btn" title="Swap, unpair or re-pair" onClick={() => setOpen({ kind: "pairing" })}>⟲ Pairing</button>
          <button type="button" className="btn-danger" onClick={() => setOpen({ kind: "archive" })}>Archive</button>
        </> : <button type="button" className="btn-primary" onClick={() => setOpen({ kind: "restore" })}>Restore</button>}</div>
      </div>

      <LinkedLotChips data={data} pair={pair} onVoid={(runId) => setOpen({ kind: "voidRun", runId })} onLink={() => setOpen({ kind: "run" })} />
      <StatusHero data={data} pair={pair} rolls={rolls} s={s} now={now} />
      <div className="roll-cols">{rolls.map((roll) =>
        <RollCard key={roll.id} roll={roll} pair={pair} s={s} now={now} onMove={() => setOpen({ kind: "move", rollId: roll.id })} />)}</div>
      <Timeline data={data} rolls={rolls} profile={profile} now={now} />

      <div className="tabs" role="tablist">
        {([["history", "Condition History"], ["usage", "Usage & Length"], ["changes", "Changes"]] as const).map(([key, label]) =>
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tab ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}>{label}</button>)}
      </div>
      <div className="tab-body">
        {tab === "history" ? <HistoryTab data={data} rolls={rolls} profile={profile} now={now}
          onCorrect={(id) => setOpen({ kind: "correct", periodId: id })} onVoid={(id) => setOpen({ kind: "voidPeriod", periodId: id })} /> : null}
        {tab === "usage" ? <UsageTab data={data} pair={pair} rolls={rolls} onVoidRun={(id) => setOpen({ kind: "voidRun", runId: id })} onLink={() => setOpen({ kind: "run" })} onMeasure={(rollId, expected) => setOpen({ kind: "calc", rollId, expected })} /> : null}
        {tab === "changes" ? <ChangesTab data={data} pair={pair} rolls={rolls} /> : null}
      </div>
    </main>

    {open?.kind === "move" ? <MoveDialog data={data} pair={pair} rollId={open.rollId} onClose={close} /> : null}
    {open?.kind === "run" ? <RunDialog data={data} pair={pair} onClose={close} /> : null}
    {open?.kind === "calc" ? <CalculatorDialog data={data} roll={rolls.find((r) => r.id === open.rollId)!} pair={pair} expected={open.expected} onClose={close} /> : null}
    {open?.kind === "edit" ? <EditPairDialog data={data} pair={pair} rolls={rolls} onClose={close} /> : null}
    {open?.kind === "slot" ? <SlotDialog data={data} pair={pair} onClose={close} /> : null}
    {open?.kind === "pairing" ? <PairingDialog data={data} pair={pair} rolls={rolls} onClose={close} /> : null}
    {open?.kind === "restore" ? <RestoreDialog pair={pair} onClose={close} /> : null}
    {open?.kind === "correct" ? <CorrectPeriodDialog period={data.condition_periods.find((p) => p.id === open.periodId)!} onClose={close} /> : null}
    {open?.kind === "archive" ? <ReasonDialog title={`Archive pair ${pair.id}`} confirmLabel="Archive" danger onClose={close}
      message="Open periods will be closed. The pair is hidden from the default list but can be restored."
      onConfirm={async (reason) => { await run((st) => st.archivePair({ pair_id: pair.id, reason })); toast("success", `${pair.id} archived.`); window.location.hash = shellHash("roll_pairs"); }} /> : null}
    {open?.kind === "voidPeriod" ? (() => {
      const p = data.condition_periods.find((x) => x.id === open.periodId)!;
      return <ReasonDialog title="Void period" confirmLabel="Void" danger onClose={close}
        message={`This will hide the ${CONDITION_LABEL[String(p.condition)]} period starting ${formatTs(p.start_ts)} from floor-life calculations. It is never deleted.`}
        onConfirm={async (reason) => { await run((st) => st.voidPeriod({ period_id: p.id, reason })); toast("success", "Period voided."); }} />;
    })() : null}
    {open?.kind === "voidRun" ? (() => {
      const r = data.usage_runs.find((x) => x.id === open.runId)!;
      return <ReasonDialog title="Void usage run" confirmLabel="Void run" danger onClose={close}
        message={`The ${formatMetres(Number(r.length_used_m))} will be given back to the rolls. The run is hidden, never deleted.`}
        onConfirm={async (reason) => { await run((st) => st.voidRecord("usage_runs", r.id, reason)); toast("success", "Run voided."); }} />;
    })() : null}
  </div>;
}

/* ------------------------------------------------------------------ rail */

function Rail({ data, current, summaries, now, onClose }: { data: AbfData; current: AbfRollPair; summaries: Map<string, Summary>; now: number; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const query = q.trim().toLowerCase();
  const rows = data.roll_pairs.filter((p) => {
    if (p.id !== current.id && (archived ? !p.archived : p.archived)) return false;
    if (!query) return true;
    const lots = data.rolls.filter((r) => r.pair_id === p.id).map((r) => r.supplier_lot_no).join(" ");
    return `${p.id} ${lots} ${gradeLabel(data, p)}`.toLowerCase().includes(query);
  }).map((p) => summaries.get(p.id)!);
  const groups: Array<[string | null, string]> = [["room", "Room"], ["fridge", "Fridge"], ["freezer", "Freezer"], [null, "No condition"]];
  let shown = 0;
  return <aside className="pair-rail" aria-label="All roll pairs" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
    <div className="rail-head"><input type="search" className="rail-search" placeholder="Search pairs..." aria-label="Search pairs" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="rail-archived"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Archived</label></div>
    <div className="rail-groups">
      {groups.map(([key, label]) => {
        const mine = rows.filter((r) => (r.condition ?? null) === key).sort((a, b) => a.time_left_h - b.time_left_h);
        if (!mine.length) return key === null ? null : <div key={label} className="rail-group empty"><span className="rail-group-name">{label}</span><span className="rail-count">0</span></div>;
        shown += mine.length;
        const all = expanded[label] || query;
        let list = all ? mine : mine.slice(0, 25);
        if (!all) list = list.concat(mine.slice(25).filter((r) => r.pair.id === current.id));
        return <div key={label}>
          <div className={`rail-group cond-${key ?? "none"}`}><span className="rail-group-name">{label}</span><span className="rail-count">{mine.length}</span></div>
          {list.map((r) => {
            const st = r.profile ? displayStatus(r) : "neutral";
            const t = r.profile && r.condition ? Math.max(0, r.time_left_h - (now - r.computedAt) / 3600000) : r.time_left_h;
            const active = r.pair.id === current.id;
            return <a key={r.pair.id} className={`rail-row ${active ? "active" : ""}`} href={shellHash("roll_pairs", r.pair.id)} aria-current={active || undefined}
              aria-label={`${pairLotLabel(data, r.pair)}, ${STATUS_LABEL[st]}`}>
              <span className="rail-main"><span className="rail-lot">{pairLotLabel(data, r.pair)}</span>
                <span className="rail-grade"><span className={`led led-${st}`} aria-hidden="true" /> {gradeLabel(data, r.pair)}  ·  {r.pair.id}</span></span>
              <span className="rail-figures"><span className="rail-time num">{formatDurationH(t)}</span>
                <span className="rail-metres num">{formatNumber(r.length_m, 1)} m</span>{r.split ? <span className="rail-split" title="Rolls are in different conditions">SPLIT</span> : null}</span>
            </a>;
          })}
          {list.length < mine.length ? <button type="button" className="rail-more" onClick={() => setExpanded({ ...expanded, [label]: true })}>⌄ Show all {mine.length} in {label.toLowerCase()}</button> : null}
        </div>;
      })}
      {!shown ? <div className="rail-empty">{query ? `Nothing matches "${q.trim()}"` : "No pairs to show"}</div> : null}
    </div>
  </aside>;
}

/* ------------------------------------------------------------------ header pieces */

function LinkedLotChips({ data, pair, onVoid, onLink }: { data: AbfData; pair: AbfRollPair; onVoid: (runId: string) => void; onLink: () => void }) {
  const runs = data.usage_runs.filter((r) => !r.voided && r.pair_id === pair.id).sort((a, b) => String(b.run_ts).localeCompare(String(a.run_ts)));
  return <div className="lot-chips"><span className="lot-chips-label">Linked substrate lots</span>
    {!runs.length ? <span className="hint">none yet</span> : runs.map((r) => {
      const lot = data.substrate_lots.find((l) => l.id === r.lot_id);
      const name = String(lot ? lot.name : r.lot_id);
      return <span key={r.id} className="lot-chip"><a href={shellHash("substrate_lots", String(r.lot_id))}>{name}</a>
        <span className="lot-chip-m num">{formatNumber(Number(r.length_used_m), 1)} m</span><span className="lot-chip-rolls">{rollsLabel(r.rolls_affected as string)}</span>
        {!pair.archived ? <button type="button" className="lot-chip-x" title="Void this usage run and give the metres back" aria-label={`Void the usage run on ${name}`} onClick={() => onVoid(r.id)}>×</button> : null}
      </span>;
    })}
    {!pair.archived ? <button type="button" className="btn btn-sm lot-chips-add" onClick={onLink}>＋ Link lot</button> : null}
  </div>;
}

/** Big live countdown: d h m s, floor-life % and room-equivalent hours. */
function LifeReadout({ hours, pct, roomEqH, condition, status, small }: { hours: number; pct: number; roomEqH: number; condition?: string | null; status: DisplayStatus; small?: boolean }) {
  const c = countdownParts(hours);
  return <div className={`life-readout ${small ? "sm" : ""}`}>
    <div className={`countdown num st-${status}`} aria-label={`${formatDurationH(hours)} left${condition ? ` in ${CONDITION_LABEL[condition]}` : ""}`}>
      {c.days ? <><b>{c.days}</b><i>d</i></> : null}<b>{String(c.hours).padStart(2, "0")}</b><i>h</i><b>{String(c.minutes).padStart(2, "0")}</b><i>m</i>
      {!small ? <><b>{String(c.seconds).padStart(2, "0")}</b><i>s</i></> : null}</div>
    <div className="readout-sub">{condition ? `left in ${CONDITION_LABEL[condition].toLowerCase()}` : "no current condition"}</div>
    <div className="readout-figs"><span><b className="num">{formatPct(pct)}</b> floor life</span><span><b className="num">{formatNumber(roomEqH, 1)} h</b> room-eq.</span></div>
  </div>;
}

function LifeRing({ pct, status, size = 120 }: { pct: number; status: DisplayStatus; size?: number }) {
  const r = 52, c = 2 * Math.PI * r, w = Math.max(0, Math.min(100, pct));
  return <svg className={`life-ring st-${status}`} width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`Floor life ${formatPct(pct)}`}>
    <circle cx="60" cy="60" r={r} className="ring-track" /><circle cx="60" cy="60" r={r} className="ring-fill" strokeDasharray={`${(w / 100) * c} ${c}`} transform="rotate(-90 60 60)" />
    <text x="60" y="66" textAnchor="middle" className="ring-text">{Math.round(w)}%</text>
  </svg>;
}

function StatusHero({ data, pair, rolls, s, now }: { data: AbfData; pair: AbfRollPair; rolls: AbfRoll[]; s: Summary; now: number }) {
  if (!s.profile || !s.worst_roll_id) {
    return <section className="dpanel"><header className="dpanel-head"><h3>⏳ Floor life</h3></header>
      <div className="dpanel-body dempty"><strong>No lifetime profile</strong><p>This grade has no lifetime profile and there is no default. Set one in Settings.</p></div></section>;
  }
  const worst = s.rolls.find((r: RollSummary) => r.roll_id === s.worst_roll_id)!;
  const worstRoll = rolls.find((r) => r.id === s.worst_roll_id);
  const openP = openPeriod(periodsOf(data, s.worst_roll_id)) as { start_ts: string } | null;
  const l = liveRoll(s, s.worst_roll_id, now)!;
  const st = displayStatus(s);
  return <section className={`dpanel status-hero edge-${st}`}><header className="dpanel-head"><h3>⏳ Floor life</h3></header>
    <div className="dpanel-body hero-grid">
      <LifeRing pct={l.pct} status={st} size={140} />
      <LifeReadout hours={l.time_left_h} pct={l.pct} roomEqH={l.room_eq_h} condition={worst.condition} status={st} />
      <div className="hero-meta">
        <div className="hero-cond"><CondBadge condition={worst.condition} />{openP ? <span className="hero-since num">since {formatTs(openP.start_ts)}</span> : null}</div>
        <dl className="hero-facts">
          <dt>Headline roll</dt><dd><span className="mono">{worstRoll?.supplier_lot_no || "-"}</span>
            <span className="hint">  {({ T: "top", B: "bottom", S: "single" } as Record<string, string>)[worst.position] ?? ""}{s.rolls.length > 1 ? ", the one with less life" : ""}</span></dd>
          <dt>Grade</dt><dd>{gradeLabel(data, pair)}</dd>
          <dt>Profile</dt><dd>{s.profile.name}</dd>
        </dl>
        <EstimateLine data={data} rolls={rolls} official={s.profile} now={now} />
      </div>
    </div>
  </section>;
}

/** The same rolls against every non-official profile, shown small; never drives the status. */
function EstimateLine({ data, rolls, official, now }: { data: AbfData; rolls: AbfRoll[]; official: Profile; now: number }) {
  const others = data.lifetime_profiles.filter((p) => !p.is_official && !p.superseded_by && p.id !== official.id);
  if (!others.length || !rolls.length) return null;
  const parts = others.map((p) => {
    let worst = 100, mostUsed = 0;
    for (const roll of rolls) {
      const periods = periodsOf(data, roll.id);
      worst = Math.min(worst, floorLifePct(periods, p, now));
      mostUsed = Math.max(mostUsed, consumedFraction(periods, p, now).fraction * 100);
    }
    return worst > 0 ? `${p.name}: ${formatPct(worst)} left` : `${p.name}: past its limit, ${formatNumber(mostUsed, 0)} % used`;
  });
  return <div className="estimate-line" title="Not official, so it never drives the status shown above.">
    <span className="estimate-tag">Engineering estimate</span><span>{parts.join("   ·   ")}</span></div>;
}

function RollCard({ roll, pair, s, now, onMove }: { roll: AbfRoll; pair: AbfRollPair; s: Summary; now: number; onMove: () => void }) {
  const r = s.rolls.find((x: RollSummary) => x.roll_id === roll.id)!;
  const st = displayStatus(r.status);
  const l = liveRoll(s, roll.id, now)!;
  const initial = Number(roll.initial_length_m);
  const lenFrac = initial > 0 ? (r.remaining_m / initial) * 100 : 0;
  const lenTone = r.is_negative ? "expired" : r.status.low_length ? "warning" : "accent";
  return <section className={`dpanel roll-card edge-${st}`}>
    <header className="dpanel-head"><h3>{POSITION_LABEL[String(roll.position)] ?? roll.position} roll</h3>
      <div className="head-actions"><CondBadge condition={r.condition} />{!pair.archived ? <button type="button" className="btn btn-sm" onClick={onMove}>⇄ Move</button> : null}</div></header>
    <div className="dpanel-body">
      {s.profile ? <div className="rc-life"><LifeRing pct={l.pct} status={st} size={84} /><LifeReadout small hours={l.time_left_h} pct={l.pct} roomEqH={l.room_eq_h} condition={r.condition} status={st} /></div>
        : <p className="hint">No lifetime profile.</p>}
      <div className="rc-length">
        <div className="rc-lot"><span className="fact-k">Supplier lot</span> <span className="rc-lot-no mono">{roll.supplier_lot_no || "-"}</span></div>
        <div className="rc-len-line"><span className={`rc-len-now num ${r.is_negative ? "negative" : ""}`}>{formatNumber(r.remaining_m, 1)}</span><span className="rc-len-of num"> m  of {formatMetres(initial)}</span></div>
        <div className="life-bar lg" role="meter" aria-label="Remaining length" aria-valuenow={Math.round(lenFrac)} aria-valuemin={0} aria-valuemax={100}>
          <i className={`fill-${lenTone}`} style={{ width: `${Math.max(0, Math.min(100, lenFrac))}%` }} /></div>
        {r.is_negative ? <div className="rc-len-warn">⚠ Usage exceeds the length. Measure the roll.</div> : null}
      </div>
    </div>
  </section>;
}

/* ------------------------------------------------------------------ timeline */

function Timeline({ data, rolls, profile, now }: { data: AbfData; rolls: AbfRoll[]; profile: Profile | null; now: number }) {
  const rows = rolls.map((roll) => ({ roll, periods: [...periodsOf(data, roll.id)].sort((a, b) => Number(toMs(a.start_ts)) - Number(toMs(b.start_ts))) }));
  const starts = rows.flatMap((r) => r.periods.map((p) => Number(toMs(p.start_ts))));
  if (!starts.length) return <section className="dpanel"><header className="dpanel-head"><h3>⏱ Condition timeline</h3></header><div className="dpanel-body"><p className="hint">No condition periods yet.</p></div></section>;
  const t0 = Math.min(...starts), span = Math.max(1, now - t0);
  const x = (ts: number) => Math.max(0, Math.min(100, ((ts - t0) / span) * 100));
  return <section className="dpanel timeline-panel"><header className="dpanel-head"><h3>⏱ Condition timeline</h3></header>
    <div className="dpanel-body">
      <div className="tl-chart">
        {rows.map((row) => <div className="tl-row" key={row.roll.id}><span className="tl-label mono">{row.roll.position}</span>
          <div className="tl-lane">{row.periods.map((p) => {
            const s = Number(toMs(p.start_ts)), e = p.end_ts ? Number(toMs(p.end_ts)) : now;
            const left = x(s), width = Math.max(0.4, x(e) - left);
            const dur = hoursBetween(p.start_ts, p.end_ts || new Date(now).toISOString());
            const tip = [`${CONDITION_LABEL[String(p.condition)]}, ${POSITION_LABEL[String(row.roll.position)] ?? ""} roll`, `From ${formatTs(p.start_ts)}`, `To ${p.end_ts ? formatTs(p.end_ts) : "now"}`,
              `Duration ${formatDurationH(dur)}`,
              ...(profile && !p.voided ? [`Life used ${formatNumber(periodImpactRoomH(p, profile, now).total_h, 1)} h room-eq`] : []),
              ...(p.thaw_penalty ? [`Thaw penalty ${p.thaw_penalty} ×`] : []), ...(p.voided ? [`Voided: ${p.void_reason || ""}`] : [])].join("\n");
            return <span key={p.id}>
              <span tabIndex={0} title={tip} aria-label={tip.replace(/\n/g, ", ")} className={`tl-seg ${p.voided ? "voided" : String(p.condition)} ${p.end_ts ? "" : "open"}`} style={{ left: `${left}%`, width: `${width}%` }} />
              {p.thaw_penalty && !p.voided ? <span className="tl-thaw" style={{ left: `${left}%` }} title={`${p.thaw_penalty} thaw penalty`}>{Number(p.thaw_penalty) > 1 ? <b>{String(p.thaw_penalty)}</b> : null}</span> : null}
            </span>;
          })}</div></div>)}
        <div className="tl-axis">{[0, 1, 2, 3, 4].map((k) => <span key={k} className="tl-tick num" style={{ left: `${k * 25}%` }}>{k === 4 ? "now" : formatDate(t0 + (span * k) / 4).slice(0, 5)}</span>)}</div>
      </div>
      <div className="tl-legend">{["freezer", "fridge", "room"].map((c) => <span key={c} className={`tl-key ${c}`}>{CONDITION_LABEL[c]}</span>)}<span className="tl-key thaw">Thaw penalty</span></div>
    </div>
  </section>;
}

/* ------------------------------------------------------------------ tabs */

function HistoryTab({ data, rolls, profile, now, onCorrect, onVoid }: { data: AbfData; rolls: AbfRoll[]; profile: Profile | null; now: number; onCorrect: (id: string) => void; onVoid: (id: string) => void }) {
  return <>{rolls.map((roll) => {
    const periods = periodsOf(data, roll.id);
    const sorted = [...periods].sort((a, b) => Number(toMs(b.start_ts)) - Number(toMs(a.start_ts)));
    let total = 0, penalties = 0;
    if (profile) for (const p of periods) if (!p.voided) { const i = periodImpactRoomH(p, profile, now); total += i.total_h; penalties += i.penalty_h; }
    return <div key={roll.id} className="history-roll"><h3>{POSITION_LABEL[String(roll.position)]} roll ({roll.id})</h3>
      <div className="table-card"><table className="grid">
        <thead><tr><th>Condition</th><th>Start</th><th>End</th><th>Duration</th><th>Thaw</th><th title="What this period costs, in room-equivalent hours">Floor life used</th><th /></tr></thead>
        <tbody>{sorted.map((p) => {
          const impact = profile && !p.voided ? periodImpactRoomH(p, profile, now) : null;
          return <tr key={p.id} className={p.voided ? "period-voided" : ""}>
            <td><CondBadge condition={String(p.condition)} /></td><td className="num">{formatTs(p.start_ts)}</td><td className="num">{p.end_ts ? formatTs(p.end_ts) : "open"}</td>
            <td className="num">{formatDurationH(hoursBetween(p.start_ts, p.end_ts || new Date(now).toISOString()))}</td>
            <td>{p.thaw_penalty ? `${p.thaw_penalty}×` : "-"}</td>
            <td className="num impact">{!profile ? "-" : p.voided ? <span className="hint">not counted</span> : <div className="impact-cell">
              <span className="impact-total">-{formatNumber(impact!.total_h, 2)} h</span>
              {impact!.penalty_h ? <span className="impact-split">{formatNumber(impact!.storage_h, 2)} storage + {formatNumber(impact!.penalty_h, 0)} thaw</span> : null}</div>}</td>
            <td>{p.voided ? <span className="void-reason">{String(p.void_reason || "voided")}</span> : <div className="row-actions">
              <button type="button" className="btn btn-sm" onClick={() => onCorrect(p.id)}>✎ Correct</button>
              <button type="button" className="btn btn-sm" onClick={() => onVoid(p.id)}>Void</button></div>}</td>
          </tr>;
        })}</tbody>
        {profile ? <tfoot><tr className="impact-total-row"><td colSpan={5}>Total floor life used{penalties ? `  (including ${formatNumber(penalties, 0)} h of thaw penalties)` : ""}</td>
          <td className="num impact"><span className="impact-total">-{formatNumber(total, 2)} h</span></td><td>of {formatNumber(Number(profile.room_max_h), 0)} h</td></tr></tfoot> : null}
      </table></div></div>;
  })}</>;
}

function UsageTab({ data, pair, rolls, onVoidRun, onLink, onMeasure }: { data: AbfData; pair: AbfRollPair; rolls: AbfRoll[]; onVoidRun: (id: string) => void; onLink: () => void; onMeasure: (rollId: string, expected: number) => void }) {
  const settings = settingsObject(data);
  const runs = data.usage_runs.filter((r) => !r.voided && r.pair_id === pair.id).sort((a, b) => String(b.run_ts).localeCompare(String(a.run_ts)));
  const measurements = data.length_measurements.filter((m) => !m.voided && rolls.some((r) => r.id === m.roll_id)).sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
  return <>
    <section className="dpanel"><header className="dpanel-head"><h3>Remaining length</h3></header>
      <div className="dpanel-body roll-length-grid">{rolls.map((roll) => {
        const len = remainingLengthM({ initial_length_m: roll.initial_length_m, measurements: data.length_measurements.filter((m) => m.roll_id === roll.id),
          runs: data.usage_runs.filter((r) => r.pair_id === pair.id), position: roll.position, settings });
        return <div key={roll.id} className="rc-length">
          <div className="fact-label">{POSITION_LABEL[String(roll.position)]} roll  ·  {roll.supplier_lot_no}</div>
          <div className="roll-length-value num">{formatMetres(len.remaining_m)}</div>
          <div className="hint num">base {formatMetres(len.base_m)}{len.base_ts ? ` (measured ${formatDate(len.base_ts)})` : " (initial)"}  −  used {formatMetres(len.used_since_base_m)}</div>
          {len.is_negative ? <span className="chip chip-expired">negative ({formatNumber(len.raw_m, 1)} m)</span>
            : len.is_blocked ? <span className="chip chip-blocked">below minimum</span> : len.is_low ? <span className="chip chip-warning">low length</span> : null}
          <button type="button" className="btn" onClick={() => onMeasure(roll.id, len.remaining_m)}>✎ Measure with calculator</button>
        </div>;
      })}</div></section>

    <section className="dpanel"><header className="dpanel-head"><h3>Usage runs</h3>{!pair.archived ? <button type="button" className="btn-primary" onClick={onLink}>＋ Link lot</button> : null}</header><div className="dpanel-body">
      {!runs.length ? <div className="dempty"><strong>No usage yet</strong><p>Add a run to record the panels laminated with this pair. Both rolls are consumed equally.</p></div> :
        <div className="table-card"><table className="grid"><thead><tr><th>When</th><th>Substrate lot</th><th>Rolls</th><th>Panels</th><th>Setups</th><th>Used</th><th /></tr></thead>
          <tbody>{runs.map((r) => {
            const lot = data.substrate_lots.find((l) => l.id === r.lot_id);
            return <tr key={r.id}><td>{formatTs(r.run_ts)}</td><td>{lot ? <a href={shellHash("substrate_lots", lot.id)}>{String(lot.name)}</a> : "-"}</td>
              <td>{rollsLabel(r.rolls_affected as string)}</td><td className="num">{formatNumber(Number(r.panels))}</td><td className="num">{formatNumber(Number(r.setups))}</td>
              <td className="num">{formatMetres(Number(r.length_used_m))}</td><td><button type="button" className="btn-icon" title="Void this run" aria-label="Void this run" onClick={() => onVoidRun(r.id)}>🗑</button></td></tr>;
          })}</tbody></table></div>}
    </div></section>

    {measurements.length ? <section className="dpanel"><header className="dpanel-head"><h3>Length measurements</h3></header><div className="dpanel-body"><div className="table-card"><table className="grid">
      <thead><tr><th>When</th><th>Roll</th><th>Radial</th><th>Measured</th><th>Expected</th><th>Difference</th><th>Note</th></tr></thead>
      <tbody>{measurements.map((m) => {
        const exp = m.expected_length_m as number | null | undefined;
        const diff = exp === null || exp === undefined ? null : Number(m.measured_length_m) - exp;
        return <tr key={m.id}><td>{formatTs(m.ts as string)}</td><td>{m.roll_id}</td><td className="num">{formatNumber(Number(m.radial_thickness_mm), 1)} mm</td>
          <td className="num">{formatNumber(Number(m.measured_length_m), 2)} m</td><td className="num">{diff === null ? "-" : `${formatNumber(exp!, 2)} m`}</td>
          <td className="num">{diff === null ? "-" : `${diff >= 0 ? "+" : ""}${formatNumber(diff, 2)} m`}</td><td>{String(m.note || (m.kind === "legacy_correction" ? "legacy correction" : "-"))}</td></tr>;
      })}</tbody></table></div></div></section> : null}
  </>;
}

function ChangesTab({ data, pair, rolls }: { data: AbfData; pair: AbfRollPair; rolls: AbfRoll[] }) {
  const { store } = useStore();
  const rollIds = new Set(rolls.map((r) => r.id));
  const periodIds = new Set(data.condition_periods.filter((p) => rollIds.has(String(p.roll_id))).map((p) => p.id));
  const entries = data.audit_log.filter((a) => a.entity_id === pair.id || rollIds.has(String(a.entity_id)) || periodIds.has(String(a.entity_id)))
    .sort((a, b) => Number(toMs(b.ts)) - Number(toMs(a.ts)));
  if (!entries.length) return <div className="dempty"><strong>No changes yet</strong><p>Corrections and voids will appear here.</p></div>;
  return <div className="dpanel audit-list">{entries.map((a) => <div key={a.id} className="audit-entry">
    <span className="audit-ts num">{formatTs(a.ts)}</span>
    <span className="audit-text"><strong>{a.action}</strong> {a.entity}{a.field ? `.${a.field}` : ""}
      {a.old_value !== null && a.old_value !== undefined ? ` from ${JSON.stringify(a.old_value)}` : ""}
      {a.new_value !== null && a.new_value !== undefined ? ` → ${JSON.stringify(a.new_value)}` : ""}
      {a.reason ? <em className="hint"> ({String(a.reason)})</em> : null}
      <span className="hint"> · {store.userDisplayName(a.user_id)}</span></span>
  </div>)}</div>;
}

