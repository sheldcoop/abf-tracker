# ABF Tracker v2

Floor-life, length and Edge Offset (film centering, formerly PET2EDGE) tracking for ABF film roll pairs, for the R&D
lamination line.

Zero install: copy the folder, double-click `index.html`. No server, no build
step, no internet. Your data lives in a JSON file in a folder you pick, not in
the browser cache.

---

## Getting started

1. Copy the whole `ABF-Tracker` folder wherever you want it (a network share is fine).
2. Open **`index.html`** in **Microsoft Edge or Google Chrome**.
   Firefox and Safari cannot work: the app needs the File System Access API to
   write to a folder you choose. You get a clear message if you try.
3. Click **Choose data folder** and pick the folder that holds `abf_data.json`.
   An empty folder is set up for you with sensible defaults.

   The `abf_data.json` in this repo is sample data — 13 roll pairs, 28 substrate
   lots and 160 Edge Offset values — so you can try everything straight away.
   Point the app at this folder to use it, or copy the file into a folder of
   your own and point the app there. To rebuild it from the backup CSV instead,
   run `python3 build_json.py`, which overwrites `abf_data.json` in place.
4. Start working immediately. Normal user selection is disabled for this prototype;
   actions are attributed to **System Operator** unless an admin action records a
   specific admin user.

Next time, the folder is remembered and it is one click to reconnect.

### First-run defaults

| | |
|---|---|
| Default actor | System Operator (normal flow) |
| Lifetime profiles | **Standard (Arrhenius)** — official · **Supplier** — engineering estimate |
| Projects | C4F (Chiplet4Future), SHIFT, HORUS |
| Build-ups | BU-01 … BU-05, TEST, DOE, OPT |
| Location | Fridge 1, 16 slots (4 × 4) |
| Thresholds | Warning ≤ 25 %, Critical ≤ 10 %, low length < 5 m |

Everything above is editable in **Settings**. For this prototype, user-management
screens are hidden in the normal flow; list and threshold configuration remain active.

---

## What the pages do

**Dashboard** — KPI cards, the list of pairs needing attention (sorted by time
left, updating every second), the storage map, stock by grade, metres used per
week, and the latest Edge Offset results. Every chart has a full-screen
button (top right of the chart).

**Roll Pairs** — register a pair, link it to the lots it laminated (**Link lot**), move it between freezer / fridge / room
(both rolls or one), tick the thaw penalty when it leaves the freezer, correct
or void history entries, archive and restore. The big number is **real time
left at the current condition**, with room-equivalent hours underneath.

**Substrate Lots** — create a lot (the name builds itself from project,
build-up and date), link the ABF pairs that ran it (**Link ABF pair**, which
records the usage run), and measure remaining length with the
roll calculator. Imported lots keep their old name and can be given a project
and build-up later with **Edit lot**.

**Edge Offset** (formerly PET2EDGE) — film centering. Two tabs.
*Measure*: one lot; Dummy Panel and Lot Output are separate stages, the panel
is drawn to scale with the film outline, X/Y shift and skew in mrad, pass/fail
per value. *Trend*: every measured lot, filtered by stage, side, date,
project, build-up and lot: shift per lot with the tolerance band, pass rate by
build-up and project, offset per edge (steady offset or random), skew per lot,
Dummy Panel vs Lot Output, and the worst lots. Each panel exports its table.

**Analytics** — three tabs, all in Europe/Vienna time, filtered by date
range (default last 90 days), grade, project, archived pairs and imported
(legacy) runs. A strip on top shows how much data the charts have to work with.
*Floor life*: life lost by source (room, fridge, freezer, thaw penalty) per
grade, thaw cycles per roll, floor life left at use, metres lost to expiry.
*Material*: metres per week by project with per-lot efficiency, panels per
metre and setup overhead, stock run-out forecast with metres at risk of
expiring, calculator vs expected length. *Logistics*: freezer exit to first
use, room hours per thaw cycle against **max room hours per thaw**
(Settings > Thresholds, default 24 h), slot occupancy, activity by weekday
and hour. Every panel exports its table (xlsx, or CSV without SheetJS) and
links through to the pair or lot. Imported runs carry the lot creation date,
not a real time, so time-based charts leave them out unless "Include legacy
data" is on.

**Help** — the user manual inside the app (the ? button, top right): step-by-step
guides for every task, searchable, printable as PDF.

**Settings** (admin PIN) — grade families, film widths, projects,
build-ups, lifetime profiles, thresholds, storage locations, **Health**
(everything that looks wrong in the file), import/export, the audit log, the
PIN, and purging archived pairs.

---

## Importing from the old tool

In the old ABF Live Tracker, click **Backup All** to get
`ABF_Complete_Backup_YYYY-MM-DD.csv`. Then:

**Settings → Import / export → Backup CSV.**

You get a report *before* anything is written: how many pairs, rolls, periods,
lots and runs would be created, which legacy grade names map to which family
and thickness (correct them if needed), and every anomaly found — gaps,
overlaps, missing dates, length mismatches, thaw penalties that needed a
fallback. Nothing is saved until you press **Confirm and import**.

