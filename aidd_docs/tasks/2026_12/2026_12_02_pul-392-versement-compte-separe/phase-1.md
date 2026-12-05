---
status: pending
---

# Instruction: Couche A : calculs partagés et jumeaux Swift (listes d'en face, signe, ordre de l'effet)

## Architecture projection

```txt
.
├── shared/
│   ├── schemas.ts ✏️
│   ├── index.ts ✏️
│   └── src/calculators/
│       ├── index.ts ✏️
│       ├── account-sides.ts ✏️
│       ├── account-sides.spec.ts ✏️
│       ├── account-value.ts ✏️
│       ├── movement-effect.ts ✏️
│       ├── movement-effect.spec.ts ✏️
│       └── account-reconciliation.spec.ts ✏️
├── ios/
│   ├── Pulpe/Domain/Formulas/
│   │   ├── AccountSides.swift ✏️
│   │   └── MovementEffect.swift ✏️
│   └── PulpeTests/
│       ├── Domain/Formulas/
│       │   ├── AccountSidesTests.swift ✏️
│       │   └── MovementEffectTests.swift ✏️
│       └── Features/CurrentMonth/AccountReconciliationSeparatedTests.swift ✏️
└── backend-nest/src/modules/asset/domain/asset.formulas.spec.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jeu d'essai du ticket dans les deux suites (cas 1 à 16 de `planner-notes.md`) : Compte courant (own, budget, 5 000), Livret (own, budget, 10 000), Chantier Dupont (own, séparé, 20 000), Compte commun (own, séparé, 4 000), Crédit auto (owe, budget, 12 000), Salaire 6 000 sur Compte courant ; en plus une dette séparée « Prêt Dupont » et un compte séparé archivé « Ancien commun » | fixtures identiques TS et Swift | cli |
| Happy path | `accountChoices(…, { list: 'counterpart', kind: 'expense', accountId: 'compte-courant' })`, puis `accountId: null` (CA1) | `own` vide, `owe` = Crédit auto, `separated` = Chantier Dupont, Compte commun, Prêt Dupont ; libellé `paidInto` ; Livret jamais | cli |
| Happy path | Même liste pour `saving` puis `income`, « Compte » Compte courant (CA2) | `own` = Compte courant, Livret ; `separated` = Chantier Dupont, Compte commun ; libellés `paidInto` puis `drawnFrom` | cli |
| Happy path | « Compte » Chantier Dupont (CA3) | Dépense : `owe` = Crédit auto, `separated` = Prêt Dupont, libellé `repaid` ; Épargne et Revenu : trois groupes vides | cli |
| Happy path | `movementEffect` des CA4, CA6, CA7, CA8, CA11, CA12 | chiffres du ticket, comptes dans le sens de l'argent | cli |
| Edge case  | Aucun compte séparé `own` actif (seul Ancien commun, archivé) | Dépense : libellé `repaid`, Ancien commun absent | cli |
| Edge case  | `selectedId` = Compte commun remis dans le budget (CA14), ou Ancien commun archivé | gardé dans le groupe de son côté et de son sens (`own`, ou `separated`) ; libellé `paidInto` | cli |
| Edge case  | Variante `account` avec `counterpartId` = Chantier Dupont ou Livret (Revenu figé, CA3) | `separated` ne garde que `selectedId` ; `own`/`owe` inchangés ; sans `counterpartId`, liste d'aujourd'hui | cli |
| Edge case  | `keptCounterpart` : Dépense → Épargne, Dépense « Crédit auto » → Épargne, Épargne « Livret » → Revenu, Revenu → Dépense, « Compte » vers Chantier Dupont, retour à la nature et au « Compte » enregistrés (CA3, CA9) | gardé, effacé, effacé, effacé, effacé sauf une dette, rendu l'enregistré | cli |
| Edge case  | Comparaison : Dépense 1 500 non pointée « Versée sur » Compte commun choisi | jamais proposée (−1 500 au budget, +1 500 au compte) | cli |
| Edge case  | Mouvement déplacé d'un compte à l'autre (story 1, CA27) | ordre d'aujourd'hui : Compte courant puis Chantier Dupont | cli |

## Tasks to do

### `1)` La liste d'en face (CA1, CA2, CA3, CA14)

> Une seule demande donne la liste d'en face des trois natures, selon le côté du « Compte » et de chaque compte.

1. `account-sides.ts:29-35` : ajouter à `AccountListRequest` la variante `{ list: 'counterpart'; kind: TransactionKind; accountId: string | null; selectedId?: string | null }` (import de `TransactionKind` depuis `'../../schemas.js'`).
2. `accountChoices` (`:141-173`), pour cette variante, sur les comptes actifs (un archivé seulement s'il est `selectedId`) :
   - le « Compte » est du côté budget quand il est `null`, inconnu, ou un compte non séparé ;
   - Épargne et Revenu : les `own` du budget dans `own`, les `own` séparés dans `separated`, seulement si le « Compte » est du côté budget ; sinon rien ;
   - Dépense : les dettes du budget dans `owe`, les dettes séparées dans `separated`, et les `own` séparés dans `separated` si le « Compte » est du côté budget ; jamais un `own` du budget ;
   - `selectedId` est toujours gardé, dans le groupe de son côté et de son sens, même archivé ou hors règle ;
   - le compte choisi dans « Compte » reste dans la liste quand la règle le propose (PUL-378 CA25 et CA45, « comme aujourd'hui »).
3. Garder l'ordre reçu dans chaque groupe ; `isAccountOffered` (`:175-184`) sert la nouvelle variante sans changement.
4. Swift (`AccountSides.swift:24-30`, `:117-135`) : `case counterpart(kind: TransactionKind, accountId: String?, selectedId: String?)`, même filtre.

### `2)` La liste « Compte » d'un Revenu à l'origine figée (CA3)

> En modification, un Revenu « Tiré de » un compte garde son origine : seul son « Compte » cède.

1. Variante `account` : ajouter `counterpartId?: string | null`. Quand il désigne un `own`, `separated` ne garde que `selectedId` ; `own` et `owe` ne changent pas.
2. Swift : `case account(selectedId: String?, counterpartId: String? = nil)` ; les appels existants `.account(selectedId:)` compilent tels quels.

### `3)` Le libellé et le compte d'en face gardé (CA1, CA9, CA14)

> Le nom du champ suit sa liste, et un changement de nature ou de « Compte » garde ce que la nouvelle liste propose.

1. `counterpartLabel(kind, choices): 'paidInto' | 'repaid' | 'drawnFrom'` : Revenu → `drawnFrom` ; Épargne → `paidInto` ; Dépense → `paidInto` si un des groupes contient un `own`, sinon `repaid`.
2. `keptCounterpart(accounts, { from: { kind, counterpartId }, to: { kind, accountId }, stored })`, `stored = { kind, accountId, counterpartId } | null` (la valeur enregistrée en modification) :
   - `from.counterpartId` est gardé si les deux natures sont égales ou toutes deux hors Revenu, et si `isAccountOffered(accounts, { list: 'counterpart', kind: to.kind, accountId: to.accountId }, from.counterpartId)` (sans `selectedId`) ;
   - sinon, si `to` retrouve la nature et le « Compte » de `stored`, `stored.counterpartId` revient (ce que font aujourd'hui `edit/dialog.ts:381-387` et `EditBudgetLineSheet.swift:174-178`) ;
   - sinon `null`.
3. Exporter `counterpartLabel`, `keptCounterpart` et leurs types dans `shared/src/calculators/index.ts:106-117` et `shared/index.ts:376-392`.
4. Swift : `enum CounterpartLabel { case paidInto, repaid, drawnFrom }`, `AccountSides.counterpartLabel(kind:choices:)`, `AccountSides.keptCounterpart(_:from:to:stored:)`, mêmes règles.

### `4)` Une Dépense versée sur un compte le fait monter (CA4, CA8)

> Pointée, une Dépense « Versée sur » un `own` monte sa valeur du même montant, comme une Épargne.

1. `account-value.ts:82-90` : `linkedAssetSign('own', 'expense')` rend +1 ; mettre à jour le commentaire (`:76-81`, « Any other pairing … moves nothing ») : seul le Revenu ou l'Épargne en face d'une dette ne bouge rien.
2. Swift : `MovementEffect.swift:309-314`, même règle.
3. `shared/schemas.ts:975-978` : le commentaire `assetId` de `budgetLineSchema` dit « own pour épargne, revenu et dépense, owe pour dépense ».
4. `backend-nest/src/modules/asset/domain/asset.formulas.spec.ts:418-427` : la Dépense de 50 en face de Livret monte Livret à 10 050 ; garder un cas qui ne bouge rien (Épargne en face d'une dette).

### `5)` Le bloc d'effet dans le sens de l'argent (CA11, CA12)

> Les comptes du bloc se lisent dans le sens où l'argent part puis arrive.

1. `accountEffects` (`movement-effect.ts:310-341`) : ranger d'abord les comptes de l'élément évalué (`after ?? before`), Revenu : le compte d'en face puis le « Compte » ; autres natures : le « Compte » puis le compte d'en face ; les autres comptes ensuite, dans l'ordre reçu.
2. Swift : `MovementEffect.swift:224-243`, même ordre.
3. Le cas CA27 de la story 1 (`movement-effect.spec.ts:196-226`) passe sans retouche.

### `6)` Preuves de la couche

> Chaque règle nouvelle a vu son test rouge une fois, des deux côtés.

1. Cas 1 à 16 de `planner-notes.md` dans `account-sides.spec.ts`/`AccountSidesTests.swift`, `movement-effect.spec.ts`/`MovementEffectTests.swift` et `account-reconciliation.spec.ts`/`AccountReconciliationSeparatedTests.swift`, avec les mêmes chiffres ; les entrées `accounts` des cas d'effet sont données dans l'ordre alphabétique, pour que l'ordre du bloc vienne du calcul.
2. Casser une fois puis rétablir, de chaque côté : le test du côté budget du « Compte » ; l'exclusion des `own` du budget pour une Dépense ; `selectedId` gardé ; la restriction `counterpartId` ; la règle Revenu de `keptCounterpart` ; le signe +1 ; l'ordre du Revenu.
3. `cd shared && pnpm test`, puis `pnpm build:shared`.
4. `cd backend-nest && bun test src/modules/asset/domain/asset.formulas.spec.ts`.
5. `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AccountSidesTests -only-testing:PulpeTests/MovementEffectTests -only-testing:PulpeTests/AccountReconciliationSeparatedTests CODE_SIGNING_ALLOWED=NO`, nombre de tests exécutés lu et non nul.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Pour le jeu d'essai, la Dépense sur Compte courant ou « Aucun » liste Crédit auto, puis Chantier Dupont, Compte commun et Prêt Dupont, jamais Livret ; l'Épargne et le Revenu listent Compte courant, Livret, puis Chantier Dupont et Compte commun ; sur Chantier Dupont, la Dépense ne liste que les dettes et l'Épargne ou le Revenu rien ; TS et Swift rendent les mêmes listes. |
| 2    | Avec `counterpartId` = Chantier Dupont, la liste « Compte » ne contient plus Compte commun ni Chantier Dupont sauf s'il est `selectedId` ; sans `counterpartId`, elle est celle d'aujourd'hui. |
| 3    | Le libellé vaut `paidInto` pour la Dépense de CA1, `repaid` sans compte séparé `own` actif, `drawnFrom` pour un Revenu ; `keptCounterpart` garde Compte commun de Dépense à Épargne, efface Crédit auto vers Épargne, efface tout vers ou depuis un Revenu, efface un `own` quand le « Compte » passe sur Chantier Dupont et rend l'enregistré au retour. |
| 4    | `linkedAssetSign('own', 'expense')` vaut 1 dans les deux suites ; le test serveur de Livret donne 10 050. |
| 5    | Le bloc de CA4 rend Compte courant 5 000 → 3 500 puis Compte commun 4 000 → 5 500 ; celui de CA7 rend Chantier Dupont 20 000 → 17 000 puis Compte courant 5 000 → 8 000 ; celui de CA12 rend Compte courant puis Crédit auto 12 000 → 11 600 ; CA27 de la story 1 ne change pas. |
| 6    | Chaque cassure listée fait échouer au moins une assertion de chaque côté ; `pnpm test` (shared), la spec `asset.formulas` et la cible iOS (nombre exécuté > 0) sont verts. |
