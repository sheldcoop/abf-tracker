# ABF Tracker in Power Apps - go-live guide

Step by step, from an empty SharePoint site to people using the app.
Every step says **who** does it. "You" = the ABF-Tracker site owner.

---

## 0. Before you start

| What | Who | How to check |
|---|---|---|
| Code apps switched on in the environment | IT | make.powerapps.com shows your code app after `pac code push` (step 4) |
| Power Apps Premium licence for every user | IT | portal.office.com > My account > Subscriptions |
| You own the ABF-Tracker SharePoint site | you | Site > ⚙ > Site contents > + New > List is available |
| On your PC: Node.js, git, pac CLI | you | `node -v`, `git --version`, `pac --version` |

What to send IT: `docs/IT_REQUIREMENTS.md`.

---

## 1. Choose how the data is stored

Set once in `react-app/.env` (copy `react-app/.env.example` to `.env` the first time).

| `VITE_DATA_BACKEND=` | Stores the data as | Good for |
|---|---|---|
| `sharepoint` (**recommended**) | 18 SharePoint lists, one row per record | many users, fast saves, SharePoint views and Power BI, later move to Dataverse |
| `sharepoint-json` | one JSON document (like `abf_data.json`) in the list `ABF_Document` | simplest set-up; fine for a few users; no reporting on the data; keeps the last 10 saves, restorable in Settings → Admin |
| `local` | this browser only | trying the app with test data |

You can switch later: download a JSON copy (Settings > Import / export), change `.env`, publish,
then load the copy (step 5).

### How `sharepoint-json` stores the data, and its versions

- **One document, split in parts.** The whole dataset is one JSON document (the same format as the
  old `abf_data.json`). A SharePoint text column holds about 63,000 characters, so the document is
  cut into parts of 60,000. Each part is one item in `ABF_Document` with three columns:
  `doc_rev` (the save number), `part_no` (1, 2, 3 …) and `content` (that piece of the JSON).
- **Every save is a new version.** A save writes the new version completely first (all its parts),
  and only then tidies up. If a save stops half way (network gone), the half-written version is
  ignored and the app keeps reading the last complete one; the next save removes the leftovers.
- **The last 10 versions are kept.** Older ones are deleted automatically on the next save.
- **Restore an earlier version:** Settings → Admin → *Earlier versions* lists the saved versions
  (number, date, who saved). *Restore* puts that version back **as a new save**, so the version you
  replaced stays in the list and a restore can be undone the same way. Admins only.
- **Two people saving at once:** before writing, the app checks nobody saved in between. If someone
  did, nothing is written: the latest data is loaded and the person is asked to redo their change.
- **Other PCs:** every minute (and when the window gets focus) the app checks for a newer version
  and reloads quietly; it waits while a dialog is open or a change is not yet saved.
- **Do not edit `ABF_Document` by hand** in SharePoint. For a copy outside the app use
  Settings > Import / export > Download JSON.
- SharePoint's own version history on the list is not needed for this; the 10 versions above are
  what the app uses. The code is in `react-app/src/repositories/sharepoint-json-repository.ts`
  (`KEEP_VERSIONS = 10`, `PART_CHARS = 60000`).

---

## 2. Create the SharePoint lists (you, once, ~20 min)

Follow `sharepoint/CREATE_LISTS.md` (one Power Automate flow).
It creates all 19 lists; the single-document mode only uses `ABF_Document`, the rest stay empty.

Check: Site contents shows `ABF_Users` … `ABF_LotFields` and `ABF_Document`.

---

## 3. Connect the lists to the app (you, once, ~5 min)

In a terminal:

```powershell
cd abf-tracker
git pull
cd react-app
npm install
pac auth list                          # the right environment marked with *? If not:
pac auth create --environment <environment-id>
pac code init --environment <environment-id>   # only the first time

..\sharepoint\connect-lists.ps1               # for sharepoint (18 lists)
..\sharepoint\connect-lists.ps1 -Mode json    # for sharepoint-json (ABF_Document only)
```

