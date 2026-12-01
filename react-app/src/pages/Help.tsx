/** Help, ported from legacy js/views/help.js and rewritten where the Power Apps version works differently. */
import { useEffect, useState } from "react";
import { shellHash, type ShellView } from "../shell";
import { STATUS_LABEL, type DisplayStatus } from "../ui/format";
import { CondBadge, Icon, Led, PageHead } from "../ui/kit";

const GUIDE_ICON: Record<string, string> = { start: "folder", status: "hourglass", register: "pairs", move: "refresh", link: "lots", length: "ruler", edge: "pet2edge", analytics: "analytics", mistakes: "alert", backup: "download", admin: "settings", keys: "keyboard" };

interface Guide { id: string; title: string; intro?: string; steps: string[]; tips?: string[]; link?: [string, ShellView]; legend?: boolean }

const GUIDES: Guide[] = [
  { id: "start", title: "Getting started",
    intro: "ABF Tracker runs inside Power Apps and keeps its data in SharePoint lists on the ABF-Tracker site.",
    steps: ["Open the app from Power Apps. You are signed in with your AT&S Microsoft account; there is nothing else to log in to.",
      "Everything you change is recorded under your name in the audit log.",
      "Every change is saved at once - there is no Save button. The lamp in the top bar shows it: saved, saving, or a problem."],
    tips: ["Made a mistake? Click Undo in the top bar, or press Ctrl+Z, within 10 seconds."] },
  { id: "status", title: "Reading the status", legend: true,
    intro: "Every roll has a floor life: how long it may still be used. The colour tells you how much is left.",
    steps: ["The big number on a pair is the real time left at its current condition.",
      "The ring empties as floor life is used.",
      "The strip under the top bar counts pairs per status. Click a count to see those pairs."],
    link: ["Open the Dashboard", "dashboard"] },
  { id: "register", title: "Register a roll pair",
    steps: ["Go to Roll Pairs and click Register pair.", "Enter the supplier lot numbers of the Top and Bottom roll, the grade, thickness, film width and length.",
      "Choose where it is now (usually Freezer) and the time it went there.", "Click Register. The pair gets an ID like ABF-260924-01."],
    tips: ["Entered Top and Bottom the wrong way round? Use Pairing > Swap Top and Bottom on the pair page."], link: ["Open Roll Pairs", "roll_pairs"] },
  { id: "move", title: "Move a pair (freezer, fridge, room)",
    steps: ["Open the pair and click Move (or press m).", "Pick the new condition. Move both rolls, or only one (Move on a roll card).",
      "Leaving the freezer? Tick Thaw penalty if your procedure counts one.", "Check the move time (it can be earlier, never in the future) and confirm."],
    tips: ["Wrong time or condition? Open Condition History on the pair and use Correct period - a reason is required."],
    link: ["Open Roll Pairs", "roll_pairs"] },
  { id: "link", title: "Link a lot and an ABF pair",
    intro: "A link says: this pair laminated this lot. It records the metres used, so the remaining length stays right.",
    steps: ["From the pair page: click Link lot. From a lot: click Link ABF pair.", "Pick the other side, enter panels and setups. The metres are calculated for you.", "Save. Both rolls lose the metres; the lot shows the pair."],
    tips: ["Linked the wrong one? Click the × on the link (Void) - the metres come back and it is recorded."], link: ["Open Substrate Lots", "substrate_lots"] },
  { id: "length", title: "Measure the remaining length",
    steps: ["On the pair page, open Usage & Length and click Measure with calculator.", "Enter the radial thickness of the roll; the core and film thickness are filled in.", "Save measurement. The measured length replaces the calculated one from then on."],
    link: ["Open Roll Pairs", "roll_pairs"] },
  { id: "edge", title: "Edge Offset (film centering)", intro: "Formerly PET2EDGE: how far the film edge sits from the panel edge at each corner.",
    steps: ["Measure tab: pick the lot and the stage (Dummy Panel or Lot Output).", "Type the 8 values per side (T/B and L/R at each corner). Pass or fail shows at once.",
      "Trend tab: all lots together. Filter by project, build-up, lot, stage and side.", "Offset per edge tells you if the error is a steady offset (adjust the set-up) or random."],
    link: ["Open Edge Offset", "pet2edge"] },
  { id: "analytics", title: "Analytics",
    steps: ["Pick a tab: Floor life, Material or Logistics.", "Set the date range and filters at the top.", "Click a bar or point to open that pair or lot. Export gives the table behind a chart as CSV.",
      "The Data strip on top says how much data the charts have; an empty chart says what it needs."], link: ["Open Analytics", "analytics"] },
  { id: "mistakes", title: "Fixing mistakes",
    steps: ["Within 10 seconds: Undo in the top bar, or Ctrl+Z.", "Later: correct or void the entry itself (Correct period, Void on a run). A reason is required.",
      "Every change, correction and undo is in Settings > Audit log: who, when, what and why."] },
  { id: "backup", title: "History and copies",
    steps: ["Every change is in Settings > Audit log, with who, when and why.", "With the single-document storage (sharepoint-json) the last 10 saves are kept: Settings > Admin > Earlier versions can put one back.", "Settings > Import / export > Download JSON saves a copy of all data.",
      "For Excel: Settings > Import / export > Export (CSV)."], link: ["Open Settings", "settings"] },
  { id: "admin", title: "Admin: users, lists, thresholds", intro: "Settings is for administrators: users ticked Administrator, matched to their Microsoft sign-in by email.",
    steps: ["Users: add people with their Microsoft email; tick Administrator for those who manage settings.", "Lists: grades, film widths, projects, build-ups, lot fields. Edit to rename or hide (untick Active).",
      "Delete works only when nothing uses the entry; otherwise hide it.", "Thresholds: warning and critical %, lengths, Edge Offset targets, max room hours per thaw.",
      "Lifetime profiles, Look (office theme), and Health (anything that looks wrong in the data)."], link: ["Open Settings", "settings"] },
  { id: "keys", title: "Keyboard shortcuts",
    steps: ["/ search pairs, lots and Edge Offset.  ? the list of shortcuts.", "g then o, d, p, l, e, a, s, h: go to Home, Dashboard, Roll Pairs, Lots, Edge Offset, Analytics, Settings, Help.",
      "m on a pair: Move.  [ collapse the side menu.  Ctrl+Z undo.  Esc close a dialog."] },
];

