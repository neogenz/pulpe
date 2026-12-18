---
status: done
---

# Instruction: Budgets, Objectifs, Modèles et leurs détails

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    ├── docs-android/
    │   └── ANALYTICS.md  ✏️
    └── src/
        ├── app/
        │   ├── (main)/(tabs)/(budgets)/budgets.tsx  ✏️
        │   ├── (main)/(tabs)/(goals)/goals.tsx  ✏️
        │   ├── (main)/(tabs)/(home)/home.tsx  ✏️
        │   ├── (main)/(tabs)/(home)/settings/change-pin.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/connection/[id].tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/connections.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/currency.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/default-account.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/index.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/language.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/pay-day.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/preferences.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/security.tsx  ❌
        │   ├── (main)/(tabs)/(home)/settings/tags.tsx  ❌
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/_layout.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/budget/[id]/line/[lineId].tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/goal/[id].tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/goal/[id]/history.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/change-pin.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/connection/[id].tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/connections.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/currency.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/default-account.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/index.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/language.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/pay-day.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/preferences.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/security.tsx  ✅
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/tags.tsx  ✅
        │   ├── (main)/(tabs)/(net-worth)/net-worth.tsx  ✏️
        │   ├── (main)/(tabs)/(templates)/template/[id].tsx  ✏️
        │   └── (main)/(tabs)/(templates)/templates.tsx  ✏️
        ├── core/
        │   ├── i18n/
        │   │   ├── phase10-templates-i18n.spec.ts  ✏️
        │   │   ├── phase11-background-i18n.spec.ts  ✏️
        │   │   ├── phase4-budgets-i18n.spec.ts  ✏️
        │   │   ├── phase8-goals-core-i18n.spec.ts  ✏️
        │   │   ├── settings-account-i18n.spec.ts  ✏️
        │   │   ├── settings-preferences-i18n.spec.ts  ✏️
        │   │   ├── settings-security-access-i18n.spec.ts  ✏️
        │   │   ├── settings-security-recovery-i18n.spec.ts  ✏️
        │   │   ├── settings-tags-i18n.spec.ts  ✏️
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   ├── navigation/
        │   │   └── tab-stacks.spec.tsx  ✏️
        │   └── ui/
        │       ├── fab-clearance.spec.ts  ✏️
        │       ├── hand-marks.spec.tsx  ✏️
        │       ├── hand-marks.tsx  ✏️
        │       ├── tab-header.spec.tsx  ✏️
        │       └── tab-header.tsx  ✏️
        └── features/
            ├── account/
            │   ├── pay-day-settings-screen.spec.tsx  ✏️
            │   ├── security-settings-screen.spec.tsx  ✏️
            │   └── weekly-recap-preference.spec.tsx  ✏️
            ├── budget-details/
            │   └── budget-line-detail-screen.spec.tsx  ✏️
            ├── budgets/
            │   ├── budget-list-selectors.spec.ts  ✏️
            │   ├── budget-list-selectors.ts  ✏️
            │   └── budgets-screen.spec.tsx  ✏️
            ├── connections/
            │   └── connections-screens.spec.tsx  ✏️
            ├── net-worth/
            │   └── default-account-setting.spec.tsx  ✏️
            ├── savings-goals/
            │   └── components/
            │       ├── goal-progress-card.spec.tsx  ✏️
            │       ├── goal-progress-card.tsx  ✏️
            │       ├── goal-progress-track.tsx  ✏️
            │       ├── goal-state-cards.tsx  ✏️
            │       ├── goal-this-month.tsx  ✏️
            │       ├── goal-tile.spec.tsx  ✅
            │       ├── goal-tile.tsx  ✅
            │       ├── goal-upcoming.tsx  ✏️
            │       └── goals-intro.tsx  ✏️
            ├── tags/
            │   └── tags-settings-screen.spec.tsx  ✏️
            └── templates/
                └── components/
                    └── template-lines.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test avec une année de budgets (mois clos, en cours, à venir, un mois manquant), des objectifs en cours, en pause et atteints, trois modèles | Les quatre onglets s'ouvrent | system |
