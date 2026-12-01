# ABF Tracker Dataverse Migration Blueprint

This blueprint prepares Dataverse as a future backend option without changing ABF UI/business rules.

## 1) Proposed table names

- `abf_user`
- `abf_setting`
- `abf_lifetimeprofile`
- `abf_grade`
- `abf_project`
- `abf_buildup`
- `abf_location`
- `abf_rollpair`
- `abf_roll`
- `abf_conditionperiod`
- `abf_substratelot`
- `abf_usagerun`
- `abf_lengthmeasurement`
- `abf_pet2edgevalue`
- `abf_auditlog`
- `abf_legacyidmap`
- `abf_systemstate`

## 2) Ownership model

- Organization-owned recommended for all operational tables.
- Audit table organization-owned and append-only policy.

## 3) Primary name columns

- Use human-readable display names:
  - `abf_rollpair`: `abf_name` (pair id text)
  - `abf_substratelot`: `abf_name` (lot name)
  - Master tables: code/name columns

## 4) Alternate keys (stable ABF IDs)

- Add alternate key column `abf_appid` on all ID-based tables.
- `abf_setting`: alternate key on `abf_settingkey`.
- `abf_legacyidmap`: alternate composite key (`abf_oldid`, `abf_newentity`).

## 5) Dataverse column type guidance

- IDs/codes: Text
- Flags: Yes/No
- Numeric values: Decimal/Whole Number as applicable
- Timestamps: DateTime (UTC)
- Long notes/reason/json payload: Multiline text
- Enumerations: Choice columns

## 6) Relationships

- rollpair 1-* roll
- roll 1-* conditionperiod
- rollpair 1-* usagerun
- substratelot 1-* usagerun
- substratelot 1-* pet2edgevalue
- grade *-1 lifetimeprofile (optional)
- rollpair *-1 grade
- rollpair *-1 location (optional)
- substratelot *-1 project (optional)
- substratelot *-1 buildup (optional)

## 7) Choice columns and values

- condition: freezer, fridge, room
- roll position: T, B
- pet2edge stage: dummy, lot_output
- pet2edge side: front, back
- pet2edge corner: TL, TR, BR, BL
- pet2edge edge: T, B, L, R

## 8) Required vs optional

- Required: stable app id key, core foreign keys, created timestamps where currently enforced.
- Optional: notes/reasons where currently nullable.

## 9) Status/status-reason strategy

- Keep ABF-specific lifecycle (`voided`, `archived`) as explicit columns.
- Use Dataverse state/status only for platform lifecycle if needed; do not overload ABF logic.

## 10) Archive/void strategy

- No hard deletes for business entities.
- Archive via `abf_archived=true` + reason/timestamp.
- Void via `abf_voided=true` + reason.

## 11) Audit history

- Keep dedicated `abf_auditlog` table.
- Append-only write pattern from service layer.

## 12) Concurrency/version handling

- Keep ABF revision semantics in `abf_systemstate` (`abf_revision`).
- Also use Dataverse row version/ETag checks on updates.

## 13) SharePoint-to-Dataverse mapping

- Map each SharePoint list to corresponding Dataverse table by app IDs.
- Convert SharePoint JSON text fields into typed Dataverse fields/relationships where possible.

## 14) Migration order

1. Master data (users/settings/profiles/grades/projects/buildups/locations)
2. rollpair + roll
3. conditionperiod
4. substratelot
5. usagerun + lengthmeasurement
6. pet2edgevalue
7. auditlog + legacyidmap + systemstate

## 15) Duplicate prevention

- Use alternate keys (`abf_appid`, and composite legacy key).
- Migration must be idempotent upsert, never insert-only.

## 16) Environment variables / connection references

- `VITE_DATA_BACKEND=dataverse`
- `VITE_DATAVERSE_ENVIRONMENT_URL`
- `VITE_DATAVERSE_API_VERSION`
- Connector/reference IDs managed outside frontend env files.

## 17) Required Dataverse security roles

- ABF Admin role: CRUD + append/append-to across ABF tables + configuration.
- ABF Operator role: read/create/update limited operational tables; no schema privileges.

## 18) Privilege split (admins vs normal users)

- Admins: settings/lists/profile/location changes, archive/restore controls.
- Operators: operational updates (runs, measurements, task-related records).

## 19) Calculated fields not to migrate as stored values

- Floor-life percentages
- Time-left countdown values
- Status rollups/analytics aggregates
- Dashboard counters

These remain calculated in domain code.

## 20) SharePoint JSON fields to normalize in Dataverse

- `panel_size_json` -> typed width/height columns or related table
- `rolls_affected_json` -> relationship table `abf_usagerunroll`
- `old_value_json` / `new_value_json` in audit remain multiline text unless expanded by audit schema

---

Dataverse table creation is intentionally not performed in this session. This file is the implementation contract for IT/Power Platform admins.
