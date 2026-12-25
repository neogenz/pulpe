---
status: done
---

# Instruction: Accueil, « À pointer » et Mouvements

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    └── src/
        ├── app/
        │   ├── (main)/(tabs)/(home)/home.tsx  ✏️
        │   └── (main)/(tabs)/(home,budgets,goals,templates)/budget/[id].tsx  ✏️
        ├── core/
        │   ├── i18n/
        │   │   ├── phase4-home-activity-i18n.spec.ts  ✏️
        │   │   ├── phase4-home-hero-i18n.spec.ts  ✏️
        │   │   ├── phase4-home-secondary-i18n.spec.ts  ✏️
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   └── ui/
        │       ├── bar-actions.spec.tsx  ✅
        │       ├── bar-actions.tsx  ✅
        │       ├── date-format.spec.ts  ✏️
        │       ├── date-format.ts  ✏️
        │       ├── fab-clearance.spec.ts  ✏️
        │       ├── filter-chip.spec.tsx  ✏️
        │       ├── filter-chip.tsx  ✏️
        │       ├── hero-amount.tsx  ✏️
        │       ├── ledger.tsx  ✏️
        │       ├── screen-app-bar.tsx  ✏️
        │       ├── section-header.spec.tsx  ✏️
        │       ├── section-header.tsx  ✏️
        │       ├── text-highlight.spec.tsx  ✏️
        │       ├── text-highlight.tsx  ✏️
        │       └── theme.ts  ✏️
        └── features/
            └── current-month/
                ├── balance-chart-scale.ts  ✏️
                ├── home-hero-presentation.spec.ts  ✏️
                ├── home-hero-presentation.ts  ✏️
                ├── home-presentation.spec.ts  ✏️
                ├── home-presentation.ts  ✏️
                ├── home-screen.spec.tsx  ✏️
                └── components/
                    ├── balance-trajectory-chart.spec.tsx  ✏️
                    ├── balance-trajectory-chart.tsx  ✏️
                    ├── home-hero-card.scrub.spec.tsx  ✏️
                    ├── home-hero-card.spec.tsx  ✏️
                    ├── home-hero-card.tsx  ✏️
                    ├── home-hero-skeleton.tsx  ✏️
                    ├── home-no-budget-view.tsx  ✏️
                    ├── home-start-card.tsx  ✏️
                    ├── home-todo-card.tsx  ✏️
                    ├── month-add-fab.tsx  ✅
                    ├── month-add-fab.spec.tsx  ✅
                    ├── month-page.tsx  ✏️
                    ├── movement-row.spec.tsx  ✅
                    ├── movement-row.tsx  ✏️
                    ├── movements-page.tsx  ✏️
                    ├── notification-prime-sheet.tsx  ✏️
                    ├── notification-prime-sheet.spec.tsx  ✅
                    ├── point-row.spec.tsx  ✏️
                    ├── point-row.tsx  ✏️
                    └── to-point-page.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test avec un mois en cours dans le plan, des lignes à pointer, des mouvements | L'Accueil s'ouvre | system |