| Happy path   | Ouvrir Budgets | Grand titre « Budgets » en Poppins, œil et avatar dans la barre ; choix de l'année ; grille de douze mois sur quatre colonnes avec le reste de chaque mois, novembre entouré à la main ; « En cours » et « À venir » ; carte « Prochain mois libre » ; plus de chiffre de l'année ni de bloc « Mois clos » | system |
| Happy path   | Toucher la case d'un mois clos, puis celle d'un mois manquant | Le mois clos s'ouvre ; le mois manquant ouvre la création existante | system |
| Happy path   | Ouvrir Objectifs | « 9’400 mis de côté » avec le montant surligné ; objectifs en cours en tuiles sur deux colonnes ; tuile « Nouvel objectif » en dernier ; « En pause » et « Atteints » en liste | system |
| Happy path   | Ouvrir Modèles | Liste simple : nom, « Par défaut », disponible ; « 3 modèles sur 5 possibles » ; bouton « Nouveau modèle » | system |
| Happy path   | Toucher l'avatar depuis Budgets, puis le retour système | Compte s'ouvre dans l'onglet Budgets ; le retour revient sur Budgets, pas sur l'Accueil | system |
| Happy path   | Ouvrir un objectif, puis un modèle, puis une prévision | Nom et légende centrés dans la barre ; chiffre sans carte blanche, surligné sur l'objectif et le modèle, pas sur la prévision ; l'écran de la prévision ressemble à `Enveloppe` | system |
| Edge case    | Objectif dont l'échéance est dépassée, objectif en pause, objectif atteint | Chaque détail ressemble à sa planche ; aucune couleur d'alerte sur l'épargne | system |
| Edge case    | Compte sans objectif, premier passage sur Objectifs, compte sans modèle | Les écrans ressemblent à `Objectifs-vide`, `Objectif-intro`, `Modele-vide` | system |
| Edge case    | Une tuile à 42 % d'avancement | Le fond de la tuile monte à 42 % de sa hauteur | system |
| Edge case    | `cd android && pnpm exec jest src/core/ui/tab-header.spec.tsx --coverage=false` | Le cas « sans avatar » de Patrimoine passe ; l'onglet lui-même se regarde en phase 11, sur un build fait avec son drapeau | cli |
| Edge case    | `maestro test maestro/i18n.yaml` | Le parcours passe : `home-account`, `settings-preferences`, `settings-language` répondent toujours | cli |
| Teardown     | Aucun état modifié | Compte comme avant | system |

## Wireframe

```txt
┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
│ (1)          œil (L) │ │ (1)          œil (L) │ │ (1)          œil (L) │
│ Budgets              │ │ Objectifs            │ │ Modèles              │
│ (2) 2025│2026│2027   │ │ (5) ▓9’400▓ mis de   │ │ (8) Mois standard    │
│ (3) janv févr mars avr│ │     côté             │ │     Par défaut 1’017 │
│     mai  juin juil août│ │ (6) ┌────┐ ┌────┐   │ │     Mois de vacances │
│     sept oct (nov) déc│ │     │2’500│ │ 900│   │ │     Mois serré       │
│ Reste à la fin de…    │ │     └────┘ └────┘   │ │ 3 modèles sur 5      │
│ (4) En cours          │ │     [+ Nouvel obj.] │ │ [ Nouveau modèle ]   │
│     Novembre  1’357 › │ │ (7) Atteints        │ │                      │
└──────────────────────┘ └──────────────────────┘ └──────────────────────┘
```

1. En-tête d'onglet : œil et avatar dans la barre, grand titre Poppins dans le contenu.
2. Choix de l'année en segments.
3. Grille de douze cases ; le mois en cours est entouré d'un anneau tracé à la main ; un mois sans budget est une case grisée avec un tiret.
4. Lignes « En cours » et « À venir », puis « Prochain mois libre ».
5. Total mis de côté, seul surlignage de l'écran.
6. Tuiles des objectifs en cours, fond qui monte avec l'avancement ; tuile d'ajout en dernier.
7. « En pause » et « Atteints » restent en liste.
8. Modèles : une liste simple, sans héros ni surlignage.

## Tasks to do

### `1)` En-tête d'onglet et Compte dans les quatre onglets

