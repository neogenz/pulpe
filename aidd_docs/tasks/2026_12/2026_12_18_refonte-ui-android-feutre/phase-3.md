---
status: done
---

# Instruction: Budget du mois : haut annoté, menu du mois, deux états de dépassement

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    └── src/
        ├── app/
        │   └── (main)/(tabs)/(home,budgets,goals,templates)/budget/[id].tsx  ✏️
        ├── core/
        │   ├── i18n/
        │   │   ├── phase5-budget-detail-i18n.spec.ts  ✏️
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   └── ui/
        │       ├── filter-chip.spec.tsx  ✏️
        │       ├── filter-chip.tsx  ✏️
        │       ├── hand-marks.spec.tsx  ✏️
        │       ├── hand-marks.tsx  ✏️
        │       ├── hero-amount.spec.tsx  ✅
        │       ├── hero-amount.tsx  ✅
        │       ├── nav-title.spec.tsx  ✅
        │       ├── nav-title.tsx  ✅
        │       ├── section-header.spec.tsx  ✏️
        │       ├── section-header.tsx  ✏️
        │       ├── text-highlight.spec.tsx  ✅
        │       ├── text-highlight.tsx  ✅
        │       ├── theme.spec.ts  ✏️
        │       └── theme.ts  ✏️
        └── features/
            └── budget-details/
                ├── budget-detail-screen.spec.tsx  ✏️
                ├── budget-details-selectors.spec.ts  ✏️
                ├── budget-details-selectors.ts  ✏️
                ├── month-period.spec.ts  ✏️
                ├── month-period.ts  ✏️
                ├── components/
                │   ├── budget-detail-hero.tsx  ✏️
                │   ├── budget-detail-overlays.spec.tsx  ✏️
                │   ├── budget-detail-overlays.tsx  ✏️
                │   ├── budget-line-row.spec.tsx  ✏️
                │   ├── budget-line-row.tsx  ✏️
                │   ├── delete-month-action.spec.tsx  ✏️
                │   ├── delete-month-action.tsx  ✏️
                │   ├── details-filter-bar.tsx  ✏️
                │   ├── month-menu.spec.tsx  ✅
                │   ├── month-menu.tsx  ✅
                │   ├── month-picker-sheet.spec.ts  ✅
                │   ├── month-picker-sheet.tsx  ✅
                │   ├── month-split.spec.tsx  ✏️
                │   ├── month-split.tsx  ✏️
                │   └── transaction-row.tsx  ✏️
                └── savings-withdrawal/
                    ├── withdrawal-gate.spec.ts  ✏️
                    └── withdrawal-gate.ts  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test avec le mois en cours, un mois à venir et un mois passé | Les trois mois s'ouvrent depuis Budgets | system |
