# ABF Tracker UI parity matrix

## Scope and method

This is an evidence-based inventory of the original browser app in the parent
directory (`index.html`, `js/`, `css/`, dynamic view markup, and `tests/`) compared
with the current React target in `react-app/src/`. The status column describes the
React UI, not the domain/service code: a workflow is **Complete** only when the
visible screen, interaction, validation, persistence and user feedback are
present in React. Source references below use the original file path and the
named render/action/helper functions that supply the behaviour.

The original is a classic-script app. `index.html` supplies the shell and loads,
in order, `config.js`, `domain.js`, `store.js`, `sharepoint-repository.js`,
`admin-auth.js`, `notifications.js`, `summaries.js`, `analytics.js`, Chart.js,
the `ui/*` helpers, importer/exporter, and the seven views. `app.js` then boots,
gates access, routes hash URLs and redraws views. The React target now renders
distinct page components through `App.tsx` and `components/pages.tsx`, with a
settings-scoped workflow form grid and repository-backed services.

There is no `templates/` directory in the inspected repository. The original
screens are generated dynamically by `js/views/*.js` and `js/ui/*.js`; the
available static/demo HTML fixtures are `ui-kit.html`, `tests/preview.html` and
`tests/test.html`.

## Current React reinspection (2026-12-01)

The React implementation is now split into distinct page components in
`src/components/pages.tsx`, and `App.tsx` selects those pages for Dashboard,
Roll Pairs, Substrate Lots, Edge Offset, Analytics, Settings and Help. The
stylesheet now includes a dark Mission Control layer, panels, KPI cards,
status badges, filters, roll/lot cards, fixture layout, settings tabs, chart
placeholders and responsive page grids. These are real page surfaces, but
several buttons remain presentation-only and the pages do not yet reproduce all
legacy calculations, dialogs, routing or persistence.

Latest wiring inspection shows that page action buttons now call
`App.focusWorkflow`, which scrolls to and focuses the corresponding
`WorkflowActions` form. `WorkflowActions` includes pair/lot edit forms and can
select pair/lot IDs for focused actions; pair cards expose Edit, Move,
Archive/Restore and Void, lot cards expose Edit, Add usage, Measure roll and
Void, and Edge Offset exposes a correction/save action. These are **UI-wired
handoffs**, not direct page-level completion: the form remains a shared
cross-page action area, but Edge Offset now passes lot/stage/side and all
entered T/B + L/R corner values into the workflow layer for save.

The latest shell implementation adds `src/shell.ts` and corresponding
`App.tsx` integration: hash parsing/building (`parseShellHash`, `shellHash`),
selected pair/lot IDs, query/status parameters, global pair/lot/supplier/
PET2EDGE search, a status/alert strip from `statusSummary`, `/`, `?`, `g`-style
navigation keys, `[` navigation collapse and Escape search dismissal, plus
persisted `abf-theme` and `abf-nav-collapsed` preferences. These are materially
closer to the legacy shell, but still do not constitute full legacy parity.

The final mutation/service layer is materially broader than the UI. Evidence in
`services/roll-pair-workflow-service.ts`,
`services/legacy-core-workflow-service.ts` and
`services/abf-mutation-service.ts` shows repository-backed, optimistic
revision-checked, audited operations for pair creation/moves, lots, usage runs,
length measurements, PET2EDGE values, voids, slot assignment, pair/roll/lot/
period corrections, projects/build-ups and settings. This improves backend
coverage, but a service is not UI parity when its page does not expose it.

The latest `src/domain/insights.ts` implementation now supplies typed
`pairInsights`, `analyticsSnapshot`, `statusCounts` and readiness calculations.
`DashboardPage` uses `pairInsights` for floor-life percentage, attention,
low-length, expired/blocked and archived-pair values; `AnalyticsPage` uses
`analyticsSnapshot` for floor-life, material and logistics bars, date ranges,
readiness counts and totals. This is calculation/service progress, not complete
visual parity: the original still has richer summaries, charts, filters and
drill-through interactions.

The shell now exposes backend state (`loading`, `ready`, `error`), a local-mode
persistence notice and an error alert, and provides an active-actor selector
from active users. The selected actor is passed into mutation options and audit
writes, but it is React session state only and is not the original gated
user-picker flow.

Validation evidence: `npm test` completed successfully with all tests passing.
The current repository run reports 22 passing Node tests, including the
insights calculation test and mutation/workflow tests. This validates domain
and service behavior, not browser-level screen parity.

### Revised current-page status