Anomalies are imported exactly as they are and can be corrected afterwards
with a reason, so the import never quietly "fixes" your data.

**Running the same file twice cannot duplicate anything.** Every old ID is
remembered in `legacy_id_map` and already-imported records are skipped.

---

## Backups and safety

- On the first save of each day a copy is written to `backups/abf_data_YYYY-MM-DD.json`
  inside your data folder. The last 30 are kept.
- **Settings → Import / export → Download backup** saves a copy right now.
- Before every save the file is re-read. If someone else saved a newer version,
  the app **stops** and offers to reload instead of overwriting their work.
- If a save fails, the change stays in memory and you get **Retry** and
  **Download as file**. Nothing is lost silently.
- Records are **voided**, never deleted, and every change needs a reason.
  The only exception is "purge archived" in Settings → Admin.

To restore: copy a file out of `backups/` over `abf_data.json` and reload.

---

## Excel export

Any list can be exported from **Settings → Import / export**, and the Roll
Pairs and Substrate Lots pages have their own Export buttons.

If `vendor/xlsx.full.min.js` is present you get a real `.xlsx` workbook with
one sheet per table. Without it the same data is written as CSV, which Excel
opens directly.

### Optional vendor libraries

Put these in `vendor/` (Chart.js is already there; SheetJS is optional):

| File | Used for |
|---|---|
| `xlsx.full.min.js` (SheetJS) | real .xlsx workbooks instead of CSV |
| `chart.umd.min.js` (Chart.js 4.5.1, in the repo) | every chart; themed once in `js/ui/charts.js` (`ui.chart`) |

The app works without both: charts show a "library not found" notice and
exports fall back to CSV.

---

## Keyboard

| Key | |
|---|---|
| `/` | jump to search (pairs, lots and Edge Offset) |
| `?` | the list of shortcuts (also in the user menu, top right) |
| `g` then `d` `p` `l` `e` `a` `s` `h` | go to Dashboard, Roll Pairs, Substrate Lots, Edge Offset, Analytics, Settings, Help |
| `[` | collapse or expand the side menu (remembered per user) |
| `Ctrl+Z` | undo the last change (for 10 s; the Undo button next to the save lamp does the same) |
| `m` | on a pair: Move |
| `Esc` | close a dialog or menu, clear the search |
| `Tab`, `←` `→` | move through the page; arrows switch tabs and options |
| `Enter` | in search, open the first result |

Click the user chip (top right) for the menu: theme (Dark, Light, High
contrast), **Reduce motion**, your **start page**, keyboard shortcuts, and
reload from disk. The dot next to the logo shows whether everything is saved; click it after a failed save to
retry or download.

---

## File layout

```
index.html              the app shell
css/app.css             design tokens (3 themes), components, screens
js/domain.js            ALL business math, pure functions, no DOM
js/store.js             data folder, load/save, revision check, backups, audit
js/importer.js          one-time import of the old tool's backup CSV
js/exporter.js          xlsx / CSV export
js/summaries.js         cached pair summaries (status, time left, length)
js/analytics.js         feeds domain.analytics from the store, memoised per filter
js/ui/core.js           esc(), el(), icons, formatting, motion, status
js/ui/components.js     panel, buttons, fields, KPI tile, tabs, empty state
js/ui/hourglass.js      hourglass and life readout
js/ui/roll.js           film roll, lot tag, pair plate, panel glyph
js/ui/heatmap.js        weekday x hour heatmap (CSS grid)
js/ui/overlays.js       toasts, dialogs, tooltip card, menu
js/ui/charts.js         Chart.js wrapper with the shared theme
ui-kit.html             every component in every state and theme, for review
js/ui-kit.js            builds ui-kit.html from mock data
js/app.js               router, shell, alert banner, timers
js/views/*.js           dashboard, pairs, lots, pet2edge, analytics, settings, help
tests/test.html         all tests, open it in the browser
tests/fixture_backup.js the real backup CSV, embedded for the importer tests
tests/preview.html      dev: the real app on the fixture, in memory
tests/ui-smoke.js       dev: node script, builds every UI component
tests/contrast.js       dev: node script, WCAG AA check of the tokens
tests/css-check.js      dev: node script, CSS brace balance + component rules
tests/a11y-audit.js     dev: in-page accessibility audit (preview.html?audit=1)
CONTRIBUTING.md         layering rules, components, style and checks
abf_data.json           the data file (sample data is committed here)
backups/                daily copies, last 30 (not in version control)
```

Rules the code keeps to: all business math lives in `domain.js` as pure
functions; every write goes through `store.js`, which validates, audits and
saves; pair status comes from one cached summary (`summaries.js`); views
never touch the data directly; user text never reaches
`innerHTML`; there are no inline `onclick` handlers.

---

## Power Apps Code App readiness (current)

This repository is prepared for incremental migration to a Power Apps Code App
without breaking current local operation:

- Runtime config boundary: `js/config.js`
- Admin auth boundary: `js/admin-auth.js`
- SharePoint repository adapter: `js/sharepoint-repository.js`
- Future notification boundary: `js/notifications.js`
- Central data writes/audit/concurrency stay in `js/store.js`

