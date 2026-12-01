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
  CONDITION_LABEL, displayStatus, formatDate, formatDurationH, formatMetres, formatNumber, formatPct, formatTs,
  gradeLabel, pairLotLabel, POSITION_LABEL, rollsLabel, STATUS_LABEL, type DisplayStatus,
} from "../ui/format";
import { Btn, CondBadge, Empty, FilmRoll, HourglassLive, Icon, LifeBar, LifeReadoutLive, Led, PairPlate, Panel, StatusChip, Tabs } from "../ui/kit";
import { CalculatorDialog, RunDialog } from "./LotDialogs";
import { CorrectPeriodDialog, EditPairDialog, MoveDialog, PairingDialog, ReasonDialog, RestoreDialog } from "./PairDialogs";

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
  | { kind: "move"; rollId?: string } | { kind: "edit" } | { kind: "pairing" } | { kind: "archive" } | { kind: "restore" }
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
    return <Empty icon="alert" title="Pair not found" text={`No roll pair with ID "${pairId}". It may have been deleted.`} action={<a className="btn-primary" href={shellHash("roll_pairs")}>Back to list</a>} />;
  }
  const POS_ORDER: Record<string, number> = { T: 0, S: 1, B: 2 };   // Top above Bottom, as the pair sits in its bag
  const rolls = data.rolls.filter((r) => r.pair_id === pair.id).sort((a, b) => (POS_ORDER[String(a.position)] ?? 0) - (POS_ORDER[String(b.position)] ?? 0));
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
    <div className="pair-detail stagger">
      <div className="detail-topbar"><a className="back-link" href={shellHash("roll_pairs")}><Icon name="chevron_left" size={14} />All pairs</a><div className="spacer" />
        <button type="button" className="rail-toggle" aria-pressed={railShown} aria-expanded={railShown} title={railShown ? "Hide the list of pairs" : "Show the list of pairs"} onClick={toggleRail}>
          <Icon name={railShown ? "close" : "pairs"} size={14} />{railShown ? "Hide list" : "Show list"}</button></div>

      <div className="pair-detail-head">
        <h1 className="pair-title"><span className="sr-only">{pairLotLabel(data, pair)}</span><span aria-hidden="true"><PairPlate summary={s} size="lg" /></span></h1>
        <span className="pair-id-chip" title="The pair ID used in the audit trail">{pair.id}</span>
        <StatusChip status={status} />
        {pair.archived ? <span className="archived-badge">ARCHIVED</span> : null}
        {s.split ? <span className="split-badge pop" title="The two rolls are in different conditions"><Icon name="split" size={12} />SPLIT</span> : null}
        <div className="spacer" />
        <div className="head-actions">{!pair.archived ? <>
          <button type="button" className="btn-primary" title="Move the pair (m)" onClick={() => setOpen({ kind: "move" })}><Icon name="move" size={14} />Move</button>
          <button type="button" className="btn" onClick={() => setOpen({ kind: "edit" })}><Icon name="edit" size={14} />Edit pair</button>
          <button type="button" className="btn" title="Swap, unpair or re-pair" onClick={() => setOpen({ kind: "pairing" })}><Icon name="refresh" size={14} />Pairing</button>
          <button type="button" className="btn-danger" onClick={() => setOpen({ kind: "archive" })}><Icon name="archive" size={14} />Archive</button>
        </> : <button type="button" className="btn-primary" onClick={() => setOpen({ kind: "restore" })}><Icon name="restore" size={14} />Restore</button>}</div>
      </div>

      <LinkedLotChips data={data} pair={pair} onVoid={(runId) => setOpen({ kind: "voidRun", runId })} onLink={() => setOpen({ kind: "run" })} />
      <StatusHero data={data} pair={pair} rolls={rolls} s={s} now={now} />
      <div className="roll-cols">{rolls.map((roll) =>
        <RollCard key={roll.id} roll={roll} pair={pair} s={s} now={now} onMove={() => setOpen({ kind: "move", rollId: roll.id })} />)}</div>
      <Timeline data={data} rolls={rolls} profile={profile} now={now} />

      <Tabs active={tab} onChange={setTab} items={[{ key: "history", label: "Condition History", icon: "clock" }, { key: "usage", label: "Usage & Length", icon: "lots" }, { key: "changes", label: "Changes", icon: "edit" }]} />
      <div className="tab-body fade-in" key={tab}>
        {tab === "history" ? <HistoryTab data={data} rolls={rolls} profile={profile} now={now}
          onCorrect={(id) => setOpen({ kind: "correct", periodId: id })} onVoid={(id) => setOpen({ kind: "voidPeriod", periodId: id })} /> : null}
        {tab === "usage" ? <UsageTab data={data} pair={pair} rolls={rolls} onVoidRun={(id) => setOpen({ kind: "voidRun", runId: id })} onLink={() => setOpen({ kind: "run" })} onMeasure={(rollId, expected) => setOpen({ kind: "calc", rollId, expected })} /> : null}
        {tab === "changes" ? <ChangesTab data={data} pair={pair} rolls={rolls} /> : null}
      </div>
    </div>

    {open?.kind === "move" ? <MoveDialog data={data} pair={pair} rollId={open.rollId} onClose={close} /> : null}
    {open?.kind === "run" ? <RunDialog data={data} pair={pair} onClose={close} /> : null}
    {open?.kind === "calc" ? <CalculatorDialog data={data} roll={rolls.find((r) => r.id === open.rollId)!} pair={pair} expected={open.expected} onClose={close} /> : null}
    {open?.kind === "edit" ? <EditPairDialog data={data} pair={pair} rolls={rolls} onClose={close} /> : null}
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
              <span className="rail-main"><PairPlate summary={r} />
                <span className="rail-grade"><Led status={st} />{gradeLabel(data, r.pair)}  ·  {r.pair.id}</span></span>
              <span className="rail-figures"><span className="rail-time num">{formatDurationH(t)}</span>
                <span className="rail-metres num">{formatNumber(r.length_m, 1)} m</span>{r.split ? <span className="rail-split" title="Rolls are in different conditions">SPLIT</span> : null}</span>
            </a>;
          })}
          {list.length < mine.length ? <button type="button" className="rail-more" onClick={() => setExpanded({ ...expanded, [label]: true })}><Icon name="chevron_down" size={14} />Show all {mine.length} in {label.toLowerCase()}</button> : null}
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
    {!pair.archived ? <button type="button" className="btn lot-chips-add" onClick={onLink}><Icon name="plus" size={14} />Link lot</button> : null}
  </div>;
}

