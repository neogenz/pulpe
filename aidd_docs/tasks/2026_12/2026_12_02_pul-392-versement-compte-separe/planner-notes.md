# PUL-392 planner notes

Story 4 of 6 of epic PUL-388, on branch `feat/pul-388-comptes-separes` (planned at `7fe00ac02`). Sources: the Linear story PUL-392, the epic PUL-388 « Notes techniques communes », the PUL-389, PUL-390 and PUL-391 plans in `aidd_docs/tasks/2026_12/`.

## Phases and order

- Phase 1 (shared + Swift) and phase 2 (database) are independent of each other.
- Phase 3 (API) needs both: its unit specs read the shared list, its integration spec needs the new trigger and the new sign.
- Phases 4 (web), 5 (iOS) and 6 (Android) touch separate packages and can run in any order after phase 3.
- Phase 7 runs on the final HEAD.
- `bun run supabase:reset` (phases 2, 3, 7) resets the local database every worktree shares (`backend-nest/supabase/config.toml:5`): each reset waits for the parent session's go.
- Each phase leaves the branch green: phase 1 flips the server unit test that reads the sign (`asset.formulas.spec.ts:418-427`) itself, because the shared change breaks it.

## Reused, never duplicated

- Lists: `accountChoices` / `isAccountOffered` (`shared/src/calculators/account-sides.ts:141-184`), Swift `AccountSides.accountChoices` (`AccountSides.swift:117-140`), iOS `AssetStore.accountChoices(_:)` (`AssetStore.swift:66-68`).
- Effect: `movementEffect` (`movement-effect.ts:133-169`), which already shows account lines when the movement carries an `assetId` (`touches`, `:290-308`). Nothing to add for showing; only the order changes.
- Value rules: `linkSign` / `linkedAssetSign` (`account-value.ts:76-122`), read by the server (`asset.formulas.ts:170-175`) and the effect; Swift private twins in `MovementEffect.swift:305-329`.
- Write-time check: the PUL-389 pattern `assertAccountChoice` (`side-accounts.ts:37-62`), same lazy account read, same error.
- UI: web `AccountPickerField` (groups, badge, error), iOS `AccountPickerField.section` (`AccountPickerField.swift:187`), Android `AccountField` + `AccountChoiceList`.
- Integration spec pattern: `separated-accounts-effects.integration.spec.ts` (admin inserts, `enc:N` amounts, `GetAssetHistoryUseCase` for values).

## Contract between layers

### Database (phase 2)

- New expand migration `20261202130000_expense_paid_into_own_account.sql`, `CREATE OR REPLACE FUNCTION public.enforce_asset_line_link()`.
- New rule: `IF v_direction = 'owe' AND NEW.kind <> 'expense'::public.transaction_kind THEN RAISE EXCEPTION 'Asset direction does not match the line kind'`. The owner check (`Asset access denied`) is unchanged.
- Same message as before, so `throwIfAssetLinkRefused` (`asset-link.ts:103-126`) keeps mapping it to 400.

### API (phase 3)

```ts
// backend-nest/src/common/utils/side-accounts.ts
export interface CounterpartChoice {
  kind: TransactionKind;
  accountId: string | null;
  assetId: string | null;
}

export async function assertCounterpartChoice(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  after: CounterpartChoice,
  stored: CounterpartChoice | null,
  context: Record<string, unknown>,
): Promise<void>;
```

- Passes without reading accounts when `after.assetId === null` or `after` equals `stored` field by field.
- Otherwise refuses with `BusinessException(ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION, { rule: 'this counterpart cannot be chosen' }, { ...context, assetId })` when `isAccountOffered(accounts, { list: 'counterpart', kind, accountId }, assetId)` is false.
- Called in seven use cases (phase 3, task 1). Not called by the copies.
- `after` is always the row as it will be written: on create, after `accountIdForCreate`; on update, the stored row overlaid by the patch (`assetIdPatchForKind` included).
- No request or response schema changes.

### `shared/src/calculators/account-sides.ts` (phase 1)

