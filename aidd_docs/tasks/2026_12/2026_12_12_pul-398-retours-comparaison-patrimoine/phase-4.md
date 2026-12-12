---
status: pending
---

# Instruction: Phase 4 — Web : section « Montants d'exemple » du `DESIGN.md` racine et nouveaux contenus validés des 3 guides

## Architecture projection

```txt
.
├── DESIGN.md ✏️
└── frontend/
    ├── e2e/
    │   └── tests/
    │       └── features/
    │           └── account-reconciliation.spec.ts ✏️
    └── projects/
        └── webapp/
            ├── public/
            │   └── i18n/
            │       ├── fr.json ✏️
            │       ├── en.json ✏️
            │       ├── de.json ✏️
            │       └── it.json ✏️
            └── src/
                └── app/
                    ├── pattern/
                    │   └── reconcile-accounts/
                    │       ├── reconcile-accounts-dialog.html ✏️
                    │       ├── reconcile-accounts-dialog.spec.ts ✏️
                    │       ├── reconcile-guide.model.ts ✏️
                    │       ├── reconcile-guide.model.spec.ts ✅
                    │       ├── reconcile-guide-scenes.ts ✏️
                    │       ├── reconcile-guide.ts ✏️
                    │       └── reconcile-guide.spec.ts ✏️
                    └── feature/
                        └── net-worth/
                            └── components/
                                ├── net-worth-intro.model.ts ✏️
                                ├── net-worth-intro.model.spec.ts ✏️
                                ├── net-worth-intro-dialog.ts ✏️
                                ├── net-worth-intro-dialog.spec.ts ✏️
                                ├── separated-guide.model.ts ✏️
                                ├── separated-guide.model.spec.ts ✏️
                                ├── separated-guide-dialog.ts ✏️
                                └── separated-guide-dialog.spec.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Textes et montants validés en phase 1 recopiés dans `plan.md` (CA20 à CA25) ; réponse de Maxime à Q3 connue | source unique des valeurs à coder | cli |
| Happy path | Specs des modèles : `GUIDE_SAMPLE`, `INTRO_SAMPLE`, `SEPARATED_GUIDE_SAMPLE` et leurs fonctions dérivées | montants validés et totaux dérivés exacts (1'000 / 900 / 800 / 100 ; 10'000 et 7'000 ; 4'000 → 3'000 et 1'000 → 2'000) | cli |
| Happy path | Guide de comparaison joué dans l'app, scènes 1 à 3 | titres, textes et illustrations de CA20 à CA22, bouton final « Comparer maintenant » | browser |
| Happy path | Étape 1 de la comparaison | conseil de CA23 sous « Combien as-tu aujourd'hui ? » | browser |
| Happy path | Guide Patrimoine slides 1 à 3 | CA24 et CA25, plus d'encadré pointillé, aucune fortune nette qui monte, légende lecteur d'écran avec ces montants | browser |
| Edge case | App en `de`, `en`, `it`, devise EUR puis CHF | montants formatés sans « .00 », séparateur des milliers, aucun texte coupé (CA18, CA26) | browser |
| Edge case | `prefers-reduced-motion: reduce` | chaque scène montre son état final (CA15) | browser |
| Teardown | Effacer les drapeaux « déjà vu » des guides | prochaine ouverture = première visite | browser |

## Tasks to do

### `1)` Écrire la section « Montants d'exemple » du `DESIGN.md` racine (CA27)

> La règle commune web / iOS / Android existe, avec ses sources et sa limite.

1. Dans `DESIGN.md` (racine), ajouter une section `## Montants d'exemple` juste avant `## Do's and Don'ts` (ligne 187), en français comme la spec : les 7 règles de la spec §9 (un seul chiffre non nul quand c'est possible ; pas de retenue ; résultats ronds ; 3 ou 4 montants par scène au maximum, selon la réponse de Maxime à Q3 ; le même exemple d'une scène à l'autre ; pas de « .00 » et séparateur des milliers dès 1'000 ; l'écart au premier chiffre).
2. Sources telles que la spec les cite : Thomas & Morwitz, JCR 32(1), 2005 ; Ashcraft & Kirk 2001 et Furst & Hitch, Memory & Cognition 28(5), 2000 ; Cowan, 2010 ; Wadhwa & Zhang, JCR 41(5), 2015 ; guides de rédaction ONS et Crown Commercial Service ; et la limite (« résumés lus, aucune étude ne teste directement des montants d'exemple dans un guide d'app »). Aucune règle dupliquée dans `frontend/DESIGN.md`, `ios/DESIGN.md` ou `android/DESIGN.md`.

### `2)` Nouveau contenu du guide de comparaison (CA20 à CA23)

> Une seule idée en trois scènes qui s'enchaînent : ce qui est coché dans Pulpe fait le même total que la banque.