> Les quatre onglets portent le même haut, et l'avatar ouvre Compte dans l'onglet où l'on est.

1. Dans `tab-header.tsx`, composer une barre avec l'œil et l'avatar à droite, puis le grand titre Poppins ExtraBold 34 dans le contenu ; adapter `tab-header.spec.tsx`.
2. L'utiliser dans `budgets.tsx` (à la place de `HeroAppBar`), `goals.tsx` et `templates.tsx` ; `net-worth.tsx` prend le même grand titre sans l'avatar, parce que Compte ne s'ouvre pas dans sa pile ; l'Accueil garde `NavTitle` avec les mêmes deux boutons.
3. Déplacer avec `git mv` les onze fichiers de `(home)/settings/` vers `(home,budgets,goals,templates)/settings/` ; mettre à jour le commentaire de `_layout.tsx` du dossier partagé, qui garde la règle `route.name.startsWith("settings")`.
4. Corriger le chemin `(home)/settings` dans les treize tests qui le citent : `tab-stacks.spec.tsx`, `phase11-background-i18n.spec.ts`, les cinq `settings-*-i18n.spec.ts`, `security-settings-screen.spec.tsx`, `pay-day-settings-screen.spec.tsx`, `weekly-recap-preference.spec.tsx`, `tags-settings-screen.spec.tsx`, `connections-screens.spec.tsx`, `default-account-setting.spec.tsx`. Corriger aussi le chemin cité par `android/docs-android/ANALYTICS.md`.
5. Dans `tab-stacks.spec.tsx`, ajouter le cas « Compte ouvert depuis Budgets reste dans Budgets » et le voir échouer une fois avant le déplacement.

### `2)` Budgets : la grille de l'année

> Voir les douze mois d'un coup, et lequel manque.

1. Ajouter `HandRing` à `hand-marks.tsx` : le tracé fixe de la planche `Budgets`, mis à l'échelle de la case.
2. Dans `budget-list-selectors.ts`, exposer les douze cases de l'année (nom court, reste, état) à partir des données déjà chargées ; tests dans `budget-list-selectors.spec.ts`.
3. Dans `budgets.tsx`, remplacer le chiffre de l'année et sa phrase par la grille sur quatre colonnes, avec la légende « Reste à la fin de chaque mois » ; chaque case porte l'identifiant `budget-cell-<id>` ; toucher une case ouvre le mois ou la création existante.
4. Remplacer les onglets soulignés de l'année par `SegmentedPicker`.
5. Retirer le bloc « Mois clos » ; garder « En cours » et « À venir » avec `budget-row-<id>` : période « 25 oct. au 24 nov. · jour 10 sur 31 », barre de 4 en encre, « 79 % engagé », montant en encre.
6. Remplacer la ligne « Pas encore de budget » par la carte « Prochain mois libre : janvier 2027 » avec le bouton « Créer janvier 2027 » (identifiant `budgets-create-missing` gardé) et le bouton texte « Planifier plusieurs mois », qui remplace l'icône de la barre.
7. Garder dans `budgets.tsx` les morceaux de code exigés par `phase4-budgets-i18n.spec.ts`, et mettre à jour `budgets-screen.spec.tsx` (plus de `yearBalance` ni de bloc clos).

### `3)` Objectifs : des tuiles

> Un objectif en cours se lit à son niveau de remplissage.

1. Créer `goal-tile.tsx` : nom, échéance ou action à faire, montant épargné en Poppins ExtraBold 30, « sur » la cible, fond qui monte à hauteur de l'avancement, chevron ; identifiant `goal-row-<id>` gardé ; test `goal-tile.spec.tsx`.
2. Dans `goals.tsx`, remplacer la carte du total par la ligne « %{amount} mis de côté » avec le montant surligné (`TextHighlight`), et retirer le sous-titre.
3. Poser les tuiles sur deux colonnes, la tuile « Nouvel objectif » en dernier ; garder « En pause » et « Atteints » en liste ; garder l'ordre `settings.isError` avant `isIntroVisible` exigé par `phase8-goals-core-i18n.spec.ts`.
4. Suivre `Objectifs-vide` pour l'état vide et `Objectif-intro` dans `goals-intro.tsx` (identifiant `goals-intro-skip` gardé).

