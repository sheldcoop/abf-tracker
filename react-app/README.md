# ABF Tracker React App (Migration Target)

This folder contains the React + TypeScript migration target for ABF Tracker.

## Scope in this stage

- React + TypeScript + Vite app scaffold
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

- `npm run dev:vite` - Vite dev server
- `npm run build:vite` - TypeScript + Vite production build
- `npm run dev:webpack` - Webpack dev server fallback
- `npm run build:webpack` - TypeScript + Webpack production build
- `npm test` - Node tests

## Runtime configuration

Use `.env` (see `.env.example`) with:

- `VITE_DATA_BACKEND=local|sharepoint|dataverse`
- `VITE_ADMIN_AUTH_BACKEND=local-pin|entra-id`
- SharePoint list names and site URL
- Dataverse environment URL/API version placeholders

## Notes

- No production secrets/tokens are stored in this app.
- SharePoint and Dataverse adapters are explicit boundaries; authenticated
  connector wiring is required before production use.
