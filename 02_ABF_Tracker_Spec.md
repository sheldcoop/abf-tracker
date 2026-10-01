# ABF Tracker v2: Requirements Specification
Owner: Prince Khurana (R&D Lithography) · Version 1.4 · 23.09.2026 · zero-install HTML edition

**Changes in 1.4 (M0 dry-run decisions):** Archived rolls' open period closes at the roll's last period **end time**, not the record's creation timestamp; the legacy re-pair rule matches on material type + `createdAt` + one A-lot and one B-lot; orphan thaw penalties at the end of an archived roll attach to the closing period.

**Changes in 1.3 (M0 review decisions):** Standard profile is official at go-live; thaw checkbox on any freezer exit; thaw penalty stored as a count; PET2EDGE bottom-corner swap on import; panel height and "back side mirrored" settings; re-pair lost legacy pairs; archived rolls' open periods closed on import; `archived_ts` and lot `created_ts`/`created_by` added; negative remaining length clamped and flagged; grade mapping step in import; §19 resolved.

## 1. Purpose and scope
Track ABF film **roll pairs** through freezer, fridge and room storage. The app calculates **floor life**, records **length usage** per substrate lot, and checks **PET2EDGE film centering**. It is a **zero-install browser app**: you open `index.html` in Edge or Chrome and nothing is installed. Data lives in a **JSON file in a folder the user picks** (local or network drive), not in the browser cache. It replaces the demo `ABF_Live_Tracker_*.html`, which used browser-only storage, had no users and no audit trail.

Keep the data model portable, so the app can move to a Python server on a VM later with a plain import.

**In v1 scope:** everything the old tool does, improved, plus the dashboard, in-app alerts, audit log, settings/admin, import from the old tool, and Excel export.

**Out of scope for v1:** a server, simultaneous multi-user editing, email/Teams alerts, barcode/QR scanning, SSO, MES/SAP integration. Keep hooks so these can be added later.

## 2. Users and access
- Fewer than 5 users (R&D team), **one user at a time**, normally on one PC. The data folder can sit on a network drive.
- **Login:** pick your name from a list, with no password. The choice is remembered in the browser, and the name shows top-right and in every audit entry.
- **Admin:** the Settings pages and lifetime profiles are protected by an admin PIN, stored as a SHA-256 hash. This is soft protection only, because anyone with folder access can edit the JSON.
- Users have stable IDs, so SSO can be added after a later move to a server.
- **Seed user:** Prince Khurana (admin). Other users are added later in Settings.

## 3. Naming and glossary
| Term | Meaning / format |
|---|---|
| **Roll Pair** | Main unit. Top + Bottom ABF rolls used together. ID `ABF-YYMMDD-NN` (auto, NN is a running number per day; date = Europe/Vienna local date of creation). |
| **Roll** | One physical roll. ID `ABF-YYMMDD-NN-T` or `-B` (`-S` for a legacy single). |
| **Supplier Lot No.** | Supplier lot on each roll. Top and Bottom may share the same lot. |
| **ABF Grade** | Material grade from an admin-maintained list. It sets the default lifetime profile and film thicknesses. |
| **Storage Condition** | Freezer (−20 °C), Fridge (−2 °C), Room (23 °C). |
| **Floor Life** | Remaining usable life, in % and time left. |
| **Condition History** | List of condition periods for a roll. |
| **Substrate Lot** | Panels processed with ABF. Name `PROJECT-BUILDUP-YYMMDD-NN`, e.g. `PRJ-5-2-5-260923-01`, built automatically from dropdowns. |
| **Usage Run** | One lamination run: pair, substrate lot, panels, setups. |
| **Length Measurement** | A calculator result saved as a correction of remaining length. |

Project and Build-up come from admin lists (start empty; filled in Settings). Optional extra lot fields, not part of the name: panel size, panel material, customer / DOE ID, description.

## 4. Floor-life model (the core rule)
**Lifetime profile** fields:
- name
- max storage hours per condition: `room_max_h`, `fridge_max_h`, `freezer_max_h`
- `thaw_penalty_room_h`
- source / reference text
- effective date
- `is_official` flag