1. `reconcile-guide.model.ts` : scènes renommées par intention (proposition `same`, `gap`, `card`), exemple unique dérivé (banque 1'000 → 900, Pulpe coché 1'000 → 900 → 800, Essence 100, Restaurant 100, « Je dois » 100) avec les valeurs d'arrivée calculées, plus de `GUIDE_GAP` en dur ; `guideAction` inchangé ; en-tête mis à jour (« iOS et Android racontent la même histoire avec les mêmes chiffres »).
2. `reconcile-guide-scenes.ts` : réécrire les trois composants de scène (`GuideCompareScene`, `GuideTypeScene`, `GuideCheckScene` renommés selon les scènes) sur l'animation validée du prototype ; montants au format `'1.0-0'` (plus de `'1.2-2'`, ligne 14) ; `SCENE_BASE_STYLES` gardé pour le mouvement réduit.
3. `reconcile-guide.ts` : `@switch` sur les nouveaux noms de scène ; clés `currentMonth.reconcile.guide.scenes.<scène>.title/body` et `currentMonth.reconcile.guide.sample.*` réécrites avec les textes validés de CA20 à CA22, anciennes clés supprimées dans les 4 langues.
4. `reconcile-accounts-dialog.html:70` : sous le titre `currentMonth.reconcile.accounts.heading`, le conseil de CA23 (nouvelle clé `currentMonth.reconcile.accounts.timingTip`), en `text-body-medium text-on-surface-variant`.
5. Tests : créer `reconcile-guide.model.spec.ts` (montants validés, enchaînement 1'000 → 900 → 800 sans contradiction, valeurs d'arrivée égales des deux côtés), adapter `reconcile-guide.spec.ts` (titres et textes par scène, « Comparer maintenant » sur la dernière) et `reconcile-accounts-dialog.spec.ts` (`describe('step 1 — the accounts')` : conseil présent sous le titre) ; adapter l'e2e `account-reconciliation.spec.ts` si un texte de scène y est lu.

### `3)` Nouveau contenu du guide Patrimoine (CA24, CA25)

> Un exemple simple sur trois slides, et une slide 3 où deux comptes bougent au lieu d'une fortune qui monte.

1. `net-worth-intro.model.ts` : `INTRO_SAMPLE.assets` = Compte courant 4'000, Compte épargne 1'000, Voiture 5'000 ; `debt` 3'000 ; slide 3 = ligne de budget « Épargne 1'000 », Compte courant 4'000 → 3'000, Compte épargne 1'000 → 2'000 ; `introTotals` ne renvoie plus `netAfter` ; supprimer `savingsBefore`, `savingsAfter`, `budgetSuggestion`.
2. `net-worth-intro-dialog.ts` : slide `update` réécrite (ligne de budget qui se coche, puis une pastille « 1'000 » qui quitte le Compte courant, badge « Par défaut », pour rejoindre le Compte épargne ; les montants changent au départ puis à l'arrivée ; pas de flèche fixe ; mouvement réduit = état final), suppression de la fortune `swap` (lignes 139-148), de l'encadré pointillé (style `border: 1px dashed`, ligne 352) et de `netWorth.intro.budgetHint` ; `sceneParams` donne les montants de la nouvelle légende lecteur d'écran (`netWorth.intro.steps.update.scene`) ; titre et texte de CA25 tels que validés.
3. Clés `netWorth.intro.*` mises à jour dans les 4 langues, clés devenues orphelines supprimées.
4. Tests : `net-worth-intro.model.spec.ts` (total 10'000, fortune nette 7'000, mouvements de la slide 3, aucune fortune qui change) et `net-worth-intro-dialog.spec.ts` (légende lecteur d'écran avec ces montants, plus de `netAfter`).

### `4)` Montants du guide des comptes séparés (CA27)

> Le guide des comptes séparés garde son contenu, avec des montants qui respectent la règle.

1. `SEPARATED_GUIDE_SAMPLE` dans `separated-guide.model.ts` prend les montants validés : disponible 4'000, compte commun 3'000, loyer 2'000, part 1'000 ; `separatedGuideFigures` inchangée. Scène 2 (`spend`) : plus de pastille ni de flèche entre les deux cartes ; le loyer devient une ligne « Loyer −2'000 » dans la carte du compte commun, dont le solde passe de 3'000 à 1'000 ; un montant qui change se remplace sur place, sans « avant → après ».
2. Adapter `separated-guide.model.spec.ts` et `separated-guide-dialog.spec.ts` (valeurs d'arrivée et légende `example`) ; textes des 4 langues inchangés sauf s'ils citent un montant.

### `5)` Vérifier et commiter

> Les guides affichent exactement ce que Maxime a validé.

1. `slopcheck --strict` sur tous les nouveaux textes FR (zéro BLOCK, chaque WARN relu) ; `catalog-parity.spec.ts` et `pnpm test:lexicon` verts.
2. Lancer les specs des 3 guides, de leurs modèles, de `reconcile-accounts-dialog`, `pnpm quality` et l'e2e de la comparaison.
3. Jouer CA20 à CA25 et CA27 dans l'app locale contre les captures validées du prototype (1280×800 et 375×812, clair et sombre, `fr` et `de`, mouvement réduit), et rejouer CA18 aux 5 tailles avec les nouveaux textes.
4. Commit local unique, sans push : `feat(webapp): nouveaux exemples des guides et règle des montants d'exemple (PUL-398)`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | CA27 : `DESIGN.md` racine a la section « Montants d'exemple » avec les 7 règles, les sources et la limite de la spec §9, et aucun doc de plateforme ne la duplique. |
| 2 | CA20, CA21, CA22, CA23 : les trois scènes montrent les titres, textes et montants validés, s'enchaînent de 1'000 à 900 puis 800 des deux côtés, finissent sur « Comparer maintenant », et l'étape 1 affiche le conseil sous « Combien as-tu aujourd'hui ? ». |
| 3 | CA24, CA25 : slides 1 et 2 à 10'000 et 7'000, slide 3 avec la ligne « Épargne 1'000 » cochée et les deux comptes qui bougent, sans encadré pointillé ni fortune qui monte, légende lecteur d'écran avec ces montants. |
| 4 | CA27 : les montants du guide des comptes séparés sont ceux que Maxime a validés et respectent la règle. |
| 5 | CA26 pour ces textes : 4 langues complètes, `slopcheck --strict` zéro BLOCK ; specs, `pnpm quality` et e2e verts ; captures conformes au prototype ; un seul commit local. |