| Happy path   | Ouvrir le mois en cours, dans le plan | Mois et période « 25 oct. au 24 nov. » centrés dans la barre, chiffre surligné sans carte blanche, note « pour 21 jours », « Disponible à dépenser » et « Le calcul » dessous, jauge deux tons, un seul rail de filtres, sections avec leur total à droite | system |
| Happy path   | Filtre « À pointer » (celui d'ouverture), toucher « Report d'octobre » dans Revenus | La ligne est visible sous ce filtre et ouvre le budget d'octobre | system |
| Happy path   | Ouvrir le menu « … » | « Aller à un autre mois », « Comparer mes comptes », « Afficher » (Tout voir, Dépenses, Revenus, Épargne), « Rechercher », « Suivi du budget », « Supprimer ce mois » grisé avec « Seulement un mois à venir » sur le mois en cours | system |
| Happy path   | Toucher « Ajouter » au bas de la section Dépenses | La feuille « Nouvelle prévision » s'ouvre sur une dépense | system |
| Edge case    | Dépasser deux prévisions sans rendre le mois négatif | Le haut ne change pas (chiffre positif, surligné) ; la jauge porte un bout ocre ; « Dépassées 2 » a son compte en ocre ; les deux lignes portent une barre ocre pleine et « 64.20 au-delà du prévu » | system |
| Edge case    | Aucune prévision dépassée | Le filtre « Dépassées » n'affiche pas de « 0 » | system |
| Edge case    | Rendre le mois négatif (une dépense de 1’440 au lieu de 120) | Chiffre « −71.50 » en ocre, sans surlignage ni note, « À combler », piste de jauge ocre, bouton « Couvrir avec mon épargne » qui ouvre la feuille | system |
| Edge case    | Ouvrir un mois passé resté négatif | Chiffre en ocre, pas de bouton | system |
| Edge case    | Ouvrir un mois à venir | Note « dans 22 jours », « Disponible prévu », pas de rail de filtres, ligne « Report de novembre » avec « Estimé, novembre en cours », pied « Tu peux déjà pointer une prévision payée d'avance. » | system |
| Edge case    | Masquer les montants depuis l'Accueil, revenir sur le mois | Le chiffre est masqué, le surlignage ne laisse rien deviner | system |
| Edge case    | Taille de texte 1.3 puis 2.0, et un nom de mois long en allemand | Le chiffre tient sur une ligne, la note ne le recouvre pas, le titre de barre ne passe pas sous les boutons | system |
| Edge case    | `maestro test maestro/check-operation.yaml maestro/add-operation.yaml` | Les deux parcours passent : `budget-row-*` et `budget-add` existent toujours | cli |
| Teardown     | Supprimer les mouvements de test | Mois comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ (1) ←        Novembre              ⋮ │   │ (1) ←        Novembre              ⋮ │
│          25 oct. au 24 nov.           │   │          25 oct. au 24 nov.           │
├──────────────────────────────────────┤   ├──────────────────────────────────────┤
│ (2)                  pour 21 jours ↙  │   │ (7)  −71.50 CHF   (ocre, nu)          │
│      ▓1’357▓.20 CHF                   │   │      À combler            Le calcul › │
│ (3)  Disponible à dépenser  Le calcul›│   │      ████████████████████▒ (piste ocre)│
│ (4)  ███████████████▕░░░░ 79 % engagé │   │      101 % engagé · Dépenses 5’523.50 │
│      Dépenses 4’094.80 · Épargne 1’088│   │ (8)  [ Couvrir avec mon épargne ]     │
├──────────────────────────────────────┤   ├──────────────────────────────────────┤
│ (5)  À pointer 7 │ Tout │ Dépassées   │   │ (5)  À pointer 8 │ Tout │ Dépassées 3 │
├──────────────────────────────────────┤   ├──────────────────────────────────────┤
│ (6)  Revenus                   6’540  │   │ (6)  ○ Assurance voiture      1’440   │
│      ✓ Salaire               +6’200   │   │        ▬▬▬▬▬▬ 1’320 au-delà du prévu  │
│      ↩ Report d'octobre        +340 › │   │                                       │
│      ○ Courses  ▬▬▬▬▭  Reste 215.70   │   │                                       │
│      ＋ Ajouter                        │   │                                   (9) │
└──────────────────────────────────────┘   └──────────────────────────────────────┘
        mois dans le plan                          mois à combler
```

1. Barre du haut : flèche de retour Material, le mois en Poppins et sa période dessous, centrés, le menu du mois à droite.
2. Le chiffre : seul sur le papier, la partie entière surlignée ; la note à la main dit le temps qu'il reste, sur le mois en cours ou à venir seulement.
3. Légende du chiffre et lien vers le calcul, sous le chiffre.
4. Jauge deux tons et sa légende d'une ligne.
5. Un seul rail de filtres, « À pointer » en premier ; le compte de « Dépassées » est en ocre dès qu'il y en a, absent à zéro.
6. Sections avec leur total à droite ; coche à la main si pointé, anneau si à pointer, pastille grise et chevron pour le report calculé par l'app ; barre de 4 sous une dépense qui a des mouvements ; « Ajouter » en fin de section.
7. Mois à combler : le chiffre négatif en ocre avec son signe, sans surlignage ni note.
8. Le bouton qui propose de couvrir avec l'épargne, à la place de la carte « Un mois un peu juste ? ».
9. Bouton flottant d'ajout Material, à sa place.

## Tasks to do

### `1)` Surlignage, grand chiffre, note à la main, titre de barre

> Quatre composants partagés, créés là où ils servent pour la première fois.

1. Ajouter à `theme.ts` la couleur `highlight` (`#C2F3B5`, sombre `#2E6B3C`) et vérifier dans `theme.spec.ts` son contraste avec l'encre (plancher 4.5, deux thèmes).
2. Créer `text-highlight.tsx` : une bande derrière un texte d'une ligne, à 92 % de sa hauteur, coins arrondis, cachée de TalkBack.
3. Créer `hero-amount.tsx` : partie entière en grand, centimes plus petits, devise en suffixe ; options surligné, centré, taille (mois ou Accueil) ; en ocre avec son signe moins quand le montant est négatif ; respecte le masquage des montants (`amount-visibility.ts`) et lit le montant une seule fois à TalkBack.
4. Ajouter `HandNote` à `hand-marks.tsx` : texte au rôle « note à la main », penché de 3 degrés, avec la flèche tracée en option (`Path` Skia), cachée de TalkBack quand elle répète une information déjà lue.
5. Créer `nav-title.tsx` : `Appbar.Header` en `mode="center-aligned"`, dont le titre est un composant de deux textes (Poppins SemiBold 17, légende système 13), flèche de retour à gauche, actions à droite.
6. Écrire les trois tests `text-highlight.spec.tsx`, `hero-amount.spec.tsx`, `nav-title.spec.tsx` et compléter `hand-marks.spec.tsx`.