**Seed profiles** (values taken from the old tool):
| Profile | Room | Fridge | Freezer | Note |
|---|---|---|---|---|
| **Standard (Arrhenius)** (official, default) | 168 h | 2362.8 h (≈98 d) | 21 900 h (30 months) | Engineering model, Ea ≈ 70.6 kJ/mol. Official at go-live. |
| **Supplier** (not official) | 24 h | 337.5 h (≈14 d) | 4320 h (180 d) | Supplier datasheet values, to be verified. Shown as "Engineering estimate". |

Both profiles use thaw penalty = 4 h (real room-hours).

An admin can later mark Supplier as official and make it the default in Settings (audited); no code change needed.

**Calculation.** Consumed fraction:

```
f = Σ (real_h in period / max_h of that condition) + Σ (thaw_penalty_count × thaw_penalty_room_h / room_max_h)
```

- Voided periods are skipped. The open period uses `now` as its end.
- Floor life remaining % = `max(0, 1 − f) × 100`.
- Time left at current condition = `(1 − f) × max_h(current condition)`.
  - It updates live every second in the UI.
  - Computed by `domain.js` from the stored periods; the UI recomputes it each second.

This matches the old tool's ratio method (ratio = max_h ÷ 168).

**Display rules**
- **Status profile:** status comes from the profile assigned to the roll's ABF Grade. Only profiles marked `is_official` may be assigned to a grade (validated in `store.js`). A grade with no profile uses the global default official profile (Standard at go-live).
- Any other profile (Supplier at go-live) is shown small as "Engineering estimate". It never drives status.
- **Team note (display change vs old tool):** the old "H left" meant room-equivalent hours. The new main figure is **real time left at the current condition**, so a freezer roll shows thousands of hours. The detail card also shows "room-equivalent h left" = `(1 − f) × room_max_h` for comparison.

**Status thresholds** (in Settings):
| Status | Default |
|---|---|
| OK | above Warning |
| Warning | ≤ 25 % floor life |
| Critical | ≤ 10 % floor life |
| Expired | 0 % |
| **Blocked** | Expired, or remaining length < `min_usable_length_m` (separate setting, default 0 m). Not usable. |

**Thaw penalty:** manual checkbox shown on **any move out of the Freezer** (to Fridge or to Room). Each tick adds `thaw_penalty_room_h` (4 h) of real room time. It is stored as a count on the period that starts at that move (normally 0 or 1; legacy data may have 2).

## 5. Roll pairs and storage conditions

**Register a pair (one form):**
- ABF Grade and film width (488 / 484 mm; the list is editable)
- Top supplier lot and Bottom supplier lot
  - The Bottom lot is auto-filled from the Top lot until the user edits it.
- Nominal length (25 / 50 / custom m), applied to each roll
- Start condition and start time (backdating allowed)
- Optional note

**Move condition:**
- Default is **both rolls together**, with an option for "this roll only".
- Fields: time (default now, backdating allowed), note, and the thaw checkbox (only shown when the roll leaves the Freezer).
- A split pair shows a **Split** badge until both rolls are in the same condition.

**Other rules**
- Each roll has its own condition history and floor life. The pair view shows both rolls side by side, and the pair status is the worst of the two.
- Swap Top/Bottom and unpair/re-pair are admin actions and are audited.
- Archive a pair when it is used up or scrapped (reason required). Archiving closes the open periods at `archived_ts`. Restore is possible and reopens a period in the last condition from the restore time.

## 6. Storage locations and slots (optional feature)
- Admin-configurable locations. Each has a name, a condition type, and a slot count laid out in a grid of rows × columns.
- Default: "Fridge 1", 16 slots, 4×4. The feature can be turned off.
- One pair occupies one slot, and a slot can't be double-booked.
- The slot is freed automatically when the pair leaves that location's condition or is archived.
- Dashboard **fridge map**: slots coloured by status, with a tooltip showing pair ID, grade and time left. Click to open the pair.

## 7. Substrate lots
- Create through a form. The name is built from Project + Build-up + date + running number, and a preview shows the name live.
- A manual name is allowed only for legacy or imported lots, flagged "legacy".
- Fields:
  - planned panels and setups
  - panel size and material
  - customer / DOE ID
  - description
  - allowed PET2EDGE deviation in mm (default from Settings)