### `4)` Modèles : une liste simple

> Pas de héros, pas de surlignage sur cet onglet.

1. Dans `templates.tsx`, retirer le sous-titre et le disque d'icône ; ligne : nom, pastille verte « Par défaut », disponible et « disponible », chevron ; identifiant `template-row-<id>` gardé.
2. Remplacer « %{count}/%{max} modèles » par « %{count} modèles sur %{max} possibles » et ajouter le bouton secondaire « Nouveau modèle ».
3. Nombre de lignes par modèle (« 11 lignes ») : seulement si la réponse déjà chargée par `template-queries.ts` le porte ; sinon afficher la description existante et écrire l'écart dans le commit.
4. Suivre `Modele-vide` pour l'état vide.

### `5)` Détails d'un objectif, d'un modèle et d'une prévision

> Le même haut que le budget du mois.

1. Dans `goal/[id].tsx`, poser `NavTitle` (nom, échéance) à la place de `HeroAppBar`, avec le menu existant.
2. Dans `goal-progress-card.tsx`, sortir de `HeroZone` et composer `HeroAmount` surligné, note « encore N mois », légende « Épargné sur … » avec « Ajuster mon plan », barre de progression et ligne « 42 % · 500 par mois · Reste 3’500 » ; adapter `goal-progress-card.spec.tsx`.
3. Dans `goal-state-cards.tsx`, `goal-this-month.tsx`, `goal-upcoming.tsx` et `goal-progress-track.tsx`, suivre `Objectif`, `Objectif-retard`, `Objectif-en-pause` (carte de pause et bouton « Reprendre l'objectif », qui appelle la reprise existante du menu) et `Objectif-atteint`.
4. Garder la courbe de trajectoire, l'historique (`goal/[id]/history.tsx`) et la carte des prévisions liées, fonctions Android sans planche, avec les règles de la direction.
5. Dans `template/[id].tsx`, poser `NavTitle` (nom du modèle, nombre de lignes) et composer le haut sans carte blanche : `HeroAmount` surligné, « Disponible de départ, hors report », `MonthSplit` ; suivre `Modele` pour les lignes dans `template-lines.tsx` ; garder l'ajout et la suppression d'une ligne.
6. Dans `budget/[id]/line/[lineId].tsx`, suivre `Enveloppe` : `NavTitle` (nom de la prévision, « Dépense · chaque mois »), chiffre avec `HeroAmount` sans surlignage, légende « dépensés sur … prévus », lien « Ajouter » à côté de « Mouvements », bouton d'ajout rond sans libellé (retirer le fichier de la liste de `fab-clearance.spec.ts`, qui exige alors qu'aucun bouton flottant ne porte de libellé) ; adapter `budget-line-detail-screen.spec.tsx`.

7. Dans `budget/[id]/line/[lineId].tsx`, ce que la planche `Enveloppe` dessine en plus : le chiffre est ce qui est dépensé, un dépassement colore la barre en ocre et ajoute « … au-delà du prévu. Ils sortent de ton disponible. » avec le bouton « Rattraper sur une autre prévision » (la reprise du menu), et une section « Prévision » porte « Modifier » et « Supprimer la prévision », qui quittent le menu.
8. Un composant `empty-card.tsx` pour l'état vide commun aux onglets Objectifs et Modèles (disque vert, titre Poppins 20, explication, un bouton).

9. Ce que le passage sur l'émulateur a ajouté, planche contre capture : le bouton rond est vert foncé à glyphe blanc sur Budgets, Objectifs, Modèles et l'enveloppe (celui de Modèles s'ajoute au bouton « Nouveau modèle » dès que la liste n'est pas vide) ; le modèle par défaut passe en premier et les séparateurs de la liste sont en retrait ; le total d'Objectifs compte tous les objectifs, atteints compris ; les mouvements d'une enveloppe portent la date courte (« 3 nov. ») et un chevron ; la reprise d'un objectif en pause part du mois de paie en cours ; les icônes des cartes d'état et de l'état vide suivent les planches.