### `2)` Haut du mois

> Le haut validé, à plat sur le papier.

1. Dans `month-period.ts`, ajouter une fonction qui rend la période seule (« 25 oct. au 24 nov. ») et une qui rend le nombre de jours restants ou avant le début, à partir des dates déjà calculées ; tests dans `month-period.spec.ts`.
2. Dans `budget/[id].tsx`, remplacer `HeroAppBar` par `NavTitle` (mois sans l'année, période) et retirer la ligne de période du contenu.
3. Dans `budget-detail-hero.tsx`, sortir de `HeroZone` et composer : `HandNote`, `HeroAmount` surligné, puis dessous la légende « Disponible à dépenser » ou « Disponible prévu » et « Le calcul » ; garder l'identifiant `budget-calculation-link`.
4. Note : « pour N jours » sur le mois en cours, « dans N jours » sur un mois à venir, rien sur un mois passé.
5. Retirer du haut la ligne « Report de … inclus ».

### `3)` Menu du mois

> Un seul bouton « … », comme sur la planche `Mois-menu`.

1. Créer `month-menu.tsx` avec le `Menu` de `android/src/core/ui/menu.tsx` : « Aller à un autre mois », « Comparer mes comptes », le groupe « Afficher » à quatre choix cochables, puis les deux fonctions Android sans planche, « Rechercher » et « Suivi du budget », puis « Supprimer ce mois » avec « Seulement un mois à venir ».
2. Dans `delete-month-action.tsx`, retirer son propre bouton de menu et garder la confirmation, déclenchée par `month-menu.tsx` ; adapter `delete-month-action.spec.tsx`.
3. Remplacer `month-pager.tsx` par `month-picker-sheet.tsx`, qui présente les mêmes mois en liste dans une feuille ouverte par « Aller à un autre mois », et retirer le rail sous la barre dans `budget/[id].tsx`. Remplacer `month-pager.spec.ts`.
4. Écrire `month-menu.spec.tsx` (chaque entrée appelle son action, « Supprimer ce mois » est inactif sur le mois en cours).

### `4)` Filtres, sections et lignes

> Le dépassement se lit sur les lignes, le filtre et un bout de jauge, pas en haut.

1. Dans `details-filter-bar.tsx`, garder un seul rail dans l'ordre « À pointer », « Tout », « Dépassées », sans « Pointé » ; le rail des natures disparaît, son choix vient du menu ; pas de rail sur un mois à venir.
2. Dans `filter-chip.tsx`, donner la forme des planches (pilule blanche, sélection à fond `accentWash` sans anneau ni coche), avec une teinte de compte en option ; l'utiliser en ocre sur « Dépassées » quand le compte dépasse zéro et ne pas afficher ce compte à zéro. Adapter `filter-chip.spec.tsx`.
3. Dans `budget-details-selectors.ts`, ajouter la somme des dépassements déjà affichés ligne par ligne, et exposer les totaux de section déjà calculés ; tests dans `budget-details-selectors.spec.ts`. Aucun appel de `BudgetFormulas` ne change.
4. Passer cette somme à `MonthSplit` (`overrun`) : elle colore en ocre la fin du segment encre ; compléter `month-split.spec.tsx` avec le cas des planches (81 %).
5. Dans `section-header.tsx`, accepter un montant aligné à droite ; l'utiliser pour « Revenus », « Épargne », « Dépenses ».
6. Dans `budget-line-row.tsx`, ajouter sous une dépense qui a des mouvements une barre de 4 en encre avec « Reste … », pleine et ocre avec « … au-delà du prévu » en gras ocre quand elle est dépassée ; montant toujours en encre.
7. Dans `budget/[id].tsx`, ajouter dans Revenus la ligne « Report d'octobre » (sous-titre « Ce qu'il te restait fin octobre », pastille grise, chevron), visible sous « À pointer » comme sous « Tout », qui ouvre le mois précédent ; sur un mois à venir, « Report de novembre » avec « Estimé, novembre en cours ».
8. Ajouter une ligne « Ajouter » en fin de section sur le mois en cours, qui ouvre la feuille de prévision avec la nature de la section (`budget-detail-overlays.tsx`) ; le bouton flottant et ses identifiants `budget-add`, `budget-add-forecast`, `budget-add-activity` restent.
9. Supprimer `upcoming-banner.tsx` et poser le pied « Tu peux déjà pointer une prévision payée d'avance. » sous la liste d'un mois à venir.
10. Dans `transaction-row.tsx`, écrire « Imprévu · aujourd'hui » pour un mouvement hors prévision, avec la date existante.
11. Montants des lignes sans « CHF » (prévisions et mouvements) : le montant imprimé est le prévu (600 même dépassé), la devise reste dans le libellé lu par TalkBack ; les sous-titres de récurrence disent « Chaque mois » et « Une fois ». Tests dans `budget-line-row.spec.tsx` et `transaction-row.spec.tsx`.
12. Sous-titre « Lissé · 1’440 sur 12 mois » ou « Lissé · 2e mois sur 12 » : seulement si la ligne porte déjà le total et le rang du lissage ; sinon garder « Lissé » et écrire l'écart dans le commit.