- The lot page shows its usage runs, the linked pairs, and PET2EDGE.
- A lot may be run on more than one pair; each pair gets its own usage run with its own full deduction.

## 8. Usage and remaining length
**Usage Run** fields:
- pair
- rolls affected (default both, or Top or Bottom only)
- substrate lot
- panels and setups
- time, user, note

A run consumes **Top and Bottom equally**: `length_used_m` is deducted from each affected roll.

Length used = `panels × m_per_panel + setups × m_per_setup`. Defaults are 0.5 and 1.0, set in Settings. The factors used are **stored on each run**.

**Calculator** (per roll):

```
L_m = π (R_out² − R_core²) / (t_ABF + t_PET)
R_core = core ID / 2,   R_out = R_core + radial thickness
```

- Mind the units: mm and µm in, metres out.
- Defaults: core ID 83.8 mm, ABF 20 µm, PET 52.33 µm. The ABF and PET thicknesses default from the ABF Grade.
- Saving creates a **Length Measurement**. It shows measured vs expected and the difference, and never overwrites silently.
- It can be applied to the paired roll too, after asking.

**Remaining length** = last measurement (or initial length) − Σ usage since that measurement.
- If the result is negative, display **0 m** and show a "negative length" flag (warning badge + Health view). The raw value is kept for the flag.

**Low-length warning:** remaining < `low_length_warning_m` (Settings, default 5 m). It is a warning only.

**Blocked:** remaining < `min_usable_length_m` (Settings, default 0 m). This is a separate setting from the warning.

## 9. PET2EDGE film-centering check
- Per substrate lot there are two **stages**, **Dummy Panel** and **Lot Output**, stored separately.
  - The old tool had a bug where both stages shared the same data.
- Each stage has **Front** and **Back** sides.
- Each side has 4 corners: TL, TR, BL, BR.
- Each corner has two values: **T/B distance** (to the top/bottom panel edge, target **13 mm**) and **L/R distance** (to the left/right edge, target **11 mm**).
- Targets and tolerance are configurable. Tolerance defaults to the lot's allowed deviation.
- Old-tool note: L/R was derived as (510 − film width)/2. Keep it as an optional "derive from film width" setting.
- **Back side:** values are entered as seen when looking at the back (not mirrored). Setting `pet_back_mirrored` (default **off**); when on, Left and Right are swapped for the Back side before computing metrics.
- **Visual:**
  - The panel is drawn to scale with the film outline overlaid.
  - Each value is shown green or red.
  - An arrow shows the shift direction.
- **Metrics** (per stage and side):
  - X-shift = (mean Left − mean Right) / 2. Positive means the film is shifted right.
  - Y-shift = (mean Top − mean Bottom) / 2. Positive means the film is shifted down.
  - Skew (rotation):
    - Δleft = TL(L/R) − BL(L/R), and Δright = TR(L/R) − BR(L/R).
    - Skew = ((Δleft − Δright) / 2) ÷ vertical distance between the top and bottom measurement points, in mrad. Positive = clockwise.
    - Do not average Δleft and Δright: under rotation they have opposite signs and cancel.
    - The vertical distance = panel height − 2 × T/B target. Panel height is a setting, default **515 mm** (→ 489 mm).
  - Pass/Fail per value and overall.
  - Front vs Back comparison, and Dummy vs Output delta.
- **Trend chart:** X and Y shift per lot over time, with a tolerance band, to detect laminator drift.

## 10. Dashboard and in-app alerts
- **KPI cards:** active pairs, Warning, Critical, Expired/Blocked, low length.
- **Urgent list:** sorted by time left, with one click to open.
- **Fridge map** (§6).
- **Stock:** metres remaining by ABF Grade.
- **Usage:** metres per week by project, for the last 12 weeks.
- **PET2EDGE:** centering trend (latest lots).
- **Alerts:**
  - A top banner with counts is visible on every page.
  - Status badges appear in the sidebar.
  - Optional browser notifications while the tab is open.
  - No email or Teams in v1.
- Every 30 s, check whether the data file was changed by someone else (revision check, §15). The live ticker runs every 1 s.