function StatusHero({ data, pair, rolls, s, now }: { data: AbfData; pair: AbfRollPair; rolls: AbfRoll[]; s: Summary; now: number }) {
  if (!s.profile || !s.worst_roll_id) {
    return <Panel title="Floor life" icon="hourglass"><Empty icon="alert" title="No lifetime profile" text="This grade has no lifetime profile and there is no default. Set one in Settings." /></Panel>;
  }
  const worst = s.rolls.find((r: RollSummary) => r.roll_id === s.worst_roll_id)!;
  const worstRoll = rolls.find((r) => r.id === s.worst_roll_id);
  const openP = openPeriod(periodsOf(data, s.worst_roll_id)) as { start_ts: string } | null;
  const l = liveRoll(s, s.worst_roll_id, now)!;
  const st = displayStatus(s);
  return <Panel title="Floor life" icon="hourglass" status={st} glow cls="status-hero">
    <div className="hero-grid">
      <div className="hero-glass"><HourglassLive pct={l.pct} status={st} condition={worst.condition} size="hero" /></div>
      <LifeReadoutLive hours={l.time_left_h} pct={l.pct} roomEqH={l.room_eq_h} condition={worst.condition} status={st} />
      <div className="hero-meta">
        <div className="hero-cond">{worst.condition ? <CondBadge condition={worst.condition} size="lg" /> : <span className="hint">no current condition</span>}{openP ? <span className="hero-since num">since {formatTs(openP.start_ts)}</span> : null}</div>
        <dl className="hero-facts">
          <dt>Headline roll</dt><dd><span className="mono">{worstRoll?.supplier_lot_no || "-"}</span>
            <span className="hint">  {({ T: "top", B: "bottom", S: "single" } as Record<string, string>)[worst.position] ?? ""}{s.rolls.length > 1 ? ", the one with less life" : ""}</span></dd>
          <dt>Grade</dt><dd>{gradeLabel(data, pair)}</dd>
          <dt>Profile</dt><dd>{s.profile.name}</dd>
        </dl>
        <EstimateLine data={data} rolls={rolls} official={s.profile} now={now} />
      </div>
    </div>
  </Panel>;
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
  return <Panel title={`${POSITION_LABEL[String(roll.position)] ?? roll.position} roll`} icon="pairs" status={st} cls="roll-card"
    actions={<>{r.condition ? <CondBadge condition={r.condition} /> : null}{!pair.archived ? <Btn size="sm" icon="move" onClick={onMove}>Move</Btn> : null}</>}>
    {s.profile ? <div className="rc-life"><HourglassLive pct={l.pct} status={st} condition={r.condition} size="card" />
      <LifeReadoutLive size="sm" hours={l.time_left_h} pct={l.pct} roomEqH={l.room_eq_h} condition={r.condition} status={st} /></div>
      : <p className="hint">No lifetime profile.</p>}
    <div className="rc-length">
      <FilmRoll position={String(roll.position)} remaining_m={r.remaining_m} initial_m={initial} status={st} condition={r.condition} size="card" enter />
      <div className="rc-length-facts">
        <div className="rc-lot"><span className="fact-k">Supplier lot</span><span className="rc-lot-no mono">{roll.supplier_lot_no || "-"}</span></div>
        <div className="rc-len-line"><span className={`rc-len-now num${r.is_negative ? " negative" : ""}`}>{formatNumber(r.remaining_m, 1)}</span><span className="rc-len-of num">{` m  of ${formatMetres(initial)}`}</span></div>
        <LifeBar pct={lenFrac} status={lenTone} size="lg" label="Remaining length" />
        {r.is_negative ? <div className="rc-len-warn"><Icon name="alert" size={12} />Usage exceeds the length. Measure the roll.</div> : null}
      </div>
    </div>
  </Panel>;
}

