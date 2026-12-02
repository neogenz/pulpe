# PUL-394 planner notes

Story 6 of 6 of epic PUL-388, on branch `feat/pul-388-comptes-separes` (planned at `6802e6560`, PUL-389 to PUL-393 delivered). Sources: the Linear story PUL-394 (9 CAs), the epic PUL-388 « Notes techniques communes » and « Décisions », the PUL-390 and PUL-391 challenges (CA8 sentence misleading without a default account; guide at the toggle, announcement at save), the PUL-393 plan in `aidd_docs/tasks/2026_12/`.

## Phases and order

- Phase 1 (events, iOS mirror, docs) runs first: web and Android read `ANALYTICS_EVENTS` from the built `pulpe-shared`, iOS from `AnalyticsEvent`.
- Phases 2 (web), 3 (iOS) and 4 (Android) touch disjoint files (`frontend/`, `ios/Pulpe*/Features` and `Resources`, `android/`) and run in parallel after phase 1. In one shared worktree the conductor serializes their commits (one local commit per validated phase); otherwise each runs in its own worktree from the phase 1 commit.
- Phase 5 runs on the final HEAD.
- Tests first in every phase: a task's specs are written before its code and seen red on the missing code; break-then-restore proves assertions that cover existing code.
- Model: every phase can run on `sonnet` (no migration, no performance work).
- No database, API or shared schema change: nothing to apply to the local base, no Supabase command.

## Reused, never duplicated