## 11. Settings / admin (PIN protected)
- Users: add, deactivate, admin flag.
- Admin lists: ABF Grades (with default profile and film thicknesses), film widths, Projects, Build-ups.
- Lifetime profiles:
  - create or edit (versioned, never overwritten)
  - mark as official; choose the global default official profile
  - the source text is required
- Thresholds: status %, low length, length factors, PET2EDGE targets and default tolerance, panel height (515 mm), back side mirrored (off), calculator defaults.
- Storage locations and slots, with an on/off switch.
- Admin PIN change.
- "Purge archived older than X" (hard delete, audited; uses `archived_ts`).

## 12. Audit trail and corrections
- `audit_log` gets an entry for every create, update, void, archive and restore, and for every settings change.
- Each entry records ts, user, entity, entity_id, action, field, old, new, reason.
- **Corrections:** any user may correct a history time, note, usage run or measurement, but a **reason is mandatory**.
  - Old and new values are logged.
  - Records are **voided** (hidden, with the reason kept), never deleted.
- Each pair and lot page has a "History of changes" tab. The full audit log is viewable and filterable in Settings.

## 13. Import, export and backup
- **One-time import** of the old tool's "Backup All" CSV (single PC). The format is in the old HTML, `exportAllData()`:
  - Sections `===SECTION:MATERIALS===` and `===SECTION:LOTS===`.
  - Each material row is repeated once per history record.
- **Import mapping:**
  - **Rolls:** each material becomes a roll. `pairedBatchId` and `rollPosition` become the pair.
    - **Re-pair lost pairs:** two unpaired materials with the same material type and the same `createdAt`, one carrying an **A-lot** and the other a **B-lot** (the letter before the trailing digits, e.g. `6123-316-A38` / `6123-316-B39`), become one pair (A = Top, B = Bottom). The rest of the lot number may differ. The old importer lost these links.
    - Any other unpaired roll becomes a pair with one roll, flagged "legacy single".
    - Missing `initialLength` → use `remainingMeters`.
  - **Grades:** a mapping step in the preview merges the legacy material-type spellings into grades (user confirms or edits the mapping). New grades default to ABF 20 µm, PET 52.33 µm and the default official profile.
  - **History and live state:** records become condition periods, using real hours (the old `consumed` column is ignored). `currentState` and `stateStartTime` become the open period.
    - Penalty records become thaw penalties: each is added to the count of the period that starts where the preceding non-penalty record ends (in record order); if none matches, the next period in record order. Report these cases.
    - Notes: strip the " (synced)" / "(synced)" suffix.
    - **Archived rolls:** close the open period at the roll's **last period end time** (`max(endTime)` over its non-penalty records); set `archived_ts` to the same value.
      - Do **not** use the record's `timestamp` column: that is the clock time at which the move was entered, which in the real backup runs up to 6 days later than the physical move.
      - A roll with no non-penalty record keeps `stateStartTime` as both the close time and `archived_ts`; report it.
      - A penalty record with no period after it (last record on an archived roll) is **added to the count of the period being closed**, so the penalty is not lost. Report these cases.
  - **Lots and usage:** lots become substrate lots with legacy names.
    - Create **one usage run per (pair, lot)**, never one per `linkedLotIds` entry. A link on both rolls of a pair gives one run with `rolls_affected = both`; a link on one roll only gives that roll.
    - The run uses the lot's panels and setups. A lot linked to two pairs gives a full run on each pair.
    - Run timestamp fallback: old links have no timestamp, so use the lot's `createdAt`, flagged "legacy".
    - Report in the preview how many duplicate links were merged.
  - **Length:** if `remainingMeters` ≠ initial − usage, add a "legacy correction" measurement so the numbers match.
  - **PET2EDGE:** stored under the Output stage with `kind = legacy`.
    - Top corners (TL, TR): value [0] = T/B, value [1] = L/R.
    - **Bottom corners (BL, BR): value [0] = L/R, value [1] = T/B** (the old UI placed the inputs this way; confirmed by the data).
  - **Anomalies** (gaps, overlaps, missing periods, suspect Top/Bottom positions, length mismatches) are imported **as-is** and listed as warnings in the preview. They are fixed afterwards with audited corrections.