const LEGEND: Array<[DisplayStatus, string]> = [["ok", "plenty of floor life"], ["warning", "at or under the warning % (Settings > Thresholds)"],
  ["critical", "at or under the critical % - use it now or freeze it"], ["expired", "floor life used up - do not use"], ["blocked", "too short to use (under the minimum length)"]];

export function HelpPage({ topic }: { topic?: string }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const text = (g: Guide) => [g.title, g.intro, ...g.steps, ...(g.tips ?? [])].join(" ").toLowerCase();
  const shown = GUIDES.filter((g) => !query || text(g).includes(query));
  useEffect(() => { if (topic) document.getElementById(`help-${topic}`)?.scrollIntoView({ block: "start" }); }, [topic]);
  return <>
    <PageHead title="Help" sub="How to use ABF Tracker, step by step">
      <div className="head-actions"><input type="search" className="input help-search" placeholder="Search the help…" aria-label="Search the help" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="btn" onClick={() => window.print()}><Icon name="download" size={15} />Print / PDF</button></div>
    </PageHead>
    <div className="help-layout">
      <nav className="help-toc" aria-label="Help topics">{shown.map((g) => <a key={g.id} href={shellHash("help", g.id)}><Icon name={GUIDE_ICON[g.id] ?? "help"} size={15} /><span>{g.title}</span></a>)}</nav>
      <div className="help-body">
        {shown.map((g) => <section key={g.id} className="panel help-guide" id={`help-${g.id}`} aria-labelledby={`help-h-${g.id}`}>
          <div className="panel-head"><span className="panel-icon"><Icon name={GUIDE_ICON[g.id] ?? "help"} size={16} /></span><h2 className="panel-title" id={`help-h-${g.id}`}>{g.title}</h2></div>
          <div className="panel-body">
            {g.intro ? <p className="help-intro">{g.intro}</p> : null}
            {g.legend ? <div className="help-legend">{LEGEND.map(([s, t]) => <div key={s} className="help-legend-row"><Led status={s} /><b>{STATUS_LABEL[s]}</b><span>{t}</span></div>)}
              <div className="help-legend-row">{["freezer", "fridge", "room"].map((c) => <CondBadge key={c} condition={c} />)}<span>where the pair is now; the clock runs fastest in the room</span></div></div> : null}
            <ol className="help-steps">{g.steps.map((t) => <li key={t}>{t}</li>)}</ol>
            {g.tips?.length ? <ul className="help-tips">{g.tips.map((t) => <li key={t}><Icon name="info" size={14} /><span>{t}</span></li>)}</ul> : null}
            {g.link ? <a className="btn btn-sm help-open" href={shellHash(g.link[1])}>{g.link[0]}<Icon name="chevron_right" size={14} /></a> : null}
          </div>
        </section>)}
        {!shown.length ? <p className="hint">Nothing found. Try another word.</p> : null}
      </div>
    </div>
  </>;
}
