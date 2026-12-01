# ABF Tracker – Proposed SharePoint List Blueprint

This blueprint maps the current `abf_data.json` schema to SharePoint Lists with minimal behavior change.

## Design principles

- Preserve current domain/business logic in `react-app/src/domain/` and `react-app/src/legacy/store.js`.
- Keep all reads/writes behind repository/service layer (no direct list calls from views).
- Store immutable IDs from the app (`id`) and reference by ID.
- Keep audit and history append-only.
- Do not duplicate app-calculated values in SharePoint unless required for reporting.

## Required lists (core)

Every list also has a `data_json` column (Multiple lines of text) holding the complete record as the app
stores it. The app reads and writes that column, so no field is ever lost; the other columns mirror the
record for indexes, SharePoint views and Power BI. `Title` holds the record ID.

1. **ABF_Users**
2. **ABF_Settings**
3. **ABF_LifetimeProfiles**
4. **ABF_Grades**
5. **ABF_Projects**
6. **ABF_Buildups**
7. **ABF_Locations**
8. **ABF_RollPairs**
9. **ABF_Rolls**
10. **ABF_ConditionPeriods**
11. **ABF_SubstrateLots**
12. **ABF_UsageRuns**
13. **ABF_LengthMeasurements**
14. **ABF_Pet2EdgeValues**
15. **ABF_AuditLog**
16. **ABF_LegacyIdMap**
17. **ABF_SystemState**
18. **ABF_LotFields** (admin-defined extra fields on lots)
19. **ABF_Document** (single-document mode only) (single-row metadata)

## Column mapping

Below, `Text` means Single line of text unless noted.

### 1) ABF_Users
- `app_id` (Text, required, unique key in app)
- `name` (Text, required)
- `active` (Yes/No, required)
- `is_admin` (Yes/No, required)
- `email` (Text; matches the Microsoft sign-in)

Indexes: `app_id`, `active`, `email`.

### 2) ABF_Settings
- `setting_key` (Text, required)
- `value_json` (Multiple lines of text, plain text, required)
- `version` (Number, integer)

Indexes: `setting_key` (unique in app).

### 3) ABF_LifetimeProfiles
- `app_id` (Text, required)
- `name` (Text, required)
- `room_max_h` (Number)
- `fridge_max_h` (Number)
- `freezer_max_h` (Number)
- `thaw_penalty_room_h` (Number)
- `source` (Multiple lines text)
- `effective_from_ts` (Date/Time)
- `is_official` (Yes/No)
- `superseded_by` (Text, nullable, references `app_id`)

Indexes: `app_id`, `is_official`.

### 4) ABF_Grades
- `app_id` (Text, required)
- `name` (Text, required)
- `profile_id` (Text, nullable)
- `abf_thickness_um` (Number)
- `pet_thickness_um` (Number)
- `active` (Yes/No)

Indexes: `app_id`, `name`, `active`.

### 5) ABF_Projects
- `app_id` (Text, required)
- `code` (Text, required)
- `name` (Text, required)
- `active` (Yes/No)

Indexes: `app_id`, `code`, `active`.

### 6) ABF_Buildups
- `app_id` (Text, required)
- `code` (Text, required)
- `active` (Yes/No)

Indexes: `app_id`, `code`, `active`.

### 7) ABF_Locations

> Storage slots (fridge map) are not used in the Power Apps version. The list and the pair's
> `slot_no` / `location_id` columns stay, so data from the HTML app loads unchanged.

- `app_id` (Text, required)
- `name` (Text, required)
- `condition` (Choice: freezer/fridge/room)
- `rows` (Number, integer)
- `cols` (Number, integer)
- `active` (Yes/No)

Indexes: `app_id`, `active`.

### 8) ABF_RollPairs
- `app_id` (Text, required)
- `grade_id` (Text, required)
- `film_width_mm` (Number)
- `abf_thickness_um` (Number)
- `pet_thickness_um` (Number)
- `archived` (Yes/No)
- `version` (Number, integer)
- `location_id` (Text, nullable)
- `slot_no` (Number, integer, nullable)
- `legacy_single` (Yes/No)
- `note` (Multiple lines text)
- `archive_reason` (Multiple lines text)
- `archived_ts` (Date/Time, nullable)
- `created_ts` (Date/Time)
- `created_by` (Text)