- **Import flow:**
  1. Upload.
  2. **Preview report**: counts, grade mapping, and problems such as broken links, missing dates, gaps/overlaps, re-paired pairs, penalty attachment cases.
  3. Confirm, then write.
  - Everything is audited as "Imported from HTML tool". Running the same file twice must not duplicate data; match on old IDs.
- **Export:** `.xlsx` from any list (pairs, history, lots, usage, PET2EDGE, audit), using SheetJS vendored locally.
- **Backup:**
  - On the first save of each day, copy the data file to `backups/abf_data_YYYY-MM-DD.json` in the data folder, keeping the last 30.
  - A manual "Download backup" button is also available.

## 14. Data model (JSON collections in `abf_data.json`)
Top level: `schema_version`, `revision` (+1 on every save), `saved_ts`, `saved_by`, and then one array per collection below. The field lists are the same as a future SQL table, so migration is simple.

- `users(id, name, active, is_admin)`
- `settings(key, value_json, version)`
- `lifetime_profiles(id, name, room_max_h, fridge_max_h, freezer_max_h, thaw_penalty_room_h, source, effective_from_ts, is_official, superseded_by)`
- `abf_grades(id, name, profile_id, abf_thickness_um, pet_thickness_um, active)`
- `projects(id, code, name, active)`
- `buildups(id, code, active)`
- `locations(id, name, condition, rows, cols, active)`
- `roll_pairs(id, grade_id, film_width_mm, location_id, slot_no, legacy_single, note, archived, archive_reason, archived_ts, created_ts, created_by, version)`
- `rolls(id, pair_id, position, supplier_lot_no, initial_length_m, archived, version)` — position `T` | `B` | `S`
- `condition_periods(id, roll_id, condition, start_ts, end_ts NULL=open, thaw_penalty, note, kind, voided, void_reason, created_by, version)` — `thaw_penalty` is an integer count
- `substrate_lots(id, name, project_id, buildup_id, lot_date, seq_no, panels_planned, setups_planned, panel_size, panel_material, customer_doe_id, description, pet_tolerance_mm, legacy_name, archived, created_ts, created_by, version)`
- `usage_runs(id, pair_id, rolls_affected, lot_id, panels, setups, m_per_panel, m_per_setup, length_used_m, run_ts, note, kind, voided, void_reason, created_by, version)`
- `length_measurements(id, roll_id, radial_thickness_mm, core_id_mm, abf_um, pet_um, measured_length_m, expected_length_m, ts, note, kind, voided, void_reason, created_by, version)`
- `pet2edge_values(id, lot_id, stage, side, corner, edge, value_mm, ts, kind, voided, void_reason, created_by, version)` — stage `dummy` | `output`, side `front` | `back`, corner `TL|TR|BL|BR`, edge `tb` | `lr`

`kind` = `normal` | `legacy` | `legacy_correction`. Every correctable table has `version` for optimistic locking.
- `audit_log(id, ts, user_id, entity, entity_id, action, field, old_value, new_value, reason)`
- `legacy_id_map(old_id, new_entity, new_id)`

IDs are strings. References point to IDs; never nest one collection inside another.

**Seed settings (defaults):** `status_warning_pct` 25, `status_critical_pct` 10, `low_length_warning_m` 5, `min_usable_length_m` 0, `m_per_panel` 0.5, `m_per_setup` 1.0, `pet_target_tb_mm` 13, `pet_target_lr_mm` 11, `pet_default_tol_mm` 2, `pet_derive_lr_from_width` false, `pet_panel_width_mm` 510, `pet_panel_height_mm` 515, `pet_back_mirrored` false, `calc_core_id_mm` 83.8, `default_profile_id` = Standard, `slots_enabled` true, `film_widths_mm` [488, 484].

