---
status: pending
---

# Instruction: Coche à la main et jauge deux tons

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    ├── jest.setup.js  ✏️
    └── src/
        ├── core/
        │   ├── i18n/
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   └── ui/
        │       ├── hand-marks.spec.tsx  ✅
        │       ├── hand-marks.tsx  ✅
        │       ├── theme.spec.ts  ✏️
        │       └── theme.ts  ✏️
        └── features/
            ├── budget-details/
            │   └── components/
            │       ├── budget-detail-hero.tsx  ✏️
            │       ├── budget-line-row.spec.tsx  ✏️
            │       ├── budget-line-row.tsx  ✏️
            │       ├── month-split.spec.tsx  ✅
            │       ├── month-split.tsx  ✏️
            │       ├── point-circle.spec.tsx  ✏️
            │       ├── point-circle.tsx  ✏️
            │       └── transaction-row.tsx  ✏️
            └── current-month/
                └── components/
                    ├── point-row.spec.tsx  ✏️
                    ├── point-row.tsx  ✏️
                    ├── reconcile-guide-page.spec.tsx  ✏️
                    ├── reconcile-guide-page.tsx  ✏️
                    ├── to-point-page.spec.tsx  ✏️
                    └── to-point-page.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Build de preuve de la phase 1, compte de test avec un mois en cours qui a des lignes pointées et à pointer | Le mois s'ouvre | system |
| Happy path   | Pointer une prévision dans le mois | La coche se trace à la main, seule, sans rond ni disque ; le nom n'est pas barré ; l'annonce dit « Pointé · nom » | system |
| Happy path   | Dépointer la même ligne | L'anneau gris revient | system |
| Happy path   | Regarder la jauge du mois | Deux tons : encre pour l'engagé, vert `#AAEC96` pour ce qui reste, joint droit séparé par 2 px de papier, hauteur 10, légende sur une ligne | system |
| Edge case    | « Réduire les animations » activé (`adb shell settings put global transition_animation_scale 0`, l'échelle que lit Reanimated, remise à 1 ensuite) | La coche apparaît d'un coup, sans tracé | system |
| Edge case    | Faire défiler un mois qui a 40 lignes pointées | Défilement sans saccade visible ; sinon, appliquer le repli de la tâche 1 | system |
| Edge case    | Pointer depuis l'Accueil (« À faire »), depuis « À pointer » et dans le guide du rapprochement | La même coche partout | system |
| Edge case    | Mode sombre | Coche `#CFE8D6`, piste de jauge `#3E8E52`, remplissage `#F5F3EF` | system |
| Edge case    | Lancer `maestro test maestro/check-operation.yaml` | Le parcours passe : les libellés « À pointer · X » et « Pointé · X » sont inchangés | cli |
| Teardown     | Dépointer les lignes de test, remettre l'échelle d'animation à 1 | Mois comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1) ✓  Salaire              +6’200   │
│ (2) ○  Courses                 600   │
├──────────────────────────────────────┤
│ (3) ███████████████▕░░░░░            │
│ (4) 79 % engagé · Dépenses 4’094.80 · Épargne 1’088 │
└──────────────────────────────────────┘
```

1. Ligne pointée : la coche tracée à la main, seule ; le nom reste lisible, non barré.
2. Ligne à pointer : l'anneau de 2 px, inchangé.
3. Jauge : encre pour l'engagé, vert pour le reste, joint droit, 2 px de papier entre les deux.
4. Légende d'une ligne, qui s'empile aux grandes tailles de texte.

## Tasks to do

### `1)` Tracer la coche

> Une ligne pointée porte une coche à la main, seule, à la place du disque.

1. Ajouter à `android/jest.setup.js` un remplacement global de `@shopify/react-native-skia` (canevas rendu comme une vue vide, `Skia.Path.MakeFromSVGString` simulé) ; les remplacements par fichier existants restent prioritaires.
2. Créer `hand-marks.tsx` avec `HandTick` : un `Canvas` Skia et un `Path` construit par `Skia.Path.MakeFromSVGString` à partir du tracé validé dans une boîte de 24, `M5.6 12.7 C7 14 8.6 16 9.9 18.4 C12.2 13.4 15.3 9.2 19.4 5.6`, mis à l'échelle de la taille reçue, trait de 2, bouts ronds.
3. Ajouter à `theme.ts` la couleur `handMark` (`#0E3A1C`, sombre `#CFE8D6`) et l'épaisseur du trait.
4. Dans `point-circle.tsx`, remplacer le disque vert et l'icône `check-bold` par `HandTick` ; l'anneau reste pour l'état non pointé ; garder le rôle de case à cocher, les libellés `budgets.detail.filters.checked` et `unchecked`, la cible de 48 dp et les retours haptiques.
5. Animer le tracé avec la propriété `end` du `Path` ; sans animation quand le système les réduit.
6. Dans `budget-line-row.tsx`, `transaction-row.tsx`, `point-row.tsx` et `to-point-page.tsx`, retirer le nom barré d'une ligne pointée, et retirer le mot « pointé » du sous-titre de la ligne ; retirer `isStruck` de `LedgerRow` s'il n'a plus d'appel.
7. Dans `reconcile-guide-page.tsx`, remplacer les deux disques cochés redessinés par `HandTick`.
8. Écrire `hand-marks.spec.tsx` (la coche est cachée de TalkBack, elle suit la taille reçue) et mettre à jour `point-circle.spec.tsx`, `budget-line-row.spec.tsx`, `point-row.spec.tsx`, `to-point-page.spec.tsx`, `reconcile-guide-page.spec.tsx`.
9. Repli si le défilement saccade : dessiner la coche au repos avec une image partagée produite une fois par Skia, et ne garder le canevas que pendant le tracé.