Indexes: `app_id`, `archived`, `grade_id`, `location_id`.

### 9) ABF_Rolls
- `app_id` (Text, required)
- `pair_id` (Text, required)
- `position` (Choice: T/B/S)
- `supplier_lot_no` (Text)
- `initial_length_m` (Number)
- `version` (Number, integer)
- `archived` (Yes/No)

Indexes: `app_id`, `pair_id`, `position`.

### 10) ABF_ConditionPeriods
- `app_id` (Text, required)
- `roll_id` (Text, required)
- `condition` (Choice: freezer/fridge/room)
- `start_ts` (Date/Time, required)
- `end_ts` (Date/Time, nullable)
- `thaw_penalty` (Yes/No)
- `note` (Multiple lines text)
- `voided` (Yes/No)
- `version` (Number, integer)
- `kind` (Text)
- `void_reason` (Multiple lines text)
- `created_by` (Text)

Indexes: `app_id`, `roll_id`, `start_ts`, `voided`.

### 11) ABF_SubstrateLots
- `app_id` (Text, required)
- `name` (Text, required)
- `project_id` (Text, nullable)
- `buildup_id` (Text, nullable)
- `lot_date` (Date only)
- `seq_no` (Number, integer)
- `panels_planned` (Number, integer)
- `setups_planned` (Number, integer)
- `panel_size_json` (Multiple lines text; from `panel_size`)
- `panel_material` (Text)
- `customer_doe_id` (Text)
- `description` (Multiple lines text)
- `pet_tolerance_mm` (Number)
- `legacy_name` (Text)
- `archived` (Yes/No)
- `created_ts` (Date/Time)
- `created_by` (Text)
- `version` (Number, integer)
- `extra_json` (Multiple lines text; admin-defined extra fields)

Indexes: `app_id`, `name`, `project_id`, `buildup_id`, `lot_date`, `archived`.

### 12) ABF_UsageRuns
- `app_id` (Text, required)
- `pair_id` (Text, required)
- `rolls_affected_json` (Multiple lines text)
- `lot_id` (Text, nullable)
- `panels` (Number, integer)
- `setups` (Number, integer)
- `m_per_panel` (Number)
- `m_per_setup` (Number)
- `length_used_m` (Number)
- `run_ts` (Date/Time)
- `note` (Multiple lines text)
- `kind` (Text)
- `voided` (Yes/No)
- `void_reason` (Multiple lines text)
- `created_by` (Text)
- `version` (Number, integer)

Indexes: `app_id`, `pair_id`, `lot_id`, `run_ts`, `voided`.

### 13) ABF_LengthMeasurements
- `app_id` (Text, required)
- `roll_id` (Text, required)
- `radial_thickness_mm` (Number)
- `core_id_mm` (Number)
- `abf_um` (Number)
- `pet_um` (Number)
- `measured_length_m` (Number)
- `expected_length_m` (Number)
- `ts` (Date/Time)
- `note` (Multiple lines text)
- `kind` (Text)
- `voided` (Yes/No)
- `void_reason` (Multiple lines text)
- `created_by` (Text)
- `version` (Number, integer)

Indexes: `app_id`, `roll_id`, `ts`, `voided`.

### 14) ABF_Pet2EdgeValues
- `app_id` (Text, required)
- `lot_id` (Text, required)
- `stage` (Choice: dummy/output)
- `side` (Choice: front/back)
- `corner` (Choice: TL/TR/BR/BL)
- `edge` (Choice: tb/lr)
- `value_mm` (Number)
- `ts` (Date/Time)
- `kind` (Text)
- `voided` (Yes/No)
- `void_reason` (Multiple lines text)
- `created_by` (Text)
- `version` (Number, integer)

Indexes: `app_id`, `lot_id`, `stage`, `side`, `ts`, `voided`.

