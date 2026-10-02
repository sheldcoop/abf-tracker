# Smoke run (TEST_RUN)

How to verify ABF Tracker the way an engineer verifies hardware: run the
automatic suite first, then the short manual pass. Everything is local;
no server, no network.

## 1. Automatic (one command)

```
node tests/smoke.js
```

Expected: `SMOKE PASS: all steps green`. It syntax-checks all 47 project
`.js` files plus the inline script in `tests/test.html`, then runs every
node harness:

| suite | covers |
|---|---|
| fields-check (34) | admin lot fields: defs, answers, renames, usage guard |
| identity-check (9) | welcome gate, remembered user, sign-out |
| themes-check (9) | theme registry, office default, Copper tokens |
| icons-check (90) | Lucide glyph swap, no hand-drawn leftovers |
| scene-check (47) | three.js engine guards, 7 Home scenes |
| contrast | WCAG AA text pairs in every theme |
| css-check | balanced braces, every component's rules present |
| ui-smoke | kit components build and react, 7 Home doors |
| recovery-check (16) | torn-write guard: pick matrix, load fallback, park-before-write |

## 2. Browser (Edge)

1. Open `tests/test.html` — every group green, including the new
   "Torn-write guard" cases under §7.
2. Open `tests/preview.html` — the real app on the backup fixture.
   Add `?audit=1` and check the console has no `AUDIT FAIL` lines.
3. Open `ui-kit.html` once per theme (Dark, Light, High contrast, Copper).

## 3. Torn-write drill (the corruption guard, Phase 7)

1. `node tests/make-demo.js`, then copy `demo/` to `demo-torn/`.
2. Truncate `demo-torn/abf_data.json` halfway (delete the tail).
3. Open the app, pick `demo-torn/` as the data folder.
4. Expected: a warning toast says the file was damaged and recovered
   from the previous copy; data loads at the previous revision.
5. Truncate `abf_data.prev.json` too and reload.
6. Expected: a clear error naming `abf_data.json`, pointing at `backups/`;
   nothing is overwritten.

## 4. Manual pass (5 minutes)

- Welcome gate appears for a fresh profile; pick a name; sign out from
  the top bar and back in.
- New Lot: project + build-up required, inline add works, custom fields
  from Settings answer and validate.
- Lot detail hands off to a new pair carrying project/lot/build-up.
- Home tiles animate; theme button cycles Dark → Light → HC → Copper.
- Settings restores a daily backup from `backups/`.

## 5. Demo data

`node tests/make-demo.js` rebuilds `demo/abf_data.json` through the real
store API: seed + Customer/Shift lot fields, 2 C4F lots, GL114 grade,
pair ABF-260901-01 and one 8.5 m usage run. See `demo/README.md`.