| React page/component | Newly implemented surface | Evidence-based status | Remaining differences from original |
|---|---|---|---|
| `DashboardPage` | Mission-control title, revision indicator, four KPI cards, `pairInsights`-computed floor-life percentage and attention list, low-length/expired/blocked statuses, storage overview, recent audit activity and empty states; shell alert strip supplies status counts | **Partial** | Calculation coverage is now materially closer, but no original `summaries` KPI/status presentation, warning/critical/expired/blocked KPI cards, hourglass/life bars, storage slot map, stock/usage/PET2EDGE charts, drill-through or live ticker. |
| `RollPairsPage` | Search by pair/lots/grade, archived/grade filter, status filter (including hash `status` routing), result count and roll cards; selected hash IDs open `PairDetailPage` with top/bottom roll presentation, computed floor-life/status/time-left, remaining lengths, condition history, usage/length history, location/slot and detail actions | **Partial** | Detail calculations, hash status filtering, navigation, destructive confirmations/reason prompts and condition-period correction/void workflow handoff are materially present, but no original pair-detail modal/tab layout, linked-lot dialog, pagination/export, chart/illustration parity, dedicated correction modal UX or full page-local mutation feedback. |
| `SubstrateLotsPage` | Search, active/archived/all filter and lot cards; selected hash IDs open `LotDetailPage` with planned/used/linked-run KPIs, project/build-up/material facts, usage-run table, PET2EDGE summary and detail actions | **Partial** | Detail data plus archive/restore/void confirmations and reason prompts are present, but no original lot detail/calculator/project-builder dialog, full pair-link workflow, date/name builder, editable inline detail fields, export or page-local validation/feedback. |
| `Pet2EdgePage` | Measure/Trend tabs, lot/stage/side selectors, fixture, T/B and L/R corner fields, Save measurements/correction buttons and shared workflow focus with draft handoff | **Partial** | Page inputs now persist into workflow saves and can submit all eight readings for selected lot/stage/side, but pass/fail/tolerance metrics, mirrored-back handling behavior, trend filters/charts, drill-through, and legacy fixture/metric parity are still absent. |
| `AnalyticsPage` | Floor life/Material/Logistics tabs and date ranges now drive `analyticsSnapshot`; readiness strip, active-pair/average-floor-life, usage/panels/setups/measurement KPIs and computed bar values are rendered | **Partial** | Computed bars are not the original Chart.js panels; no custom dates, grade/project/archive/legacy filters, export action, detailed tables, click-through, fullscreen or original analytics metrics such as forecasts/heatmaps/calculator bias. |
| `SettingsPage` plus `App` admin card | Lists/Profiles/Locations/Thresholds/Users/Audit/Import-export tabs, editable admin forms guarded by session PIN, mutation feedback and shared workflow forms | **Partial** | Several settings mutations are now wired, but missing legacy health/reachability gate, full restore/purge/import validation, complete list/location CRUD, audit filters/reasons and original protected admin layout. Always-visible workflow forms are broader than the legacy Settings-only action model. |
| `HelpPage` | Searchable six-guide documentation surface; App handles `?`, `g`, `m` and `Escape` shortcuts globally; Help now includes Print action and a keyboard-shortcuts table | **Partial** | Guide depth and live page-linking remain below legacy manual scope; PDF-specific flow remains absent. `m` now focuses Move workflow for selected pair, and Ctrl+Z triggers local one-step undo when available, but neither reaches full legacy timed/flow parity. |
| `App` shell | Distinct page nav, hash navigation through `shellHash`/`parseShellHash`, selected ID highlighting, global search/results, alert/status strip with clickable status routing, `/`/`?`/`g`/`[`/Escape shortcuts, persisted dark/light theme and nav collapse, backend loading/ready/error state, local-mode notice and active-actor selector, and save-state LED (`idle/saving/saved/conflict/error`) | **Partial** | Hash paths and selected IDs are supported, with status-strip links now routing into Roll Pairs status filters, but there are still no legacy subroutes such as analytics tabs, no Vienna live clock/notifications, search has no legacy overlay semantics beyond the current results, theme is only dark/light (no high contrast/reduced-motion per-user keys), and full unsupported-browser/connect/SharePoint gates, user-picker role flow, undo/toast/modal/folder footer remain absent. Actor selection is session-local and lacks the original pre-shell gate, avatar/role UX and persisted current-user semantics. |

### Revised workflow/mutation status

| Workflow | React UI evidence | Service evidence | Status |
|---|---|---|---|
| Create pair | Roll Pairs Register button focuses shared `workflow-create-pair`; form calls `rollPairWorkflow.createPair` with grade, width, top/bottom lot, length and condition | `RollPairWorkflowService.createPair` creates pair, two rolls and open periods with validation and audit | **Partial**: **service-complete for its contract; UI-wired but not UI-complete**. Original registration dialog/thickness/time/note/ID and page-local validation are missing |
| Move/archive/restore pair | Pair-card and `PairDetailPage` buttons focus shared move/archive/restore form with selected pair; form has reason and disabled states | `movePair` and legacy archive/restore validate conditions, timestamps/reasons and audit | **Partial**: **service-complete; UI handoff wired**, but no original detail-local action, thaw checkbox, history editor, confirmation/modal or correction flow |
| Create/edit lot, slot, pair/roll/period corrections | Lot/pair Edit buttons focus shared edit forms; no slot or period page controls | `LegacyCoreWorkflowService` exposes lot, slot, pair, roll and condition-period mutation/correction operations | **Partial**: **service-complete for exposed methods; UI partly wired**. Slot/roll/period correction UI is absent |
| Usage run, length measurement, PET2EDGE, void | Settings-only forms call usage/measurement/PET2EDGE/void methods; PET2EDGE page Save is not wired | Service validates and audits these operations; mutation service enforces revision conflicts | **Partial** |
| Settings/reference data | Read-only counts/lists and unconnected threshold inputs | Service supports projects/build-ups/settings and audited mutation primitives | **Partial** |
| Persistence/concurrency/audit | `App` reloads after workflow success, surfaces write errors, tracks visible save-state transitions, exposes conflict recovery reload action, provides retry plus download-failure-report actions, and local one-step undo for latest workflow write | Mutation layer checks expected revision, writes audit rows and returns mutation results | **Partial**: backend safeguards plus save/conflict/retry/download/undo UX are present; original timed Ctrl+Z undo semantics are still not fully equivalent |

The Usage/measurement/PET2EDGE/void row above predates the latest handoff
wiring: lot and Edge Offset page actions now focus the corresponding shared
forms. The status remains **Partial** because the page values are not all
bound to service inputs and the original page-local dialogs and feedback are
still absent.

## Status legend

* **Missing**: no corresponding React screen or interaction.
* **Partial**: some data or mutation is available, but the original visible
  workflow, calculations, validation, feedback, or visual treatment is absent.
* **Complete**: screen and behaviour are materially equivalent. No row below is
  currently complete.

**Service-complete vs UI-complete:** “Service-complete” means the current
repository/service contract validates, persists, audits and revision-checks the
operation (as evidenced by the TypeScript service implementation/tests). It does
not make the workflow UI complete. “UI-complete” requires the page action,
inputs, validation, feedback, navigation/detail context and visible behaviour
to be materially equivalent to the original. The newly wired page actions are
therefore recorded as **Partial** unless both conditions hold.

## Executive summary

