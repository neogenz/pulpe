---
objective: "Un compte réglé « séparé du budget » ne fait bouger que sa propre valeur : ses mouvements sortent de chaque total du budget, sur le serveur comme dans les apps déjà installées, s'affichent dans une section à eux, et chaque formulaire annonce leur effet avant l'enregistrement, sur le web, iOS et Android."
status: in-progress
---

# Plan: PUL-389 : séparer un nouveau compte de mon budget

Source: Linear PUL-389 (story 1 de l'epic PUL-388 « Séparer un compte de mon budget »), contrat entre couches, traçabilité CA1–CA33, inventaires et choix dans [planner-notes.md](./planner-notes.md)

## Phases

| #   | Phase                                                                   | File                         | Depends on |
| --- | ----------------------------------------------------------------------- | ---------------------------- | ---------- |
| 1   | Données et contrat partagé : drapeau, listes, effet, jumeaux Swift       | [`phase-1.md`](./phase-1.md) | none       |
| 2   | Serveur : lectures par côté, totaux, export, assistant, écritures        | [`phase-2.md`](./phase-2.md) | 1          |
| 3   | Web : réglage, champ « Compte », sections, bloc d'effet, À pointer       | [`phase-3.md`](./phase-3.md) | 1, 2       |
| 4   | iOS : réglage, champ « Compte », sections, bloc d'effet, annonces        | [`phase-4.md`](./phase-4.md) | 1, 2       |
| 5   | Android : réglage, champ « Compte », sections, bloc d'effet, annonces    | [`phase-5.md`](./phase-5.md) | 1, 2       |
| 6   | Branche : vérifications d'ensemble                                       | [`phase-6.md`](./phase-6.md) | 3, 4, 5    |

## External sources

| URL  | What it settled |
| ---- | --------------- |
| none | none            |

## Impact

| Category      | Verdict and evidence | Handled in |
| ------------- | -------------------- | ---------- |
| runtime       | Aucune dépendance nouvelle. Une migration contract (`safe-after v0.67.0`, dernier tag) : colonne à défaut `false`, trigger, `DROP` + recréation de `create_asset_with_first_snapshot` avec un 7e paramètre à défaut. Le backend v0.67.0 appelle la RPC par PostgREST avec 6 arguments nommés : non vérifié à ce jour ; la phase 1 le prouve par `POST /v1/assets` sur l'API locale, repository encore inchangé, avant de toucher l'appel. | 1 |
| runtime       | CA33 : relever `MIN_IOS_VERSION` et `MIN_ANDROID_VERSION` est une étape de release, pas du code ; le plan n'écrit que la consigne (VERSIONING, skill release). Aucune variable Railway touchée. | 2 |
| regression    | Chaque lecture serveur qui additionne des mouvements filtre désormais par côté. Sans compte séparé, `splitBySide` rend les listes à l'identique : cas testé en phase 1, specs existantes du budget, du MCP (`number-concordance.spec.ts`) et des étiquettes inchangées en phase 2. | 1, 2 |
| regression    | Apps installées (CA32) : `budgetLines`, `transactions` et les lignes de modèle perdent les éléments séparés ; le champ `separatedAccounts` est ignoré par iOS (Codable) et Android (`z.object` non strict, observé dans `shared/schemas.ts`). Prouvé en phase 6 avec les apps du tag v0.67.0 construites contre l'API locale. Limite acceptée par le ticket : elles proposent encore les comptes séparés dans « Compte ». | 2, 6 |
| regression    | Les règles de signe de `asset.formulas.ts` passent dans `pulpe-shared` : `asset.formulas.spec.ts` reste vert sans modification. Les calculs d'impact existants (iOS `MovementImpact`, `BudgetLineEditImpact`, `TemplatePresentation.availableImpact` ; Android `month-impact.ts`, `movement-impact.ts`) passent par le calculateur partagé : leurs suites restent vertes pour les mouvements du budget. | 1, 4, 5 |
| architecture  | Deux calculateurs partagés nouveaux (`account-sides.ts`, `movement-effect.ts`) et `account-value.ts` (règles de valeur déplacées), importés par le serveur, le web et Android ; jumeaux Swift ajoutés à la table des miroirs : l'effet se calcule sous le doigt, à chaque frappe, ce que la règle des miroirs exige pour un jumeau. | 1 |
| architecture  | Le côté d'un mouvement n'est jamais stocké : il se lit par `account_id` (ou celui de la prévision pour un réel rattaché) et la liste des comptes séparés, à chaque lecture. | 1, 2 |
| documentation | `docs/BUSINESS_RULES.md` (« Prévisions, Réels et enveloppes », « Continuité mensuelle », « Import d'un export bancaire », « Patrimoine ») ; `docs/VERSIONING.md` et `.claude/skills/release/SKILL.md` (CA33) ; `backend-nest/supabase/tests/README.md` ; `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`. | 1, 2 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/00-architecture/formula-mirrors-ts-swift.md` | Deux calculateurs partagés gagnent un jumeau Swift, même jeu de cas, même commit. |
| `.claude/rules/05-workflows-and-processes/api-contract-changes.md` | Trois lectures changent pour des apps installées (`/budgets/:id/details`, `/budgets/export`, `/budget-templates/:id/lines`) et trois schémas d'écriture gagnent un champ. |
| `.claude/rules/03-frameworks-and-libraries/shared-schemas.md`, `3-zod@4-runtime-imports.md` | Contrat dans `shared/schemas.ts`, `import * as z from 'zod'`. |
| `docs/DEPLOYMENT.md` (en-têtes `pulpe:migration-phase` / `safe-after`) | `DROP FUNCTION` interdit en expand : migration contract. |
| `.claude/rules/05-workflows-and-processes/cache-invalidation-backend.md` | Changer le côté d'un compte change le détail mis en cache 30 s. |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md`, `CLAUDE.md` § Vocabulary (`pnpm test:lexicon`) | Textes nouveaux en fr/en/de/it sur web et Android, `Localizable.xcstrings` sur iOS ; jamais « transaction » à l'écran. |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md`, `ios/CLAUDE.md` | Lire le nombre de tests exécutés : un `-only-testing` peut n'en sélectionner aucun. |

## Decisions

| Decision | Why |
| -------- | --- |
| Colonne `asset.separated_from_budget boolean NOT NULL DEFAULT false` ; le côté d'un mouvement se lit à la volée par son compte, jamais copié sur `budget_line`, `transaction` ou `template_line`. | Un seul fait, posé sur le compte (règle de l'epic) ; story 2 change le côté sans réécrire les mouvements. |
| Le serveur retire les éléments séparés de `budgetLines`, `transactions` et des lignes de modèle, et les rend dans `separatedAccounts` (nom du compte compris), trié par nom. | CA32 sans mise à jour des apps ; la section se titre même flag éteint. |
| `shared/src/calculators/account-sides.ts` (côté, listes de comptes) et `movement-effect.ts` (effet sur le disponible et sur chaque compte) ; les règles de valeur de `asset.formulas.ts` passent dans `account-value.ts`. Jumeaux Swift. | Contraintes 1 à 4 de l'epic : une seule règle, importée par le serveur, le web et Android. |
| `GET /v1/assets` (fortune) rend `rates`, taux du jour par devise étrangère. | L'effet se lit dans la devise du compte (CA26) avec le même taux que sa valeur. |
| Les totaux « Entrées · Sorties » d'une section se calculent chez chaque client avec `BudgetFormulas.calculateTotalIncome` et `calculateTotalExpenses` sur les listes de la section. | Formules déjà jumelles et déjà « prévu compris » ; aucun champ serveur à garder à jour après une écriture. |