### `5)` Mois à combler

> L'ocre monte en haut seulement quand le mois entier est à court.

1. Quand le disponible est négatif : `HeroAmount` sans surlignage, pas de note, légende « À combler ».
2. Remplacer la carte par un bouton secondaire « Couvrir avec mon épargne » sous la jauge, qui ouvre la feuille existante avec le même montant manquant.
3. Dans `withdrawal-gate.ts`, garder `shouldOfferWithdrawal` et retirer la mémoire de refus (`isWithdrawalDismissed`, `dismissWithdrawal`, clé `pulpe-savings-withdrawal-dismissed`) ; supprimer `tight-month-card.tsx` ; mettre `withdrawal-gate.spec.ts` à jour.

### `6)` Textes, tests d'écran et règle écrite

> Les nouveaux textes existent dans les quatre langues et le document de design suit.

1. Ajouter aux quatre catalogues : « pour %{count} jours » et « dans %{count} jours » (avec leurs pluriels), « À combler », « Couvrir avec mon épargne », « Report de %{month} » avec l'élision française (« d'octobre », « d'avril », « d'août »), « Ce qu'il te restait fin %{month} », « Estimé, %{month} en cours », le pied du mois à venir, « Aller à un autre mois », « Comparer mes comptes », « Afficher », « Tout voir », « Imprévu ».
2. Changer les valeurs : « Disponible prévu » pour le mois à venir, « Chaque mois » et « Une fois » pour `vocabulary.recurrence.fixed` et `one_off`, dans les quatre langues.
3. Retirer les textes de la carte supprimée, de la bannière du mois à venir et du filtre « Pointé » après avoir vérifié qu'ils n'ont pas d'autre appel.
4. Mettre à jour `budget-detail-screen.spec.tsx` (bannière, rails), `budget-line-row.spec.tsx`, `budget-detail-overlays.spec.tsx` et `phase5-budget-detail-i18n.spec.ts` (valeurs épinglées).
5. Dans `android/DESIGN.md`, réécrire la zone du haut (plus de carte blanche), le surlignage (un par écran, sur du texte) et les deux états de dépassement.
6. Dans le `CLAUDE.md` racine (ligne du vocabulaire, `AGENTS.md` en est le lien), écrire `fixed` → « Chaque mois » (web : « Mensuel ») et `one_off` → « Une fois » (web : « Ponctuel »).