| Area | Original evidence | React evidence | Status |
|---|---|---|---|
| Startup/browser/data-folder gate | `app.boot`, `showUnsupported`, `showConnect`, `tryReconnect`, `showSharePointMode` | `main.tsx` creates a repository service and `App.reload()` calls `dataService.load()` | Partial |
| User selection and audit actor | `showUserPicker`, `setUser`, `store.setCurrentUser` | `App` actor selector lists `system_operator` and active `data.users`; selected `actorId` is passed to workflow mutation options | Partial |
| Application shell | `index.html`, `paintStaticChrome`, `openShell`, `paintUser`, `paintFooter` | Header and button nav in `App.tsx` | Partial |
| Dashboard/alerts | `views/dashboard.js`, `paintAlertBanner`, `summaries` | `DashboardPage` uses `pairInsights`; App status strip uses `statusSummary` | Partial |
| Roll Pairs | `views/pairs.js` list/detail/register/move/history/edit/void/archive | Distinct roll-card page with search/filter and page actions that focus shared create/edit/move/archive/restore/void forms | Partial |
| Substrate Lots | `views/lots.js` list/detail/create/edit/link/void/calculator | Distinct lot-card page with search/filter and actions that focus shared create/edit/usage/measurement/void forms | Partial |
| Edge Offset/PET2EDGE | `views/pet2edge.js` measure/trend/fixture | Distinct measure/trend fixture page plus wired focus to a shared single-value correction form | Partial |
| Analytics | `views/analytics.js`, `analytics.js`, domain analytics | Distinct tab/range page with KPI/chart placeholder and unconnected export control | Partial |
| Settings/admin | `views/settings.js`, `admin-auth.js` | PIN-gated Settings workflows plus reference/profile/location/threshold/user/audit/import-export surfaces | Partial |
| Help/shortcuts/search | `views/help.js`, `wireSearch`, keyboard handlers | `HelpPage`, global search and App keyboard handlers exist; shortcut/help content remains incomplete | Partial |
| Import/export/backup/restore | `importer.js`, `exporter.js`, settings import/admin tabs | None | Missing |
| Visual system | `css/app.css`, `ui/*` | Small light card/table stylesheet | Missing |
| Accessibility/test expectations | `tests/a11y-audit.js`, `contrast.js`, `css-check.js`, `ui-smoke.js`, `preview.js`, `test.html` | `react-app/tests/rules.test.ts` only; no equivalent screen/UI audit | Missing |

## Global shell, startup and cross-cutting workflows

| Screen/workflow | Original source files/functions | Visible UI and actions | Validation/side effects | Current React component/page | Status | Visual differences | Functional differences |
|---|---|---|---|---|---|---|---|
| Unsupported browser | `app.js`: `boot`, `showUnsupported`, `gate` | Branded gate card; “This browser is not supported”; explains File System Access API and Chrome/Edge requirement | Branches on `store.isSupported()`; no data is opened | `App` shows backend loading/error state, but no browser-capability gate | Partial | Original dark branded gate with film-roll animation; React status/error text | React reports repository failure but does not detect or explain unsupported browser capabilities |
| Connect/reconnect data folder | `app.js`: `showConnect`, `connect`, `tryReconnect`, `openShell`; `store`: `hasSavedHandle`, `connect`, `reconnect` | “Choose data folder”, network-drive explanation, remembered handle note, error/toast on failure | File System Access picker; initializes/creates `abf_data.json`, backups, revision state; reconnect can fall back to picker | `RepositoryAbfDataService.load`; local adapter fetches `/abf_data.seed.json` and localStorage | Partial | Original full-screen gate and folder icon; React no gate or folder affordance | React cannot choose a folder, reconnect a handle, create backups, or use the legacy save/conflict UX |
| SharePoint startup mode | `app.js`: `showSharePointMode`, `switchLocalSession`; `sharepoint-repository.js`: `listMetadata`, list checks | Site/list reachability summary, accessible/missing counts, expandable list issues, “Switch to local mode” | Uses configured lists/read-only warning; catches connector/config errors | `SharePointAbfRepository` exists, but App has no metadata gate or mode switch | Missing | No SharePoint status card in React | No list diagnostics or local-session fallback |
| User picker | `app.js`: `showUserPicker`, `setUser`; `store`: `setCurrentUser`, `currentUser` | Active-user buttons with avatar, name and Admin role; no password | Actor is selected before shell; all audit rows use selected user | Header `<select>` lists System Operator and active users; mutation options carry selected `actorId` | Partial | Original pre-shell gate, avatars and role presentation; React inline select | No pre-shell user gate, avatar/role affordance, persistence or current-user store; actor selection does not govern all non-mutation UI |
| Shell/header | `index.html`; `app.js`: `paintStaticChrome`, `paintUser`, `paintFooter`, `openShell` | ABF mark/name/v2, save LED, Undo, global search, Help, keyboard shortcuts, user menu, side nav, folder/revision footer, main focus target | Shell is hidden until loaded; active hash route and `aria-current` updated | `App` header with eyebrow, app name, backend/actor badges, hash-aware nav, global search, status strip, persisted nav/theme controls, and save-state LED; workflow area now provides local one-step undo button | Partial | Original dark responsive Mission Control shell and icon rail remain visually different; React now has shell search/status/routing plus save LED and local undo control, but still lacks legacy keyboard/timed undo, user menu, folder/revision footer and full legacy affordances |
| Alert strip/nav badges | `app.js`: `paintAlertBanner`, `tickAlertBanner`, `setNavBadge`, `statusCounts`, `maybeNotify` | “All OK”/“Attention”, counts for OK/Warning/Critical/Expired/Blocked/Low length, active count, Vienna clock; count links filter pairs | React `statusSummary` computes active/OK/warning/critical/blocked/expired/low-length counts and `App` renders a status strip; strip buttons now route to Roll Pairs hash status filters | **Partial** | Strip/count categories and clickable filtering now exist, but counts use simplified remaining-length logic rather than legacy floor-life summaries; LEDs, Vienna live clock, notifications, nav badge and per-second ticker remain missing. |
| Search | `app.js`: `wireSearch`, internal `matches`, `draw`; `summaries` | Search input and results identify Pair/Lot/Supplier/PET2EDGE; selected result navigates to its page/ID | `shell.ts:searchRecords` searches pairs, supplier lots, lots and PET2EDGE; `App` renders max-eight results and navigates with selected IDs | **Partial** | Global search is materially wired, but matching/search overlay differs from legacy; no legacy pair summary/Edge Offset labels, keyboard result semantics or search result styling parity |
| Theme/motion/nav preferences | `app.js`: `readTheme`, `applyTheme`, `readMotion`, `applyMotion`, `readNav`, `applyNav`, `toggleNav`; CSS themes | Dark/light/high-contrast themes, reduced motion and collapsible icon rail persisted per user; `[` shortcut | `App` persists `abf-theme` dark/light and `abf-nav-collapsed`; `[` and button toggle nav; document `data-theme` is set | **Partial** | Dark/light and collapse are wired, but no high-contrast/reduced-motion modes, per-user preference keys, chart retheming or original icon rail |
| Hash routing/errors | `app.js`: `parseHash`, `route`, `draw` | `#/dashboard`, `/pairs`, `/pairs/:id`, `/lots`, `/lots/:id`, `/pet2edge`, `/pet2edge/:lot`, `/pet2edge/trend`, `/analytics/:tab`, `/settings`, `/help`; unknown/error empty states | `shell.ts:parseShellHash`/`shellHash` supports dashboard, pairs/roll_pairs, lots/substrate_lots, PET2EDGE, analytics, settings, help, selected IDs, `q` and `status`; `hashchange` updates App, Roll Pairs consumes hash `status`, Analytics consumes `selectedId` as tab input, analytics tab clicks update hash route, and unknown routes now show an inline route-error alert fallback | **Partial** | Deep links/back-forward/selected IDs, status-filter routing and analytics tab route sync are wired, but legacy route error page/focus/transition behavior remains absent. |
| Toasts/dialogs/menus | `ui/overlays.js`: `toast`, `toastError`, `dialog`, `confirm`, `promptReason`, `menu`, tips | Success/error toasts, modal forms with Cancel/validation, confirmation and reason prompts, user menu | Escape/outside click and focus/close handling; reasons recorded | React now has a toast host with success/error/info notifications, dismiss control, and Escape-to-dismiss latest toast; destructive actions use `window.confirm` + `window.prompt` reason collection (prefilling workflow reason) | Partial | Modal dialog/menu parity and rich focus-trap behavior are still missing; confirmations/reasons are browser prompts rather than app-styled overlays | Toast parity improved materially, but full overlay/menu parity remains incomplete |
| Save/conflict/undo | `app.js`: `saveState`, `paintSaveLed`, `undo`, `paintUndo`, `doReload`; `store`: `save`, `undoInfo`, `undoLast`, `checkConflict` | Saved/Saving/Not saved LED; retry/download on failure; Undo for 10 seconds/Ctrl+Z; conflict banner with reload | Re-read-before-write, revision conflict stops overwrite, backup and audit | Mutation service has optimistic revision checks and errors; `App` now exposes save-state LED transitions (`idle/saving/saved/conflict/error`), conflict reload action, retry-last-action control, download failure report action, and local one-step undo of the latest workflow write (button + Ctrl+Z shortcut) | Partial | Save LED/conflict/retry/download/local undo exist, but full legacy timed undo behavior remains missing | User can recover, download failure diagnostics, and locally undo the last write, but does not yet get strict legacy timed undo parity |