/* ------------------------------------------------------------------ timeline */

function Timeline({ data, rolls, profile, now }: { data: AbfData; rolls: AbfRoll[]; profile: Profile | null; now: number }) {
  const rows = rolls.map((roll) => ({ roll, periods: [...periodsOf(data, roll.id)].sort((a, b) => Number(toMs(a.start_ts)) - Number(toMs(b.start_ts))) }));
  const starts = rows.flatMap((r) => r.periods.map((p) => Number(toMs(p.start_ts))));
  if (!starts.length) return <Panel title="Condition timeline" icon="clock" cls="timeline-panel"><p className="hint">No condition periods yet.</p></Panel>;
  const t0 = Math.min(...starts), span = Math.max(1, now - t0);
  const x = (ts: number) => Math.max(0, Math.min(100, ((ts - t0) / span) * 100));
  return <Panel title="Condition timeline" icon="clock" cls="timeline-panel">
    <div>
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
  </Panel>;
}

/* ------------------------------------------------------------------ tabs */

function HistoryTab({ data, rolls, profile, now, onCorrect, onVoid }: { data: AbfData; rolls: AbfRoll[]; profile: Profile | null; now: number; onCorrect: (id: string) => void; onVoid: (id: string) => void }) {
  return <>{rolls.map((roll) => {
    const periods = periodsOf(data, roll.id);
    const sorted = [...periods].sort((a, b) => Number(toMs(b.start_ts)) - Number(toMs(a.start_ts)));
    let total = 0, penalties = 0;
    if (profile) for (const p of periods) if (!p.voided) { const i = periodImpactRoomH(p, profile, now); total += i.total_h; penalties += i.penalty_h; }
    return <div key={roll.id}><h3 style={{ marginBottom: 8, marginTop: rolls.indexOf(roll) ? 20 : 0 }}>{POSITION_LABEL[String(roll.position)]} roll ({roll.id})</h3>
      <div className="table-wrap"><table className="grid">
        <thead><tr><th>Condition</th><th>Start</th><th>End</th><th>Duration</th><th>Thaw</th><th title="What this period costs, in room-equivalent hours">Floor life used</th><th /></tr></thead>
        <tbody>{sorted.map((p) => {
          const impact = profile && !p.voided ? periodImpactRoomH(p, profile, now) : null;
          return <tr key={p.id} className={p.voided ? "period-voided" : ""}>
            <td><CondBadge condition={String(p.condition)} /></td><td className="tnum">{formatTs(p.start_ts)}</td><td className="tnum">{p.end_ts ? formatTs(p.end_ts) : "open"}</td>
            <td className="tnum">{formatDurationH(hoursBetween(p.start_ts, p.end_ts || new Date(now).toISOString()))}</td>
            <td>{p.thaw_penalty ? `${p.thaw_penalty}×` : "-"}</td>
            <td className={`tnum impact${p.voided ? " voided" : ""}`}>{!profile ? "-" : p.voided ? <span className="hint">not counted</span> : <div className="impact-cell">
              <span className="impact-total">-{formatNumber(impact!.total_h, 2)} h</span>
              {impact!.penalty_h ? <span className="impact-split">{formatNumber(impact!.storage_h, 2)} storage + {formatNumber(impact!.penalty_h, 0)} thaw</span> : null}</div>}</td>
            <td>{p.voided ? <span className="void-reason">{String(p.void_reason || "voided")}</span> : <div className="row-actions">
              <button type="button" className="btn" style={{ padding: "2px 6px", fontSize: 12 }} onClick={() => onCorrect(p.id)}>Correct</button>
              <button type="button" className="btn" style={{ padding: "2px 6px", fontSize: 12 }} onClick={() => onVoid(p.id)}>Void</button></div>}</td>
          </tr>;
        })}</tbody>
        {profile ? <tfoot><tr className="impact-total-row"><td colSpan={5}>Total floor life used{penalties ? `  (including ${formatNumber(penalties, 0)} h of thaw penalties)` : ""}</td>
          <td className="tnum impact"><span className="impact-total">-{formatNumber(total, 2)} h</span></td><td>of {formatNumber(Number(profile.room_max_h), 0)} h</td></tr></tfoot> : null}
      </table></div></div>;
  })}</>;
}

