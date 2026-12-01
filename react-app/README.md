# ABF Tracker - Power Apps code app

React + TypeScript version of the ABF Tracker, built as a Power Apps code app.
The original HTML app in the parent folder stays as the behaviour reference until go-live.

## How it is put together

| Part | Where | Notes |
|---|---|---|
| Screens | `src/pages/` | Home, Dashboard, Roll Pairs (list, detail, dialogs), Substrate Lots, Edge Offset, Analytics, Settings, Help |
| App shell | `src/App.tsx`, `src/shell.ts` | top bar, save lamp, undo, search, status strip, navigation, shortcuts |
| Calculations | `src/domain/` | floor life, status, length, edge offset, analytics (TypeScript port of `js/domain.js`) |
| Write rules | `src/legacy/store.js` | **copy** of the HTML app's `js/store.js`, so both apps write the same IDs, records and audit entries. Changes are marked `REACT:` |
| Import / export, lot fields, 3D tiles | `src/legacy/` | copies of the HTML app's files, unchanged |
| Data location | `src/repositories/` | `local` (browser, test data), `sharepoint` (17 lists), `dataverse` (later) |
| Sign-in | `src/identity/current-user.ts` | Microsoft account from Power Apps; a stand-in user when running locally |

The copied files under `src/legacy/` are plain JavaScript on purpose. They can be converted to
TypeScript one at a time later, with tests comparing old and new behaviour. The HTML app's
folder/backup code inside `store.js` is never called here.

## Scripts

- `npm run dev` - local dev server on http://127.0.0.1:5174 with the test data in `public/abf_data.seed.json`
- `npm run build` - type check + production build into `dist-webpack/` (what `pac code push` uploads)
- `npm test` - domain tests (Node) and screen/rule tests (Vitest)

Build tool: webpack (Vite was tried and dropped).

## Configuration (`.env`, see `.env.example`)

- `VITE_DATA_BACKEND=local|sharepoint|dataverse`
- `VITE_SHAREPOINT_SITE_URL` and the 17 list names (defaults `ABF_Users` … `ABF_SystemState`)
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

The SharePoint lists are created with the flow in `../sharepoint/CREATE_LISTS.md`.
