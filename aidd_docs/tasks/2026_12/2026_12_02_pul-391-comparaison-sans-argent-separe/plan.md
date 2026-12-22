---
objective: "Pendant une comparaison, l'argent des comptes séparés choisis se retire du solde bancaire tapé (« À la banque », « Dont … », « Pour ton budget »), leurs mouvements du mois sont proposés au pointage, la comparaison n'enregistre plus aucun solde tapé, l'écart noté prend le compte par défaut, et les lignes de modèle et prévisions non pointées sans compte prennent le compte par défaut une fois, sur le serveur, le web, iOS et Android."
status: pending
---

# Plan: PUL-391 : ne pas compter l'argent séparé dans une comparaison

Source: Linear PUL-391 (story 3 de l'epic PUL-388 « Séparer un compte de mon budget »), sur les fondations de PUL-389 et PUL-390 livrées sur la branche ; contrat entre couches, traçabilité CA1 à CA11, apps installées, mises à jour de `docs/BUSINESS_RULES.md` et choix dans [planner-notes.md](./planner-notes.md)

## Phases

| #   | Phase                                                                                 | File                         | Depends on |
| --- | ------------------------------------------------------------------------------------- | ---------------------------- | ---------- |
| 1   | Couche A : calculs partagés et jumeaux Swift, migrations et suites SQL                 | [`phase-1.md`](./phase-1.md) | none       |
| 2   | Couche B : serveur (écart sur le compte par défaut, preuves d'intégration, mesure, docs) | [`phase-2.md`](./phase-2.md) | 1          |
| 3   | Couche C : web                                                                         | [`phase-3.md`](./phase-3.md) | 1, 2       |
| 4   | Couche D : iOS                                                                         | [`phase-4.md`](./phase-4.md) | 1, 2       |
| 5   | Couche E : Android                                                                     | [`phase-5.md`](./phase-5.md) | 1, 2       |
| 6   | Branche : vérifications d'ensemble, ticket rejoué, apps installées                     | [`phase-6.md`](./phase-6.md) | 3, 4, 5    |

## External sources

| URL  | What it settled |
| ---- | --------------- |
| none | none            |

## Impact

| Category      | Verdict and evidence | Handled in |
| ------------- | -------------------- | ---------- |
| runtime       | Deux migrations, aucune dépendance nouvelle, aucun type Supabase à régénérer (ni colonne ni table) : un trigger qui remet `asset.in_pulpe` à `false` sur un compte séparé (contract, `safe-after v0.67.0`, à cause du `REVOKE` sur sa fonction), et une mise à jour unique de `template_line.account_id` / `budget_line.account_id` (expand, `UPDATE … FROM` accepté par `check-migration-contract.cjs`). Le nombre de lignes concernées en production n'est pas lisible par un agent (aucune commande sur un projet lié) : Maxime le compte en lecture seule avant la mise en production (phase 6, tâche 4). | 1, 6 |
| runtime       | Mesure demandée par le challenge de PUL-390 : après CA11, séparer le compte par défaut recalcule chaque mois qui a une prévision non pointée (`computeEndingBalances` lance un `Promise.all` par mois, `recalculate-budget-balances.use-case.ts:44`). Non mesuré à ce jour ; la phase 2 le mesure sur 36 mois et borne à 6 calculs en vol au-delà de 5 s. | 2 |
| regression    | `POST /v1/transactions` sans `accountId` nommé comme l'écart prend désormais le compte par défaut (`isUnmarkedReconciliationGap` retiré, `create-transaction.use-case.ts:84`) ; `null` explicite reste sans compte. Specs CA44 inversées (`create-transaction.use-case.spec.ts:578-614`). `POST`/`PATCH /v1/assets` refusent (400) de suivre un compte séparé : une app v0.67.0 qui a pris un compte séparé comme ligne de solde voit sa fin de comparaison échouer, sans photo (limite acceptée). Apps installées : v0.67.0 flag allumé envoie `null` (inchangé) ; v0.67.0 flag éteint et les apps d'avant PUL-378 n'envoient rien (écart sur le compte par défaut, puis leur photo de fin le recouvre). | 2, 6 |
| regression    | Terminer une comparaison n'écrit plus de photo dans les trois apps neuves : la valeur d'un compte ne bouge plus que par ses mouvements pointés (dont l'écart) et « Modifier ». Specs de fin de comparaison inversées (web `reconcile-account-links.spec.ts`, iOS `ReconcileLinkedAccountsTests`, Android `reconcile-account-links.spec.ts`, `follow-accounts.spec.ts`). Sans compte choisi, l'étape 2 et ses suites restent identiques (cas « sans compte séparé » des deux suites partagées). | 1, 3, 4, 5 |
| regression    | CA11 : une prévision non pointée qui porte déjà des réels pointés après la dernière saisie de son compte fait bouger le compte par défaut dès la migration (ce que la banque montre) ; les objectifs liés voient leur révision avancer une fois (`bump_savings_goal_revision_from_budget_line`). Prouvé et chiffré par `default_account_backfill.sql`. | 1 |
| architecture  | `rankedPointingCandidates` (TS et Swift) reçoit en option les comptes séparés choisis et leurs mouvements du mois ; l'effet d'un pointage sur ces comptes vient de `movementEffect` (`movement-effect.ts`, jumeau `MovementEffect.swift`), le calculateur d'effet unique de l'epic. Une variante `reconcile` de la fonction de listes (`accountChoices`) sert les lignes de solde et « Choisir ». Pas de paire de miroirs nouvelle. | 1 |
| architecture  | Aucune route nouvelle : les mouvements séparés du mois sont déjà dans `separatedAccounts` du détail (story 1), la valeur à jour dans `latestValue` de `GET /v1/assets`. | 2 |
| documentation | `docs/BUSINESS_RULES.md` : comparaison (« et à rien d'autre », « Seuls les éléments non pointés du mois », lignes 22-23), rapprochement et `inPulpe` (ligne 72), compte par défaut et migration (ligne 80), priorité du compte et exception de l'écart (ligne 81), « Une saisie est … un solde tapé dans le rapprochement » (ligne 82). `backend-nest/supabase/tests/README.md`. `docs/VERSIONING.md` inchangé : son entrée PUL-388 nomme déjà les soldes tapés des apps installées. | 1, 2 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/00-architecture/formula-mirrors-ts-swift.md` | `account-sides.ts` et `account-reconciliation.ts` changent : jumeaux Swift et même jeu de cas, même commit. |
| `docs/DEPLOYMENT.md` (en-têtes `pulpe:migration-phase` / `safe-after`), `.claude/rules/03-frameworks-and-libraries/supabase.md` | Deux migrations, jamais modifier une migration publiée, `bun run supabase:reset` seule commande Supabase, pas de `supabase gen types` (aucun type ne change). |
| `.claude/rules/05-workflows-and-processes/api-contract-changes.md` | Comportement nouveau de `POST /v1/transactions` pour une requête sans `accountId`, lue par les apps installées. |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md`, `CLAUDE.md` § Vocabulary (`pnpm test:lexicon`) | Textes nouveaux et retirés en fr/en/de/it (web, Android), `Localizable.xcstrings` (iOS). |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md`, `ios/CLAUDE.md` | `xcodegen generate --use-cache` pour un fichier nouveau ; lire le nombre de tests exécutés (`-only-testing` peut n'en lancer aucun). |
| Epic PUL-388, « Notes techniques communes » | Listes par la fonction partagée, effet par le calculateur partagé : aucun écran ne filtre ni ne calcule de son côté. |

## Decisions

| Decision | Why |
| -------- | --- |
| `bankBreakdown` rend « À la banque », une déduction par compte choisi, « Pour ton budget », l'écart, et `compared` = solde pointé + valeurs choisies : le côté Pulpe que lisent `gapClosedByChecks`, la barre de progression et `comparisonScreen`, inchangés. | Un pointage sur un compte séparé change « Pour ton budget » sans toucher au solde pointé ; mesurer contre la banque fixe garde « X trouvés » juste sans réécrire les règles d'écran des trois apps. |
| L'effet d'un pointage sur un compte choisi vient de `movementEffect`, appelé par `rankedPointingCandidates`. | Une seule source pour l'effet d'un mouvement sur une valeur (signe, réels, saisie plus récente) ; couvre aussi un mouvement du budget « Versé sur » un compte choisi, net 0, jamais proposé. |
| CA1 : l'API refuse (400, erreur de `assertAccountChoice`) une requête qui suit un compte séparé, par la liste partagée `reconcile` ; un trigger de base remet `in_pulpe` à `false` quand un compte devient séparé et pour toute écriture directe. | La note de l'epic : « On refuse à l'écriture ce que les listes ne proposent pas … L'API vérifie avec la fonction partagée » (tranché par le coordinateur). Le trigger garde l'invariant au même endroit que `clear_default_account_on_separation`. Une app installée qui suivrait un compte séparé reçoit le refus en fin de comparaison : limite acceptée jusqu'à la mise à jour forcée. |
| CA11 en une mise à jour unique, rejouable, qui saute la ligne dont `asset_id` est le compte par défaut. | C'est la règle de création (`accountIdForCreate`) appliquée à l'existant ; le CHECK `*_account_not_asset` refuserait sinon toute la migration. |
| Après chaque pointage, les trois apps relisent les comptes séparés dès qu'un compte séparé est proposé, même sans compte choisi ; fermer « Choisir » sans compte choisi ou vider un solde ne relit rien ; seul le web relit quand un solde tapé choisit un nouveau compte. | Pointer une Prévision « Versée sur » un compte séparé change sa valeur, et « Oui, le retirer » compare l'écart à cette valeur. Coût accepté : une lecture des comptes par pointage, que le pointage suivant attend. Remplace la suggestion du challenge de ne relire qu'avec un compte choisi. |