10. Reprise après contrôle de la paire `Objectif` (même état que la planche : mois en cours pointé, mois restants planifiés) : la ligne « Ce mois-ci » ouvre son budget et porte le chevron ; « À venir » affiche le total de ses lignes, les groupes se lisent « Janvier à juin 2027 · 6 mois prévus » (« Prévu » pour un seul mois) et ouvrent le plan ; « Historique » devient une section avec son total et ses groupes (« Juillet à octobre · 4 mois pointés », « Départ X + N mois pointés » sur le premier), qui ouvrent l'histoire, la ligne unique ne servant plus que sans mois pointé ; « Ta trajectoire » passe en dernier et suit la courbe de l'Accueil : aire verte sous un trait à l'encre, projection en pointillé rond gris-encre, cible en trait fin, aucune teinte bleue, légende en libellés courts. L'état « jamais planifié » (boîte grise, bouton plein, phrase d'aide) n'a pas de planche : gardé, écart sans planche.

### `6)` Textes et règle écrite

> Les textes nouveaux existent dans les quatre langues et le document de design suit.

1. Ajouter aux quatre catalogues : « Reste à la fin de chaque mois », « %{count} modèles sur %{max} possibles » et « encore %{count} mois » (avec leurs pluriels), « %{amount} mis de côté », « Prochain mois libre : %{month} », « Créer %{month} », « Planifier plusieurs mois », « Nouvel objectif », « Reprendre l'objectif », « Disponible de départ, hors report », et les textes des planches de cette phase qui diffèrent.
2. Retirer les textes du chiffre de l'année et du bloc « Mois clos » qui n'ont plus d'appel ; mettre à jour `phase8-goals-core-i18n.spec.ts` et `phase10-templates-i18n.spec.ts` si une valeur épinglée change.
3. Dans `android/DESIGN.md`, décrire les quatre compositions d'onglet (Accueil, grille, tuiles, liste), l'en-tête d'onglet et le chevron des lignes qui ouvrent un écran.

### `7)` Preuves et commit

> Chaque planche de la phase a sa capture.

1. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
2. Capturer sous `evidence/phase-5/`, à côté du rendu de la planche : `Budgets`, `Objectifs`, `Modeles`, `Enveloppe`, `Objectif`, `Objectif-retard`, `Objectif-en-pause`, `Objectif-atteint`, `Objectifs-vide`, `Objectif-intro`, `Modele`, `Modele-vide`, puis en sombre `Sombre-budgets`, `Sombre-objectifs`, `Sombre-modeles`.
3. Un commit local, sans pousser, dont le message dit les écarts.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Depuis chacun des quatre onglets, l'avatar ouvre Compte et le retour système revient sur le même onglet ; `cd android && pnpm exec jest src/core/navigation --coverage=false` passe avec le nouveau cas, vu échouer une fois ; `grep -rn "(home)/settings" android/src android/maestro` ne rend rien |
| 2    | La capture posée à côté de `Budgets` montre la grille et l'anneau ; toucher une case ouvre le bon mois, clos compris ; `budgets-screen.spec.tsx` et `phase4-budgets-i18n.spec.ts` passent |
| 3    | La capture posée à côté de `Objectifs` montre les tuiles ; une tuile à 42 % est remplie à 42 % ; un objectif en pause reste dans sa liste |
| 4    | La capture ressemble à `Modeles` |
| 5    | Les captures ressemblent à `Objectif`, `Objectif-retard`, `Objectif-en-pause`, `Objectif-atteint`, `Modele` et `Enveloppe`, sans carte blanche en haut ; sur `Enveloppe` le chiffre est le dépensé et la section « Prévision » ouvre la modification et la suppression ; les mouvements portent date courte et chevron ; sur Modèles le modèle par défaut est le premier et `templates-fab` apparaît ; le total d'Objectifs additionne tous les objectifs ; le détail d'un objectif planifié a Ce mois-ci, À venir et Historique avec totaux et chevrons, et la courbe sans bleu |
| 6    | `cd android && pnpm exec jest src/core/i18n --coverage=false` passe ; `android/DESIGN.md` décrit les quatre onglets |
| 7    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les quinze paires capture et planche existent ; le parcours `i18n` passe |