function UsageTab({ data, pair, rolls, onVoidRun, onLink, onMeasure }: { data: AbfData; pair: AbfRollPair; rolls: AbfRoll[]; onVoidRun: (id: string) => void; onLink: () => void; onMeasure: (rollId: string, expected: number) => void }) {
  const settings = settingsObject(data);
  const runs = data.usage_runs.filter((r) => !r.voided && r.pair_id === pair.id).sort((a, b) => String(b.run_ts).localeCompare(String(a.run_ts)));
  const measurements = data.length_measurements.filter((m) => !m.voided && rolls.some((r) => r.id === m.roll_id)).sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
  return <>
    <div className="card"><div className="card-head"><Icon name="lots" size={16} /><h2>Remaining length</h2></div>
      <div className="roll-length-grid">{rolls.map((roll) => {
        const len = remainingLengthM({ initial_length_m: roll.initial_length_m, measurements: data.length_measurements.filter((m) => m.roll_id === roll.id),
          runs: data.usage_runs.filter((r) => r.pair_id === pair.id), position: roll.position, settings });
        return <div key={roll.id} className="rc-length">
          <div className="fact-label">{POSITION_LABEL[String(roll.position)]} roll  ·  {roll.supplier_lot_no}</div>
          <div className="roll-length-value num">{formatMetres(len.remaining_m)}</div>
          <div className="hint num">base {formatMetres(len.base_m)}{len.base_ts ? ` (measured ${formatDate(len.base_ts)})` : " (initial)"}  −  used {formatMetres(len.used_since_base_m)}</div>
          {len.is_negative ? <span className="chip expired">negative ({formatNumber(len.raw_m, 1)} m)</span>
            : len.is_blocked ? <span className="chip blocked has-icon"><Icon name="lock" size={11} />below minimum</span> : len.is_low ? <span className="chip warning">low length</span> : null}
          <button type="button" className="btn" onClick={() => onMeasure(roll.id, len.remaining_m)}><Icon name="edit" size={15} />Measure with calculator</button>
        </div>;
      })}</div></div>

    <div className="card"><div className="card-head"><Icon name="lots" size={16} /><h2>Usage runs</h2><div className="spacer" />{!pair.archived ? <button type="button" className="btn-primary" onClick={onLink}><Icon name="plus" size={14} />Link lot</button> : null}</div>
      {!runs.length ? <Empty icon="lots" title="No usage yet" text="Add a run to record the panels laminated with this pair. Both rolls are consumed equally." /> :
        <table className="grid"><thead><tr><th>When</th><th>Substrate lot</th><th>Rolls</th><th>Panels</th><th>Setups</th><th>Used</th><th /></tr></thead>
          <tbody>{runs.map((r) => {
            const lot = data.substrate_lots.find((l) => l.id === r.lot_id);
            return <tr key={r.id}><td>{formatTs(r.run_ts)}</td><td>{lot ? <a href={shellHash("substrate_lots", lot.id)}>{String(lot.name)}</a> : "-"}</td>
              <td>{rollsLabel(r.rolls_affected as string)}</td><td className="num">{formatNumber(Number(r.panels))}</td><td className="num">{formatNumber(Number(r.setups))}</td>
              <td className="num">{formatMetres(Number(r.length_used_m))}</td><td><button type="button" className="btn-icon" title="Void this run" aria-label="Void this run" onClick={() => onVoidRun(r.id)}><Icon name="trash" size={15} /></button></td></tr>;
          })}</tbody></table>}
    </div>

    {measurements.length ? <div className="card"><div className="card-head"><Icon name="edit" size={16} /><h2>Length measurements</h2></div><table className="grid">
      <thead><tr><th>When</th><th>Roll</th><th>Radial</th><th>Measured</th><th>Expected</th><th>Difference</th><th>Note</th></tr></thead>
      <tbody>{measurements.map((m) => {
        const exp = m.expected_length_m as number | null | undefined;
        const diff = exp === null || exp === undefined ? null : Number(m.measured_length_m) - exp;
        return <tr key={m.id}><td>{formatTs(m.ts as string)}</td><td>{m.roll_id}</td><td className="num">{formatNumber(Number(m.radial_thickness_mm), 1)} mm</td>
          <td className="num">{formatNumber(Number(m.measured_length_m), 2)} m</td><td className="num">{diff === null ? "-" : `${formatNumber(exp!, 2)} m`}</td>
          <td className="num">{diff === null ? "-" : `${diff >= 0 ? "+" : ""}${formatNumber(diff, 2)} m`}</td><td>{String(m.note || (m.kind === "legacy_correction" ? "legacy correction" : "-"))}</td></tr>;
      })}</tbody></table></div> : null}
  </>;
}

