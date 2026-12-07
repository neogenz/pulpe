---
objective: "Depuis « Mon patrimoine », je note, modifie et supprime un virement entre deux comptes « ce que j'ai » actifs du même côté et de la même devise, et je crée un compte séparé avec l'argent d'un compte du budget ; leurs valeurs et leurs historiques suivent sans toucher au disponible ni à la fortune nette, avec une table chiffrée, une création atomique et un rekey v5 en base, des refus à l'écriture dans l'API, et les mêmes listes et le même bloc d'effet partagés sur le web, iOS et Android."
status: implemented
---

# Plan: PUL-393 : noter un virement entre mes comptes, ou créer un compte séparé avec l'argent d'un compte du budget

Source: Linear PUL-393 (story 5 de l'epic PUL-388 « Séparer un compte de mon budget »), sur PUL-389 à PUL-392 livrées sur `feat/pul-388-comptes-separes` (`7c4c6763a`) ; contrat entre couches, jeu de cas partagé, textes, traçabilité CA1 à CA15, apps installées, risques et choix dans [planner-notes.md](./planner-notes.md)

## Phases

| #   | Phase                                                                                              | File                         | Depends on |
| --- | -------------------------------------------------------------------------------------------------- | ---------------------------- | ---------- |
| 1   | Couche A : calculs partagés et jumeaux Swift (listes du virement, valeur, effet « déjà compris »)   | [`phase-1.md`](./phase-1.md) | none       |
| 2   | Couche B : base (table chiffrée, création financée, rekey v5, suites SQL), modèle par défaut       | [`phase-2.md`](./phase-2.md) | none       |
| 3   | Couche C : serveur (routes, refus, valeur et historique, rekey, docs), modèle par défaut           | [`phase-3.md`](./phase-3.md) | 1, 2       |
| 4   | Couche D : web                                                                                     | [`phase-4.md`](./phase-4.md) | 1, 3       |
| 5   | Couche E : iOS                                                                                     | [`phase-5.md`](./phase-5.md) | 1, 3       |
| 6   | Couche F : Android                                                                                 | [`phase-6.md`](./phase-6.md) | 1, 3       |
| 7   | Branche : vérifications d'ensemble, ticket rejoué sur les trois apps, apps `v0.67.0`               | [`phase-7.md`](./phase-7.md) | 4, 5, 6    |

## External sources

| URL  | What it settled |
| ---- | --------------- |
| none | none            |

## Impact

| Category      | Verdict and evidence | Handled in |
| ------------- | -------------------- | ---------- |
| runtime       | Une migration contract `20261202140000_asset_transfers.sql` (`safe-after v0.67.0`, comme `20261201120000_separate_account_from_budget.sql:1-2`) : table `asset_transfer` vide, `DROP` + `CREATE` de `create_asset_with_first_snapshot` (`:28-67`) avec deux paramètres facultatifs, rekey v5 et v4 réécrite en relais. Aucune donnée réécrite, aucun backfill : durée négligeable. `database.types.ts` écrit à la main, comme pour PUL-389 à PUL-392. La migration atteint la base locale partagée par `psql -f`, comme PUL-392 ; un `bun run supabase:reset` seulement si `psql` ne peut pas l'appliquer, après accord du conducteur. Trois routes nouvelles, un champ facultatif sur `POST /v1/assets` et sur les entrées d'historique ; aucune dépendance. | 2, 3 |
| regression    | La valeur d'un compte (`computeNetWorth`, `asset.formulas.ts:53-98`) et son historique (`assetHistory`, `:217-266`) comptent les virements : `latestValue` change pour les deux comptes, donc la fortune nette (inchangée en somme), la comparaison qui déduit `latestValue` (`account-reconciliation.ts:148-161`, `AccountReconciliation.swift:381-385`) et la projection de fin de mois (`monthEndValue`, `:153-188`, qui part de `asset.value`). Deux appelants de `computeNetWorth` : `get-net-worth.use-case.ts:74` et `get-asset-history.use-case.ts:93` (valeur et projection du détail), qui reçoivent tous deux les virements. Aucun total du budget ne lit ces valeurs : pas d'invalidation du cache serveur. | 3 |
| regression    | Le changement de PIN et la récupération passent par v5 (`supabase-encryption-key.repository.ts:281-293`, `aes-gcm.crypto-service.ts:1008`) : un payload incomplet bloque le changement de PIN de qui a un virement. Un pod `v0.67.0` encore en service appelle v4, qui refuse sans rien écrire pour ce seul cas. | 2, 3 |
| regression    | `SideAccount` gagne `currency` (`account-sides.ts:22`) : `fetchSideAccounts` (`side-accounts.ts`) et `supabase-user.repository.ts:203-231` (code de production qui construit un `SideAccount`) la lisent, et chaque fixture serveur sans devise casse à la compilation ; le web n'a aucun littéral `SideAccount`. La surcharge `reconcile` (`account-sides.ts:157-160`) fusionne avec la générale. | 1, 3 |
| regression    | Apps `v0.67.0` : un virement arrive comme une entrée `movement` (iOS lève sur un type inconnu, `AssetHistory.swift:70-73` ; web et Android lisent une union fermée mais un `z.object` non strict, `shared/schemas.ts:3276-3283` au tag), donc une ligne simple, non touchable, nommée en français. Les valeurs restent justes (`latestValue`). | 3, 7 |
| architecture  | Les listes « De », « Vers », la question de création et la présence de « Noter un virement » deviennent des variantes d'`accountChoices` et trois fonctions sœurs dans `account-sides.ts` ; l'effet devient une troisième entrée `transferEffect` de `movement-effect.ts` (après `movementEffect:133` et `templateLineEffect:174`) avec la variante `includedIn` d'`AccountEffect` (`:64-71`) ; les règles de compte d'un virement vivent dans `account-value.ts`, que le serveur importe. Jumeaux Swift dans `AccountSides+Transfer.swift` et `MovementEffect+Transfer.swift`, couverts par `formula-mirrors-ts-swift.md` (paths `ios/Pulpe/Domain/Formulas/**`). | 1 |
| documentation | `docs/BUSINESS_RULES.md` « Patrimoine » (deux puces nouvelles après `:70`, lignes 83, 85 et 91), `docs/ENCRYPTION.md` (`:53-54`, `:109`, `:128`, `:130`), `.claude/rules/05-workflows-and-processes/encryption-backend.md:43-44`, `backend-nest/supabase/tests/README.md` (deux suites, ligne `separated_account.sql`), commentaire de `cleanup-expired-deletions.use-case.ts:33`. Textes exacts dans [planner-notes.md](./planner-notes.md) « Docs updates ». | 2, 3 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/00-architecture/formula-mirrors-ts-swift.md` | `account-sides.ts`, `account-value.ts` et `movement-effect.ts` changent : jumeaux Swift, même jeu de cas, chaque assertion vue rouge une fois, même commit. |
| `docs/DEPLOYMENT.md:77-93`, `.github/scripts/check-migration-contract.cjs`, `.claude/rules/03-frameworks-and-libraries/supabase.md` | Migration contract avec `safe-after`, jamais modifier une migration publiée, migration appliquée en local par `psql -f`, `bun run supabase:reset` seule commande Supabase permise et seulement après accord du conducteur, `database.types.ts` écrit à la main, aucune commande sur un projet lié. |
| `.claude/rules/05-workflows-and-processes/encryption-backend.md`, `docs/ENCRYPTION.md` | Montant chiffré par `ENCRYPTION_PORT` dans le repository, rekey atomique avec `key_check` écrit en dernier, table ajoutée à la liste des colonnes chiffrées. |
| `.claude/rules/05-workflows-and-processes/api-contract-changes.md` | Champs ajoutés facultatifs (entrée d'historique, création), validateurs nouveaux seulement sur des routes nouvelles ou un champ nouveau : inventaire des apps installées en phase 7. |
| `.claude/rules/05-workflows-and-processes/cache-invalidation-backend.md` | Un virement ne change aucun chiffre du budget : aucune invalidation, à écrire comme décision dans la phase 3. |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md`, `CLAUDE.md` § Vocabulary (`pnpm test:lexicon`) | Textes ajoutés en fr/en/de/it (web, Android) et dans `Localizable.xcstrings` (iOS). |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md`, `ios/CLAUDE.md` | Lire le nombre de tests exécutés, `-derivedDataPath` explicite, jamais le simulateur interactif pour les tests. |
| Epic PUL-388, « Notes techniques communes » | Une seule fonction de listes et un seul calculateur d'effet dans `shared/src/calculators/`, étendus par ajout ; aucun formulaire ne filtre ni ne calcule ; l'API refuse ce que les listes ne proposent pas, seulement pour un choix posé ou changé. |

## Decisions

| Decision | Why |
| -------- | --- |
| Une table `asset_transfer` à part, deux clés étrangères composites `ON DELETE SET NULL (colonne)`, ligne de création marquée par `is_creation`. | Le virement n'est ni une Prévision ni une photo : un quatrième type dans le budget est écarté par l'epic (« Les virements »), et une photo du compte d'origine ne se corrige pas (« Un compte séparé dont l'argent est sur un compte du budget »). |
| L'API envoie un virement comme une entrée `movement` avec un `name` en français pour les apps installées, et un champ facultatif `transfer` dont `label` (sens `to` / `from` / `creation`, nom du compte nommé ou `null`) donne aux nouvelles apps un libellé traduit. | iOS `v0.67.0` lève sur un type inconnu (`AssetHistory.swift:70-73`) ; web et Android lisent une union fermée. Qui est nommé reste une règle du serveur ; chaque app ne fait que choisir sa clé de traduction. |
| CA11 passe par `create_asset_with_first_snapshot` étendue (saisie de départ à 0 et ligne de création au même `now()`), et la valeur compte une ligne de création à l'instant de cette saisie pour son nouveau compte. | Une seule transaction (ticket), un compte a toujours une saisie (`latestRecordedAt`), et le moteur ne compte que ce qui suit strictement une saisie. |
| Rekey v5 nouvelle signature, v4 relais qui refuse pour qui a un virement. | Seul chemin qui garde un pod `v0.67.0` correct pendant le rolling deploy, comme v4 l'a fait pour v1 à v3. |
| L'app n'envoie aucun instant pour aujourd'hui et le début du jour local sinon ; le serveur écrit `now()` et refuse le futur. | « Le début d'une journée se compte dans le fuseau où l'app date déjà les mouvements » ; exact les jours de changement d'heure, sans dépendre de l'horloge du téléphone pour aujourd'hui. |