## Screen and workflow matrix

### Dashboard

| Original source/functions | Visible elements and actions | Validation/behaviour | Current React page | Status and differences |
|---|---|---|---|---|
| `js/views/dashboard.js`: `render`, `buildKpis`, `buildUrgent`, `buildMap`, `buildStockChart`, `buildUsageChart`, `buildTrendChart`, `chartPanel`, `tick`; `summaries.js`: `build`, `counts`, `active`, `forPair`; `domain.js`: status/forecast functions | Page head “Dashboard”; KPI tiles Active pairs, Warning, Critical, Expired, Blocked, Low length; clickable status filters; “Needs attention” urgent list with hourglass, pair/lot/grade, life bar, time left, condition and chip; storage map/grid; stock forecast, usage and PET2EDGE trend charts; empty getting-started state | Sorts urgent rows by expiry/time; live one-second figures; status thresholds and low-length semantics; map respects `slots_enabled`; chart fallback when Chart.js unavailable; links to pair/lot/Edge Offset details | `renderView("dashboard")` displays eight raw counts (pairs, rolls, lots, periods, usage runs, measurements, PET2Edge, audits), revision/saved metadata | **Partial**. Data totals are present, but no meaningful floor-life KPIs, status calculations, urgent list, map, charts, links, ticker or empty state. Visual difference: one generic card vs dense Mission Control layout. |

### Roll Pairs list and registration

| Original source/functions | Visible elements/actions | Validation/behaviour | Current React | Status |
|---|---|---|---|---|
| `js/views/pairs.js`: `render`, `renderList`, `showRegisterDialog`, `fillLots`, `linkedLotCell`, `drawRow`, `drawMore` | Header count, Export, Register pair; filters Status, Grade, Condition, Show archived; table Supplier lot, Status, Grade, Condition, Time left, Substrate lots; sortable/status-enriched rows, “Show more”, empty state | Search/query; archived hidden by default; worst roll status sorting; register requires Top/Bottom lot, grade, thicknesses, width, length, condition/time; duplicate supplier lot checks and numeric/future-time checks in store | `WorkflowActions` “Create roll pair” form: grade, top/bottom lot, width, initial length, start condition; `RollPairWorkflowService.createPair` | **Partial**. Core create mutation exists, but no list screen, filters, status/life display, export, dialog, thickness/note/time inputs or exact ABF ID generation. React width/length min > 0 and required browser validation; original has richer domain/store validation. |

### Roll Pair detail and operational actions