function ChangesTab({ data, pair, rolls }: { data: AbfData; pair: AbfRollPair; rolls: AbfRoll[] }) {
  const { store } = useStore();
  const rollIds = new Set(rolls.map((r) => r.id));
  const periodIds = new Set(data.condition_periods.filter((p) => rollIds.has(String(p.roll_id))).map((p) => p.id));
  const entries = data.audit_log.filter((a) => a.entity_id === pair.id || rollIds.has(String(a.entity_id)) || periodIds.has(String(a.entity_id)))
    .sort((a, b) => Number(toMs(b.ts)) - Number(toMs(a.ts)));
  if (!entries.length) return <Empty icon="edit" title="No changes yet" text="Corrections and voids will appear here." />;
  return <div className="card">{entries.map((a) => <div key={a.id} className="audit-entry">
    <span className="audit-ts num">{formatTs(a.ts)}</span>
    <span className="audit-text"><strong>{a.action}</strong> {a.entity}{a.field ? `.${a.field}` : ""}
      {a.old_value !== null && a.old_value !== undefined ? ` from ${JSON.stringify(a.old_value)}` : ""}
      {a.new_value !== null && a.new_value !== undefined ? ` → ${JSON.stringify(a.new_value)}` : ""}
      {a.reason ? <em className="hint"> ({String(a.reason)})</em> : null}
      <span className="hint"> · {store.userDisplayName(a.user_id)}</span></span>
  </div>)}</div>;
}

