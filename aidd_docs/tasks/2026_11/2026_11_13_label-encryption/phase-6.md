---
status: pending
---

# Instruction: Step 1 live: every name encrypted

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── docs/
    └── ENCRYPTION.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 2 to 5 in production with the switch `off`; `scripts/label-snapshot.ts` run on Maxime's account | A reference snapshot of every label of the account, across the nine tables | cli |
| Happy path | Switch `listed` with Maxime's account, then the pass on that account | One log line with a success; a second snapshot equals the first; no label of the account without the marker | cli |
| Happy path | The reverse pass on that account, then the pass again | Plaintext is back, then encrypted again; the snapshot is equal each time | cli |
| Happy path | One week of normal use on iOS, Android and web, a PIN change included | Names and amounts read normally; no alert; the daily line shows no label without the marker on that account | system |
| Happy path | Export the nine tables from production, encrypted before it touches the disk, and restore it once into a scratch database | The restore completes and the row counts match; the scratch copy is deleted, the encrypted export is kept | system |
| Happy path | Switch `all`, then the pass for every account | Every account reports a success; the nine tables hold no label without the marker; every key row holds a label key | cli |
| Edge case  | An account fails the pass because a request changed a row meanwhile | The run exits non-zero and names the account; a second run completes it | cli |
| Edge case  | An alert or a non-empty snapshot diff during the week | Switch back to `off`, then the reverse pass on the account; no general activation | system |
| Edge case  | A serious defect after general activation | The switch goes `off`, then the reverse pass restores plaintext for every account; possible as long as no account is bound | cli |
| Teardown   | Delete the snapshot files; delete the encrypted export when the observation period ends | No copy of a label left outside the database | system |

## Tasks to do

### `1)` Rehearse on one account

> Maxime's account first, for a week (Q11).

1. Run `scripts/label-snapshot.ts` on the account and keep the output; `GET /budgets/export` is not enough, it holds budgets only and a changing `exportDate`.
2. Set `LABEL_ENCRYPTION_SCOPE=listed` and `LABEL_ENCRYPTION_USER_IDS` in production. Run the pass for that account with the production environment injected at run time, never written to a file.
3. Run the snapshot again and diff the two files; read the log line.
4. Run the reverse pass, snapshot and diff; run the pass again, snapshot and diff. Delete the files.
5. Use the three clients for a week, change the PIN once; read the daily line.

### `2)` Export and restore drill

> A backup that was never restored is a hope (Q11).

1. Read-only export of the nine label tables from production, piped into a passphrase-based encryption tool before it touches the disk; the passphrase goes in the password manager. No destructive command on the linked database.
2. Restore it once into a scratch local database, compare the row counts, delete the scratch copy.
3. Keep the encrypted export until the observation period of task 5 ends.

### `3)` Go or no-go

> The four conditions of Q14, all met or no activation.

1. CI green, with the deliberate red runs of phases 2 and 5 recorded.
2. The rehearsal week without an alert, with three empty snapshot diffs.
3. The released iOS, Android and web builds checked by hand by Maxime, about 30 minutes: search, tag order, goal rename, account with a funding line, PIN change.
4. The export restored once.

### `4)` Encrypt every account

> A configuration change, then one command.

1. Set `LABEL_ENCRYPTION_SCOPE=all`, wait until the release that reads it serves every request, then run the pass for every account at a quiet hour: while an account is rewritten, a goal operation in progress on it is asked to retry once.
2. Run it again until it reports nothing left to do, then count in production the labels without the marker over the 13 columns: read-only, expected 0, figure recorded.

### `5)` Observe, then decide on step 2

> Step 1 stands alone: nothing forces the next phases.

1. Hold two weeks: read the daily line and the alert. During that time the reverse pass can undo everything.
2. `docs/ENCRYPTION.md`: names are encrypted at rest under a key the server holds, how to run the reverse pass, and that the reverse stops being possible for an account once step 2 binds it.
3. Delete the encrypted export.
4. Ask Maxime whether to start phase 7 or to stop here. Stopping keeps every name encrypted against a leak of the database alone, keeps support by script possible, and keeps the names of an account that lost its PIN and its recovery key. If the plan stops, ADR-0020 is accepted as step 1 only and the wording of phase 8, task 4, ships without the sentence about the PIN.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | The three snapshot diffs of Maxime's account are empty, no label of the account is stored without the marker, and the week ends without an alert |
| 2    | The restored row counts match production, the scratch copy is deleted, and the export never sat on disk in clear |
| 3    | The four conditions are written down with their evidence before the switch moves |
| 4    | The production count of labels without the marker is 0 and every key row holds a label key |
| 5    | Two weeks without an alert, `docs/ENCRYPTION.md` describes step 1 and its reverse, the export is deleted, and the decision on step 2 is recorded |