| Original source/functions | Visible elements/actions | Validation/behaviour | Current React | Status |
|---|---|---|---|---|
| `pairs.js`: `renderDetail`, `setDrawer`, `paintToggle`, `showSlotDialog`, `showMoveDialog`, `showCorrectDialog`, `showVoidDialog`, `showArchiveDialog`, `showRestoreDialog`, `showPairingMenu`, `doSwap`, `doUnpair`, `doRepair`, `showEditPairDialog`, `tick`, `buildCondPicker`, `drawGrid`; `lots.js`: `showCalculator` | Pair status card with live floor-life/hourglass, per-roll cards (length, supplier lot, condition); Move, thaw penalty, slot assignment, edit, swap Top/Bottom, unpair/repair; condition-history timeline with correction/void; archive/restore; linked substrate lots; measurement calculator | Move cannot be future/before current period; freezer thaw penalty rules; slot must exist, match condition and be free; corrections/void/archive require reason; calculator validates diameter/core/thickness and saves measurement; revision/audit/undo | Hash-selected `PairDetailPage` now renders computed status/floor-life/time-left, roll remaining lengths and conditions, condition history with Correct/Void actions, usage/length history, location/slot and Move/Edit/Archive/Restore/usage/measurement actions; shared workflow forms perform mutations including `updatePeriod`/`voidPeriod` with reason | **Partial**. Detail presentation and typed calculations exist, but no original hourglass/drawer/toggle, thaw/slot/swap/unpair/repair/correction dialogs, calculator, linked-lot detail, dedicated modal UX, or full page-local feedback/history editing parity. |

### Substrate Lots list/create/detail

| Original source/functions | Visible elements/actions | Validation/behaviour | Current React | Status |
|---|---|---|---|---|
| `js/views/lots.js`: `render`, `renderList`, `showCreateDialog`, `updatePreview`, `renderDetail`, `showEditDialog`, `addListEntry`, `toggleArchive`, `buildChangesCard`, `showRunDialog`, `voidRun`, `showCalculator`, `activeRuns` | Filters project/build-up/archived and search; table Project, Build-up, Lot, Description, Panels/setups, Pairs, ABF used, Created; New lot live name preview; detail with lot facts, linked pairs/runs, changes, Edge Offset summary; Edit, archive/restore, Link ABF pair, Void usage, calculator | Name generated from project/build-up/date/sequence unless legacy name; nonnegative panels/setups; duplicate/name/reference validation; usage computes metres from panels/setups, updates roll lengths, requires pair/lot and reason for void; links and audit | Hash-selected `LotDetailPage` renders planned/used/linked-run KPIs, project/build-up/material facts, usage-run table, PET2EDGE summary and Edit/usage/void actions; `lotDetailRows` computes non-voided runs and used metres | **Partial**. Detail data and usage aggregation exist, but missing original project/date name builder, list-level project/build-up filters, linked-pair dialog, changes history, calculator, void-run detail, archive/restore parity, export and page-local validation/feedback. |

### Edge Offset (PET2EDGE) measure

| Original source/functions | Visible elements/actions | Validation/behaviour | Current React | Status |
|---|---|---|---|---|
| `js/views/pet2edge.js`: `render`, `tabBar`, `effectiveSettings`, `filmWidthOfLot`, `buildSideCard`, `cluster`, `edgeField`, `save`, `buildPanelSvg`, `readValues`, `findValue`; `domain.js`: `pet2edgeMetrics`, `deriveTargetLrMm` | Page “Edge Offset”; lot selector, Open lot, Quarters toggle; Measure/Trend tabs; stage switch Dummy Panel/Lot Output; Front and Back cards with fixture drawing, four corners (TL/TR/BL/BR), T/B and L/R inputs; Pass/Fail/Incomplete, target/tolerance/deviation, metrics and delta cards | Blank or numeric values; values saved independently by lot/stage/side/corner/edge; tolerance from lot/settings; optional L/R derivation from film width; back mirroring; immediate status and audit | `Pet2EdgePage` now renders measure/trend tabs with lot/stage/side selectors, T/B and L/R inputs for TL/TR/BL/BR, and sends all entered readings through `WorkflowActions` into `legacyWorkflow.setPet2Edge`; workflow form also supports manual stage/side/corner/edge writes | **Partial**. Core entry wiring exists, but pass/fail/tolerance cards, mirrored-side behavior, legacy fixture parity, and trend analytics remain incomplete. |

### Edge Offset trend

| Original source/functions | Visible elements/actions | Validation/behaviour | Current React | Status |
|---|---|---|---|---|
| `pet2edge.js`: `renderTrend`, `passPanel`, `edgesPanel`, `skewPanel`, `dummyPanel`, `worstPanel`, `openLot`; `analytics.js`: `edgeOffset` | Trend charts/tables for pass rate, edge values, skew/offset and worst lots; filters project, build-up, lot, stage, side; click-through to lot | Aggregates complete measurements; distinguishes Dummy/Output and Front/Back; empty/readiness states | None; `pet2edge_values` is only a generic collection table | **Missing**. No chart/table, filters or click-through. |

### Analytics

| Original source/functions | Visible elements/actions | Validation/behaviour | Current React | Status |
|---|---|---|---|---|
| `js/views/analytics.js`: `render`, `readinessStrip`, `filterBar`, `panel`, `floorTab`, `lifeLostPanel`, `thawPanel`, `lifeAtUsePanel`, `wastePanel`, `materialTab`, `weeklyPanel`, `efficiencyPanel`, `forecastPanel`, `biasPanel`, `logisticsTab`, `thawToUsePanel`, `roomPerThawPanel`, `slotsPanel`, `activityPanel`; `js/analytics.js`: `defaultFilter`, `domainFilter`, `freshInputs`, `stockRows`, `metric`, `readiness`, `defaultEdgeFilter`, `edgeOffset` | Data-readiness strip; tabs Floor life, Material, Logistics; date range 30d/90d/1y/All/Custom; Grade/Project filters; Include archived/legacy toggles; Vienna timezone; KPI/chart panels, export buttons, click-through and empty guidance | Filters persisted in localStorage; charts use domain calculations; panel-specific requirements and exports; chart fullscreen | `renderView("analytics")` only counts rolls, usage records and condition records and states calculations are being ported | **Missing**. No analytics screen, filters, charts, exports, readiness or domain result presentation. |

### Settings/admin

