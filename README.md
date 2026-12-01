# ABF Tracker

Floor life, length and Edge Offset tracking for ABF film roll pairs on the R&D lamination line.
A Power Apps code app (React + TypeScript, built with webpack). Data is stored in SharePoint;
the design keeps a later move to Dataverse simple.

## Folders

| Folder | What is in it |
|---|---|
| `react-app/` | The app. This is what is published to Power Apps. |
| `sharepoint/` | Setting up SharePoint once: list definitions, how to create the lists, the connect script. |
| `docs/` | Go-live guide, what to ask IT, the plan for moving to Dataverse. |

## Try it on your PC

Needs Node.js 18 or newer.

```
cd react-app
npm install
npm run dev
```

Open the address it prints (usually http://localhost:8080). Without a `.env` file the app runs in
**local mode**: test data, stored in this browser only, signed in as "Local Admin".

Other commands (in `react-app/`): `npm test` (all tests), `npm run build` (the build that gets published).

## Going live

Follow **[docs/GO_LIVE.md](docs/GO_LIVE.md)**: what IT must enable, creating the SharePoint lists,
connecting them, `pac code push`, loading the data and removing the test data.

More: [react-app/README.md](react-app/README.md) (how the code is organised),
[docs/IT_REQUIREMENTS.md](docs/IT_REQUIREMENTS.md), [sharepoint/CREATE_LISTS.md](sharepoint/CREATE_LISTS.md),
[docs/DATAVERSE_MIGRATION_BLUEPRINT.md](docs/DATAVERSE_MIGRATION_BLUEPRINT.md).