## 15. Data file and store (`js/store.js`)
- **Connect:** on first use, the user picks a data folder with the File System Access API (`showDirectoryPicker`), which works in Edge/Chrome only. The folder handle is saved in IndexedDB. On later visits, one click on "Reconnect data folder" grants permission again.
- **Load:** read `abf_data.json`, validate it, and migrate it if `schema_version` is older.
- **Save:** after every change, write the whole file:
  1. Re-read the file first. If its `revision` is higher than the one loaded, **stop** and show: "Data was changed by <saved_by> at <saved_ts>. Reload?". Never overwrite.
  2. Otherwise, write the file with `revision + 1`.
- **Store functions:** all writes go through one module that validates the input, writes the audit entry and saves. Views never change data directly. Main functions:
  - `createPair`, `movePair`, `correctPeriod`, `voidPeriod`, `archivePair`, `restorePair`
  - `createLot`, `addUsageRun`, `addMeasurement`, `setPet2Edge`, `updateSettings`
- **Errors:** a failed save shows an error toast, keeps the change in memory, and offers "Retry" and "Download as file". No data is lost silently.
- **Unsupported browser** (e.g. Firefox): show a clear message saying to use Edge or Chrome.

## 16. UI / UX
- **Layout:** top bar (app name, alert banner, search, user, theme), left navigation, and main content.
  - Navigation: Dashboard, Roll Pairs, Substrate Lots, PET2EDGE, Settings.
- **Roll Pairs:**
  - List with status chip, time left, grade, slot and length.
  - Filters: status, grade, condition, archived.
- **Pair detail:**
  - A large status card showing % floor life, time left at the current condition, current condition and since when.
  - Top and Bottom shown side by side, with move buttons.
  - Tabs: Condition History (with a timeline bar coloured by condition), Usage & Length, Changes.
- **Style:**
  - Themes: Light (corporate blue), Dark, High-contrast.
  - SVG icons, 8 px spacing grid, tabular numbers for times and lengths.
  - Toasts and confirm dialogs, with empty states and loading skeletons.
  - Keyboard: `/` for search, `Esc` to close dialogs.
- **Forms:** validate inline, and make sure no action can leave the data inconsistent.

## 17. Non-functional
- **Zero install:** open `index.html` from a folder, with no server, no install and no internet.
- **Classic scripts:** plain `<script src>` files, not ES modules, because modules don't load from `file://`. Use one global namespace per file, e.g. `ABF.domain`.
- **Vendored libraries:** download these once by hand into `vendor/`: Chart.js (`chart.umd.min.js`) and SheetJS (`xlsx.full.min.js`).
- **Performance:** the list handles more than 1000 pairs smoothly, and a save takes under 1 s on a network drive.
- **Tests:** `tests/test.html` runs all `domain.js` tests and importer tests in the browser, showing a green or red summary.
  - The real backup CSV is embedded as a JS string (`tests/fixture_backup.js`), because `file://` can't fetch files.
  - It includes the old tool's numbers:
    - 14.064 h in the fridge under Standard = 1 room-hour consumed.
    - 24 h room under Supplier = 100 % consumed.
    - Pair 5Y14-707 at 23.09.2026 08:00 Vienna, Standard: 52.1 %, 87.53 room-equivalent h left.
  - It includes a check that re-importing the real backup CSV creates no duplicates.

## 18. Milestones
| # | Milestone |
|---|---|
| M0 | Review spec + old tool + real backup CSV. Confirm file layout, data model, formulas and open points. **No code.** ✓ Done (v1.3) |
| M1 | `domain.js` + `tests/test.html` |
| M2 | `store.js`: folder connect, load/save, revision check, daily backups, schema + migration, seed data, audit writer, ID generator |
| M3 | App shell: `index.html`, themes, user picker, navigation, toasts, alert banner, `esc()` helpers |
| M4 | Roll Pairs: register, list, detail, moves (pair or single), thaw, live ticker, history corrections, archive |
| M5 | Substrate Lots (name builder), Usage Runs, calculator measurements, length display |
| M6 | PET2EDGE centering view + trend |
| M7 | Dashboard + fridge map + alerts |
| M8 | Settings / admin |
| M9 | Import from old tool + xlsx export |
| M10 | Hardening: error handling, accessibility, performance, README, final test checklist |