| Original source/functions | Visible elements/actions | Validation/behaviour | Current React | Status |
|---|---|---|---|---|
| `js/views/settings.js`: `render`, `renderLock`, `attempt`, `renderUsers`, `userDialog`, `renderLists`, `deleteButton`, `setWidths`, `listEntryDialog`, `gradeDialog`, `renderProfiles`, `toggleOfficial`, `setDefaultProfile`, `profileDialog`, `renderThresholds`, `renderLocations`, `locationDialog`, `renderHealth`, `collectIssues`, `renderImport`, `showPreview`, `renderAudit`, `restoreCard`, `renderAdmin`; `admin-auth.js`: `mode`, `verifyAdmin` | PIN lock; tabs Users, Lists, Lifetime profiles, Thresholds, Locations, Health, Import/export, Audit log, Admin; add/edit/deactivate users; grades, widths, projects/build-ups; official/default profiles; warning/critical/length/PET/thaw settings; location slot grids; health issues; audit filters; backup restore; purge/admin PIN | PIN verification; names/codes and numeric ranges; delete only when unreferenced; reasons for sensitive changes; settings saved/audited; restore creates before-restore backup | `App` contains an Administration card with PIN input, Unlock and Lock. `AdminAuthService` is session scoped. | **Partial**. PIN UX and session lock exist, but all protected settings tabs, lists, profiles, locations, health, import/export, audit and restore are missing. Visual difference: card at bottom of every page rather than protected Settings route. |

### Help and keyboard workflows

| Original source/functions | Visible elements/actions | Validation/behaviour | Current React | Status |
|---|---|---|---|---|
| `js/views/help.js`: `render`, `guide`; `app.js`: keyboard handling in `wireGlobalEvents`, `homeKey`/`readHome` | Searchable manual with Getting started, status, register, move, link lot, measure length, Edge Offset, analytics, mistakes, backups, admin and keyboard guides; Print/PDF; links to relevant pages | Guide search filters text; print button calls `window.print`; shortcuts `/`, `?`, `g` then route key, `m`, `[`, Ctrl+Z, Esc | `HelpPage` is present with searchable guides, a print button (`window.print`) and a shortcut reference table; App handles `/`, `?`, `g/h/p/l/e/a/s`, `[` and `Esc` | **Partial**. Help/manual breadth and specific legacy shortcuts/flows are still incomplete. |

## Original source/function inventory

The following is the source-level coverage basis for the matrix. Named functions
include render functions, public workflow functions and the important helpers
that determine visible behaviour. Anonymous callbacks are intentionally grouped
under their enclosing function.