```ts
export type AccountListRequest =
  | { list: 'account'; selectedId?: string | null; counterpartId?: string | null }
  | { list: 'defaultAccount' }
  | {
      list: 'counterpart';
      kind: TransactionKind;
      /** The movement's « Compte »: `null` is « Aucun », on the budget side. */
      accountId: string | null;
      selectedId?: string | null;
    };

export type CounterpartLabel = 'paidInto' | 'repaid' | 'drawnFrom';

export function counterpartLabel(
  kind: TransactionKind,
  choices: AccountChoices<Pick<Asset, 'direction'>>,
): CounterpartLabel;

export interface StoredCounterpart {
  kind: TransactionKind;
  accountId: string | null;
  counterpartId: string | null;
}

export function keptCounterpart(
  accounts: readonly SideAccount[],
  change: {
    from: { kind: TransactionKind; counterpartId: string | null };
    to: { kind: TransactionKind; accountId: string | null };
    stored: StoredCounterpart | null;
  },
): string | null;
```

Swift (`AccountSides.swift`):

```swift
enum AccountListRequest: Hashable, Sendable {
    case account(selectedId: String?, counterpartId: String? = nil)
    case defaultAccount
    case reconcile(currency: SupportedCurrency)
    case counterpart(kind: TransactionKind, accountId: String?, selectedId: String?)
}

enum CounterpartLabel: Sendable { case paidInto, repaid, drawnFrom }

struct StoredCounterpart: Equatable, Sendable {
    let kind: TransactionKind
    let accountId: String?
    let counterpartId: String?
}

extension AccountSides {
    static func counterpartLabel(kind: TransactionKind, choices: AccountChoices) -> CounterpartLabel
    static func keptCounterpart(
        _ accounts: [Asset],
        from: (kind: TransactionKind, counterpartId: String?),
        to: (kind: TransactionKind, accountId: String?),
        stored: StoredCounterpart?
    ) -> String?
}
```

Rules of the `counterpart` list (phase 1, task 1):

| Nature  | « Compte » on the budget side or « Aucun » | « Compte » separated |
| ------- | ------------------------------------------- | -------------------- |
| Épargne, Revenu | `own`: budget own ; `separated`: separated own | nothing |
| Dépense | `owe`: budget debts ; `separated`: separated own and separated debts | `owe`: budget debts ; `separated`: separated debts |

- Archived accounts only as `selectedId`; `selectedId` always kept, in the group of its side and direction.
- A budget `own` is never offered to a Dépense, except as `selectedId` (CA14).
- `counterpartLabel`: Revenu → `drawnFrom`; Épargne → `paidInto`; Dépense → `paidInto` when any group holds an `own`, else `repaid`.

### `account-value.ts` and `movement-effect.ts` (phase 1)

- `linkedAssetSign`: own+saving +1, own+expense +1 (was 0), own+income −1, owe+expense −1, owe+saving 0, owe+income 0.
- `accountEffects` order: the evaluated item's accounts first (Revenu: `assetId` then `accountId`; other natures: `accountId` then `assetId`), then the other moving accounts in input order. The returned shape (`AccountEffect[]`) does not change.

### Shared case set (same numbers in the TS specs and their Swift twins)

Fixtures (ids in kebab case): Compte courant (own, budget, 5 000), Livret (own, budget, 10 000), Chantier Dupont (own, separated, 20 000), Compte commun (own, separated, 4 000), Crédit auto (owe, budget, 12 000), Prêt Dupont (owe, separated, 8 000), Ancien commun (own, separated, archived). Budget: Salaire 6 000 on Compte courant, rollover 0. Effect cases pass `accounts` in alphabetical order (Chantier Dupont, Compte commun, Compte courant, Crédit auto, Livret).

Lists (`account-sides.spec.ts` / `AccountSidesTests`):

1. Dépense, « Compte » Compte courant, then `null`: `own` [], `owe` [Crédit auto], `separated` [Chantier Dupont, Compte commun, Prêt Dupont]; label `paidInto`.
2. Épargne, Compte courant: `own` [Compte courant, Livret], `separated` [Chantier Dupont, Compte commun]; label `paidInto`. Revenu: same lists, label `drawnFrom`.
3. « Compte » Chantier Dupont: Dépense `owe` [Crédit auto], `separated` [Prêt Dupont], label `repaid`; Épargne and Revenu: three empty groups.
4. Without any active separated `own` (Compte courant, Livret, Crédit auto, Ancien commun archived): Dépense `separated` [], label `repaid`.
5. `selectedId`: Compte commun put back in the budget (CA14) → Dépense `own` [Compte commun], label `paidInto`; Ancien commun → kept in `separated`.
6. `account` list with `counterpartId`: Chantier Dupont or Livret → `separated` [] (only `selectedId` survives); Crédit auto (a debt) → no restriction; none → today's list.
7. `keptCounterpart`:
   - a. Dépense « Compte commun » → Épargne, Compte courant: Compte commun.
   - b. Épargne « Compte commun » → Dépense: Compte commun.
   - c. Dépense « Crédit auto » → Épargne: `null`.
   - d. Épargne « Livret » → Revenu: `null`.
   - e. Revenu « Chantier Dupont » → Dépense: `null`.
   - f. Épargne « Compte commun », « Compte » → Chantier Dupont: `null`; Dépense « Crédit auto », same change: Crédit auto.
   - g. Stored Dépense / Compte courant / Compte commun (now budget own), back from another « Compte » to Compte courant with `null`: Compte commun.
   - h. Revenu « Chantier Dupont », « Compte » → Livret: Chantier Dupont.