## 19. Decisions (resolved 23.09.2026)
1. **Official profile:** Standard at go-live; Supplier shown only as "Engineering estimate". Prince checks the supplier datasheet later and can switch in Settings.
2. **Thresholds:** Warning 25 %, Critical 10 %.
3. **Thaw penalty:** 4 real room-hours; checkbox on any exit from the Freezer (to Fridge or Room).
4. **PET2EDGE:** swap BL/BR values on import; panel height 515 mm (editable); back side not mirrored (setting, default off).
5. **Legacy pairs:** re-pair the 4 lost pairs (match on type + `createdAt` + A/B lot letter); close archived rolls' open period at their last period end time.
6. **Usage:** a run consumes Top and Bottom equally; a lot run on 2 pairs keeps the full deduction on each; lot `createdAt` is the legacy run timestamp.
7. **Lists:** grades created from legacy data via the mapping step (default ABF 20 µm / PET 52.33 µm); user Prince Khurana (admin); projects and build-ups start empty.
8. **Length:** `min_usable_length_m` = 0; negative remaining is clamped to 0 and flagged.
9. **Legacy anomalies:** import as-is with warnings; fix later with audited corrections.

## 19b. Decisions — Metrology-parity upgrade (DRAFT, 01.10.2026, Prince)

Status: Final — accepted by Prince on 01.10.2026.
Scope of this record: the ABF improvement plan only (fields, build-up, themes,
welcome/login/tiles, sign-out, icons, smoke runs, shared-drive deployment). It does
not approve any later stage; each implementation phase returns on `go`.

- **D1 (settled): Build-up stays on New Lot.** The lot keeps project + build-up
  (both required, as today in `js/views/lots.js`). Reason: the team must track
  for which project, lot and build-up each ABF was used. The metrology precedent
  (build-up belongs to the request, not the lot) is explicitly rejected — no
  data migration. Inline "add build-up" without leaving the dialog is kept.
- **D2 (settled): Admin-defined custom fields start with substrate lots only.**
  Same module shape as metrology `extra-fields.js` (types text/longtext/number/
  choice/multichoice/yesno/date; answers stored by field ID; rename-safe;
  delete-only-while-unused, else hide). Roll Pairs reuse the same module later.
  The `path` field type is dropped (no UNC paths needed).
- **D3 (settled): Deployment is a shared drive, JSON only.** Code + data folder
  live on the share (same pattern as metrology `docs/OFFICE_SETUP.md`: everyone
  who uses the tool needs write access to the data folder). Consequences kept:
  revision-conflict "reload wins" rule, daily backups (keep 30), audited
  restore, plus the one new guard from metrology — a rotating `abf_data.prev.json`
  against torn writes. No server, no SSO, no PIN/roles. Smoke runs are
  engineer-style runs on the share: automated smoke in `tests/test.html` plus a
  short `docs/TEST_RUN.md` checklist.
- **D4 (settled 01.10.2026: option a): full three.js Home port.** The metrology
  `scene3d.js` engine is ported (one shared WebGLRenderer, calm 30fps, hover
  energy, off-screen pause, still-icon fallback, reduced-motion disables all),
  reusing the identical vendored `three.min.js` r160 build (last file://-safe
  classic build, MIT; copy the file plus its README provenance note from the
  metrology repo — no new dependency, no download). New ABF scenes only:
  winding roll (Pairs), hourglass (Dashboard), substrate stack (Lots),
  edge-offset gauge (Edge Offset), bars (Analytics), gear (Settings),
  PCB welcome (welcome card, like metrology's welcome scene). Other doors reuse
  the still-icon fallback until they earn a scene.

## 20. Old-tool bugs and weaknesses (must not repeat)
- Data only in one browser's localStorage, with no users and no audit trail.
- Dummy Panel and Lot Output PET2EDGE share the same data.
- PET2EDGE bottom-corner inputs were stored as [L/R, T/B] but coloured against the T/B, L/R targets.
- The lifetime-mode toggle was only a view: it wasn't saved and it recalculated all history, so there was no single official status.
- The thaw penalty meant different things in the two modes.
- The calculator overwrote remaining length and conflicted with the lot deductions.
- The importer lost pair links when the partner row came later in the file.
- User text was inserted with `innerHTML` (XSS risk), with inline `onclick` everywhere, in one 2,800-line file.
