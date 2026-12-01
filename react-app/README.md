# ABF Tracker - Power Apps code app

React + TypeScript version of the ABF Tracker, built as a Power Apps code app.
The original HTML app stays on the `main` branch as the behaviour reference until go-live.

## How it is put together

| Part | Where | Notes |
|---|---|---|
| Screens | `src/pages/` | Home, Dashboard, Roll Pairs (list, detail, dialogs), Substrate Lots, Edge Offset, Analytics, Settings, Help |
| App shell | `src/App.tsx`, `src/shell.ts` | top bar, save lamp, undo, search, status strip, navigation (collapse at the bottom left), user menu (theme, reduce motion, start page), shortcuts, refresh from other PCs |
| Look | `src/styles/app.css`, `src/legacy/ui/`, `src/ui/kit.tsx` | the original stylesheet and visual components (icons, panels, KPI tiles, hourglass, film-roll tags, tooltips, dialogs, charts with full-screen button), unchanged; `kit.tsx` gives React pages the same markup. `compat.css` and `react-extras.css` hold the few additions |
| Calculations | `src/domain/` | floor life, status, length, edge offset, analytics (TypeScript port of the old HTML app's calculations) |
| Write rules | `src/legacy/store.js` | **copy** of the HTML app's `js/store.js`, so both apps write the same IDs, records and audit entries. Changes are marked `REACT:` |
| Import / export, lot fields, 3D tiles | `src/legacy/` | copies of the HTML app's files, unchanged (Export buttons use the original exporter) |
| Data location | `src/repositories/` | `local` (browser, test data), `sharepoint` (18 lists, one row per record), `sharepoint-json` (one JSON document in `ABF_Document`, last 10 saves kept, Restore in Settings > Admin), `dataverse` (placeholder, see `../docs/DATAVERSE_MIGRATION_BLUEPRINT.md`) |
| Sign-in | `src/identity/current-user.ts` | Microsoft account from Power Apps; a stand-in user when running locally |

The copied files under `src/legacy/` are plain JavaScript on purpose. They can be converted to
TypeScript one at a time later, with tests comparing old and new behaviour. The HTML app's
folder/backup code inside `store.js` is never called here. Storage slots (fridge map) were removed from
this version; the `ABF_Locations` list and the `slot_no` / `location_id` columns stay so existing data loads unchanged.

## Scripts

- `npm run dev` - local dev server on http://127.0.0.1:5174 with the test data in `public/abf_data.seed.json`
- `npm run build` - type check + production build into `dist-webpack/` (what `pac code push` uploads)
- `npm test` - domain tests (Node) and screen/rule tests (Vitest)

Build tool: webpack (Vite was tried and dropped).

## Configuration (`.env`, see `.env.example`)

- `VITE_DATA_BACKEND=local|sharepoint|sharepoint-json|dataverse`
- the SharePoint list names (defaults as in `../sharepoint/SHAREPOINT_LIST_BLUEPRINT.md`)
- `VITE_DEV_USER_NAME` / `VITE_DEV_USER_EMAIL` - stand-in user for local runs

Admins are users with "Administrator" ticked in Settings > Users, matched to the Microsoft sign-in by
email. Until an admin has an email, the signed-in person is treated as admin (first-time setup).

## Switching environment

Environment values live in two files:

1. `.env`: data backend, SharePoint site URL, list names.
2. `power.config.json`: Power Platform environment and connections. Do not edit by hand; run:
   ```
   pac auth create --environment <environment-id>
   pac code init --environment <environment-id>
   pac code add-data-source -a sharepointonline -t <list name> -d <site url>   # once per list
   npm run build && pac code push
   ```

Going live step by step: **`../docs/GO_LIVE.md`**. Lists: `../sharepoint/CREATE_LISTS.md`; connecting them: `../sharepoint/connect-lists.ps1`.
