# ABF Tracker v2: Prompts to use in the Claude Project

## Prompt 1: Kickoff (send first, no code yet)
```
We are starting ABF Tracker v2. Read 02_ABF_Tracker_Spec.md and the old tool ABF_Live_Tracker_*.html completely.

This is milestone M0. Do NOT write code yet. Give me:
1. Your understanding of the product in 5 lines.
2. The final file tree (zero-install HTML, per the instructions).
3. The JSON data model: every collection with fields and one example record.
4. The store.js function list (name, input, what it validates, audit entry written).
5. The floor-life, length and PET2EDGE formulas exactly as you will implement them in domain.js, with 3 worked examples each. Use the old tool's numbers and check that they match it.
6. Parse ABF_Complete_Backup_2026-09-17.csv and report what the import would produce:
   - counts of pairs, rolls, legacy singles, condition periods, thaw penalties, lots, usage runs and merged duplicate links, and legacy corrections
   - anomalies, such as broken links, missing dates, overlapping periods or length mismatches.
7. Anything in the spec that is unclear, contradictory or risky, as numbered questions (max 8). Include spec §19.
8. A short UI sketch (text wireframe) of: Dashboard, Pair detail, PET2EDGE view.

Keep it concise. Wait for my answers before M1.
```

## Prompt 2: Start each milestone
```
Start milestone M<number>: <name from spec §18>.
Current code files are in Project knowledge. There is exactly one copy of each file: I delete old versions before uploading.
Follow the project instructions: plan (≤5 lines) → files touched → code → how to test → manual test checklist → files to re-upload.
```

## Prompt 3: Continue after a cut-off
```
continue — resume exactly where you stopped, same file, no repetition.
```

## Prompt 4: Bug report
```
Bug in M<number>.
What I did: <steps>
Expected: <...>
Got: <...>
Browser console error (F12 → Console):
<paste>
Find the root cause and give the minimal fix (changed blocks only, with exact location).
```

## Prompt 5: Change request (keeps scope under control)
```
Change request: <what you want and why>.
Before coding: tell me which spec sections, files and data collections are affected, and whether existing data needs a schema_version migration. Then update the spec text (give me the changed spec section) and implement.
```

## Prompt 6: Design polish pass (after M8)
```
Do a UI polish pass as a senior industrial UX designer. Review every view for:
- visual hierarchy
- status readability from 2 m away
- consistency of colours, spacing and icons
- empty/loading/error states
- dark and high-contrast themes
- keyboard use

List the issues first (table: view, issue, fix). Then implement the fixes in CSS and views only, with no logic changes.
```

## Prompt 7: Final review (M11)
```
Act as a strict code reviewer and QA engineer. Review all files against the spec and project instructions. Report:
- spec gaps
- bugs
- security issues (XSS, validation)
- data-file safety (revision check, failed saves, backups)
- data-integrity risks (audit, locking, voiding)
- missing tests

Order them by severity. Then give fixes, and a 20-step end-to-end acceptance test I can run by hand.
```
