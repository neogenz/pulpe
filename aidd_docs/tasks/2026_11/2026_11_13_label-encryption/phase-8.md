---
status: pending
---

# Instruction: Step 2 live and public wording

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── docs/
│   ├── ENCRYPTION.md ✏️
│   └── adr/
│       ├── 0020-label-encryption-format.md ✏️
│       └── README.md ✏️
└── landing/
    ├── app/
    │   ├── (fr)/privacy/page.tsx ✏️
    │   └── (fr)/about/page.tsx ✏️
    └── content/
        └── dictionaries/
            ├── fr.ts ✏️
            ├── en.ts ✏️
            ├── de.ts ✏️
            └── it.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Step 1 live and its observation period over (phase 6); phases 1 and 7 in production with the binding switch `off`; `scripts/label-snapshot.ts` run on Maxime's account | A reference snapshot of every label of the account | cli |
| Happy path | Binding switch `listed` with Maxime's account, then one request with the PIN | One binding log line with a success; the daily line shows one bound account; a second snapshot equals the first | api |
| Happy path | Change the PIN of that account, then recover it with its recovery key | Names and amounts read after each; the snapshot is equal each time | browser |
| Happy path | One week of normal use on iOS, Android and web | No alert | system |
| Happy path | Binding switch `all` | The count of bound accounts grows with sign-ins; no alert | system |
| Edge case  | Stale key on each released client, on a bound account | PIN screen | browser |
| Edge case  | An alert or a non-empty snapshot diff during the week | Binding switch back to `off`; no general activation; the bound account stays bound and readable | system |
| Edge case  | Public copy after the wording change | No sentence says "tous", "100 %" or "au maximum", and none says every account is protected by its PIN; `pnpm test:lexicon` is green | cli |
| Teardown   | Delete the snapshot files | No copy of a label left outside the database | system |

## Tasks to do

### `1)` Rehearse on one account

> Maxime's account first, for a week (Q11). It will stay bound whatever happens next.

1. Run `scripts/label-snapshot.ts` on the account and keep the output. Set `LABEL_KEY_PIN_BINDING_SCOPE=listed` in production with the account already in `LABEL_ENCRYPTION_USER_IDS`, then enter the PIN once in the app: that request binds the account.
2. Read the binding log line and the daily line; run the snapshot again and diff.
3. Change the PIN, then recover with the recovery key; snapshot and diff after each. Delete the files.
4. Use the three clients for a week; hold a stale key on each once.

### `2)` Go or no-go

> Binding an account cannot be undone: every condition met, or no general activation.

1. CI green, with the race cases of phase 7 in the run.
2. The rehearsal week without an alert, with empty snapshot diffs after the binding, the PIN change and the recovery.
3. The released iOS, Android and web builds land on the PIN screen with a stale key, checked by hand by Maxime.
4. Maxime confirms the two accepted losses in writing: no way back for a bound account, and names lost with the amounts when the PIN and the recovery key are both lost (Q9).
5. The release a rollback would restore already contains phase 7: an older backend finds no label key on a bound row.

### `3)` Bind every account that returns

> A configuration change, no code.

1. Set `LABEL_KEY_PIN_BINDING_SCOPE=all`; watch the daily line and the alert for the following week.
2. An account that never returns keeps its server-wrapped key: nothing to do for it.

### `4)` Publish the wording

> Silent until now, then one reassuring note (Q12).

1. What's New note through the release skill, in Pulpe's voice, never "tous", "100 %" or "au maximum". What is true for every account is that names are encrypted in the database; what is true only after a sign-in is that they depend on the PIN. Publish it once the backups taken before `all` have expired, about a week: until then a backup still holds label keys wrapped by the server. Read the retention again at that time.
2. "Montants" becomes "montants et noms" in the four landing dictionaries and in `landing/app/(fr)/privacy/page.tsx` and `landing/app/(fr)/about/page.tsx`; grep `chiffr` and its translations again at that time, the copy will have moved. A sentence that explains the two keys keeps saying when it applies to names.
3. In-app sentences also say "montants" only: web `frontend/projects/webapp/public/i18n/fr.json` ("Ce code protège tes montants", "Tes montants restent privés"), Android `android/src/core/i18n/catalogs/fr.json`, iOS `ios/Pulpe/Resources/Localizable.xcstrings`. They stay true after activation. Ask Maxime whether Q12 covers them; if it does, they change in every locale of each catalog and ship with the app releases.
4. `docs/ENCRYPTION.md`: final state, and the end of SQL support for the names of a bound account.
5. ADR-0020 moves to Accepted, in its file and in `docs/adr/README.md`.

### `5)` Contributor check

> The project's own gates, from the root.

1. `pnpm quality`.
2. `ng build` for the Angular templates, which `pnpm quality` does not type-check.
3. The backend integration and SQL suites with `RUN_INTEGRATION_TESTS=true`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Maxime's account is bound, its snapshot diffs are empty after the binding, the PIN change and the recovery, and the week ends without an alert |
| 2    | The five conditions are written down with their evidence before the switch moves |
| 3    | A week after `all`, the daily line shows bound accounts growing, no bound account holding a label without the marker, and no alert fired |
| 4    | The landing dictionaries, the privacy page and the about page say "montants et noms", the note is live, no copy claims every account is protected by its PIN, and the in-app sentences have a recorded decision |
| 5    | The three commands pass on the last pull request |
