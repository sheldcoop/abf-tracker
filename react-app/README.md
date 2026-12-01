# ABF Tracker React App (Migration Target)

This folder contains the React + TypeScript migration target for ABF Tracker.

## Scope in this stage

- React + TypeScript app, bundled with webpack (the build Power Apps uploads)
- Webpack fallback config retained
- Runtime backend selection (`local` / `sharepoint` / `dataverse`)
- Repository boundaries:
  - LocalAbfRepository
  - SharePointAbfRepository (adapter boundary)
  - DataverseAbfRepository (adapter boundary)
- `RepositoryAbfMutationService` application layer for create, update, archive,
  optimistic revision checks, and audit-log writes. Mutations require the
  revision the caller loaded and never write the legacy app's data directly.
- `RollPairWorkflowService` typed pair registration and condition moves,
  including open-period history, freezer thaw penalties, and legacy validations.
- `LegacyCoreWorkflowService` typed substrate-lot, usage-run, calculated
  length-measurement, PET2EDGE, void, and pair archive/restore workflows.
- Session-scoped Admin unlock boundary

The original ABF HTML/JavaScript app remains intact in the parent folder and is
the behavior reference during migration.

## Scripts

- `npm run dev` - local dev server on http://127.0.0.1:5174 (test data from `public/abf_data.seed.json`)
- `npm run build` - type check + production build into `dist-webpack/` (what `pac code push` uploads)
- `npm test` - domain/service tests plus shell/rule tests
- `npm test` - Node tests

## Runtime configuration

Use `.env` (see `.env.example`) with:

- `VITE_DATA_BACKEND=local|sharepoint|dataverse`
- `VITE_DEV_USER_NAME` / `VITE_DEV_USER_EMAIL` - stand-in user for local runs. Inside Power Apps the Microsoft sign-in is used instead; admins are users with `is_admin` in the Users list, matched by email.
- SharePoint list names and site URL
- Dataverse environment URL/API version placeholders

## Notes

- No production secrets/tokens are stored in this app.
- SharePoint and Dataverse adapters are explicit boundaries; authenticated
  connector wiring is required before production use.

## Switching environment

All environment-specific values live in two files:

1. `.env` (copy from `.env.example`): data backend, SharePoint site URL, list names.
2. `power.config.json`: Power Platform environment and connections. Do not edit by hand; run:
   ```
   pac auth create --environment <environment-id>
   pac code init --environment <environment-id>
   pac code add-data-source -a sharepointonline -t <list name> -d <site url>   # once per list
   npm run build && pac code push
   ```