| Original file | Functions and responsibilities |
|---|---|
| `index.html` | Static gate/shell: `gate`, `gateCard`, topbar controls, alert/conflict banners, six nav links, main, toast host and dialog host; script dependency order |
| `js/config.js` | `str`, `pick`, `get`; environment/backend/auth/list configuration |
| `js/app.js` | `boot`, `showSharePointMode`, `switchLocalSession`, `tryReconnect`, `gate`, `showUnsupported`, `showConnect`, `connect`, `afterLoad`, `showUserPicker`, `setUser`, `homeKey`, `readHome`, `openShell`, `paintStaticChrome`, `paintUser`, `paintFooter`, `saveState`, `paintUndo`, `undo`, `paintSaveLed`, `themeKey`, `readTheme`, `applyTheme`, `motionKey`, `readMotion`, `applyMotion`, `navKey`, `readNav`, `applyNav`, `toggleNav`, `parseHash`, `route`, `statusCounts`, `paintAlertBanner`, `paintClock`, `tickAlertBanner`, `setNavBadge`, `wireSearch`, `matches`, `draw`, `handleKey`, `startTimers`, `doReload`, `reportSaveFailure`, `wireGlobalEvents`; startup, routing, shell, search, alerts, preferences, save/conflict/keyboard |
| `js/domain.js` | `toMs`, `hoursBetween`, `isFiniteNumber`, `maxHoursFor`, `consumedFraction`, `floorLifePct`, `timeLeftAtConditionH`, `roomEquivalentHLeft`, `periodImpactRoomH`, `openPeriod`, `currentCondition`, `statusFor`, `remainingLengthM`, `viennaWeekKey`, `stdev`, `runCounts`, `expiryTs`, `pairSummary`, `rollSummary`, `materialUse`, `lifeLostBySource`, `lifeAtUse`, `stockForecast`, `thawToUse`, `slotsOverTime`, `edgeOffset`, `pet2edgeMetrics`, `dataReadiness`, plus chart/grid aggregation helpers; business math and status |
| `js/store.js` | Runtime/file helpers (`runtimeConfig`, `backendMode`, `idb`, `nowIso`, `toIso`, `viennaDate`, `newId`, `nextPairId`, `rollId`); seed/settings (`seedData`, `getSetting`, `settingsObject`); load/save (`load`, `connect`, `reconnect`, `save`, `retrySave`, `downloadAsFile`, `checkConflict`); queries (`data`, `byId`, `currentUser`, `pairLotLabel`, `gradeLabel`, `status`, `entryUsage`); pair/lot/period/measurement/PET2EDGE writes (`createPair`, `movePair`, `correctPeriod`, `voidPeriod`, `assignSlot`, `setPet2Edge`, `createListEntry`, `updateSettings`, `saveGrade`, `createUser`, `updateUser`, `archivePair`, `restorePair`, `undoLast` and related helpers); validation, audit, revision and persistence |
| `js/sharepoint-repository.js` | `SpRepoError`, `listConfig`, `safeJson`, `requestJson`, `getDigest`, `upsertByKey`, `fromUsersItem`, `fromGenericIdItem`, `fromUsageRunsItem`, `toSystemStateItem`, `checkOneList`, `listMetadata`, `loadData`, `saveData`, `checkConflict` and list CRUD/normalization helpers; SharePoint diagnostics/adapter |
| `js/admin-auth.js` | `mode`, `verifyAdmin`; local PIN or Entra mode selection |
| `js/notifications.js` | `notify`; browser notification permission/use |
| `js/summaries.js` | `groupBy`, `build`, `fresh`, `all`, `active`, `forPair`, `invalidate`, `elapsedH`, `liveTimeLeftH`, `livePct`, `liveRoll`, `counts`; cached pair summaries |
| `js/analytics.js` | `defaultFilter`, `domainFilter`, `groupBy`, `freshInputs`, `stockRows`, `metric`, `readiness`, `defaultEdgeFilter`, `edgeOffset`; analytics inputs and memoized metrics |
| `js/importer.js` | `parseCsv`, `objOf`, `isNum`, `num`, `iso`, `cleanNote`, `condOf`, `gradeMapping`, `buildPlan`, `buildPeriods`, `buildPet2Edge`, `splitBuildup`, `positionOf`, `firstStart`, `viennaYmd`, `startSeq`; legacy CSV parse/preview/import plan |
| `js/exporter.js` | `hasXlsx`, `tablePairs`, `tableHistory`, `tableLots`, `tableUsage`, `tablePet2Edge`, `tableMeasurements`, `tableAudit`, `exportTables`, `exportAll`, `csvOf`, `download`, `exportRows`, `rowsButton`, `button`, `gradeName`, `codeOf`, `round`, `plain`; CSV/XLSX exports |
| `js/views/dashboard.js` | `pairHref`, `signature`, `render`, `buildKpis`, `whyText`, `buildUrgent`, `worstOf`, `buildMap`, `buildStockChart`, `startOfWeek`, `buildUsageChart`, `buildTrendChart`, `chartPanel`, `tick`; dashboard |
| `js/views/pairs.js` | `railHidden`, `render`, `renderList`, `showRegisterDialog`, `fillLots`, `linkedLotCell`, `renderDetail`, `setDrawer`, `paintToggle`, `showSlotDialog`, `showMoveDialog`, `showCorrectDialog`, `showVoidDialog`, `showArchiveDialog`, `showRestoreDialog`, `showEditPairDialog`, `showPairingMenu`, `doSwap`, `doUnpair`, `doRepair`, `tick`, `buildCondPicker`, `showErr`, `toLocalIso`; list/detail and all pair actions |
| `js/views/lots.js` | `render`, `renderList`, `showCreateDialog`, `fillList`, `currentSeq`, `updatePreview`, `renderDetail`, `shortLabel`, `labelOf`, `showEditDialog`, `listSelect`, `addListEntry`, `petSummary`, `toggleArchive`, `buildChangesCard`, `short`, `fact`, `showRunDialog`, `recompute`, `voidRun`, `showCalculator`, `activeRuns`, `rollsLabel`, `uniq`, `showErr`, `toLocalIso`; lot list/detail/link/measurement |
| `js/views/pet2edge.js` | `render`, `tabBar`, `effectiveSettings`, `filmWidthOfLot`, `buildSideCard`, `cluster`, `edgeField`, `judge`, `save`, `showQuarters`, `buildPanelSvg`, `renderTrend`, `passPanel`, `edgesPanel`, `skewPanel`, `dummyPanel`, `worstPanel`, `readValues`, `findValue`, `signed`, `mm`, `openLot`; measure/trend |
| `js/views/analytics.js` | `loadFilter`, `saveFilter`, `gradeName`, `projectName`, `lotName`, `pairHref`, `r1`, `r2`, `ts`, `render`, `readinessStrip`, `filterBar`, `panel`, `needRuns`, `histLabels`, `floorTab`, `lifeLostPanel`, `thawPanel`, `lifeAtUsePanel`, `wastePanel`, `materialTab`, `weeklyPanel`, `efficiencyPanel`, `forecastPanel`, `biasPanel`, `logisticsTab`, `thawToUsePanel`, `roomPerThawPanel`, `slotsPanel`, `activityPanel`; analytics UI |
| `js/views/settings.js` | `render`, `show`, `renderLock`, `attempt`, `renderUsers`, `userDialog`, `renderLists`, `deleteButton`, `setWidths`, `listEntryDialog`, `gradeDialog`, `renderProfiles`, `toggleOfficial`, `setDefaultProfile`, `profileDialog`, `defaultProfileName`, `renderThresholds`, `renderLocations`, `locationDialog`, `renderHealth`, `collectIssues`, `renderImport`, `showPreview`, `preview`, `renderAudit`, `fill`, `shortValue`, `restoreCard`, `renderAdmin`, `card`, `head`, `showErr`; settings/admin |
| `js/views/help.js` | `render`, `guide`; searchable in-app manual and print |
| `js/ui/core.js` | `esc`, `el`, `append`, `clear`, `mount`, `icon`, `formatTs`, `formatDate`, `formatDurationH`, `formatNumber`, `formatMetres`, `formatPct`, `countdownParts`, `pad2`, `reducedMotion`, `watchOffscreen`, `stagger`, `fadeSwap`, `countUp`, `groupDigits`, `displayStatus`, `statusChip`, `led`, `uid`, `linkLabels`, `shortLotLabels`, `pageHead`, `initials`, `conditionBadge`; DOM/render/accessibility primitives |
| `js/ui/components.js` | `panel`, `button`, `segmented`, `toggle`, `field`, `kpiTile`, `lifeBar`, `emptyArt`, `emptyState`, `skeleton`, `tabs`; reusable visible components |
| `js/ui/hourglass.js` | `hgHeight`, `crystalPath`, `hourglass`, `lifeReadout`; animated floor-life visualization |
| `js/ui/roll.js` | `woundRadius`, `filmRoll`, `lotTag`, `pairPlate`, `panelGlyph`; roll/pair illustrations |
| `js/ui/heatmap.js` | `heatmap`; occupancy/activity grid |
| `js/ui/overlays.js` | `toast`, `toastError`, `dialog`, `confirm`, `promptReason`, `tipHost`, `showTip`, `placeTip`, `hideTip`, `bindTips`, `tipRow`, `menu`; overlays and focus/keyboard behaviour |
| `js/ui/charts.js` | `hasChartJs`, `parseRgb`, `chartTheme`, `chartGradient`, `progressiveAnimation`, `mergeDeep`, `chartTooltip`, `chart`, `config`, `create`, `destroy`, `expandChart`, `sweepCharts`, `rethemeCharts`; Chart.js wrapper/fallback/fullscreen |
| `js/ui-kit.js` | Standalone UI-kit fixture builder used by `ui-kit.html` and `tests/ui-smoke.js`; assembles panels, fields, toggles, tabs, dialogs, charts, hourglasses, rolls, heatmaps and theme controls for visual/manual testing |