- Guide shells: web `net-worth-intro-dialog.ts` (dialog, `afterClosed` single end, CSS keyframes and `prefers-reduced-motion`) and `pattern/reconcile-accounts/reconcile-guide.ts` (dots `role="img"`, « Passer » on every scene); iOS `ReconcileGuideView.swift` (sheet, `StepDots`, `.topBarTrailing` skip), `ReconcileGuideSession` (one end per opening, injectable `send`), `ReconcileGuideGate.swift` (pure gate + `storageKey`), `NetWorthIntroSheet.swift` (one-sentence VoiceOver label); Android `net-worth-intro-sheet.tsx` (`FormModal`, `StepDots`, reanimated), `net-worth-intro-gate.ts` (MMKV gate), `reconcile-guide-page.tsx` (`headerAction` « Passer »).
- Sample figures: derived in each content model like `GUIDE_GAP` (`reconcile-guide.model.ts`), `ReconcileGuideSample.gap`, Android `guideGap`. No shared calculator (choice 1).
- Badge and words: web `budget.separatedAccount.badge`, `dashboard.availableToSpend`, `movementEffect.available.same`; iOS existing keys « Séparé du budget », « Disponible à dépenser », « Ton disponible ne bouge pas », « Suivant », « Passer », « Compris », « Étape %lld sur %lld »; Android `netWorth.account.separatedBadge` via `StateChip` (`features/budget-details/components/separated-account-section.tsx:38-40`), `home.hero.eyebrow`, `budgets.impact.neutral`.
- Amount format, whole number, no currency code, never masked: web `formatNumber(value, numberLocale, '1.0-0')`; iOS `asCompactAmount(for:)`; Android `Intl.NumberFormat(CURRENCY_METADATA[currency].numberLocale, { maximumFractionDigits: 0 })` like `plain()` (`features/current-month/reconciliation.ts:63-68`), never `formatCompactAmount` (masks hidden amounts, `core/ui/amount-format.ts:74-78`).
- « Followed »: `Asset.inPulpe` (`shared/schemas.ts:3174`), read from the list each comparison already loads: web `#followed` (`reconcile-accounts-dialog.ts:203-204`), iOS `ReconcileAccountsFlow.ownAccounts` (`:55`), Android `accounts` snapshot (`reconcile-accounts-sheet.tsx:168-170`).
- Default account: web `UserSettingsStore.defaultAccountId()` (`user-settings-store.ts:62`, already `#userSettings` in the dialog, `:186`), iOS `UserSettingsStore.defaultAccountId` (`:12`, in the sheet's environment), Android `useUserSettings().data?.defaultAccountId` (`user-settings-queries.ts:22`, already imported in the sheet, `:23`, `:138`).
- Seen keys: web `STORAGE_KEYS` + `storage-schemas.ts` entries `{ version: 1, schema: z.boolean(), scope: 'app' }` (`:109-120`); iOS `@AppStorage` + the gate's `storageKey`; Android `createMMKV({ id })` (two instances with the same id already exist, `pulpe-reconcile`).

## Analytics contract (phase 1)

JSDoc above the three entries in `ANALYTICS_EVENTS`, in the style of `NET_WORTH_INTRO_*` (`feature-flags.ts:203-212`):

> Separated-account guide, web, iOS and Android. `viewed` fires when the guide opens, then exactly one of `completed` (« Compris » on the last scene) or `skipped` (« Passer », close, back, swipe, Escape). Properties: `source` (`'auto' | 'help'`) on all three: opened by itself when the user turns « Compter dans mon budget du mois » off, or from « Comment ça marche ? ». Never carries an amount or an account name.

- `SEPARATED_ACCOUNT_GUIDE_VIEWED: 'separated_account_guide_viewed'`
- `SEPARATED_ACCOUNT_GUIDE_COMPLETED: 'separated_account_guide_completed'`
- `SEPARATED_ACCOUNT_GUIDE_SKIPPED: 'separated_account_guide_skipped'`
- iOS: `separatedAccountGuideViewed`, `separatedAccountGuideCompleted`, `separatedAccountGuideSkipped`; the three raw names in `AnalyticsServiceTests.webEventNames`.
- One-end test on each platform: open then « Compris » sends `viewed` + `completed`; open then « Passer » then dismissal sends `viewed` + one `skipped`.
- No event for the CA8 message (choice 20).

## Shared case set (same numbers in the web, iOS and Android model tests)

| Input | Value |
| ----- | ----- |
| `available` (« Disponible à dépenser ») | 3 000 |
| `account` (« Compte commun ») | 4 000 |
| `rent` (« Loyer ») | 2 400 |
| `share` (« Ta part ») | 1 500 |

| Derived | Formula | Value |
| ------- | ------- | ----- |
| `accountAfterRent` | `account - rent` | 1 600 |
| `availableAfterShare` | `available - share` | 1 500 |
| `accountAfterShare` | `accountAfterRent + share` | 3 100 |

- Scene 1 shows `available` and `account` with the badge; scene 2 moves the account from `account` to `accountAfterRent`, available unchanged; scene 3 moves available from `available` to `availableAfterShare` and the account from `accountAfterRent` to `accountAfterShare`.
- Each platform's model test asserts 1 600, 1 500, 3 100 from the four inputs, so a changed input breaks it.

## Gates (pure functions per platform, tested without UI)

Guide, opens by itself:

| Seen on this device | User moved the toggle | Result |
| ------------------- | --------------------- | ------ |
| no | to « non » | opens with `source: auto`, marks seen |
| no | to « oui », or the form opened on « non » | nothing |
| yes | any | nothing |
| any | taps « Comment ça marche ? » | opens with `source: help`, marks seen |

Comparison message, decided when a comparison finishes (« Enregistrer » after a gap, or « Tout correspond »):

| Seen | Accounts read at opening (`followedBefore`) | Outcome | Key written |
| ---- | ------------------------------------------- | ------- | ----------- |
| yes | any | `none` | no |
| no | not read (flag off, read failed) | `none` | no |
| no | read, no account `inPulpe` (own or owe) | `mark` | yes |
| no | read, at least one account `inPulpe` (own or owe) | `show` | yes |

- « Account » is every card the comparison read, owed ones included: web `#items` (own and owe), iOS `ownAccounts` built from `own + owe` (`ReconcileAccountsSheet.swift:85`), Android `[...own, ...owe]` (`reconcile-linked-accounts.ts`). A followed credit card alone shows the message: the old comparison updated it too.
- `show` picks `withDefault` when the default account is set, `withoutDefault` otherwise (unknown counts as none, choice 18).
- Keys: web `pulpe-separated-guide-seen`, `pulpe-reconcile-values-notice-seen`; iOS `hasSeenSeparatedGuide`, `hasSeenReconcileValuesNotice`; Android MMKV `pulpe-net-worth` / `pulpe-separated-guide-seen` and `pulpe-reconcile` / `pulpe-reconcile-values-notice-seen`.

## UI text (each platform's own catalog; same French everywhere)

Keys: web `netWorth.separatedGuide.*`, `currentMonth.reconcile.valuesNotice.*`, `netWorth.transfer.subtitle`; Android the same guide and transfer keys, `home.reconcile.valuesNotice.*`; iOS the French text as the key. Placeholders: web `{{rent}}`, Android `%{rent}`, iOS `%@` (amounts are pre-formatted strings).

| Where | French | English | German | Italian |
| ----- | ------ | ------- | ------ | ------- |
| Guide accessible title | « Séparé du budget » (existing badge text) | existing | existing | existing |
| Scene 1 title | « De l'argent à suivre, pas à dépenser » | « Money to track, not to spend » | « Geld zum Verfolgen, nicht zum Ausgeben » | « Soldi da seguire, non da spendere » |
| Scene 1 body | « Un compte commun, l'argent d'un chantier : je le suis ici, mais il ne compte pas dans ton disponible. » | « A joint account, the money for a renovation: I track it here, but it doesn't count in your available to spend. » | « Ein Gemeinschaftskonto, das Geld für eine Baustelle: Ich verfolge es hier, aber es zählt nicht zu deinem Verfügbaren. » | « Un conto cointestato, i soldi di un cantiere: lo seguo qui, ma non conta nel tuo disponibile. » |
| Scene 1 screen reader | « Exemple : disponible à dépenser {available}, compte commun {account}, séparé du budget. » | « Example: available to spend {available}, joint account {account}, separate from budget. » | « Beispiel: verfügbar zum Ausgeben {available}, Gemeinschaftskonto {account}, vom Budget getrennt. » | « Esempio: disponibile da spendere {available}, conto cointestato {account}, separato dal budget. » |
| Scene 2 title | « Ses dépenses ne touchent que lui » | « Its expenses only touch it » | « Seine Ausgaben betreffen nur dieses Konto » | « Le sue spese toccano solo questo conto » |
| Scene 2 body | « Le loyer de {rent} part du compte commun : il baisse, ton disponible ne bouge pas. » | « The {rent} rent leaves the joint account: it goes down, your available to spend doesn't move. » | « Die Miete von {rent} geht vom Gemeinschaftskonto ab: Es sinkt, dein Verfügbares bleibt gleich. » | « L'affitto di {rent} esce dal conto cointestato: scende, il tuo disponibile non si muove. » |
| Scene 2 screen reader | « Exemple : le loyer de {rent} fait passer le compte commun de {from} à {to}, ton disponible ne bouge pas. » | « Example: the {rent} rent takes the joint account from {from} to {to}, your available to spend doesn't move. » | « Beispiel: Die Miete von {rent} senkt das Gemeinschaftskonto von {from} auf {to}, dein Verfügbares bleibt gleich. » | « Esempio: l'affitto di {rent} porta il conto cointestato da {from} a {to}, il tuo disponibile non si muove. » |
| Scene 3 title | « Ta part sort de ton budget » | « Your share comes out of your budget » | « Dein Anteil kommt aus deinem Budget » | « La tua quota esce dal tuo budget » |
| Scene 3 body | « Ta part de {share} est une dépense de ton budget, versée sur le compte commun : ton disponible baisse une fois, le compte commun monte. » | « Your {share} share is an expense in your budget, paid into the joint account: your available to spend drops once, the joint account goes up. » | « Dein Anteil von {share} ist eine Ausgabe deines Budgets, eingezahlt auf das Gemeinschaftskonto: Dein Verfügbares sinkt einmal, das Gemeinschaftskonto steigt. » | « La tua quota di {share} è una spesa del tuo budget, versata sul conto cointestato: il tuo disponibile scende una volta, il conto cointestato sale. » |
| Scene 3 screen reader | « Exemple : ta part de {share} fait passer ton disponible de {availableFrom} à {availableTo} et le compte commun de {accountFrom} à {accountTo}. » | « Example: your {share} share takes your available to spend from {availableFrom} to {availableTo} and the joint account from {accountFrom} to {accountTo}. » | « Beispiel: Dein Anteil von {share} senkt dein Verfügbares von {availableFrom} auf {availableTo} und hebt das Gemeinschaftskonto von {accountFrom} auf {accountTo}. » | « Esempio: la tua quota di {share} porta il tuo disponibile da {availableFrom} a {availableTo} e il conto cointestato da {accountFrom} a {accountTo}. » |
| Sample labels | « Compte commun », « Loyer », « Ta part » | « Joint account », « Rent », « Your share » | « Gemeinschaftskonto », « Miete », « Dein Anteil » | « Conto cointestato », « Affitto », « La tua quota » |
| Buttons | « Suivant », « Passer », « Compris » | « Next », « Skip », « Got it » | « Weiter », « Überspringen », « Verstanden » | « Avanti », « Salta », « Capito » |
| Dots label | « Étape {step} sur 3 » | « Step {step} of 3 » | « Schritt {step} von 3 » | « Passo {step} di 3 » |
| Link under the toggle | « Comment ça marche ? » | « How does it work? » | « Wie funktioniert das? » | « Come funziona? » |
| CA8, with default account | « Je ne change plus la valeur de tes comptes dans Mon patrimoine quand tu compares. Ils bougent quand tu pointes un mouvement, ou quand tu modifies leur valeur. Un virement entre deux de tes comptes se note depuis Mon patrimoine. » | « I no longer change the value of your accounts in My net worth when you compare. They move when you check off a movement, or when you edit their value. A transfer between two of your accounts is recorded from My net worth. » | « Beim Vergleichen ändere ich den Wert deiner Konten in Mein Vermögen nicht mehr. Deine Konten ändern sich, wenn du eine Bewegung abhakst oder ihren Wert bearbeitest. Eine Überweisung zwischen zwei deiner Konten erfasst du in Mein Vermögen. » | « Quando confronti non cambio più il valore dei tuoi conti in Il mio patrimonio. Si muovono quando spunti un movimento o quando modifichi il loro valore. Un bonifico tra due dei tuoi conti si registra da Il mio patrimonio. » |
| CA8, without default account | same, second sentence: « Ils bougent quand tu pointes un mouvement où tu as choisi un compte, ou quand tu modifies leur valeur. » | « They move when you check off a movement where you picked an account, or when you edit their value. » | « Deine Konten ändern sich, wenn du eine Bewegung abhakst, bei der du ein Konto gewählt hast, oder ihren Wert bearbeitest. » | « Si muovono quando spunti un movimento in cui hai scelto un conto, o quando modifichi il loro valore. » |
| CA8 button | « Compris » | « Got it » | « Verstanden » | « Capito » |
| CA9 subtitle | « Note un virement déjà fait à ta banque. Je n'envoie pas d'argent. » | « Record a transfer already made at your bank. I don't send any money. » | « Erfasse eine Überweisung, die du bei deiner Bank schon gemacht hast. Ich sende kein Geld. » | « Registra un bonifico già fatto in banca. Non invio denaro. » |

- French is the ticket's text, word for word; the screen-reader sentence of scene 2 is CA7's.
- en/de/it are planner fallbacks: each phase first reuses the words its catalog already uses (grep « Mon patrimoine », « pointer », « mouvement », « Disponible à dépenser », « compte commun » if present), then runs `pnpm test:lexicon` and the catalog parity specs. The guard against formal address (`FORMAL_ADDRESS_BY_LANG`, `.github/scripts/lexicon.test.mjs:76-79`) refuses a capital « Sie », « Ihr… », « Ihnen » in German and « Lei », « Sua »… in Italian anywhere in a string, sentence start included: the German CA8 lines above start with « Deine Konten » for that reason.
- Amounts inside sentences use the same format as the sample (choice 10).

## CA traceability

Runtime replay = phase 5 task 2 (task 3 for CA7), with the ticket's data on web, iOS simulator and Android emulator; each CA noted « piloté à la main », « couvert par un test » or « non vérifié ».

- CA1: phases 2, 3, 4, 5. Web `asset-form-dialog.spec.ts` (toggle to « non » opens `SeparatedGuideDialog` with `auto`, create and edit; flag off: no toggle, no link); iOS `SeparatedGuideTests` (gate) and replay; Android `asset-form-sheet.spec.tsx`; replay on the three apps.
- CA2: phases 2, 3, 4, 5. `separated-guide.model.spec.ts`, `SeparatedGuideTests`, `separated-guide.spec.ts` (3 000, 4 000); `separated-guide-dialog.spec.ts`, `separated-guide-sheet.spec.tsx` (title, body, badge); replay.
- CA3: phases 2, 3, 4, 5. Model tests (1 600); dialog and sheet specs (« Ton disponible ne bouge pas », « 4 000 → 1 600 »); replay.
- CA4: phases 2, 3, 4, 5. Model tests (1 500, 3 100); « Compris » closes with `completed` in the dialog, session and sheet tests; replay.
- CA5: phases 2, 3, 4, 5. Dialog, session and sheet specs (« Passer » on every scene, any exit sends one `skipped`); form specs (form value unchanged, toggle still « non », nothing saved); replay with `GET /v1/assets` read back before « Enregistrer ».
- CA6: phases 2, 3, 4, 5. Gate tests (seen: no auto opening; « oui » then « non »: nothing); form specs (link on « oui » and « non » opens with `help`); replay.
- CA7: phases 2, 3, 4, 5. Web dialog spec (`aria-hidden` drawing, `sr-only` sentence, reduced-motion class); iOS `SeparatedGuideTimeline` test (final state at first frame when reduce motion); Android sheet spec (`useReducedMotion` mocked true: final values, `accessibilityLabel` sentence); replay task 3.
- CA8: phases 2, 3, 4, 5. Gate tests (`none`, `none`, `mark`, `show`); web `reconcile-accounts-dialog.spec.ts` and e2e `account-reconciliation.spec.ts`; iOS `ReconcileValuesNoticeTests`; Android `reconcile-accounts-sheet.spec.tsx` (message before `onRecorded`, follow written once, `account_reconciliation_completed` once, `withoutDefault`); replay of the four scenarios.
- CA9: phases 2, 3, 4, 5. `transfer-form-dialog.spec.ts`, `transfer-sheet.spec.tsx` (subtitle on create and edit, absent on a creation line and the delete step); iOS by replay; replay on the three apps.

Proof recorded by phase 5 (detail in [assert.md](./assert.md)):

- CA1 to CA9: driven by hand on the web, the iOS simulator and the Android emulator, each also covered by the tests above.
- CA2 badge on the web: round 1 found it unstyled; fixed, measured in round 2.
- CA7: reduced motion driven on the three apps; the screen-reader sentence read from the accessibility tree (web, iOS) and `uiautomator` (Android). VoiceOver and TalkBack themselves not run.
- CA8: users with a followed account, without one, without a default account, and with the flag off, on the three apps; app lock on the message page driven on Android, covered by tests on iOS.
- PostHog events: seen in the local debug console on the web; tests only on iOS and Android (capture off in local builds).

## Docs updates (phase 1, same change)

- `docs/BUSINESS_RULES.md` « Patrimoine », end of the reconciliation bullet (line 76), new sentences: « La première comparaison terminée sur un appareil, comptes lus, le dit une fois à qui suivait au moins un compte à son ouverture : elle ne change plus la valeur des comptes, qui bougent quand je pointe un mouvement ou quand je modifie leur valeur. Sans compte par défaut, le message précise « un mouvement où tu as choisi un compte ». Qui ne suivait aucun compte ne le voit jamais. »
- After line 78, new bullet: « Le guide « Séparé du budget » (3 scènes, exemple chiffré identique sur les trois apps) s'ouvre par-dessus le formulaire d'un compte, en création comme en modification, quand je passe moi-même « Compter dans mon budget du mois » sur non, la première fois sur l'appareil, et jamais sur une valeur de départ. L'ouvrir, de lui-même ou par « Comment ça marche ? » sous le réglage, le marque vu sur l'appareil ; il n'enregistre rien. »
- No other doc: no event catalog in the docs (`posthog-events.md`), the JSDoc is the contract.

## Risks

1. Android: the form is hidden under the guide (« never two modals », as under the announcement, `asset-form-sheet.tsx:284-286`); the draft lives in `AssetFormSheet` (`:105-118`) and comes back intact, but the scroll position and focus reset.
2. Web: the guide is a second `MatDialog` over the form; Escape and a click outside must close only the guide, and focus must return to the toggle. Covered by the dialog spec and replay, unverified until then.
3. iOS: a sheet presented from a `Toggle` binding setter inside a sheet. Focus is dropped first, a guard refuses a second opening while `guideSource` or `pendingAnnouncement` is set, and `.sheet(item:)` sits on `countsInBudgetBlock`, not beside the `:86` sheet.
4. CA8 defers how the comparison ends: web `#complete` (the page hides the header, back arrow and « ? » through a host class, like the guide, `reconcile-accounts-dialog.scss:11-13`), iOS `report(entry:)` / `finish()` via a `close` closure, Android `record()` / `leave()`. On iOS the toast shows before the page, and the swipe that `hasTypedBalance` blocks (`ReconcileAccountsSheet.swift:144-146`) is let through on the notice page; on Android `onRecorded` fires only after « Compris ». The follow write keeps its timing (web and Android at the end, iOS at disappearance).
5. Existing specs and the e2e that finish a comparison break unless the notice key starts as seen (choice 25).
6. Per device: someone with two devices sees the CA8 message once on each.
7. Size: each app phase goes past the ~300 LOC alert of `CLAUDE.md` § Scope Discipline (a guide weighs 450 to 640 lines today).
8. SwiftLint: the `AssetFormSheet` body is exactly 300 lines, the `type_body_length` warning (`ios/.swiftlint.yml:40-42`, measured with `swiftlint`); any line added inside the struct warns. Phase 3 moves `countsInBudgetBlock` and the guide code into a same-file `extension` (SwiftLint 0.65.1 does not count extensions, tried on a probe). File ceiling 500: `AssetFormSheet.swift` 342 lines, `ReconcileAccountsFlow.swift` 409; the guide and the notice live in their own files.
9. Android sheets are already large (`reconcile-accounts-sheet.tsx` 708 lines, `asset-form-sheet.tsx` 573): the notice and gate go in their own files.
10. Reduced motion on the iOS simulator through Settings is unverified; VoiceOver does not run on the simulator, the Accessibility Inspector reads the labels.
11. en/de/it texts are planner fallbacks, to align with each catalog's words.

## What each phase must not touch

- API, database, `shared/schemas.ts`, any migration.
- `planAccountLinks` / `linkPlan` / `applyAccountLinks` / `followFinishedAccounts`: their logic and when they run.
- The two existing guides, their seen keys and their events.
- `movement-effect.ts`, `account-sides.ts` and their Swift twins.
- « Quoi de neuf », a guide for transfers or the account opposite, showing the guide to everyone at update, an event for CA8, a proposal to set a default account.

## Choix faits seul

1. No shared calculator and no Swift twin: the sample is an illustration, not a formula (`formula-mirrors-ts-swift.md`, « Do not extend the doctrine »); each platform derives 1 600, 1 500, 3 100 in its content model, as the two existing guides do, and tests the same numbers.
2. Phase 1 holds only the events, their iOS mirror and the docs. No API, DB or schema change: « followed before », the default account and « seen » all come from data each app already loads or from device keys.
3. The guide opens only on the user's own move of the toggle to « non » (web `(change)`, iOS binding setter, Android `onValueChange`), never on an initial value: the ticket says « au passage d'un compte sur non ».
4. « Seen » is written when the guide opens, auto or help, per device: the ticket says « quelle que soit la sortie, ou ouvert par Comment ça marche ? ».
5. Web: a standalone `MatDialog` opened from `AssetFormDialog` (precedent `ConfirmationDialog`, `:515-532`), at the form's size (full screen when the form is), so it covers the form as CA1 asks.
6. iOS: `.sheet(item:)` on `countsInBudgetBlock`, copying `ReconcileGuideView` and its session, with the intro's one-sentence VoiceOver label: one sheet per view, never two siblings on the form.
7. Android: the form is hidden under the guide, as under the announcement (« Never two modals at once », `reconcile-accounts-sheet.tsx:571`); the draft stays, the scroll resets (risk 1).
8. « Étape N sur 3 » is the dots' accessible label, not visible text, as in the three existing guides (CA5 « comme les deux guides existants »).
9. « Passer » on every scene, « Suivant » on scenes 1 and 2, « Compris » on scene 3, like the reconciliation guide.
10. Figures use the currency's number format, whole, without currency code, and are never masked by the hide-amounts setting: the sample is not the user's money.
11. A moving figure reads « avant → après »; with reduced motion each scene shows its final state at once (CA7).
12. Screen-reader sentences for scenes 1 and 3 follow CA7's pattern (« Exemple : … »), one sentence per scene.
13. Events carry `source` only, as `account_reconciliation_guide_*`; no `step` or `action` (the ticket names only `source`).
14. The link « Comment ça marche ? » sits under the toggle, inside the `net_worth` flag block, visible on « oui » and « non », in create and edit (CA6).
15. CA8 is a last page of the comparison, not a dialog or sheet shown after it closes: iOS cannot present while the comparison dismisses, and the web and Android comparisons have several callers that would each have to chain it.
16. CA8 is decided once per device at the first completed comparison whose accounts were read: it marks the key and shows the message only if an account (own or owe) was followed at opening. Flag off or a failed read decides nothing, so a later comparison can still show it. Reason: the message targets who updated accounts through the old comparison.
17. « Followed before » is the opening snapshot (web `#followed`, iOS `ownAccounts`, Android `accounts`), taken before the follow plan writes, as the ticket's technical note asks.
18. Without a default account the second sentence becomes « Ils bougent quand tu pointes un mouvement où tu as choisi un compte, ou quand tu modifies leur valeur. »: without a default, a checked movement with no account moves nothing, so the ticket's sentence would mislead (PUL-391 challenge). An unknown default counts as none: the variant is true in both cases.
19. The CA8 page keeps the comparison title « Comparer avec mes comptes »: it is the comparison's last page.
20. No analytics event for CA8: the ticket lists only the guide's events.
21. The CA9 subtitle shows on create and on edit of a transfer, never on a creation line (« Création de … ») nor the delete step: a creation line is not a bank transfer.
22. Texts live in a guide namespace; shared words are reused (badge, « Disponible à dépenser », « Ton disponible ne bouge pas »).
23. The gates are pure functions per platform, not in `shared/`: like `ReconcileGuideGate` and `net-worth-intro-gate.ts`, and no server reads them.
24. Docs: `BUSINESS_RULES.md` only (no event catalog in the docs).
25. Existing specs and the e2e that finish a comparison start with the notice already seen, so their expectations stay unchanged; new cases cover the notice.
26. The iOS UITest harness is unchanged: no UITest toggles « Compter dans mon budget du mois » or finishes a comparison with a followed account.
27. The guide comes at the toggle, the PUL-390 announcement at save, one after the other, never together (PUL-390 challenge).

## Out of scope

- « Quoi de neuf » (the release handles it).
- A guide for the transfer or the account opposite.
- Showing the guide to everyone at update.
- Proposing to set a default account in the CA8 message.
- Syncing « seen » across devices.

## Unverified, to settle while implementing

- Web: whether Escape on the nested dialog closes only the guide and focus returns to the toggle (phase 2, dialog spec and replay).
- iOS: a `.sheet(item:)` on a child of the form inside a sheet presents over the form on iOS 18 without dismissing it (precedent `.sheet(item: $pendingAnnouncement)` at `AssetFormSheet.swift:86`).
- Local PostHog capture: off on Android unless `EXPO_PUBLIC_POSTHOG_ENABLED` is set (`android/.env.example:25`, commented); web and iOS local capture unverified. The one-end specs are the proof of the events.
- Reduced motion through the iOS simulator's Settings.