Effects (`movement-effect.spec.ts` / `MovementEffectTests`), each a new unchecked prévision announced as checked:

8. CA4: Dépense 1 500, Compte courant, `assetId` Compte commun → 6 000 → 4 500; [Compte courant 5 000 → 3 500, Compte commun 4 000 → 5 500].
9. CA4 second half: the Dépense checked in the ledger, Compte commun at 5 500; Loyer 2 400 on Compte commun → available unchanged (4 500); [Compte commun 5 500 → 3 100].
10. CA6: Épargne 2 000 → Chantier Dupont: 6 000 → 4 000; [Compte courant 5 000 → 3 000, Chantier Dupont 20 000 → 22 000].
11. CA7: Revenu 3 000, `assetId` Chantier Dupont: 6 000 → 9 000; [Chantier Dupont 20 000 → 17 000, Compte courant 5 000 → 8 000].
12. CA8: Chantier Dupont at −5 000; Dépense 5 000 → Chantier Dupont: 6 000 → 1 000; [Compte courant 5 000 → 0, Chantier Dupont −5 000 → 0].
13. CA11: Épargne 500 → Livret: 6 000 → 5 500; [Compte courant 5 000 → 4 500, Livret 10 000 → 10 500].
14. CA12: Dépense 400 → Crédit auto: 6 000 → 5 600; [Compte courant 5 000 → 4 600, Crédit auto 12 000 → 11 600].
15. Comparison (`account-reconciliation.spec.ts` / `AccountReconciliationSeparatedTests`): Compte commun chosen, Dépense 1 500 unchecked on Compte courant « Versée sur » Compte commun → never proposed.
16. Story 1 CA27 (`movement-effect.spec.ts:196-226`): order unchanged, Compte courant then Chantier Dupont.

### UI text (each platform's own catalog; same French everywhere)

| Where | French | English | German | Italian |
| ----- | ------ | ------- | ------ | ------- |
| Label, Épargne/Dépense with an `own` in the list | « Versée sur » (web `netWorth.link.ownLabel`) | « Paid into » (was « Saved to ») | « Eingezahlt auf » | « Versato su » |
| Label, Dépense with debts only | « Dette remboursée » (`oweLabel`) | « Debt repaid » | « Getilgte Schuld » | « Debito rimborsato » |
| Label, Revenu | « Tiré de » (`drawnLabel`) | « Drawn from » | « Entnommen aus » | « Prelevata da » |
| CA10 sentence | « Si ces {amount} paient un loyer ou des courses, c'est une Dépense. » | « If this {amount} pays rent or groceries, it's an Expense. » | translated with « Ausgabe » | translated with « Spesa » |
| CA10 button | « En faire une Dépense » | « Make it an Expense » | « Als Ausgabe erfassen » | « Trasformala in Spesa » |
| Removed | « Une fois pointé, il baisse la valeur de … », « Une fois pointée, elle baisse ce qu'il reste dû sur … » (web `oweHint`, `drawnHint` in four languages; iOS `Localizable.xcstrings:21289`, `:47114`) | | | |

- Android has no « Versée sur » yet: it takes the web keys and translations, `netWorth.link.ownLabel`, `oweLabel`, `drawnLabel`, `drawnFrom` (« Pris sur », the read-only line of a Revenu, as web `edit/dialog.ts:228` and iOS `EditBudgetLineSheet.swift:424` show it), `expenseSuggestion`, `makeExpense` (i18n-js `%{amount}` interpolation).
- Group names and the badge are the « Compte » ones: « Ce que j'ai », « Ce que je dois », « Séparés du budget », « Séparé du budget ».
- `{amount}` is formatted like the effect block's figures (« 1 500 », no currency), as the ticket writes it.

## CA traceability

