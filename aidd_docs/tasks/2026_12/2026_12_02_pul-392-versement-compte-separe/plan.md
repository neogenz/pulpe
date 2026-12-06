---
objective: "Une prévision ou une ligne de modèle note son compte d'en face (« Versée sur » pour une Épargne ou une Dépense, « Tiré de » pour un Revenu, « Dette remboursée » quand la liste n'a que des dettes) depuis une seule liste partagée qui dépend de la nature, du côté du « Compte » et du côté de chaque compte ; une Dépense versée sur un compte « ce que j'ai » le fait monter ; la base, l'API, le web, iOS et Android l'appliquent, et le bloc d'effet montre les deux comptes dans le sens de l'argent."
status: implemented
---

# Plan: PUL-392 : noter un versement sur un compte séparé ou un revenu tiré de ce compte

Source: Linear PUL-392 (story 4 de l'epic PUL-388 « Séparer un compte de mon budget »), sur les fondations de PUL-389, PUL-390 et PUL-391 livrées sur la branche `feat/pul-388-comptes-separes` ; contrat entre couches, jeu de cas partagé, traçabilité CA1 à CA14, apps installées, mises à jour de `docs/BUSINESS_RULES.md` et choix dans [planner-notes.md](./planner-notes.md)

## Phases

| #   | Phase                                                                                   | File                         | Depends on |
| --- | --------------------------------------------------------------------------------------- | ---------------------------- | ---------- |
| 1   | Couche A : calculs partagés et jumeaux Swift (listes d'en face, signe, ordre de l'effet) | [`phase-1.md`](./phase-1.md) | none       |
| 2   | Couche B : base (trigger `enforce_asset_line_link`, suite SQL)                          | [`phase-2.md`](./phase-2.md) | none       |
| 3   | Couche C : serveur (refus à l'écriture, preuves d'intégration, docs)                     | [`phase-3.md`](./phase-3.md) | 1, 2       |
| 4   | Couche D : web                                                                          | [`phase-4.md`](./phase-4.md) | 1, 2, 3    |
| 5   | Couche E : iOS                                                                          | [`phase-5.md`](./phase-5.md) | 1, 2, 3    |
| 6   | Couche F : Android                                                                      | [`phase-6.md`](./phase-6.md) | 1, 2, 3    |
| 7   | Branche : vérifications d'ensemble, ticket rejoué, apps installées                      | [`phase-7.md`](./phase-7.md) | 4, 5, 6    |

## External sources

| URL  | What it settled |
| ---- | --------------- |
| none | none            |

## Impact

| Category      | Verdict and evidence | Handled in |
| ------------- | -------------------- | ---------- |
| runtime       | Une migration expand (`CREATE OR REPLACE FUNCTION public.enforce_asset_line_link()`, corps sans `EXECUTE`, accepté par `validateExpand` de `.github/scripts/check-migration-contract.cjs:85-119`) : propriétaire et droits gardés, triggers inchangés. Aucune colonne, aucun type Supabase à régénérer, aucune route nouvelle, aucune dépendance. Aucune ligne existante ne change de valeur : la base refusait jusqu'ici une Dépense en face d'un `own` (`20261103130000_link_prevision_to_asset.sql:83-89`). | 2 |
| regression    | Le serveur refuse désormais (400 `ERR_BUSINESS_RULE_VIOLATION`) un compte d'en face que la liste partagée ne propose pas, à la pose ou au changement de la nature, du « Compte » ou du compte d'en face, dans sept cas d'usage (création, modification et lissage d'une prévision ; création et modification d'une ligne de modèle ; création d'un modèle ; opérations groupées). C'est un validateur plus strict (`.claude/rules/05-workflows-and-processes/api-contract-changes.md`) : une app v0.67.0 qui pose une Épargne ou un Revenu avec un compte d'en face sur un « Compte » devenu séparé reçoit ce refus. Les copies (`create_budget_from_template`, lissage depuis une ligne, remise au modèle, duplication) ne passent pas par lui (CA14). | 3, 7 |
| regression    | `linkedAssetSign('own', 'expense')` passe de 0 à +1 (`shared/src/calculators/account-value.ts:82-90`, jumeau privé `MovementEffect.swift:309-314`) : la valeur serveur (`asset.formulas.ts:170-175`), l'historique, la projection de fin de mois et le bloc d'effet suivent. Le test serveur « moves nothing for a pairing the database refuses to link » (`asset.formulas.spec.ts:418-427`) s'inverse. Dans la comparaison (PUL-391), une Dépense « Versée sur » un compte choisi s'annule (−X au budget, +X au compte), comme une Épargne : jamais proposée. | 1 |
| regression    | Les apps ne vident plus le compte d'en face à chaque changement de nature : web `create/dialog.ts:842-849`, `edit/dialog.ts:381-387`, `edit-template-line-dialog.ts:344-346` ; iOS `AddBudgetLineSheet.swift:182-189`, `EditBudgetLineSheet.swift:174-178`, `EditTemplateLineSheet.swift:179-183`. iOS `lineAssetChange` (`Asset.swift:190-195`) envoyait « rien » pour un lien gardé à travers un changement de nature, que `assetIdPatchForKind` (`asset-link.ts:12-19`) lit comme un effacement : il l'envoie désormais. Les aides « Une fois pointé… » et « Une fois pointée… » disparaissent (web `fr.json:1621` et `:1623` et trois langues, iOS `AssetPickerField.swift:42-56`). | 4, 5 |
| regression    | Android reçoit le champ en entier : la prévision et la ligne de modèle portaient un lien sans pouvoir le poser (`budget-line-sheet.tsx:113`, `template-line-sheet.tsx:119`), et un changement de nature l'effaçait côté serveur. Le formulaire d'un imprévu (`transaction-sheet.tsx`) ne change pas. | 6 |
| architecture  | La liste d'en face devient une variante `counterpart` d'`accountChoices` (`account-sides.ts:29-35`, `:141-184`), avec `counterpartLabel` et `keptCounterpart` ; la variante `account` reçoit `counterpartId` pour l'origine figée d'un Revenu (CA3). `accountEffects` (`movement-effect.ts:310-341`, `MovementEffect.swift:224-243`) range les comptes dans le sens de l'argent. Jumeaux Swift dans `AccountSides.swift` et `MovementEffect.swift`, déjà listés dans `formula-mirrors-ts-swift.md` : aucune paire nouvelle. `assetDirectionForKind` (web `net-worth.ts:15-21`), `isAssetOriginOffered` (`create/dialog.ts:636-643`), `asset-picker-field.ts` et iOS `TransactionKind.assetDirection` (`Asset.swift:165-174`) disparaissent ou passent par la fonction partagée. | 1, 4, 5, 6 |
| documentation | `docs/BUSINESS_RULES.md` : ligne 12 (refus à la pose ou au changement), « Patrimoine » lignes 69 (listes), 70 (bloc d'effet), 77 (compte d'en face par nature et côté, trigger, API), 78 (changement de nature et de « Compte »), 80 (origine d'un Revenu), 87 (signes). `backend-nest/supabase/tests/README.md` (ligne de `asset_prevision_link_guard.sql`, `:47`). `docs/VERSIONING.md:140` : l'entrée PUL-388 nomme le libellé faux des apps installées. Commentaire `assetId` de `budgetLineSchema` (`shared/schemas.ts:975-978`, « own pour épargne et revenu … owe pour dépense »). | 1, 2, 3 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/00-architecture/formula-mirrors-ts-swift.md` | `account-sides.ts`, `movement-effect.ts` et `account-value.ts` changent : jumeaux Swift, même jeu de cas, chaque assertion vue rouge une fois, même commit. |
| `docs/DEPLOYMENT.md` (en-têtes `pulpe:migration-phase`), `.claude/rules/03-frameworks-and-libraries/supabase.md` | Une migration expand, jamais modifier une migration publiée, `bun run supabase:reset` seule commande Supabase, aucune commande sur un projet lié, pas de `supabase gen types`. |
| `.claude/rules/05-workflows-and-processes/api-contract-changes.md` | Refus nouveau à l'écriture : inventaire des apps installées (phase 7, [planner-notes.md](./planner-notes.md) « Installed apps »). |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md`, `CLAUDE.md` § Vocabulary (`pnpm test:lexicon`) | Textes ajoutés et retirés en fr/en/de/it (web, Android) et dans `Localizable.xcstrings` (iOS) ; « Dépense », « Épargne », « Revenu » selon le vocabulaire. |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md`, `ios/CLAUDE.md` | Lire le nombre de tests exécutés (`-only-testing` peut n'en lancer aucun) ; `-derivedDataPath` explicite, jamais le simulateur interactif. |
| Epic PUL-388, « Notes techniques communes » | Listes par `accountChoices`, effet par `movementEffect`, extensions par ajout, TS et Swift ensemble ; le trigger ne vérifie que ce qui ne dépend pas du côté ; l'API refuse ce que les listes ne proposent pas, à la pose ou au changement ; un choix enregistré reste valable et la copie depuis le modèle le garde. |

## Decisions

| Decision | Why |
| -------- | --- |
| Une seule demande `{ list: 'counterpart', kind, accountId, selectedId }` donne la liste d'en face des trois natures ; le libellé vient de `counterpartLabel` sur cette liste, et chaque changement de nature ou de « Compte » passe par `keptCounterpart`. | Les trois apps et l'API lisent la même règle (côté du « Compte », côté et sens de chaque compte) ; aucun écran ne filtre de son côté (note de l'epic). |
| Le trigger ne refuse plus qu'un élément d'un autre utilisateur et une Épargne ou un Revenu sur une dette ; les règles de côté vivent dans l'API, qui compare le triplet (nature, « Compte », compte d'en face) avec la valeur enregistrée. | Note de l'epic : « Le trigger … ne vérifie que ce qui ne dépend pas du côté ». Comparer avec l'enregistré laisse passer `update_budget_line_with_tags`, qui réécrit `asset_id` à chaque modification, et un choix enregistré que la liste ne propose plus (CA14). |
| L'origine figée d'un Revenu en modification restreint la liste « Compte » (variante `account` avec `counterpartId`) au lieu d'effacer l'origine. | CA3 et la règle « En modification, l'origine d'un Revenu reste figée » : seul le « Compte » peut céder. |
| Le web retire `asset-picker-field.ts` et pose la liste d'en face dans `AccountPickerField` ; iOS garde `AssetPickerField` branché sur la liste partagée ; Android réutilise `AccountField`. | Chaque app garde la forme de son champ « Compte » (groupes, badge « Séparé du budget ») sans second composant qui recopie les groupes. |
