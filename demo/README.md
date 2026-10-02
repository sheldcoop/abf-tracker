# Demo data

`abf_data.json` here is a tiny explorable dataset, built through the real
store API (not hand-written), so it always matches the current schema.

Contents (revision 7):

- Projects C4F / SHIFT / HORUS, build-ups BU-01…OPT (seed defaults)
- Lot fields: **Customer** (required text), **Shift** (Early/Late choice)
- Lots `C4F-BU-01-260901-01` (40 panels + 4 setups, answered fields) and
  `C4F-BU-01-260902-01`
- Grade GL114, pair **ABF-260901-01** (488 mm, 50 m, freezer since 1 Sep)
- One usage run: 11 panels + 3 setups = **8.5 m** against lot 1

Use it: open the app, **Choose data folder**, pick this `demo/` folder.
Try the torn-write drill from `docs/TEST_RUN.md` §3 on a *copy* of it.

Rebuild it any time (overwrites `abf_data.json` in place):

```
node tests/make-demo.js
```