- CA1: phases 1, 4, 5, 6, 7. Case 1, case 4; web `account-picker-field.spec.ts` and `create/dialog.spec.ts`; iOS `AssetLinkTests`; Android `budget-line-sheet.spec.tsx`; replay.
- CA2: phases 1, 4, 5, 6, 7. Case 2; same specs; CA25 refusal kept (`AccountLink.conflicts`, `accountErrorKey`, `accountConflicts`, API CHECK `*_account_not_asset`); replay.
- CA3: phases 1, 3, 4, 5, 6, 7. Cases 3, 6, 7f, 7h; API refusal on a « Compte » change (`update-budget-line.use-case.spec.ts`); web `edit/dialog.spec.ts` (Revenu figé); iOS `EditBudgetLineSheetTests`; Android `budget-line-sheet.spec.tsx`; replay.
- CA4: phases 1, 2, 3, 7. Cases 8, 9; trigger acceptance in `asset_prevision_link_guard.sql`; integration spec (3 500, 5 500, 3 100, not a saving line); replay.
- CA5: phases 2, 3, 4, 5, 6, 7. Copy case in `asset_prevision_link_guard.sql`; integration spec (budget from template, 4 600, disponible 4 500); template form specs on each platform; replay.
- CA6: phases 1, 3, 7. Case 10; integration spec (22 000); replay.
- CA7: phases 1, 3, 7. Case 11; integration spec (17 000 and 8 000); replay.
- CA8: phases 1, 3, 7. Case 12; integration spec (Chantier Dupont 0); replay. The imprévu form keeps no counterpart (Android `transaction-sheet.tsx` untouched, phase 6 edge case).
- CA9: phases 1, 3, 4, 5, 6, 7. Cases 7a-7e; API accepts a kind change that states the link (`update-budget-line.use-case.spec.ts`); iOS `lineAssetChange` case in `AssetLinkTests`; web and Android kind-change specs; replay.
- CA10: phases 4, 5, 6, 7. Web `expense-suggestion.spec.ts`, iOS `ExpenseSuggestion.isShown` tests, Android `expense-suggestion.spec.tsx`; replay.
- CA11: phases 1, 4, 5, 6, 7. Cases 8, 11, 13 (order); each platform's form spec renders the block; replay.
- CA12: phases 1, 4, 5, 6, 7. Case 14; hints removed (web keys gone, iOS view without hint, lexicon check); replay.
- CA13: phases 6, 7. Android `budget-line-sheet.spec.tsx`, `template-line-sheet.spec.tsx`, `budget-line-draft.spec.ts`, `account-link.spec.ts` (CA45 release); emulator replay or « non piloté ».
- CA14: phases 1, 2, 3, 4, 5, 6, 7. Cases 5, 7g; trigger accepts an expense on a budget `own`; API passes the unchanged triple and refuses a changed one to Compte commun; integration spec (next month copied); edit specs; replay.

## Installed apps until the forced update

Apps from tag `v0.67.0` (iOS and Android) predate the epic. The web ships with the API and has no installed versions.

- Budget totals stay right: a Dépense « Versée sur » a separated account is on the budget side by its « Compte », and the lists the server sends are budget-side only (story 1).
- Account values stay right: they come from the server (`latestValue`), which applies the new sign.
- iOS `v0.67.0` opening a Dépense « Versée sur » Compte commun: `AssetPickerField` uses direction `owe` (`assetDirection`), so it shows « Dette remboursée » with Compte commun and the hint « Une fois pointée, elle baisse ce qu'il reste dû sur Compte commun ». Wrong words, accepted until the forced update.
- An untouched edit keeps the link (`lineAssetChange` sends nothing, the server keeps it). A kind change clears it (server rule), as today.
- Android `v0.67.0` has no counterpart field; it sends `kind` only on a kind change, so the server clears the link then, as today.
- An Épargne or a Revenu with a counterpart on a « Compte » that is now separated (the old « Compte » list offers separated accounts) is refused with 400: the app shows its generic error. Accepted until the forced update; `docs/VERSIONING.md:140` gets the reason.
- Validated with the apps (v0.67.0 against the branch API):
  - iOS shows the CA4 Dépense as « Dette remboursée » Compte commun with the hint « Une fois pointée, elle baisse ce qu'il reste dû sur Compte commun ».
  - Changing its amount to 1 600 keeps `asset_id`; totals stay right (Compte courant 3 400, Compte commun 5 600, disponible 4 400).
  - An Épargne « Versée sur » Livret on a separated « Compte » gets 400 « this counterpart cannot be chosen »; the app shows the raw message « Business rule violation: this counterpart cannot be chosen ».
  - Android not driven (no counterpart field in that tag); covered by use-case specs.