## CSS and visual parity evidence

`css/app.css` is the authoritative original visual system. It defines the dark
Mission Control default and `data-theme` variants, CSS variables, topbar/nav/
alert strip, gate cards, KPI tiles, status LEDs/chips, hourglass/roll SVGs,
tables, filters, dialogs, toasts, charts, responsive breakpoints, high
contrast and reduced motion. The original uses a persistent left navigation and
wide data-dense pages.

React `src/styles/app.css` defines the current Mission Control-inspired shell:
dark/light variables, a `#f5f6fa` page, centered `.abf-app`, header/nav,
cards, metric tiles, status strip, selected records, filters, workflow forms
and responsive layout. It still lacks the original gate, icon rail, hourglass/
roll/fixture drawings, chart panels, dialogs, toasts, high-contrast/reduced-
motion themes and the full status-chip/alert visual system. This remains a
visual **Partial**, even where React has a data value.

## Test/UI-helper evidence

| Original test/helper | Coverage implication | React equivalent/status |
|---|---|---|
| `tests/ui-smoke.js` | Builds the legacy UI helpers in a fake DOM, exercises buttons, dialogs, inputs, themes, animations and optional Chart.js | No equivalent React UI smoke test; **Missing** |
| `tests/a11y-audit.js` | Checks accessible names/labels, dialog cancel behaviour, focus and keyboard-related markup on preview routes | `App` labels some workflow selects, but no route/dialog audit; **Partial** |
| `tests/contrast.js` | Checks original CSS color contrast across themes/components | No React contrast test; **Missing** |
| `tests/css-check.js` | Checks expected original CSS selectors/variables and styling regressions | No React visual selector parity test; **Missing** |
| `tests/preview.js` | Demo/preview routes, fake chart mode, audit/performance modes, all important hashes (`#/dashboard`, pairs, pair detail, lots, PET2EDGE, analytics tabs) | React has hash routes and shell navigation, but no equivalent preview/audit matrix or analytics-tab route coverage; **Partial** |
| `tests/test.html` + `fixture_backup.js` | In-browser domain regression suite for floor life, status, lengths, usage, PET2EDGE and importer fixtures | React has 22 passing Node/domain, detail-model and service tests, including `insights.test.cjs`, `detail-view.test.cjs` and mutation/workflow coverage, but no screen/workflow browser coverage; **Partial** |
| `tests/preview.html` | Recreates the full shell for visual/manual testing | React has only Vite/webpack entry pages; no legacy shell preview; **Missing** |

### Latest React validation

`npm test` (the requested 22-test validation) passed with 22/22 tests. The
passing suite now covers typed floor-life and remaining-length calculations,
PET2EDGE metrics, `pairInsights`/`analyticsSnapshot`, readiness inputs,
pair/lot detail models,
optimistic revision checks, audited mutations, pair movement/archive/restore,
remaining legacy writes, condition-period validation, audit filtering and local
snapshot serialization. It does not validate rendered React routes, browser
gates, actor-picker UX, chart visuals or modal/toast parity.

## React implementation inventory used for comparison

* `src/main.tsx` loads config and creates the service factory, then mounts
  `App`; it does not construct a route tree.
* `src/App.tsx` owns `reload`, backend loading/ready/error state, local-mode
  notice, active `actorId` selection, admin `unlockAdmin`/`lockAdmin`, page
  selection, `focusWorkflow` and the shared `WorkflowActions` handoff. Workflow forms are
  rendered globally and expose create/edit pair, move/archive/restore pair,
  create/edit lot, usage run, length measurement, one PET2EDGE value and
  void-record forms. Page buttons select relevant IDs, scroll to the form and
  focus it; this is wiring, not equivalent page-local workflow UX. The old
  generic `CollectionTable` path has been replaced by distinct page components.
* `src/components/pages.tsx` owns `DashboardPage`, `RollPairsPage`,
  `SubstrateLotsPage`, `Pet2EdgePage`, `AnalyticsPage`, `SettingsPage` and
  `HelpPage`, plus shared `PageTitle`, `StatusBadge` and `EmptyState`.
  `DashboardPage` consumes `pairInsights`; `AnalyticsPage` consumes
  `analyticsSnapshot` and readiness/totals. Their controls provide local
  filtering/tab state and page-to-workflow action handoffs; the shared
  `WorkflowActions` forms call mutation services.
  Hash-selected pairs and lots now render `PairDetailPage` and
  `LotDetailPage`, backed by `src/domain/detail-view.ts`; these detail models
  calculate remaining length, usage totals, condition history, project/build-up
  facts and linked PET2EDGE values before rendering detail tables and actions.
* `src/shell.ts` owns `parseShellHash`, `shellHash`, `searchRecords` and
  `statusSummary`; these provide the current React shell's route, selected-ID,
  search and simplified alert-count behavior.
* `src/domain/abf-domain.ts` ports the pure calculations and
  `snapshotCounts`, but those calculations are not rendered in the equivalent
  screens.
* `src/services/roll-pair-workflow-service.ts` implements create/move
  validation and multi-record audit mutation.
* `src/services/legacy-core-workflow-service.ts` implements lots, runs,
  measurements, PET2EDGE, voids, slots, list/settings updates and corrections.
* `src/services/abf-mutation-service.ts` implements optimistic revision checks,
  repository writes and audit entries.
* `src/repositories/*` provide local, SharePoint and Dataverse adapters.
  Their presence is functional infrastructure, not UI parity.

## Recommended parity order

1. Recreate the gate, selected-user context, shell, hash routing, search, alert
   strip, save/conflict/undo and toast/dialog primitives.
2. Wire Dashboard and Roll Pair page actions and add the missing detail/status
   workflows because they provide the
   primary operational loop and status calculations.
3. Port Substrate Lots and Edge Offset measure/trend, including link/run/
   measurement workflows.
4. Port Analytics panels and exports.
5. Port protected Settings tabs, import/restore, Help and keyboard workflows.
6. Add the original CSS/theme/contrast/accessibility and route-level UI tests.
