---
status: pending
---

# Instruction: Couche A : calculs partagés et jumeaux Swift (listes du virement, valeur, effet « déjà compris »)

## Architecture projection

```txt
.
├── shared/
│   ├── schemas.ts ✏️
│   ├── index.ts ✏️
│   └── src/
│       ├── asset-history-schema.spec.ts ✏️
│       └── calculators/
│           ├── index.ts ✏️
│           ├── account-sides.ts ✏️
│           ├── account-sides.spec.ts ✏️
│           ├── account-sides-transfer.spec.ts ✅
│           ├── account-value.ts ✏️
│           ├── movement-effect.ts ✏️
│           └── movement-effect-transfer.spec.ts ✅
├── ios/
│   ├── Pulpe/Domain/Formulas/
│   │   ├── AccountSides.swift ✏️
│   │   ├── AccountSides+Transfer.swift ✅
│   │   ├── MovementEffect.swift ✏️
│   │   └── MovementEffect+Transfer.swift ✅
│   └── PulpeTests/Domain/Formulas/
│       ├── AccountSidesTransferTests.swift ✅
│       └── MovementEffectTransferTests.swift ✅
└── backend-nest/src/
    ├── common/utils/side-accounts.ts ✏️
    └── modules/user/infrastructure/persistence/supabase-user.repository.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jeu d'essai partagé de `planner-notes.md` (Compte courant, Revolut, Chantier Dupont, Chantier Martin, Chantier Lyon, Crédit auto, Ancien ; `now` 2026-11-12T09:00:00Z ; taux EUR 0,94) dans les deux suites, comptes d'effet donnés dans l'ordre alphabétique | fixtures identiques TS et Swift | cli |
| Happy path | Cas 1 à 9 : `offersTransfer`, `transferFrom`, `transferTo`, `transferToHint`, `keptTransferTo`, `creationSource` | listes, phrases et choix du ticket (CA1 à CA7, CA13) | cli |
| Happy path | Cas 12 à 19 : `transferEffect` de CA2, CA6, CA8, CA9, CA10, CA11, CA14, CA15 | chiffres du ticket, « De » puis « Vers », disponible neutre | cli |
| Edge case  | Cas 10 : `transferCounts` à l'instant de la saisie, ligne de création côté « Vers » et côté « De » | faux, vrai, faux | cli |
| Edge case  | Cas 16 et 18 : virement daté avant la saisie de Revolut, ligne de création après une saisie plus récente de Chantier Martin | ligne `before === after` avec `includedIn` = date de la saisie | cli |
| Edge case  | Cas 20 à 23 : découvert, rien de changé, EUR avec et sans taux, compte archivé | `after` négatif ; `null` ; jamais converti, aucune ligne sans taux ; aucune ligne pour l'archivé | cli |
| Edge case  | `selectedId` d'une autre devise ou égal à « De » (cas 7) | jamais gardé | cli |
| Edge case  | Specs existantes `account-sides.spec.ts`, `movement-effect.spec.ts`, cibles Swift existantes, specs serveur qui construisent des `SideAccount` | vertes, aucune ligne d'effet existante ne porte `includedIn` | cli |
| Teardown   | Fin des suites | rien à remettre | cli |

## Tasks to do

### `1)` Le schéma du virement

> Un virement a une seule forme sur le fil, que le serveur, les apps et les calculs lisent.

1. `shared/schemas.ts` près de `assetHistoryEntrySchema` (`:3371-3386`) : `assetTransferSchema`, `assetTransferCreateSchema`, `assetTransferUpdateSchema` (refine non vide), réponses `assetTransferResponseSchema` (`createSuccessResponse`), types exportés ; formes exactes dans `planner-notes.md` « API ».
2. `assetHistoryTransferSchema` (`assetTransferSchema` plus `label: { kind: 'to' | 'from' | 'creation', name: string | null, nameStartsWithVowel: boolean }`, `planner-notes.md` « API ») ; variante `movement` de `assetHistoryEntrySchema` : `transfer: assetHistoryTransferSchema.optional()` ; commentaire de l'union (`:3360-3370`) : un virement y est une entrée `movement`, `name` en français pour les apps installées, `transfer.label` pour le libellé traduit des nouvelles apps.
3. `assetCreateSchema` (`:3243-3253`) : `fundedFromAssetId: z.uuid().optional()`, commentaire « compte du budget dont l'argent ouvre ce compte séparé (CA11) ».
4. `shared/src/asset-history-schema.spec.ts` : une entrée `movement` avec et sans `transfer` passe, un `label` d'un autre `kind` ou sans `nameStartsWithVowel` est refusé, `name` `null` accepté ; une entrée sans `transfer` passe encore telle que l'API `v0.67.0` l'envoie.
5. Exports dans `shared/index.ts` (`~:376`, `~:410`).

### `2)` La devise dans `SideAccount`

> Les listes du virement filtrent par devise sans surcharge de plus.

1. `account-sides.ts:22` : ajouter `'currency'` au `Pick` ; fondre la surcharge `reconcile` (`:157-160`) dans la générale, la variante `reconcile` garde `currency`.
2. `backend-nest/src/common/utils/side-accounts.ts` : `fetchSideAccounts` sélectionne `currency` ; `supabase-user.repository.ts:203-231` sélectionne `currency` et la met dans son `SideAccount` ; corriger chaque fixture qui ne compile plus (`cd backend-nest && bun run type-check:full` les liste, `bun test` ne vérifie pas les types).

### `3)` Les listes du virement et de la question de création (CA1, CA4 à CA7, CA13)

> Une seule demande donne « De », « Vers » et la question ; trois fonctions sœurs donnent l'action, la phrase et le « Vers » gardé.

1. `AccountListRequest` (`:37-51`) : variantes `transferFrom`, `transferTo`, `creationSource` ; `accountChoices` les sert selon `planner-notes.md` « `account-sides.ts` », groupes `own` (budget) et `separated`, `owe` toujours vide, ordre reçu gardé.
2. `offersTransfer`, `transferToHint` (type `TransferToHint`), `keptTransferTo` (avec `stored: { fromId, toId }` : le « Vers » enregistré ne compte comme choix gardé que tant que « De » est celui enregistré) à côté d'`isAccountOffered` (`:317-326`), qui sert les nouvelles variantes sans changement.
3. Exports dans `shared/src/calculators/index.ts` (`~:105-148`) et `shared/index.ts`.
4. Swift : `AccountSides.swift:25-33` gagne `case transferFrom(selectedId: String?)`, `case transferTo(fromId: String?, selectedId: String?)`, `case creationSource(currency:direction:separated:value:)` ; le filtre de ces cas, `offersTransfer`, `TransferToHint`, `transferToHint` et `keptTransferTo` vivent dans `AccountSides+Transfer.swift` (`extension AccountSides`).

### `4)` Les règles de valeur d'un virement (CA2, CA10, CA11, CA14)

> Un virement compte à son heure, sans conversion ni plancher, et une ligne de création compte aussi pour son nouveau compte à l'instant de sa saisie de départ.

1. `account-value.ts` : type `TransferMove`, `transferSign`, `transferCounts`, `transferredSince` (centimes, devise du compte), selon `planner-notes.md` ; commentaire d'une ligne sur la règle de la ligne de création.
2. Swift : mêmes règles en helpers privés de `MovementEffect+Transfer.swift`.

### `5)` L'effet d'un virement (CA2, CA6, CA8 à CA11, CA14, CA15)

> Le bloc d'un virement vient du calculateur partagé, sans légende de pointage.

1. `movement-effect.ts:64-71` : `AccountEffect.includedIn?: string`.
2. `transferEffect(input)` (signature dans `planner-notes.md`) après `templateLineEffect` (`:174-210`) : `null` sans rien à annoncer ; `available` `{ 0, 0, 0 }` ; `onceChecked: false` ; une ligne par compte actif avec taux qui bouge, ou qui ne bouge pas parce que sa saisie comprend déjà le virement (`includedIn` = `latestRecordedAt`) ; ordre « De » puis « Vers ».
3. `accountEffects` (`:312-352`) ne change pas : aucun mouvement ne pose `includedIn`.
4. Swift : `MovementEffect.swift:68-74` `Account.includedIn: Date? = nil` ; `TransferItem` et `static func transfer(…)` dans `MovementEffect+Transfer.swift`.

### `6)` Preuves de la couche

> Chaque règle nouvelle a vu son test rouge une fois, des deux côtés. Dans chaque tâche de la phase, les specs s'écrivent avant le code et se voient d'abord rouges ; la cassure puis le rétablissement prouvent en plus les assertions qui touchent du code existant.

1. Cas 1 à 9 dans `account-sides-transfer.spec.ts` / `AccountSidesTransferTests.swift`, cas 10 et 12 à 23 dans `movement-effect-transfer.spec.ts` / `MovementEffectTransferTests.swift`, mêmes chiffres.
2. Casser une fois puis rétablir, de chaque côté : le filtre de devise de `transferTo` ; l'exclusion de l'autre côté ; `selectedId` gardé hors devise ; la phrase `budgetNotOffered` ; l'échange de `keptTransferTo` ; la condition `value > 0` de `creationSource` ; `>` en `>=` dans `transferCounts` ; la règle de la ligne de création ; `includedIn` ; l'ordre « De » puis « Vers ».
3. `cd shared && pnpm test`, puis `pnpm build:shared` ; `pnpm type-check` à la racine.
4. `cd backend-nest && bun run type-check:full && bun test src/common/utils/side-accounts.spec.ts src/modules/asset src/modules/user`.
5. `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AccountSidesTransferTests -only-testing:PulpeTests/MovementEffectTransferTests -only-testing:PulpeTests/AccountSidesTests -only-testing:PulpeTests/AccountSidesCounterpartTests -only-testing:PulpeTests/MovementEffectTests -only-testing:PulpeTests/MovementEffectCounterpartTests CODE_SIGNING_ALLOWED=NO`, nombre de tests exécutés lu et non nul.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Une entrée d'historique `movement` avec `transfer` et une sans `transfer` passent `assetHistoryEntrySchema` ; une création de virement sans `toAssetId` ou avec un montant de 0 est refusée par `assetTransferCreateSchema` ; un patch vide est refusé. |
| 2    | `SideAccount` porte `currency` ; `pnpm type-check` à la racine, `bun run type-check:full` dans `backend-nest` et les specs serveur citées sont verts. |
| 3    | Pour le jeu d'essai, « Noter un virement » s'offre sur Compte courant, Revolut, Chantier Dupont et Chantier Martin, pas sur Chantier Lyon, Crédit auto ni Ancien ; « Vers » depuis Compte courant liste Revolut seul avec la phrase des comptes séparés, depuis Chantier Dupont Chantier Martin seul avec la phrase des comptes du budget, depuis Chantier Lyon rien avec « EUR » ; choisir Revolut dans « De » avec « Vers » Revolut rend Compte courant ; passer « De » d'un virement Compte courant → Revolut sur Chantier Dupont rend Chantier Martin, jamais Revolut ; la question de création liste Compte courant et Revolut pour un compte séparé CHF de 3 000, rien pour une dette, 0, un compte du budget ou de l'EUR ; TS et Swift rendent les mêmes résultats. |
| 4    | `transferCounts` vaut vrai après la saisie, faux à son instant, vrai à son instant pour le « Vers » d'une ligne de création, faux pour son « De », des deux côtés. |
| 5    | Les blocs rendent Compte courant 5 000 → 4 400 puis Revolut 200 → 800 (CA2), 4 400 → 4 300 et 800 → 900 (CA8), 4 300 → 5 000 et 900 → 200 (CA9), Revolut `includedIn` 11 novembre (CA10), Compte courant 5 000 → 2 000 (CA11), 2 000 → 1 500 et 3 000 → 3 500 (CA14), 2 000 → 5 000 et 3 000 → 0 (CA15), toujours avec un disponible neutre ; l'EUR n'est jamais converti. |
| 6    | Chaque cassure listée fait échouer au moins une assertion de chaque côté ; `pnpm test` (shared), `pnpm type-check`, les specs serveur citées et les cibles iOS (nombre exécuté > 0) sont vertes. |