### Runtime configuration

By default the app runs in local JSON mode. You can override settings by
defining `window.ABF_ENV` before app scripts load.

```html
<script>
  window.ABF_ENV = {
    data_backend: "local",           // local | sharepoint
    admin_auth_mode: "local_pin",    // local_pin | entra_id
    sharepoint_site_url: ""
  };
</script>
```

When `data_backend` is `sharepoint`, the app performs authenticated checks
against the configured site and list names and reports what is reachable/missing.
The repository adapter now includes `loadData`, `saveData` (upsert), and
`checkConflict` methods mapped to the blueprint lists; production use still
depends on approved connector/authenticated tenant access.

Reference documents:

- `SHAREPOINT_LIST_BLUEPRINT.md` — list/column schema, indexes, relationships, migration order.
- `IT_REQUIREMENTS.md` — approvals and permissions needed now vs later.
- `.env.example` and `abf-env.example.js` — configuration templates.

### React migration target

The Power Apps migration target is in [`react-app/`](./react-app/). It contains
the typed repository/service boundaries, a read-only navigation shell for the
ABF collections, local seed data, and the initial typed domain layer. The
legacy application above remains the behavioral reference while features are
ported.

From `react-app/`:

```text
npm test              # typed domain regression tests
npm run build:webpack # verified local production fallback
npm run build:vite    # standard build; requires an environment where esbuild can spawn
```

Set `VITE_LOCAL_ADMIN_PIN` only for local development. Do not use a source-held
PIN or client-side PIN as production authorization; use the approved Power
Platform/Entra identity path before deployment.

---

## Tests

Open **`tests/test.html`** in Edge or Chrome. You should see a green
**ALL 225 TESTS PASSED**.

They cover the floor-life model (including the old tool's own numbers: 14.064 h
in the fridge = 1 room-hour; 24 h at room under Supplier = 100 %; pair 5Y14-707
at 23.09.2026 08:00 Vienna = 52.1 % and 87.53 room-equivalent hours), status
thresholds, length and the calculator, PET2EDGE metrics against real measured
lots, the schema-2 migration, and the importer against the real backup file —
including the check that importing it twice creates nothing the second time.

---

## Acceptance test

Twenty steps, about fifteen minutes. Run it after any change you are not sure about.

**Setup**
1. Open `tests/test.html` — green **ALL 225 TESTS PASSED**.
2. Open `index.html` in Edge or Chrome and connect the data folder.
3. Check the folder now holds `abf_data.json`. Reload the page: it goes straight
   in without asking for the folder again, in the theme you last chose.

**Roll pairs**
4. Register a pair: family `GL102`, ABF `37.5`, PET `52.33`, two supplier lots,
   50 m, start in the Freezer. It opens on the new pair.
5. The status card shows % floor life, real time left, and the room-equivalent
   figure underneath. The seconds tick down.
6. Move it to the Fridge and tick the thaw penalty. Condition History shows the
   closed freezer period and the new fridge period carrying the penalty.
7. Move only the Top roll to Room. A **SPLIT** badge appears.
8. Correct a period's start time — Save is refused until you give a reason.
9. Void a period. It greys out and the floor life changes.
10. **Edit pair**: fix a supplier lot. **Slot**: take a free slot in Fridge 1.
11. **Pairing → Swap Top and Bottom**. The lots swap; each keeps its own history.
12. **Pairing → Unpair**, then **Re-pair** the two halves. No period is lost and
    neither roll's remaining length changes.

**Lots, usage, length**
13. Create a lot: pick project `SHIFT`, build-up `BU-02` — the name builds itself.
14. Add a usage run of 10 panels and 2 setups. Both rolls lose 7.0 m.
15. Open the pair's **Usage & Length** tab, measure a roll with the calculator.
    Measured vs expected is shown; the earlier length is not overwritten.
16. Void the usage run. The metres come back.

**PET2EDGE, dashboard, admin**
17. On the lot, open the centering check. Type 8 Front values. The panel drawing,
    the pass/fail colours, X/Y shift and skew all update as you type.
18. Dashboard: the KPI counts match, your slot is filled on the storage map, and
    the stock bars list your grades.
19. Settings → **Health**: no problems listed for the pair you just made.
    Settings → **Audit log**: every step above appears, each with its reason.
20. Edit `abf_data.json` in another editor and save. Within 30 s the app offers
    to reload. Check `backups/` holds today's file.

## Troubleshooting

**"This browser is not supported"** — use Edge or Chrome.

**It asks for the folder every time** — the browser cleared its site data, or
the app was opened from a different path. Pick the folder again.

**"Data was changed by … Reload?"** — someone else saved the file. Reload to
take their version; your unsaved change stays in memory and can be downloaded.

**A number looks wrong** — check which lifetime profile drives the grade
(Settings → Lists) and whether any period is voided (pair → Condition History).
Floor life is always computed from the stored periods, never stored.

**Nothing saves** — the folder may be read-only or the network drive offline.
Use **Download as file** in the error toast and copy the file back by hand.
