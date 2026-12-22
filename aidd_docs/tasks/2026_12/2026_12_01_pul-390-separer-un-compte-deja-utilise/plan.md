---
objective: "Changer « Compter dans mon budget du mois » sur un compte déjà utilisé, ou supprimer un compte séparé, déplace tous ses mouvements d'un côté à l'autre, mois passés compris, recalcule le résultat de chaque mois touché sur le serveur, et chaque app annonce avant d'enregistrer les chiffres d'un calcul à blanc du serveur, sur le web, iOS et Android."
status: pending
---

# Plan: PUL-390 : séparer un compte déjà utilisé dans le budget

Source: Linear PUL-390 (story 2 de l'epic PUL-388 « Séparer un compte de mon budget »), sur les fondations de PUL-389 livrées sur la branche ; contrat entre couches, traçabilité CA1 à CA10, jeu de cas de l'annonce et choix dans [planner-notes.md](./planner-notes.md)

## Phases

| #   | Phase                                                                  | File                         | Depends on |
| --- | ---------------------------------------------------------------------- | ---------------------------- | ---------- |
| 1   | Contrat partagé : calcul à blanc d'un changement de côté                | [`phase-1.md`](./phase-1.md) | none       |
| 2   | Serveur : calcul à blanc, changement de côté, suppression, recalcul     | [`phase-2.md`](./phase-2.md) | 1          |
| 3   | Web : annonce avant d'enregistrer, suppression avec « Archiver plutôt » | [`phase-3.md`](./phase-3.md) | 1, 2       |
| 4   | iOS : annonce avant d'enregistrer, suppression avec « Archiver plutôt » | [`phase-4.md`](./phase-4.md) | 1, 2       |
| 5   | Android : annonce avant d'enregistrer, suppression avec « Archiver plutôt » | [`phase-5.md`](./phase-5.md) | 1, 2       |
| 6   | Branche : vérifications d'ensemble et apps déjà installées (CA7)        | [`phase-6.md`](./phase-6.md) | 3, 4, 5    |

## External sources

| URL  | What it settled |
| ---- | --------------- |
| none | none            |

## Impact

| Category      | Verdict and evidence | Handled in |
| ------------- | -------------------- | ---------- |
| runtime       | Aucune dépendance ni migration nouvelle : le côté se relit à chaque lecture (`account-sides.ts`), `account_id` est déjà `ON DELETE SET NULL` (`20261125120000_link_movement_to_account.sql`), le compte par défaut est déjà vidé par `clear_default_account_on_separation` (`20261201120000_separate_account_from_budget.sql`). Une route nouvelle, `GET /v1/assets/:id/budget-impact`. | 1, 2 |
| regression    | `PATCH` et `DELETE /v1/assets/:id` recalculent désormais des mois, mais seulement quand le réglage change vraiment ou quand le compte supprimé est séparé : renommer, archiver, supprimer un compte du budget restent identiques (specs `update-asset`, `remove-asset` existantes vertes, cas « sans recalcul » ajoutés). Risque moyen : un échec de recalcul après l'écriture répond 500 critique, comme les deux recalculs multi-mois existants. | 2 |
| regression    | Apps déjà installées (CA7) : elles ne connaissent ni la route ni le champ, mais lisent `rollover` et les listes du détail ; le recalcul met le résultat d'octobre à 0. Prouvé par la spec d'intégration (phase 2) puis par les apps du tag `v0.67.0` (phase 6). | 2, 6 |
| regression    | Formulaires de compte et suppression sur les trois apps : un pas de confirmation s'ajoute avant l'écriture ; sans mouvement qui change de côté, l'enregistrement et la suppression restent ceux d'aujourd'hui (specs existantes `asset-form-dialog`, `net-worth-page`, `AssetFormDraftTests`, `asset-form-sheet`, `asset-detail-screen` vertes). | 3, 4, 5 |
| architecture  | `AssetModule` importe `BudgetModule` pour deux ports : `BUDGET_RECALCULATION_PORT` (existant) et `BUDGET_AVAILABLE_PREVIEW_PORT` (nouveau, fourni par `RecalculateBudgetBalancesUseCase`). Même schéma que `SavingsGoalModule` ; `BudgetModule` n'importe que `EncryptionModule`, donc pas de cycle. | 2 |
| documentation | `docs/BUSINESS_RULES.md` : « Continuité mensuelle » et « Patrimoine » (réglage, suppression d'un compte, lien `account_id`). Aucun autre doc : la règle des miroirs ne change pas, aucun calculateur ne change. | 2 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/00-architecture/formula-mirrors-ts-swift.md` | Ne pas étendre la doctrine : les chiffres de l'annonce sont calculés par le serveur, aucun jumeau Swift ni formateur partagé de texte. |
| `.claude/rules/05-workflows-and-processes/api-contract-changes.md` | Route nouvelle et comportement nouveau de `PATCH` et `DELETE /v1/assets/:id`, lus par les apps installées. |
| `.claude/rules/03-frameworks-and-libraries/shared-schemas.md`, `3-zod@4-runtime-imports.md` | Contrat dans `shared/schemas.ts`, `import * as z from 'zod'`, un schéma nommé par endpoint. |
| `.claude/rules/05-workflows-and-processes/cache-invalidation-backend.md` | Le détail du mois est en cache 30 s : invalider avant de recalculer, comme les précédents. |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md`, `CLAUDE.md` § Vocabulary (`pnpm test:lexicon`) | Textes nouveaux en fr/en/de/it sur web et Android, `Localizable.xcstrings` sur iOS ; « mouvements », jamais « transactions ». |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md`, `ios/CLAUDE.md` | Lire le nombre de tests exécutés : un `-only-testing` peut n'en sélectionner aucun ; `xcodegen generate --use-cache` pour les fichiers nouveaux. |

## Decisions

| Decision | Why |
| -------- | --- |
| Un seul calcul à blanc, `GET /v1/assets/:id/budget-impact?separatedFromBudget=`, sert le réglage et la suppression (`false`). | Supprimer un compte séparé met ses mouvements du côté budget exactement comme le remettre sur oui ; le ticket reprend la phrase de CA4 pour CA10. |
| Le serveur rend des chiffres structurés (nombre, premier et dernier mois, mois en cours, disponible avant et après) ; chaque app compose la phrase depuis son catalogue, avec le même jeu de cas. Aucun formateur partagé. | Trois comparaisons sur des données serveur, trois catalogues avec leurs pluriels, noms de mois et élisions ; la règle des miroirs refuse un jumeau Swift d'un texte. |
| Recalculer `ending_balance` des seuls mois qui ont un mouvement du compte, relevés avant l'écriture (et avant la suppression). | Le résultat d'un mois ne dépend que de ses mouvements et le report additionne les résultats stockés : aucun autre mois ne bouge. |