### `7)` Preuves et commit

> Chaque planche de la phase a sa capture.

1. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
2. Capturer sous `evidence/phase-3/`, à côté du rendu de la planche : `Budget-mois`, `Budget-mois-previsions-depassees`, `Budget-mois-a-combler`, `Mois-futur`, `Mois-menu`, puis en sombre `Sombre-budget-mois`, `Sombre-budget-mois-previsions-depassees`, `Sombre-budget-mois-a-combler`.
3. Un commit local, sans pousser, dont le message dit les écarts.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Le chiffre du mois est surligné en clair et en sombre ; TalkBack lit le montant une seule fois ; les quatre tests de composants passent |
| 2    | La capture du mois en cours posée à côté de `Budget-mois` montre le mois et la période dans la barre, le chiffre seul, la note, la légende dessous, pas de carte blanche |
| 3    | La capture du menu posée à côté de `Mois-menu` montre les mêmes entrées dans le même ordre, plus « Rechercher » et « Suivi du budget » ; « Aller à un autre mois » ouvre un autre mois |
| 4    | Avec deux prévisions dépassées et un mois positif, la capture ressemble à `Budget-mois-previsions-depassees` et le chiffre reste surligné ; sous « À pointer », la ligne de report est là et ouvre le mois précédent ; `budget-details-selectors.spec.ts` passe |
| 5    | Avec un mois négatif en cours, la capture ressemble à `Budget-mois-a-combler` et le bouton ouvre « Couvrir avec mon épargne » ; sur un mois passé négatif, pas de bouton ; `withdrawal-gate.spec.ts` passe |
| 4 (ajout) | Aucune ligne de prévision ni de mouvement n'imprime « CHF » ; une dépense dépassée imprime son prévu ; les récurrences se lisent « Chaque mois » et « Une fois » ; la puce sélectionnée porte l'anneau vert de la planche (le texte de la tâche 4.2 disait « sans anneau » : la planche l'emporte) |
| 6    | `cd android && pnpm exec jest src/core/i18n --coverage=false` passe (égalité des catalogues comprise) ; en allemand, anglais et italien, aucun des nouveaux textes n'apparaît en français |
| 7    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les huit paires capture et planche existent ; les parcours `check-operation` et `add-operation` passent |