### 15) ABF_AuditLog
- `app_id` (Text, required)
- `ts` (Date/Time, required)
- `user_id` (Text, nullable)
- `entity` (Text, required)
- `entity_id` (Text, nullable)
- `action` (Text, required)
- `field_name` (Text, nullable)
- `old_value_json` (Multiple lines text)
- `new_value_json` (Multiple lines text)
- `reason` (Multiple lines text)

Indexes: `app_id`, `ts`, `entity`, `entity_id`, `user_id`.

### 16) ABF_LegacyIdMap
- `old_id` (Text, required)
- `new_entity` (Text, required)
- `new_id` (Text, required)

Indexes: composite uniqueness in app (`old_id` + `new_entity`), plus `new_id`.

### 17) ABF_SystemState
- `state_key` (Text, required)
- `state_value_json` (Multiple lines text)
- `version` (Number, integer)
- `updated_ts` (Date/Time)

Indexes: `state_key`.

### 18) ABF_LotFields
- `app_id` (Text, required)
- `label` (Text, required)
- `type` (Text)
- `required` (Yes/No)
- `active` (Yes/No)
- `sort` (Number, integer)
- `version` (Number, integer)

Indexes: `app_id`.

### 19) ABF_Document
Only used in the single-document mode (`VITE_DATA_BACKEND=sharepoint-json`): the whole dataset as one
JSON document, split into parts of up to 60,000 characters (a list text column holds about 63,000).
- `doc_rev` (Number, integer; the revision these parts belong to)
- `part_no` (Number, integer)
- `content` (Multiple lines text; one part of the JSON document)

Indexes: `doc_rev`.

---

## Relationships (logical, by ID)

- `ABF_Rolls.pair_id` -> `ABF_RollPairs.app_id`
- `ABF_ConditionPeriods.roll_id` -> `ABF_Rolls.app_id`
- `ABF_UsageRuns.pair_id` -> `ABF_RollPairs.app_id`
- `ABF_UsageRuns.lot_id` -> `ABF_SubstrateLots.app_id`
- `ABF_Pet2EdgeValues.lot_id` -> `ABF_SubstrateLots.app_id`
- `ABF_RollPairs.grade_id` -> `ABF_Grades.app_id`
- `ABF_RollPairs.location_id` -> `ABF_Locations.app_id`
- `ABF_SubstrateLots.project_id` -> `ABF_Projects.app_id`
- `ABF_SubstrateLots.buildup_id` -> `ABF_Buildups.app_id`
- `ABF_Grades.profile_id` -> `ABF_LifetimeProfiles.app_id`

Use plain-text IDs for compatibility with imported legacy IDs and easier migration.

---

## App-calculated fields (do not persist)

- Pair status (`ok/warning/critical/blocked/expired`)
- Percent floor life left
- Room-equivalent hours remaining
- Time-left countdown displays
- Dashboard aggregates/charts
- Analytics rollups/trends

These are recomputed by the app (`react-app/src/domain/`).

---

## Migration plan from `abf_data.json` (idempotent)

1. Load JSON file and validate `schema_version`.
2. Upsert master lists first: users/settings/profiles/grades/projects/buildups/locations.
3. Upsert transactional entities: roll_pairs/rolls/condition_periods/substrate_lots/usage_runs/length_measurements/pet2edge_values.
4. Append audit_log entries preserving timestamps and reasons.
5. Upsert `legacy_id_map` last.
6. Record migration checkpoint in `ABF_SystemState` (`last_migration_revision`, source hash, timestamp).

Duplicate prevention:
- Primary matching key is app ID (`app_id`) for all entity lists.
- For `ABF_LegacyIdMap`, block duplicates on (`old_id`, `new_entity`).
- Migration reruns must perform upsert, not insert-only.

---

## Notes for IT/manual list creation

- Keep list internal names stable once created.
- Enable indexed columns listed above before loading large history.
- Do not enforce hard delete workflows; ABF uses void/archive semantics.
- Keep date columns in UTC where possible; app renders Europe/Vienna views.