### `2)` Jauge deux tons

> La jauge du mois montre l'engagé en encre et le reste en vert, avec sa légende sur une ligne.

1. Ajouter à `theme.ts` la couleur `gaugeRemaining` (`#AAEC96`, sombre `#3E8E52`) et la tester dans `theme.spec.ts`.
2. Dans `month-split.tsx`, sortir le calcul des segments dans une fonction pure qui rend la part d'encre et la couleur de piste, à partir des mêmes totaux qu'aujourd'hui.
3. Cas normal : un segment encre de la part engagée (dépenses plus épargne sur les revenus), piste `gaugeRemaining`, joint droit, 2 px de la couleur du fond entre les deux, hauteur 10.
4. Cas « mois à court » (disponible négatif) : piste ocre `financial.overBudget`, segment encre égal à la part des revenus dans le total engagé. Le bout ocre des prévisions dépassées arrive en phase 3.
5. Remplacer la légende en trois colonnes par une ligne : pourcentage engagé, puis les dépenses et l'épargne avec leurs montants ; une part nulle n'est pas citée ; le libellé des dépenses est un paramètre ; la ligne s'empile aux grandes tailles de texte.
6. Adapter l'appel dans `budget-detail-hero.tsx` et tout autre appel de `MonthSplit`.
7. Écrire `month-split.spec.tsx` sur les cas des planches (79 % et 101 %) et voir un test échouer une fois.
8. Ajouter aux quatre catalogues le texte de la légende d'une ligne, avec ses traductions.

### `3)` Règle écrite, preuves et commit

> `android/DESIGN.md` décrit la coche et la jauge livrées.

1. Dans `android/DESIGN.md`, réécrire l'état pointé (coche à la main seule, nom non barré, plus de disque vert) et la jauge deux tons.
2. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
3. Capturer la ligne pointée et la jauge, en clair et en sombre, sous `evidence/phase-2/`, à côté du rendu de `Coche`.
4. Un commit local, sans pousser.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | La capture d'une ligne pointée posée à côté du rendu de `Coche` montre le même tracé, sans rond, nom non barré ; `pnpm test` passe sans qu'aucun test de plus n'ait dû simuler Skia lui-même (`balance-trajectory-chart.spec.tsx` et `home-hero-card.spec.tsx`, qui le simulent déjà, passent toujours) ; le parcours `check-operation` passe |
| 2    | La capture de la jauge posée à côté de celle de `Budget-mois` montre deux tons, un joint droit et la légende d'une ligne ; `month-split.spec.tsx` passe après avoir échoué une fois |
| 3    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les captures claires et sombres existent ; `android/DESIGN.md` ne décrit plus de disque vert coché |