## `docs/BUSINESS_RULES.md` updates (phase 3)

- Line 12: « Le serveur ne refuse un compte, ou un compte d'en face, qu'à la pose ou au changement : renvoyer la valeur déjà stockée, ou `null`, reste accepté (un compte archivé déjà posé se garde). Pour le compte d'en face, un changement de nature ou de « Compte » compte comme un changement. Le compte par défaut n'est jamais un compte séparé (400 `ERR_BUSINESS_RULE_VIOLATION`). »
- Line 69, last sentence: « Les listes « Compte » et compte d'en face viennent de [`accountChoices`](../shared/src/calculators/account-sides.ts). »
- Line 70: « Le bloc « effet d'un mouvement » (disponible avant → après, puis chaque compte qui bouge quand le mouvement touche un compte séparé ou porte un compte d'en face, dans le sens de l'argent : un Revenu tiré de Chantier Dupont montre Chantier Dupont puis Compte courant) vient du calculateur partagé … » (rest unchanged).
- Line 77, replaced: « Une Prévision (et la ligne de modèle qui la génère) peut porter un compte d'en face (`asset_id`) : « Versée sur » pour une Épargne ou une Dépense, « Tiré de » pour un Revenu, « Dette remboursée » pour une Dépense dont la liste ne propose aucun compte « ce que j'ai ». Il ne change jamais le côté, que seul le « Compte » décide, et un imprévu n'en a pas. Une Épargne ou un Revenu proposent mes `own` actifs seulement si le « Compte » est dans le budget ou « Aucun » ; une Dépense propose mes dettes actives et, dans ce cas, mes `own` séparés actifs, jamais un `own` du budget (entre deux comptes du budget, c'est un virement). Un choix déjà enregistré reste affiché et valable quand la liste ne le propose plus ; la copie depuis le modèle le garde. Le trigger refuse l'élément d'un autre utilisateur et une Épargne ou un Revenu sur une dette ; l'API refuse (400 `ERR_BUSINESS_RULE_VIOLATION`) un compte d'en face que la liste ne propose pas. Une Dépense versée sur un compte n'entre ni dans « Épargne prévue » ni dans les statistiques d'épargne. Limite acceptée : une Dépense « Versée sur » un compte remis dans le budget garde son effet jusqu'à ce qu'on la change. »
- Line 78, first sentence replaced: « Changer la nature garde le compte d'en face entre Dépense et Épargne quand la nouvelle liste le propose, et l'efface vers ou depuis un Revenu ; changer le « Compte » efface un compte d'en face que la nouvelle liste ne propose plus. Une mise à jour qui ne porte pas `assetId` le garde, sauf changement de nature, que le serveur lit comme un effacement. » (deletion and archiving sentences unchanged).
- Line 80: « … (origine « Tiré de mon patrimoine », derrière le flag, quand la liste d'en face du Revenu n'est pas vide, donc avec un « Compte » du budget ou « Aucun ») … L'origine se fixe à la création ; la modification la montre en lecture seule et ne propose plus de compte séparé dans « Compte ». » (rest unchanged).
- Line 87: « … Par `asset_id`, une Épargne ou une Dépense sur un `own` l'augmente, un Revenu tiré d'un `own` le baisse, une Dépense sur une dette baisse ce qu'il reste dû. … »

## Choix faits seul

