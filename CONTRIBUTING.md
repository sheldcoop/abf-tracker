# Contributing to ABF Tracker v2

Short rules that keep the code small, layered and consistent. Read this
before changing a screen.

## 1. Layers — who may do what

| Layer | Files | May | May not |
|---|---|---|---|
| Business maths | `js/domain.js` | pure functions, unit suffixes in names (`_h`, `_m`, `_pct`, `_ts`) | touch the DOM, the store, `Date.now()` (take `now_ts`) |
| Data | `js/store.js` | read/write the data file, validate, audit, save | format anything for display |
| Shared read cache | `js/summaries.js`, `js/analytics.js` | feed `domain.pairSummary()` / `domain.analytics` from the store, cache it | contain maths of its own |
| Components | `js/ui/*.js` | build DOM, format for display, animate | read the store or call `domain` |
| Screens | `js/views/*.js`, `js/app.js` | compose components, call store writes | re-implement maths or status rules |

- **A pair's status, time left, % and length come from `ABF.summaries`**
  (`forPair`, `active`, `counts`). Never recompute them in a view.
- **Which status to show comes from `ui.displayStatus(stats)`**. Pass the
  whole summary or `statusFor()` result, never a bare `'blocked'`, so
  Expired (red) and Blocked (grey + lock) stay apart.
- New maths goes into `domain.js` **with a test** in `tests/test.html`.
- **Analytics results come from `ABF.analytics.metric(name, filter)`**. It
  recomputes only when the filter or the data changes, and fixes "now" per
  filter so a chart and its export agree. Never call it from a tick.

## 2. The 1 s ticker

`view.tick()` runs every second. It may only change **text** (and the
hourglass sand). Use `summaries.liveTimeLeftH(s)` / `livePct(s)`; never
re-render a panel or recompute summaries in a tick.

## 3. Components — use, don't rebuild

| Need | Use |
|---|---|
| a box with a title | `ui.panel({title, icon, status, actions, body})` |
| a button | `ui.button(label, {kind: 'primary'|'danger'|'ghost', icon, size})` |
| a choice of 2–5 | `ui.segmented({label, options, value, onChange})` |
| a number with a unit | `ui.field({label, type: 'number', unit: 'h'})` + `setState('valid'|'invalid', msg)` |
| a status | `ui.statusChip(stats)`, `ui.led(stats)` |
| a condition | `ui.conditionBadge(cond)` |
| floor life | `ui.hourglass(pct, stats, {condition, size})`, `ui.lifeReadout(...)`, `ui.lifeBar(...)` |
| a number that matters | `ui.kpiTile({label, value, status})` |
| a chart | `ui.chart(theme => config, {height, onPick, format, expand: true})` (legend swatches use each dataset's `tipColor`) |
| lot names on a chart axis | `ui.shortLotLabels(lots, codeOf)` → `19501.01`, `19448 BU-03` |
| tabs / dialog / toast / tooltip / menu | `ui.tabs`, `ui.dialog`, `ui.toast`, `ui.bindTips`, `ui.menu` |
| weekday x hour, or any grid of counts | `ui.heatmap({rows, cols, values, label, unit, colour})` |
| an export of a panel's table | `exporter.rowsButton(name, () => rows)` |
| nothing to show | `ui.emptyState({icon, title, text})` |

A new component goes into `js/ui/`, into `ui-kit.html` (all states), and
into this table.

## 4. Styling

- Colours only through tokens (`var(--ok)`, `var(--critical-fg)`, …).
  No hex in component rules. Fill colours (`--ok`) for bars, glows and
  sand; `-fg` variants for small text. Errors and destructive actions use
  `--danger`, never a status colour.
- Status mapping, everywhere: OK green · Warning amber · Critical orange ·
  Expired red · Blocked grey + lock. Conditions: Freezer ice blue ·
  Fridge teal · Room pink.
- 8 px spacing grid, `--radius` for inputs, `--radius-panel` for panels.
- Numbers use `.mono` / `.num` (Cascadia Mono, tabular).

## 5. Motion

- Animate only `transform` and `opacity` (SVG fill/stroke where needed).
- Check `ui.reducedMotion()` before starting JS motion; CSS is handled by
  the global switches. Long-running animations get `ui.watchOffscreen(node)`.
- Entrances use `animation-fill-mode: backwards`, never `both` (a held end
  state blocks hover transforms).

## 6. Safety

- User text never reaches `innerHTML`: use `ui.el(..., {text})`.
- No inline `onclick` in markup; delegate or use `el(..., {onclick})`.
- No new libraries, no CDN. Optional vendor files live in `vendor/` and the
  app must work without them.

## 7. Moving a screen to the new design — checklist

- [ ] Uses `summaries` + `displayStatus`, no own status maths
- [ ] Uses components from the table above, no one-off look-alikes
- [ ] **Old CSS for that screen deleted** from section 5 of `app.css`
- [ ] Old helpers it was the last user of deleted (e.g. `ui.countdown`)
- [ ] Keyboard: every control reachable, focus visible, Esc closes
- [ ] Checked in Dark, Light and High contrast

## 8. Checks before you push

```
node tests/smoke.js             the whole node suite in one go: syntax of all
                                .js files plus fields/identity/themes/icons/
                                scene/contrast/css/ui-smoke/recovery harnesses
open tests/test.html            all domain/store/importer tests pass
node tests/ui-smoke.js chart    every kit component builds and reacts
node tests/contrast.js          every text token pair passes WCAG AA
node tests/css-check.js         braces balance, every component's rules present
node tests/recovery-check.js    torn-write guard: pick matrix, load fallback,
                                park-before-write save
node tests/make-demo.js         rebuilds demo/abf_data.json through the store
preview.html?audit=1            accessibility audit of what is on screen (console
                                "AUDIT ..." lines): names, labels, ids, landmarks,
                                rendered-text contrast, focus rings, focus return
preview.html?scale=1000&perf=1  load test: 1 000 extra pairs, times every page
open tests/preview.html         the real app on the real backup fixture
open ui-kit.html                every component, every state, every theme
```

`tests/preview.html` and `ui-kit.html` accept `?theme=` / `?mode=`,
`?motion=reduce` and (kit) `?s=a-b` for headless screenshots; the preview
also takes `?demo=1`, `?fakechart=1` and `?click=<css>` (opens a dialog).

When you cut CSS with a script, cut to the next *rule* you mean, not to the
next section marker: that is how the film-roll rules were once lost.

## 9. Budgets (checked in step 10, keep them)

With 1 000+ pairs (`tests/preview.html?scale=1000&perf=1`, plain headless
`--dump-dom`, no virtual time):

| | budget | measured |
|---|---|---|
| summaries rebuild (at most once a minute) | < 100 ms | 42 ms |
| any page render | < 150 ms | 18-104 ms with Chart.js (Analytics 18-89 ms, Edge Offset Trend 20 ms) |
| the 1 s tick | < 5 ms | < 0.5 ms |
| DOM nodes on a page | < 10 000 | 442-4 793 |

Lists draw 100 rows at a time ("Show more"), the pair rail 25 per group.
A list that renders every row of a growing collection is a bug.

The accessibility audit must report 0 findings on every page and dialog in
all three themes. Every form field needs a label (`.field` labels are
linked by `ui.linkLabels`, run after each render); clickable rows need a
real link in them for the keyboard.
