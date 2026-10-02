# Office setup (shared drive, local only)

ABF Tracker is a folder, not a service. The app (`index.html` + `js/` +
`css/` + `vendor/`) can live anywhere; the data lives in one folder you
choose, ideally on the shared drive so every PC sees the same file.

## 1. Install (once)

1. Copy the whole `ABF-Tracker` folder to the share,
   e.g. `S:\ABF-Tracker\`.
2. On each PC open `S:\ABF-Tracker\index.html` in **Microsoft Edge**
   (Chrome works too). Firefox/Safari cannot write to a chosen folder.
3. Click **Choose data folder** and pick `S:\ABF-Tracker-data\`
   (create it next to the app, not inside it). An empty folder is
   seeded with defaults on first connect.
4. Each engineer picks their name once; the PC remembers it.

No install, no admin rights, no internet needed after the copy.

## 2. One writer at a time

The share holds a single `abf_data.json`. If two PCs save over each
other, the second gets a revision-conflict message instead of silently
losing data: **Reload** first (top bar), then re-enter the change.
In practice: say it out loud before a batch entry session.

## 3. What protects the data

- **Previous copy**: every save parks the replaced file as
  `abf_data.prev.json` first. A crash mid-save still leaves one
  complete copy, and the app recovers from it automatically.
- **Daily copies**: `backups/abf_data_YYYY-MM-DD.json`, the last 30.
  Restore from Settings; copy by hand if the app itself won't start.
- **Never delete** `abf_data.json`, `abf_data.prev.json` or `backups/`
  to "tidy up". They are the whole safety net.

## 4. First week checklist

- Office theme: Settings → Look → office default (Copper is the
  metrology-style theme; Dark/Light/HC also available).
- Admin lot fields: Settings → Lot fields → add what the line needs
  (Customer, Shift, …). Lots answer them; pairs reuse comes later.
- Try the drill in `docs/TEST_RUN.md` §3 on a *copy* of the data, so
  everyone has seen the recovery toast before it ever matters.
