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
- `npm run pa:run` - on its own (it starts the dev server itself; do not run `npm run dev` as well): runs the app in Power Apps against the real SharePoint (helper port 8080; open the link it prints)
- `npm run build` - type check + production build into `dist-webpack/` (what `pac code push` uploads)
- `npm test` - domain tests (Node) and screen/rule tests (Vitest)

Build tool: webpack (Vite was tried and dropped).

## Configuration (`.env`, see `.env.example`)

- `VITE_DATA_BACKEND=local|sharepoint|sharepoint-json|dataverse`
- the SharePoint list names (defaults as in `../sharepoint/SHAREPOINT_LIST_BLUEPRINT.md`)
- `VITE_DEV_USER_NAME` / `VITE_DEV_USER_EMAIL` - stand-in user for local runs

Admins are users with "Administrator" ticked in Settings > Users, matched to the Microsoft sign-in by
email. Until an admin has an email, the signed-in person is treated as admin (first-time setup).

## What to change for an environment (and its lists)

Only two files hold environment values:

| File | What is in it | How to change it |
|---|---|---|
| `power.config.json` | the Power Platform environment ID and the connected lists | **never by hand**: `npx pa app init` (first time in an environment) and `connect-lists.ps1 -Tool pa` write it (or the same with `pac`) |
| `.env` (copy of `.env.example`) | how the data is stored (`VITE_DATA_BACKEND`) and the list names | edit it: `local` for testing, `sharepoint-json` or `sharepoint` in Power Apps |

Steps for an environment:
1. `npx pa auth login` (sign in with your work account).
2. Only if `power.config.json` has no environment yet, or a different one: rename it, then
   `npx pa app init -e <environment-id> -n "ABF Tracker" -b ./dist-webpack -a http://localhost:5174`.
   The ID is in make.powerapps.com > gear > Session details.
3. In `.env` set `VITE_DATA_BACKEND=sharepoint-json` (one JSON document) or `sharepoint` (lists).
4. Connect the lists: `..\sharepoint\connect-lists.ps1 -Mode json -Tool pa` (drop `-Mode json` for lists mode).
5. `npm run build`, then `npx pa app push`.

The list names do not need changing: they are the defaults the SharePoint flow creates; to use other names, change the `VITE_SHAREPOINT_LIST_...` lines in `.env`.

Going live step by step: **`../docs/GO_LIVE.md`**. Lists: `../sharepoint/CREATE_LISTS.md`; connecting them: `../sharepoint/connect-lists.ps1`.
