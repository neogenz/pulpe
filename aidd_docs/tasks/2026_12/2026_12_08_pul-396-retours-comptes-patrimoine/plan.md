---
objective: "Les écrans Mon patrimoine (liste et détail) affichent un skeleton au chargement initial sur iOS et Android ; « Noter un virement » permet à la création un virement Budget ↔ Séparé en créant une Transaction libre pointée dans le budget du mois correspondant (avec nature Épargne par défaut ou Dépense, description modifiable, aperçu du mois et conversion FX) ; les mouvements libres (+) portent un compte d'en face (assetId) aligné sur les prévisions (Versée sur / Dette remboursée en création/édition, Tiré de en édition seulement s'il existe déjà) ; et tous les formulaires de mouvements utilisent les libellés directionnels (Payé depuis / Pris sur / Reçu sur) avec une note explicite « hors budget » dès qu'un compte séparé est choisi comme compte principal."
status: pending
---

# Plan: PUL-396 — Retours Mon patrimoine : virements budget ↔ séparé, « Versée sur » dans le +, libellés directionnels et skeletons

Source: PUL-396 (https://linear.app/pulpe/issue/PUL-396/retours-mon-patrimoine-virements-budget-separe-versee-sur-dans-le), suite de PUL-388 « Séparer un compte de mon budget », cadrée par 3 rounds de décisions validées le 8 décembre 2026 sur la branche `fix/pul-388-retours` (`c1ebd8f2a`).

## Phases

| # | Phase | File | Depends on |
| - | ----- | ---- | ---------- |
| 1 | Shared & miroirs Swift : `assetId` sur `Transaction`, virements inter-côtés à la création (`transferTo`), effets et schémas | [`phase-1.md`](./phase-1.md) | none |
| 2 | Backend & Supabase : colonne `transaction.asset_id`, triggers et RPCs, cas d'usage `transaction`/`asset`/`budget`, tests SQL et documentation | [`phase-2.md`](./phase-2.md) | 1 |
| 3 | Web (Angular) : virements `Budget ↔ Séparé`, `assetId` dans `+` / édition, libellés directionnels, note « hors budget » et i18n | [`phase-3.md`](./phase-3.md) | 1, 2 |
| 4 | iOS (SwiftUI) : skeletons `Mon patrimoine` (liste et détail), virements `Budget ↔ Séparé`, `assetId` dans `MovementSheet`, libellés directionnels, note « hors budget » et i18n | [`phase-4.md`](./phase-4.md) | 1, 2 |
| 5 | Android (Expo) : skeletons `Mon patrimoine` (liste et détail), virements `Budget ↔ Séparé`, `assetId` dans `TransactionSheet`, libellés directionnels, note « hors budget » et i18n | [`phase-5.md`](./phase-5.md) | 1, 2 |
| 6 | Vérifications d'ensemble, parité multiplateforme et contrôles pré-PR | [`phase-6.md`](./phase-6.md) | 3, 4, 5 |

## External sources

| URL | What it settled |
| --- | --------------- |
| none | none |

## Impact

| Category | Verdict and evidence | Handled in |
| -------- | -------------------- | ---------- |
| runtime | Une migration `contract` (`safe-after v0.67.0`) ajoutant `asset_id` sur `public.transaction` (FK `ON DELETE SET NULL`, index partiel, trois `CHECK` : `account_id <> asset_id`, `budget_line_id IS NULL OR asset_id IS NULL` et `source_savings_goal_id IS NULL OR asset_id IS NULL`), étendant `enforce_asset_line_link()`, `carry_account_to_freed_transactions()` (avec recréation du trigger pour élargir `WHEN`), `update_transaction_with_tags()` et `list_asset_movements_for()` (même signature et même type de retour, aucun `DROP FUNCTION`). `backend-nest/src/types/database.types.ts` régénéré localement par `bun run supabase:reset` puis `bun run generate-types:local` dans `backend-nest/` (jamais sur base liée). Champ `assetId` facultatif et nullable sur `transactionSchema`, `transactionCreateSchema` et `transactionUpdateSchema` : non cassant pour les clients déployés (`v0.67.0` ignore le champ en lecture et ne l'envoie pas en écriture). Aucune nouvelle dépendance npm/Swift ; aucune nouvelle route API (les virements `Budget ↔ Séparé` passent par `POST /v1/transactions`). | 1, 2 |
| regression | Risque moyen sur les mouvements libres sans compte principal (`accountId: null`, `assetId != null`) : `list_asset_movements_for`, `SupabaseAssetRepository.findMovementsSince`, `findMonthMovements`, `FreeMovement` (`account-value.ts`) et `MovementEffect.swift:279` supposent aujourd'hui `account_id IS NOT NULL` ou `assetId: nil` sur les mouvements libres ; tous sont mis à jour ensemble avec tests unitaires et SQL dédiés. | 1, 2 |
| regression | Risque moyen sur les transactions rattachées à une prévision (`budgetLineId != null`) : le `CHECK (budget_line_id IS NULL OR asset_id IS NULL)` en base et le forçage `assetId: null` dans `CreateTransactionUseCase`/`UpdateTransactionUseCase` empêchent tout double effet sur un compte. À la suppression d'une prévision, `carry_account_to_freed_transactions()` et `applied()` (TS + Swift) transfèrent `account_id` et `asset_id` ensemble. | 1, 2 |
| regression | Risque faible à moyen sur le compte par défaut (`defaultAccountId`) et l'édition avec tags : `CreateTransactionUseCase` passe `withRate.assetId` à `accountIdForCreate(...)` pour éviter une collision `account_id = asset_id`, et `update_transaction_with_tags` écrit `asset_id` pour ne pas le perdre lors d'une mise à jour de tags. | 2 |
| regression | Risque moyen sur les tests existants de libellés et d'accessibilité (`account-picker-field.spec.ts`, `transaction-sheet.spec.tsx`, `budget-line-sheet.spec.tsx`, `SeparatedAccountCopyTests.swift`, `EffectAnnouncementTests.swift`, `TransferFormDraftTests.swift`, `transfer-form-dialog.spec.ts`, `transfer-sheet.spec.tsx`, `catalog-parity.spec.ts`) qui épinglent « Compte », les anciens hints de virement et les résumés d'impact : mis à jour dans chaque phase cliente. | 3, 4, 5 |
| architecture | Un virement `Budget ↔ Séparé` créé depuis « Noter un virement » crée directement une `Transaction` libre pointée (`accountId` = compte budget, `assetId` = compte séparé) au lieu d'introduire `asset_transfer` dans les formules de budget, de report ou de rapprochement : source de vérité unique entre les 3 points d'entrée (`Mon patrimoine`, `+` rapide, `Nouvelle prévision`). Les virements même côté restent dans `asset_transfer` (et l'édition d'un `asset_transfer` existant reste même côté). | 1, 2, 3, 4, 5 |
| architecture | Les écrans de virement (Web `TransferFormDialog`, iOS `TransferFormSheet`, Android `TransferSheet`) résolvent la période budgétaire cible via `getBudgetPeriodForDate`/`BudgetPeriodCalculator` + `payDayOfMonth` en réutilisant les stores/requêtes de budgets et de conversion FX déjà présents sur chaque plateforme, et invalident à la fois les caches `assets` et `budget` après création inter-côtés. | 3, 4, 5 |
| documentation | Mettre à jour `docs/BUSINESS_RULES.md` (section `## Patrimoine`, lignes 72–73, 82–83, 85–86, 88, 92, 97, 100 : virements `Budget ↔ Séparé`, `asset_id` sur les mouvements libres, héritage à la suppression d'une prévision, projection de fin de mois), `backend-nest/supabase/tests/README.md` (nouvelle suite `transaction_asset_link.sql`), et les en-têtes des calculateurs partagés et de leurs miroirs Swift. | 1, 2 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/00-architecture/formula-mirrors-ts-swift.md` | `account-sides.ts`, `account-value.ts` et `movement-effect.ts` changent : leurs jumeaux `AccountSides.swift`, `AccountSides+Transfer.swift` et `MovementEffect.swift` changent dans la même phase et le même commit, avec le même jeu de cas chiffrés. |
| `.claude/rules/03-frameworks-and-libraries/supabase.md`, `.github/scripts/migration-contract.test.cjs` | Migration `contract` avec `-- pulpe:safe-after v0.67.0` ; ne jamais éditer une migration publiée ; régénérer `database.types.ts` via `bun run supabase:reset && bun run generate-types:local` dans `backend-nest/` (local uniquement, jamais sur base liée). |
| `.claude/rules/05-workflows-and-processes/api-contract-changes.md` | Champs `assetId` ajoutés optionnels/nullables sur `Transaction`, `TransactionCreate` (`z.strictObject`), `TransactionUpdate` (`z.strictObject`) : contrat non cassant pour `v0.67.0` ; déploiement backend avant les clients envoyant `assetId`. |
| `.claude/rules/05-workflows-and-processes/encryption-backend.md`, `docs/ENCRYPTION.md` | `asset_id` est un UUID en clair (aucun impact sur le chiffrement ni le rekey v5) ; le montant converti d'un virement inter-côtés passe par `CreateTransactionUseCase`, qui chiffre déjà `amount` et `original_amount` via `ENCRYPTION_PORT`. |
| `.claude/rules/05-workflows-and-processes/cache-invalidation-backend.md` | Un virement inter-côtés passe par `CreateTransactionUseCase` qui invalide le cache budget et recalcule `ending_balance` ; côté clients (Web, iOS, Android), la création inter-côtés invalide à la fois les caches `assets` (avec refetch actif sur l'écran visible) et `budget`. |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md`, `CLAUDE.md` § Vocabulary (`pnpm test:lexicon`) | Toutes les nouvelles clés traduites en `fr`/`en`/`de`/`it` sur Web et Android (`catalog-parity.spec.ts`, zéro clé orpheline sur Web) et dans `ios/Pulpe/Resources/Localizable.xcstrings` ; le mot « transaction » n'apparaît jamais à l'écran. |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md`, `ios/CLAUDE.md` | Exécuter `xcodegen generate --use-cache` après création des deux fichiers `*+Skeleton.swift` ; vérifier `** TEST SUCCEEDED **` et un nombre de tests exécutés > 0 ; respecter `SWIFT_STRICT_CONCURRENCY: complete` et les limites SwiftLint. |
| `PRODUCT.md` § 5 | Une vérité produit, des expériences natives : parité fonctionnelle Web + iOS + Android sur virements, `assetId`, libellés et garde-fou « hors budget » ; skeletons fidèles aux conventions natives iOS (shimmer) et Android (bones statiques `hero.tile`), Web laissé sur `<pulpe-base-loading>`. |

## Decisions

| Decision | Why |
| -------- | --- |
| Stocker un virement `Budget ↔ Séparé` comme une `Transaction` libre pointée (`accountId` = compte budget, `assetId` = compte séparé) via `POST /v1/transactions` plutôt que dans `asset_transfer` | Source de vérité unique pour le disponible du mois, le solde pointé, le report, le rapprochement et l'historique des deux comptes ; évite de dupliquer la logique budgétaire sur `asset_transfer` et unifie les 3 points d'entrée (`Mon patrimoine`, `+` rapide, `Nouvelle prévision`). |
| À la création dans « Noter un virement », `transferTo` accepte `allowCrossSide: true` (même devise, comptes actifs `own` des deux côtés) ; à l'édition d'un `asset_transfer` existant, `allowCrossSide` reste `false` (même côté uniquement) | Permet naturellement `Compte courant ↔ 3ème pilier` et `Chantier ↔ Compte courant` à la création sans jamais muter un `asset_transfer` existant en `Transaction` inter-tables à l'édition. |
| Pour `Budget → Séparé`, nature par défaut `Épargne` avec sélecteur rapide `Épargne / Dépense` + description préremplie modifiable ; pour `Séparé → Budget`, nature `Revenu` + description préremplie modifiable | Répond sans friction à l'épargne long terme sans objectif (3e pilier, placements) tout en couvrant les versements vers compte joint ou chantier (Maya) sans fausser les statistiques d'épargne. |
| Bloquer la validation d'un virement `Budget ↔ Séparé` si aucun budget n'existe pour la période (`getBudgetPeriodForDate(day, payDayOfMonth)`) | Garantit qu'un virement inter-côtés ne sort jamais de l'argent du budget sans mettre à jour le disponible du mois correspondant. |
| Ne pas proposer « Tiré d'un compte » à la création d'un Revenu dans le `+` rapide, mais l'afficher et le permettre en édition si `tx.assetId != null` | Un transfert depuis un compte séparé vers le budget se saisit plus naturellement comme un virement (`Séparé → Budget`) que comme un « Revenu », tout en restant lisible et corrigeable quand on ouvre le mouvement dans le budget. |
| Libellés directionnels (`Payé depuis` / `Pris sur` / `Reçu sur`) sur tous les formulaires de mouvements (Budget `+`, Prévisions, Modèles) + note explicite « hors budget » dans le bloc d'impact dès que le compte principal est séparé | Élimine la confusion entre le compte principal (`accountId`) et le compte d'en face (`assetId`) tout en gardant les comptes séparés accessibles pour les mouvements internes hors budget (chantiers). |
| Skeletons de chargement initial sur iOS et Android pour `Détail d'un compte` et la liste `Mon patrimoine`, pagination inchangée, Web inchangé | Aligne `Mon patrimoine` sur le standard visuel de chaque app mobile sans introduire une incohérence isolée sur le Web où toutes les pages utilisent `<pulpe-base-loading>`. |