| Happy path   | Ouvrir l'Accueil | « Novembre » et « Jour 10 sur 31 » centrés dans la barre, œil et avatar à droite ; chiffre centré sans carte, « à dépenser d'ici le … », « Tu es pile sur ton plan. » avec « pile sur ton plan » surligné, « Le calcul » ; courbe d'un bord à l'autre avec son aire ; carte « À faire » avec la note « commence par là » ; bouton d'ajout rond sans libellé | system |
| Happy path   | Toucher l'œil | Tous les montants sont masqués, comme sur `Accueil-masque` ; l'identifiant `home-amounts-toggle` répond | system |
| Happy path   | Faire glisser le doigt sur la courbe | La lecture au doigt marche comme avant | system |
| Happy path   | Toucher « N à pointer », puis pointer une ligne | « À pointer » s'ouvre avec son titre Poppins centré ; la ligne pointée porte la coche | system |
| Edge case    | Dépasser deux prévisions, mois positif | Pas de phrase d'état ; la ligne « 2 prévisions dépassées » est la première de « À faire », avec les noms en sous-titre | system |
| Edge case    | Rendre le mois négatif | Chiffre en ocre, « à combler d'ici le … », bouton « Couvrir avec mon épargne » qui ouvre le mois puis la feuille ; aire grise sous la courbe | system |
| Edge case    | Premier jour d'un premier mois | Point du jour et pointillé jusqu'à la fin de la période, sans aire ; carte « À faire » | system |
| Edge case    | Compte sans budget | L'écran ressemble à `Accueil-vide` | system |
| Edge case    | Première ouverture qui propose les rappels | Une feuille du bas, avec le titre et le texte de `Accueil-rappels` | system |
| Edge case    | Une simple dépense hors prévision, mois positif | La phrase d'état existante reste, sans surlignage | system |
| Edge case    | Allemand, puis taille de texte 2.0 | La phrase surlignée passe à la ligne sans que la bande déborde ; le chiffre de 78 ne sort pas de l'écran | system |
| Edge case    | `maestro test maestro/login-vault.yaml maestro/add-operation.yaml` | Les deux passent : `home-add-entry` et `home-account` existent toujours | cli |
| Teardown     | Supprimer les mouvements de test | Mois comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1)        Novembre           œil (L)│
│          Jour 10 sur 31               │
├──────────────────────────────────────┤
│ (2)        1’357.20 CHF               │
│    à dépenser d'ici le 24 novembre    │
│ (3)  Tu es ▓pile sur ton plan▓.       │
│              Le calcul ›              │
│ (4) ╱╲__╱▔▔╲___ · · · · · ·           │
│ 25 oct.      aujourd'hui      24 nov. │
├──────────────────────────────────────┤
│ (5)  À faire        commence par là ↙ │
│      7 à pointer                    › │
├──────────────────────────────────────┤
│ (6)  Derniers mouvements     Tout voir│
│                                   (7) │
└──────────────────────────────────────┘
```

1. Barre : le mois en Poppins et « Jour N sur M » dessous, centrés ; l'œil et l'avatar à droite.
2. Le chiffre : centré, grand, sans carte ni surlignage ; sa légende dessous.
3. La phrase d'état en Poppins, avec son morceau surligné, le seul de l'écran ; puis « Le calcul ».
4. La courbe touche les deux bords de l'écran : aire sous le trait réel, pointillé de tendance, point du jour, dates aux deux bouts.
5. « À faire » : des libellés sans phrases, et la note à la main tant qu'il reste une action.
6. Fonctions Android sans planche, gardées : « Derniers mouvements », « Préparer le mois suivant », la carte d'épargne faite.
7. Bouton d'ajout Material, rond, sans libellé, à sa place.

## Tasks to do

### `1)` Barre et haut de l'Accueil

> Le chiffre d'abord, à plat sur le papier.

1. Dans `home.tsx`, poser `NavTitle` (mois, « Jour N sur M ») sans flèche de retour, avec l'œil (`home-amounts-toggle`) et l'avatar (`home-account`) à droite.
2. Dans `home-hero-card.tsx`, sortir de `HeroZone`, retirer l'œil et le lien du haut, et composer, centré : `HeroAmount` à la taille de l'Accueil, « à dépenser d'ici le … », la phrase d'état au rôle Poppins SemiBold 20, « Le calcul ».
3. Garder la lecture au doigt et son geste `balance-scrub` ; adapter `home-hero-card.spec.tsx`, `home-hero-card.scrub.spec.tsx` et `home-hero-skeleton.tsx`.
4. Passer le bouton d'ajout de l'Accueil en bouton rond sans libellé, avec le même libellé d'accessibilité et l'identifiant `home-add-entry` ; dans `fab-clearance.spec.ts`, retirer `home.tsx` de la liste des boutons à libellé, dans le même commit.

### `2)` Surligner un morceau de phrase

> « pile sur ton plan » est surligné dans les quatre langues, même sur deux lignes.

1. Dans les quatre catalogues, baliser le morceau à surligner à l'intérieur de la phrase « dans le plan » (une balise de début et de fin, la même dans toutes les langues).
2. Étendre `text-highlight.tsx` : une fonction découpe la phrase balisée et rend le morceau comme un texte imbriqué à fond `highlight` ; TalkBack lit la phrase sans balise. Tests dans `text-highlight.spec.tsx` (phrase sans balise, balise en début, au milieu, en fin).
3. Dans `home-hero-presentation.ts`, rendre la phrase « dans le plan » avec sa balise ; les autres phrases ne changent pas. Adapter `home-hero-presentation.spec.ts` et `HeroVerdict` dans `hero.tsx`.
4. Juger à l'écran les coins et la hauteur de la bande sur deux lignes ; si le rendu s'écarte de la planche, l'écrire dans le commit avec une capture.

### `3)` Courbe bord à bord

> La courbe montre le mois qui s'écoule, sans cadre.

1. Dans `balance-trajectory-chart.tsx`, sortir la courbe des marges pour qu'elle touche les deux bords de l'écran.
2. Ajouter une aire sous le trait réel (couleur `highlight`), retirer le trait du plan, garder le pointillé de tendance et le point du jour.
3. Écrire « aujourd'hui » près du point avec `HandNote`, et les dates de début et de fin de période aux deux bouts, en texte sous le canevas comme aujourd'hui.
4. Mois à combler : aire grise, trait toujours en encre.
5. Premier jour d'un premier mois : dessiner le point du jour et le pointillé jusqu'à la fin de la période, sans aire.
6. Réécrire dans `balance-trajectory-chart.spec.tsx` les tests du trait de plan pour l'aire et la tendance.

### `4)` Deux états de dépassement

> Mêmes règles que le budget du mois.

1. Dans `home-hero-card.tsx`, ne pas afficher la phrase d'état quand des prévisions sont dépassées ou quand le mois est négatif.
2. Mois négatif : `HeroAmount` en ocre, « à combler d'ici le … », bouton secondaire « Couvrir avec mon épargne » qui ouvre le mois avec un paramètre de route, lu par `budget/[id].tsx` pour ouvrir la feuille existante.
3. Dans `home-todo-card.tsx`, placer la ligne des dépassements en premier ; dans `home-presentation.ts`, titre « N prévisions dépassées » et sous-titre les noms séparés par des virgules ; garder l'identifiant `home-todo-drift`.

### `5)` « À faire », écran sans budget, rappels

> Des libellés, pas des phrases.

1. Dans `home-todo-card.tsx`, rendre le sous-titre d'une ligne optionnel et retirer la phrase de la ligne « N à pointer » ; afficher `HandNote` « commence par là » près du titre quand la carte a au moins une ligne d'action, cachée de TalkBack.
2. Dans `home-start-card.tsx`, titre « À faire » avec la même note ; garder `home-start-card`, `home-start-add`, `home-start-point`.
3. Dans `home-no-budget-view.tsx`, suivre `Accueil-vide` ; garder `home-create-budget` et `home-other-template`.
4. Dans `notification-prime-sheet.tsx`, passer de la fenêtre centrée à une feuille du bas avec le titre et le texte de `Accueil-rappels`.
5. Garder « Derniers mouvements » (`recent-movements-section.tsx`), « Préparer le mois suivant » et `savings-done-card.tsx`, avec le titre de section Poppins, les lignes sans disque d'icône et le bouton à pilule.

### `6)` « À pointer » et Mouvements

> Les deux listes de l'Accueil suivent leurs planches.

1. Dans `month-page.tsx`, accepter `NavTitle` ; l'utiliser pour « À pointer » dans `to-point-page.tsx`, comme sur `A-pointer`.
2. Dans `to-point-page.tsx`, suivre la planche : sections, lignes avec anneau ou coche, bouton de comparaison des comptes.
3. Dans `screen-app-bar.tsx`, ajouter une forme « grand titre » : barre avec la flèche de retour seule, puis le titre au rôle Poppins ExtraBold 34 et sa légende dans le contenu ; les phases 5 et 10 la reprennent.
4. Dans `movements-page.tsx` et `movement-row.tsx`, suivre `Mouvements` : grand titre « Mouvements » et légende « %{month} · %{count} mouvements », filtres en pilules des planches, lignes sans disque d'icône, montant en Poppins, champ de recherche Material gardé.

### `7)` Textes, tests d'écran et règle écrite

> Les textes changés existent dans les quatre langues et le document de design suit.

1. Ajouter aux quatre catalogues : « Jour %{day} sur %{total} », « à dépenser d'ici le %{date} », « à combler d'ici le %{date} », « commence par là », « aujourd'hui », « %{count} prévisions dépassées » (avec ses pluriels), et les textes de `Accueil-rappels` et `Accueil-vide` qui diffèrent.
2. Retirer les clés devenues sans appel après vérification.
3. Mettre à jour `home-screen.spec.tsx`, `home-presentation.spec.ts`, `to-point-page.spec.tsx` et les trois tests `phase4-home-*-i18n.spec.ts`.
4. Dans `android/DESIGN.md`, réécrire la description de l'Accueil (chiffre centré sans carte, courbe bord à bord, « À faire ») et la règle du bouton d'ajout (rond, sans libellé).

### `9)` Écarts relevés en comparant les planches au code

> Ce que le plan ne disait pas et que les planches dessinent.

1. Courbe (`Main`) : hauteur 150, aire `highlight` à 62 % d'opacité sous le trait réel qui s'arrête au point du jour, trait réel en encre plus épais, tendance en pointillé gris rond, point plein de rayon 4.5 sans halo, « aujourd'hui » à la main près du point, « 25 oct. » et « 24 nov. » dans la courbe, aux deux bouts.
2. « À pointer » (`A-pointer`) : le solde pointé est à plat sur le papier (sans carte), son chiffre surligné avec la devise, l'ancien chiffre barré à côté ; « Comparer » court avec chevron ; plus de phrase sous la barre ; sections « Mouvements » (légende « 3 à pointer » à droite) et « Prévisions du mois » (compte à droite, plus de sous-titre) ; chevron en bout de ligne.
3. Mouvements (`Mouvements`) : filtre « Imprévus » (et non « Hors prévision »), pastille « Imprévu » sous le nom d'un mouvement hors prévision, coche dans la pastille sélectionnée, chevron en bout de ligne, en-têtes de jour sans majuscule d'étiquette.
4. Accueil sans budget (`Accueil-vide`) : la période sous le mois dans la barre (« 25 nov. au 24 déc. »), pas d'œil, carte avec disque, titre Poppins centré, tableau du modèle (libellés, montants Poppins), bouton « Créer le budget de décembre », lien « Partir d'un autre modèle ».
5. Rappels (`Accueil-rappels`) : titre « Je te fais signe ? » et texte « Le lundi matin, le récap de ta semaine. Le jour de paie, ton nouveau mois. », feuille du bas sans poignée (décision de plateforme).
6. Dates : la période sous un titre de mois s'abrège comme les planches (« 25 nov. au 24 déc. »).

### `8)` Preuves et commit

> Chaque planche de la phase a sa capture.

1. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
2. Capturer sous `evidence/phase-4/`, à côté du rendu de la planche : `Main`, `Accueil-debut`, `Accueil-vide`, `Accueil-masque`, `Accueil-rappels`, `Accueil-previsions-depassees`, `Accueil-a-combler`, `A-pointer`, `Mouvements`, puis en sombre `Sombre-accueil`, `Sombre-accueil-previsions-depassees`, `Sombre-accueil-a-combler`.
3. Un commit local, sans pousser, dont le message dit les écarts.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | La capture de l'Accueil posée à côté de `Main` montre le chiffre centré sans carte, le mois au centre de la barre, l'œil à côté de l'avatar, le bouton d'ajout rond |
| 2    | « pile sur ton plan » est surligné en français, allemand, anglais et italien ; sur deux lignes, la bande suit le texte ; TalkBack lit la phrase sans balise ; `text-highlight.spec.tsx` passe |
| 3    | La courbe touche les deux bords de l'écran, avec son aire, en clair et en sombre ; le premier jour ressemble à `Accueil-debut` ; `balance-trajectory-chart.spec.tsx` passe |
| 4    | Les captures ressemblent à `Accueil-previsions-depassees` et `Accueil-a-combler` ; le bouton ouvre le mois puis « Couvrir avec mon épargne » ; une simple dépense hors prévision garde sa phrase |
| 5    | « N à pointer » n'a plus de phrase ; la note apparaît et disparaît avec les lignes d'action ; les captures ressemblent à `Accueil-vide` et `Accueil-rappels` |
| 6    | Les captures ressemblent à `A-pointer` et `Mouvements`, grand titre Poppins compris ; `fab-clearance.spec.ts` passe |
| 7    | `cd android && pnpm exec jest src/core/i18n src/features/current-month --coverage=false` passe ; `android/DESIGN.md` décrit l'Accueil livré |
| 8    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les douze paires capture et planche existent ; les parcours `login-vault` et `add-operation` passent |
| 9    | Les captures de la courbe, de `A-pointer`, de `Mouvements`, d'`Accueil-vide` et d'`Accueil-rappels` ne montrent plus l'écart décrit ; les specs de `to-point-page`, `movements-page` et de la courbe passent |
