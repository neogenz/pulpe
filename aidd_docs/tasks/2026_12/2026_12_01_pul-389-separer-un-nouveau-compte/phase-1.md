---
status: pending
---

# Instruction: Données et contrat partagé : drapeau, listes, effet, jumeaux Swift

## Architecture projection

```txt
.
├── backend-nest/
│   ├── supabase/
│   │   ├── migrations/20261201120000_separate_account_from_budget.sql ✅
│   │   └── tests/
│   │       ├── separated_account.sql ✅
│   │       └── README.md ✏️
│   └── src/
│       ├── types/database.types.ts ✏️
│       └── modules/asset/domain/
│           ├── asset.entity.ts ✏️
│           └── asset.formulas.ts ✏️
├── shared/
│   ├── schemas.ts ✏️
│   ├── index.ts ✏️
│   └── src/calculators/
│       ├── index.ts ✏️
│       ├── account-sides.ts ✅
│       ├── account-sides.spec.ts ✅
│       ├── account-value.ts ✅
│       ├── movement-effect.ts ✅
│       └── movement-effect.spec.ts ✅
├── ios/
│   ├── Pulpe/Domain/
│   │   ├── Models/Asset.swift ✏️
│   │   └── Formulas/
│   │       ├── AccountSides.swift ✅
│   │       └── MovementEffect.swift ✅
│   └── PulpeTests/Domain/
│       ├── Models/AssetCodableTests.swift ✏️
│       └── Formulas/
│           ├── AccountSidesTests.swift ✅
│           └── MovementEffectTests.swift ✅
└── .claude/rules/00-architecture/formula-mirrors-ts-swift.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jeu d'essai du ticket en fixture commune TS et Swift : Compte courant (own, CHF, budget, 5 000), Chantier Dupont (own, CHF, séparé, 20 000), Carte pro (owe, séparée, 0), Chantier Lyon (own, EUR, séparé, 1 000, taux 1/1.05), Salaire 6 000 sur Compte courant ; en base locale après `bun run supabase:reset` | disponible 6 000, fortune 25 000 | system |
| Happy path | `separated_account.sql` : compte existant, compte créé par la RPC à 6 puis 7 arguments | `false` par défaut ; 6 arguments → `false`, 7e à `true` → `true` | system |
| Happy path | `separated_account.sql` : séparer le compte par défaut (CA6) ; séparer un autre compte ; repasser à non | réglage supprimé ; réglage gardé ; non restauré | system |
| Happy path | `accountChoices({list:'account'})` puis `({list:'defaultAccount'})` (CA5, CA7) | own et owe du budget, puis `separated` = Chantier Dupont, Carte pro, Chantier Lyon ; aucun séparé pour le défaut | system |
| Happy path | `movementEffect` : Courses 80 sur Compte courant, puis sur Chantier Dupont, pointée (CA24) | 6 000 → 5 920 sans compte ; 6 000 → 6 000 et Chantier Dupont 20 000 → 19 920 | system |
| Happy path | Carreleur 3 000 non pointée (CA25) ; Menuisier 5 000 de Chantier Dupont à Compte courant (CA27) ; réel 1 000 rattaché à Carreleur (CA12) | `onceChecked`, 20 000 → 17 000 ; 6 000 → 1 000, Compte courant 5 000 → 0, Chantier Dupont 15 000 → 20 000 ; 20 000 → 19 000, disponible inchangé | system |
| Edge case  | Charpente 25 000 (CA15/CA26) ; Chantier Lyon 200 (CA17/CA26) ; Carte pro 300 (CA16/CA26) | −5 000 ; 1 000 → 790 EUR ; dette 0 → 300 | system |
| Edge case  | Suppression de Carreleur pointée (CA29) ; édition sans changement (CA27) ; montant 0 | 17 000 → 20 000 ; `null` ; `null` | system |
| Edge case  | Suppression d'une prévision séparée avec un réel rattaché | le réel libéré garde le compte (trigger `carry_account_to_freed_transactions`) : disponible inchangé | system |
| Edge case  | Flag éteint : comptes non chargés, `separatedIds` pris des sections du détail | un mouvement séparé ne compte jamais dans le disponible | system |
| Edge case  | Dette de 200 remboursée de 300 (valeur 0), puis suppression du remboursement | limite notée par le test : l'effet annonce 0 → 300 alors que la valeur recalculée sera 200 | system |
| Edge case  | Mouvement pointé avant la dernière saisie du compte, dont on change le montant ; dette de 200 remboursée de 300 | aucune ligne de compte (le compte ne bouge pas) ; plancher à 0 | system |
| Edge case  | Compte archivé, ou devise sans taux ; ligne de modèle Assurance chantier 200 séparée (CA28) | aucune ligne de compte ; disponible de départ du modèle inchangé | system |
| Edge case  | Aucun compte séparé | `splitBySide` rend les deux listes identiques | system |
| Teardown   | Script SQL dans `BEGIN … ROLLBACK` | base intacte | system |

## Tasks to do

### `1)` Migration du drapeau

> Un compte sait s'il est séparé ; le séparer retire le compte par défaut.

1. `-- pulpe:migration-phase contract` et `-- pulpe:safe-after v0.67.0`, en-tête : `DROP FUNCTION` exige contract ; rien de déployé ne lit la colonne.
2. `ALTER TABLE public.asset ADD COLUMN separated_from_budget boolean NOT NULL DEFAULT false` (CA2).
3. Trigger `clear_default_account_on_separation` `AFTER UPDATE OF separated_from_budget ON public.asset FOR EACH ROW WHEN (NEW.separated_from_budget)` qui exécute la fonction existante `public.clear_default_account_on_archive()` (elle supprime le réglage de `NEW.id`, rien de propre à l'archivage) ; une ligne de commentaire le dit (CA6).
4. `DROP FUNCTION public.create_asset_with_first_snapshot(uuid, text, text, text, boolean, text)` (signature exacte relue dans `20261105120000_create_asset_with_first_snapshot.sql`), recréée à l'identique avec `p_separated_from_budget boolean DEFAULT false` en dernier, `GRANT EXECUTE … TO authenticated` repris.
5. `bun run supabase:reset`, puis `bun run generate-types:local` et `bun run format`.
6. Preuve PostgREST (le backend v0.67.0 tourne après cette migration) : API lancée sur la base locale, repository encore inchangé (6 arguments), `POST /v1/assets` crée un compte.

### `2)` Test SQL

> Le drapeau, la RPC et le trigger sont prouvés en base.

1. `backend-nest/supabase/tests/separated_account.sql` dans `BEGIN … ROLLBACK`, `NOTICE … ASSERTIONS PASSED` : défaut `false` ; RPC à 6 arguments nommés (appel du backend v0.67.0) puis 7 ; CA6 ; un autre compte séparé garde le défaut ; repasser à non ne restaure rien ; RLS : un autre utilisateur ne voit ni ne change le drapeau.
2. Ligne dans `backend-nest/supabase/tests/README.md`.

### `3)` Contrat dans `shared/schemas.ts`

> Le champ et les nouvelles formes de réponse existent pour toutes les couches.

1. `assetRecordSchema.separatedFromBudget: z.boolean().default(false)` ; `assetCreateSchema.separatedFromBudget: z.boolean().default(false)` ; `assetUpdateSchema.separatedFromBudget: z.boolean().optional()`.
2. `netWorthSchema.rates: z.partialRecord(supportedCurrencySchema, z.number().positive()).default({})` (unités de devise de base pour une unité étrangère ; la devise de base absente).
3. `separatedAccountMovementsSchema = z.object({ accountId: z.uuid(), accountName: z.string(), budgetLines: z.array(budgetLineSchema), transactions: z.array(transactionSchema) })` ; `separatedAccounts: z.array(…).default([])` dans `budgetDetailsResponseSchema.data` et `budgetWithDetailsSchema` (donc l'export).
4. `separatedTemplateLinesSchema = z.object({ accountId, accountName, lines: z.array(templateLineSchema) })` ; `templateLinesResponseSchema = templateLineListResponseSchema.extend({ separatedAccounts: z.array(…).default([]) })`.
5. `transactionImportBudgetLineSchema.separatedAccountName: z.string().nullable().default(null)` ; `savingsGoalDeletionBudgetLineSchema.separated: z.boolean().default(false)`.
6. Types inférés exportés ; `pnpm build:shared`.

### `4)` Règles de valeur partagées

> Le serveur et l'effet lisent les mêmes règles de signe, de comptage, de saisie et de dette.

1. `shared/src/calculators/account-value.ts` reçoit, déplacés de `asset.formulas.ts` sans changement de logique : `accountSign`, `linkedAssetSign`, `linkSign`, `countedCents`, `lineEvents`, `retainedMoves`, `toCents`, `toUnits`, avec les types qu'ils lisent (`CheckedReal`, `MovementLine`, `FreeMovement`, et la part de `Asset` qu'ils utilisent, en `Pick` structurel) ; `asset.entity.ts` importe ces types de `pulpe-shared`.
2. `asset.formulas.ts` les importe de `pulpe-shared` et garde le reste (`assetValueCents`, `monthEndValue`, `computeNetWorth`, `movementsSince`, `historyRank`, `assetHistory`).
3. `computeNetWorth` met `rates` dans sa sortie.

### `5)` Côtés et listes de comptes

> Une seule fonction dit de quel côté est un mouvement et ce qu'une liste de comptes propose.

1. `account-sides.ts` : `separatedAccountIds(accounts)`, `movementSide(movement, separatedIds, lineAccountIds)`, `splitBySide(budgetLines, transactions, separatedIds)`, `accountChoices(accounts, request)`, `isAccountOffered(accounts, request, accountId)` ; signatures dans `planner-notes.md` § Contract.
2. `AccountListRequest` est une union discriminée par `list` : `'account'` (avec `selectedId`) et `'defaultAccount'` ; les stories 3 à 5 y ajoutent leurs listes sans changer les autres.
3. « Compte » : own puis owe actifs du budget, puis `separated` actifs, ordre d'entrée gardé ; un `selectedId` archivé reste dans son groupe (CA18). « Compte par défaut » : own et owe actifs du budget seulement (CA5).

### `6)` Effet d'un mouvement

> Un seul calcul donne l'effet sur « Disponible à dépenser » et sur chaque compte.

1. `movement-effect.ts` : `movementEffect(input)` et `templateLineEffect(input)` ; formes dans `planner-notes.md` § Contract.
2. Disponible : `BudgetFormulas.calculateAllMetrics(...).remaining` sur la part budget (`splitBySide` avec le `separatedIds` reçu, union des sections du détail et des comptes séparés connus, pour rester juste flag éteint) du mois avant, puis avec l'élément retiré (`before.id`) et `after` ajouté ; retirer une prévision libère ses réels avec le compte de la prévision, comme le trigger `carry_account_to_freed_transactions`.
3. Comptes : seulement si `before` ou `after` touche un compte séparé ou porte un `assetId` ; contribution = signe × comptage, l'état non pointé de `after` évalué pointé à `now` (`onceChecked`), une contribution pointée avant `latestRecordedAt` ignorée ; écart converti par `Math.round(cents / rate)` ; plancher à 0 sur la valeur finale d'une dette (limite acceptée : retirer un mouvement déjà absorbé par le plancher surestime la valeur annoncée, cas figé par un test) ; compte archivé ou sans taux : pas de ligne ; compte qui ne bouge pas : pas de ligne.
4. `null` si le montant de `after` ≤ 0, ou si rien ne change parmi montant, nature, compte, compte d'en face, pointage.
5. `templateLineEffect` : disponible de départ du modèle (`BudgetFormulas.calculateTemplateTotals`) sur les lignes du budget seulement.
6. Exports dans `shared/src/calculators/index.ts` et `shared/index.ts`.

### `7)` Jumeaux Swift

> iOS calcule la même chose, avec les mêmes cas.

1. `Asset.swift` : `separatedFromBudget` (`decodeIfPresent ?? false`).
2. `AccountSides.swift` (`enum AccountSides`, mêmes fonctions, entrées `[Asset]`, `[BudgetLine]`, `[Transaction]`) et `MovementEffect.swift` (résultat `MovementEffect`, `static func compute`, `static func templateLine`, aides de valeur privées) : Foundation seulement (le widget compile `Domain/Formulas`), aucun type de `Shared/Components` (le `MonthLedger` existant y vit).
3. `AccountSidesTests.swift`, `MovementEffectTests.swift` : exactement les cas de `account-sides.spec.ts` et `movement-effect.spec.ts`, mêmes nombres.
4. Table de `formula-mirrors-ts-swift.md` : deux lignes (`account-sides.ts`, `movement-effect.ts` avec les règles de `account-value.ts` qu'il lit).
5. `xcodegen generate --use-cache`.

### `8)` Preuve

> Chaque assertion nouvelle a été vue rouge une fois.

1. Casser une ligne par règle (signe, plancher, saisie, taux, groupe séparé), voir le test rouge sur les deux côtés, restaurer.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `bun run supabase:reset` applique la migration sans erreur ; `POST /v1/assets` réussit avec l'appel à 6 arguments ; une fois la phase commitée en local, `node .github/scripts/check-migration-contract.cjs origin/main HEAD` imprime `Migration contract valid (1 new file(s))` (le script lit les fichiers commités) ; `database.types.ts` porte `separated_from_budget`. |
| 2 | `psql -v ON_ERROR_STOP=1 -q -f supabase/tests/separated_account.sql` (depuis `backend-nest/`, variables PG du README) imprime `ASSERTIONS PASSED`, dont l'appel à 6 arguments et CA6. |
| 3 | `pnpm build:shared` vert ; un détail sans `separatedAccounts` se lit avec `[]`, un avoir sans `separatedFromBudget` avec `false`. |
| 4 | `cd backend-nest && bun test src/modules/asset` vert sans toucher `asset.formulas.spec.ts`. |
| 5 | `cd shared && pnpm test` : CA5, CA7, CA18 et le cas « aucun compte séparé » prouvés. |
| 6 | `cd shared && pnpm test` : CA12, CA15–CA17, CA24–CA29 (chiffres du ticket), réel libéré par une suppression, flag éteint, saisie plus récente, plancher de dette et sa limite, `null`. |
| 7 | `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -only-testing:PulpeTests/AccountSidesTests -only-testing:PulpeTests/MovementEffectTests -only-testing:PulpeTests/AssetCodableTests CODE_SIGNING_ALLOWED=NO` vert avec un nombre de tests exécutés égal à celui des specs TS (plus Codable). |
| 8 | Chaque règle cassée fait échouer au moins un test TS et un test Swift. |