The script prints the connected names. It must end with "All … list(s) connected."

### pac or pa: either Power Apps CLI works

Microsoft has two command-line tools for code apps. They do the same job and write the same files
(`power.config.json`, `.power/`), so the app works with either; pick one and stay with it.

| Step | `pac` (Power Platform CLI) | `pa` (comes with the app, run with `npx`) |
|---|---|---|
| Sign in | `pac auth create --environment <id>` | `npx pa auth login` |
| First time in an environment | `pac code init --environment <id>` | `npx pa app init -e <id> -n "ABF Tracker" -b ./dist-webpack -a http://localhost:5174` (`power.config.json` already holds your environment: only needed in a new one; pa refuses while that file exists, so move it aside first) |
| Connect the lists | `..\sharepoint\connect-lists.ps1` | `..\sharepoint\connect-lists.ps1 -Tool pa` |
| Publish | `npm run build` then `pac code push` | `npm run build` then `npx pa app push` |
| Run on your PC against the real SharePoint | `pac code run` (next to `npm run dev`) | `npm run pa:run` (starts the dev server itself; do not run `npm run dev` as well) |

`pa` is installed by `npm install` (no separate download). Keep the build path `./dist-webpack`:
that is where `npm run build` puts the app. The last row is how to test the SharePoint storage
(JSON or lists) from your laptop once the environment exists.


---

## 4. Publish (you, every time the app changes)

```powershell
npm run build
pac code push
```

Open make.powerapps.com > Apps > ABF Tracker > Play.

---

## 5. First start: fill the data (you, once)

1. Open the app. The yellow banner says "First-time setup": everyone counts as admin until step 2 here.
2. **Settings > Users**: edit your user, enter your Microsoft email (e.g. `name@ats.net`), tick Administrator, Save.
   Add the other people with their email; tick Administrator only for those who manage settings.
3. **Test phase**: Settings > Import / export > **Load a JSON file** > pick `react-app/public/abf_data.seed.json` (the test data).
   For the real data later, pick the `abf_data.json` the old HTML app used (on the shared drive) the same way:
   it replaces everything in the app with that file. You never create or edit the JSON by hand; in
   `sharepoint-json` mode the app writes it into `ABF_Document` itself on every save.
4. Test every screen with a colleague, including two people saving at the same time
   (the second is told someone else saved first; the latest data loads and they redo the change).

---

## 6. Go live (you)

1. Settings > Import / export > **Download JSON** (a copy of the test data, just in case).
2. Settings > Admin > **Start fresh**: removes all test pairs, lots and history; keeps users, settings and lists.
3. Give users access:
   - SharePoint: add them to the site's **Members** group (Edit rights, not Owner).
   - Power Apps: Apps > ABF Tracker > Share > add them (or a group).
4. Send them the app link. Help is inside the app (Help page, or press ?).

---

## If something goes wrong

| Message | What to do |
|---|---|
| "These SharePoint lists are not connected to the app yet: …" | Run step 3 again for the named lists, then step 4. |
| "Changed elsewhere - reload" | Someone else saved meanwhile. Click Reload and redo your last change. |
| "Not saved" with Retry | The network dropped. Click Retry; the change is still in the app. |
| "Settings are for administrators" | An admin ticks Administrator for you in Settings > Users (with your email). |
| Downloads (CSV/JSON) do nothing | Power Apps may block downloads inside its frame. Tell the developer; it is a known open check. |

## Moving to Dataverse later

Same app, new data location: a Dataverse repository is added next to the SharePoint one
(`react-app/src/repositories/`), `.env` gets `VITE_DATA_BACKEND=dataverse`, and the data moves with
Download JSON / Load a JSON file. See `docs/DATAVERSE_MIGRATION_BLUEPRINT.md`.