1. The movement's own « Compte » stays in the Épargne and Revenu counterpart list, although CA2 only names Livret: CA2 says « comme aujourd'hui » and keeps PUL-378 CA25, and the default-account release (PUL-378 CA45, `AccountLink.afterLinkChange`) only works when the « Compte » can be picked in front.
2. A Dépense offers separated debts too, in « Séparés du budget », whatever the « Compte »: « Une Dépense garde ses dettes, comme aujourd'hui », and a debt never changes the budget side of the Dépense.
3. « Aucun » as « Compte » counts as the budget side for every nature: the règle métier says « dans le budget, ou « Aucun » ».
4. The label is computed on the list including `selectedId`, so CA14 shows « Versée sur » Compte commun even once it is back in the budget.
5. The API compares the whole triple (nature, « Compte », counterpart) with the stored row: the ticket asks to check « quand le compte d'en face, le « Compte » ou la nature changent », and `update_budget_line_with_tags` rewrites `asset_id` on every edit.
6. Copies (`create_budget_from_template`, spread from a line, reset from template, template duplication) are not checked: the epic keeps stored choices through copies (CA14).
7. `assetIdPatchForKind` stays: a kind change without `assetId` still clears. The apps state the kept link instead (iOS `lineAssetChange` fix, Android sends it), so installed apps keep today's behavior.
8. The frozen Revenu origin restricts the « Compte » list (variant `account` with `counterpartId`) rather than the reverse: the ticket keeps the origin « figée ».
9. `keptCounterpart` restores the stored counterpart when the form comes back to the stored nature and « Compte »: today's web and iOS edit forms do it for the nature (`edit/dialog.ts:381-387`, `EditBudgetLineSheet.swift:174-178`).
10. Web drops `asset-picker-field.ts` and reuses `AccountPickerField` with a `counterpart` list and a `testId` input; iOS keeps `AssetPickerField` and points it at the shared list; Android reuses `AccountField` with `label` and `testID` props. Each platform keeps one grouped list component.
11. Android shows « Tiré de » directly on a new Revenu, without an origin choice: Android has no income-origin select, and CA13 asks for the same lists and labels, not the same origin flow. Hidden for a planned withdrawal (`sourceSavingsGoalId`).
12. The CA10 suggestion is a small per-platform component holding its own condition (Épargne, no goal, amount > 0, separated counterpart): it is a display rule, not a value formula, so it gets no Swift twin. On Android's prévision form, « sans objectif » reads `line.savingsGoalId` (no goal picker there).
13. The CA10 suggestion shows in the prévision create and edit forms and the template line form, on the three platforms; not on an imprévu (no counterpart).
14. English « Saved to » becomes « Paid into » (web and Android `en`, iOS `en`): « Saved to » on a Dépense says the opposite of the story (« ce n'est pas de l'épargne »).
15. The server's direction rule text becomes `'a debt links to an expense only'`; the refusal of a side rule uses `'this counterpart cannot be chosen'`.
16. A spread creation carries the counterpart like a single prévision (web, iOS already do; Android gains it) and is checked by the API.
17. iOS `AddTemplateLineSheet` (template creation, `CreateTemplateView.swift:238+`) keeps no counterpart field, as today; the counterpart is set on the template line edit sheet.
18. The phase 1 server unit test flip (`asset.formulas.spec.ts`) lives in phase 1, so the branch stays green after each phase.
19. `docs/VERSIONING.md:140` gets one sentence on the installed apps' wrong label and 400: the API contract rule asks to document a tighter validator.
20. Android gains the PUL-378 CA45 release (a counterpart picked on the prefilled default « Compte » puts the « Compte » back on « Aucun »), which web (`setAssetLink`) and iOS (`AccountLink.afterLinkChange`) already have: choice 1 relies on it, and CA13 asks Android to behave like the web and iOS.
21. CA2 names only Livret in the Épargne and Revenu list; the plan also offers Compte courant (choice 1). To confirm with Maxime; changing it is one filter line in `accountChoices` and its Swift twin.

## Out of scope

- A transfer between two budget accounts (story 5).
- A counterpart on an imprévu: an unplanned advance is noted with a prévision.
- Showing the counterpart on the month line.
- An analytics event.
- « Tiré de » on template lines (web and iOS have none today; Android follows).
- A counterpart field on iOS `AddTemplateLineSheet` (template creation).
- The server keeping a link on a kind change without `assetId`.
- `AccountEffect` « déjà compris » variant and `currency` on `SideAccount` (story 5).
- An Android income-origin select.

## Unverified, to settle while implementing

- `create_budget_from_template` copies `tl.asset_id` and `tl.account_id` (`20261125140000_copy_account_with_previsions.sql:60`): read, not yet run for an expense facing an `own`; the new SQL case (phase 2) proves it once the trigger accepts the pair.
- Whether the `v0.67.0` apps still build against the branch API (phase 7, task 3).
- Whether iOS `v0.67.0` keeps a preset `pulpe.feature_flags.net_worth` once `FeatureFlagsStore.refresh()` asks PostHog for the local user (`refresh` overwrites the cache with PostHog's answer). If it turns off, the iOS label check is « non piloté », with the tag's source as evidence; turning the flag on in PostHog for a test user is an external setting and needs Maxime's go.
- The exact German and Italian CA10 sentences: written with each catalog's word for the kind (« Ausgabe », « Spesa »).
- Whether `ng test --include` accepts three globs in one run; otherwise run them one by one.
