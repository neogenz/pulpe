---
objective: "L'app iOS affiche les 106 écrans validés de la direction « feutre hybride », en clair et en sombre, sans changer un seul calcul."
status: implemented
---

# Plan: Refonte de l'interface iOS, direction « feutre hybride »

Source: canevas « Pulpe iOS — Écrans validés » (https://claude.ai/artifact/Ny4NqoSDEkZWQxYcmxWckZ, 106 planches et leur note de règles, version du 18 décembre 2026) ; constats de l'audit dans [`synthesis.md`](../2026_12_15_audit-ui-natif/synthesis.md). Code lu sur `origin/main` `e9de9265b`.

La direction en une phrase : fond papier, titres et montants en Poppins, le reste en SF, un seul surlignage par écran et toujours sur du texte, une coche tracée à la main pour une ligne pointée, des barres et des jauges nettes, l'ocre en haut de l'écran seulement quand le mois entier est à court.

## Phases

| #   | Phase        | File                         | Depends on |
| --- | ------------ | ---------------------------- | ---------- |
| 1   | Fondations : papier et Poppins | [`phase-1.md`](./phase-1.md) | none |
| 2   | Coche à la main et jauge deux tons | [`phase-2.md`](./phase-2.md) | 1 |
| 3   | Budget du mois : haut annoté et deux états de dépassement | [`phase-3.md`](./phase-3.md) | 1, 2 |
| 4   | Accueil : chiffre centré, courbe bord à bord, deux états | [`phase-4.md`](./phase-4.md) | 1, 2, 3 |
| 5   | Budgets, Objectifs, Modèles et leurs détails | [`phase-5.md`](./phase-5.md) | 1, 2, 3 |
| 6   | Onboarding et montants sans cadre | [`phase-6.md`](./phase-6.md) | 1, 2, 3, 4 |
| 7   | Écrans restants, sombre, accessibilité, règles écrites, contrôles | [`phase-7.md`](./phase-7.md) | 1, 2, 3, 4, 5, 6 |

## External sources

| URL   | What it settled   |
| ----- | ----------------- |
| https://developer.apple.com/documentation/swiftui/applying-custom-fonts-to-text | Une police embarquée se déclare dans `UIAppFonts`, se demande par son nom PostScript, et retombe sur la police système sans erreur si elle est introuvable ; SwiftUI ne fabrique pas de gras |
| https://developer.apple.com/documentation/swiftui/font/monospaceddigit() | Si la police n'a pas de chiffres à largeur fixe, `monospacedDigit()` ne change rien |
| https://github.com/google/fonts/tree/main/ofl/poppins | Poppins est distribuée en fichiers statiques, une graisse par fichier, sans police variable |
| https://raw.githubusercontent.com/itfoundry/Poppins/master/OFL.txt | Poppins est sous licence SIL Open Font License 1.1 |
| https://developer.apple.com/documentation/swiftui/textrenderer | Un `TextRenderer` remplace le dessin d'un texte, disponible depuis iOS 17 : il peut dessiner la bande de surlignage derrière un morceau de phrase, retour à la ligne compris |
| https://developer.apple.com/documentation/swiftui/text/customattribute(_:) | Un morceau de `Text` se marque avec un attribut que le `TextRenderer` retrouve, depuis iOS 17 |

## Impact

| Category                                           | Verdict and evidence | Handled in         |
| -------------------------------------------------- | -------------------- | ------------------ |
| runtime | Poppins n'est pas dans le dépôt : `ios/Pulpe/Resources/Fonts` ne contient que `Manrope-VariableFont_wght.ttf`. Une police introuvable retombe sur la police système sans erreur, donc seul un test d'enregistrement la rend visible. Le widget compile `Pulpe/Shared/Styles` (`ios/project.yml`) et ne charge que les polices de son propre bundle | 1 |
| runtime | Poppins n'a pas de chiffres à largeur fixe (mesuré le 16 décembre 2026, voir la synthèse) : les 120 `.monospacedDigit()` de l'app n'auront plus d'effet. Non vérifié à l'écran sur les chiffres qui changent sous le doigt | 1 |
| runtime | L'app est traduite en quatre langues (`Localizable.xcstrings` : français source, allemand, anglais, italien, 2 139 clés, 71 avec des formes de pluriel). Chaque texte nouveau demande ses trois traductions, et son pluriel s'il porte un nombre. Tenue des textes allemands, plus longs : non vérifiée | 3, 4, 5, 6, 7 |
| runtime | Limites de taille imposées par les contrôles : `DesignTokens.swift` fait 481 lignes pour une alerte SwiftLint à 500 (`ios/.swiftlint.yml`, lancé avec `--strict`) ; `BudgetDetailsProjector.swift` fait 339 lignes pour une limite de 350 (`BudgetDetailsArchitectureTests`) | 2, 3 |
| runtime | Les contrôles automatiques ne tournent que sur les PR qui visent `main` (`.github/workflows/ci.yml`, `pull_request: branches: [main]`) : une PR par phase vers la branche de refonte ne serait pas contrôlée | 1, 7 |
| regression | Aucun test par capture d'écran (aucune dépendance de ce type dans `ios/project.yml`). Tests qui épinglent le design : `TypographyTests` (sept noms Manrope), `HeroContrastTests`, `HomeHeroCardTests` (trois tests sur le trait du plan), `SavingsWithdrawalCardGateTests`, `BudgetListPresentationTests` (phrase de récapitulatif), `SpreadExistingPresentationTests` (sous-titre de période), `ContextualCreationUITests` (affirme qu'un premier mois n'a pas de courbe). Tests d'interface accrochés aux libellés « À pointer » et « Pointé » et aux identifiants `budgetDetailHeroAmount`, `budgetCheckedFilter-*`, `home-balance-chart`, `homeProjectedBalanceAmount`, `homeTodoDrift`, `budgetMonthRow-*`, `closedMonthsToggle`, `savingsGoalDeadlineDate`, `savingsGoalDeadlineRange`, `savingsGoalProgressCard`, `savingsGoalTargetProgressBar`, `reconcileTotal`. Risque : la phase 1 change l'aspect de tous les écrans d'un coup. Filet : captures de référence avant et après, identifiants et libellés d'accessibilité gardés | 1, 3, 4, 5, 7 |
| architecture | Aucune couche nouvelle, aucun calcul modifié (`BudgetFormulas` intact). Six composants partagés ajoutés (`HandTick`, `TextHighlight`, `HeroAmount`, `HandNote`, `NavTitle`, `HandRing`), deux retirés (`TightMonthCard`, `CurrencyField`), une valeur ajoutée à l'état d'écran du mois (total des dépassements). Non vérifiable avant le code | 2, 3, 5, 6 |
| documentation | `ios/DESIGN.md` décrit l'inverse sur quatre règles (Paper Canvas, One Ledger, Hero Flat, Home Ledger) et cite Manrope 17 fois ; `DESIGN.md` à la racine impose Manrope et des chiffres tabulaires sur toutes les plateformes ; `aidd_docs/memory/design.md` résume ces règles ; `ios/.impeccable/surfaces/pulpewidget.md` cite Manrope | 1, 2, 3, 4, 7 |

## Rules

| Rule   | Why it applies |
| ------ | -------------- |
| En cas d'écart entre ce plan ou le code existant et une planche validée, la planche gagne ; l'écart est dit dans la PR | Décision du 18 décembre 2026, répétée sur la courbe, le report, les titres de barre et les tuiles |
| Au début de chaque phase, fusionner `origin/main` dans la branche de refonte ; un commit par phase validée | La branche vit plusieurs semaines pendant que `main` avance (138 commits iOS en 30 jours) |
| Aucune valeur en dur : tout passe par `DesignTokens` ou `Color+Pulpe` (`ios/DESIGN.md`, No Magic Values) | Chaque couleur, taille et épaisseur nouvelle devient un jeton avant d'être utilisée |
| Les jetons nouveaux vont dans un fichier d'extension `DesignTokens+…`, pas dans `DesignTokens.swift` | Ce fichier est à 19 lignes de l'alerte SwiftLint, qui fait échouer le contrôle |
| Aucun fichier du détail d'un mois au-dessus de 350 lignes (`BudgetDetailsArchitectureTests`) | Le calcul ajouté au projecteur va dans un fichier d'extension de `Projection/` |
| Composants partagés d'abord (`ios/CLAUDE.md`) | La coche, le surlignage, le grand chiffre et la note vivent dans `Shared/Components`, jamais redessinés par écran |
| `project.yml` est la seule source des réglages, avec `xcodegen generate --use-cache` (`ios/CLAUDE.md`) | Les polices s'ajoutent là ; les deux `Info.plist` sont régénérés |
| Pas de `Capsule().fill` hors `PulpeChip` (SwiftLint `no_adhoc_capsule_chip`) | Le surlignage et la jauge sont des formes dédiées |
| Cible de 44 points sur le bouton, pas sur le libellé (`.claude/rules/03-frameworks-and-libraries/swiftui-hit-areas.md`) | La coche garde sa zone de 44 points autour d'un dessin de 28 |
| Ni calcul ni tri dans les vues du détail d'un mois (SwiftLint `no_formula_in_view_body`, `no_collection_ops_in_view_body`) | Le total des dépassements se calcule dans le projecteur |
| Une phrase traduite ne se découpe pas en morceaux recollés (`HeroVerdictPresentation.swift`) | Le morceau à surligner est balisé à l'intérieur de la phrase entière |
| L'ocre dit « dépassé », le rouge supprime, l'épargne n'est jamais une alerte (`DESIGN.md`) | Le mois à combler s'écrit en ocre, le bouton d'épargne reste neutre |
| Voir chaque nouveau test échouer une fois ; `-only-testing` peut sélectionner zéro test et afficher un succès (`aidd_docs/memory/testing.md`, `ios/CLAUDE.md`) | Lire le nombre de tests exécutés, pas seulement `TEST SUCCEEDED` |
| Captures et vidéos sous `evidence/`, jamais suivies par git (`aidd_docs/memory/testing.md`) | Les captures de référence y vont |

## Decisions

| Decision   | Why   |
| ---------- | ----- |
| Toute la refonte vit sur la branche `feat/ios-refonte-feutre`, avec une seule PR en brouillon vers `main`, prête à la fin de la phase 7 ; le plan et l'audit sont son premier commit | `main` n'est pas bloqué pendant plusieurs semaines, les utilisateurs reçoivent la refonte d'un coup, et chaque push est contrôlé sans toucher au pipeline |
| Poppins en quatre fichiers statiques, un rôle typographique par nom PostScript, sans `.weight()` | Il n'existe pas de Poppins variable chez Google Fonts et SwiftUI ne fabrique pas de gras |
| Manrope sort d'iOS dès la phase 1 ; Android, web et landing ne bougent pas | Plus aucun rôle iOS ne l'utilise : garder le fichier ferait croire qu'il sert encore |
| Les marques à la main sont des tracés fixes (`Shape`), sans filtre de tremblement | Ce filtre n'existe pas en SwiftUI, et un tracé fixe se redessine tel quel sur Android |
| Le titre en Poppins dans la barre du haut est un composant `NavTitle` placé au centre de la barre, sur les cinq écrans où les planches dessinent un titre de barre (Accueil, mois, objectif, modèle, « À pointer ») ; les autres écrans poussés gardent le titre système en SF. Étendu pendant les phases : `NavTitle` sert aussi aux feuilles de formulaire (`SheetFormContainer`) et à la page d'une prévision | Le titre système ne porte pas de légende, et changer l'apparence globale de la barre toucherait 53 écrans d'un coup |
| Le morceau surligné d'une phrase est balisé dans le texte de chaque langue et dessiné par un `TextRenderer` | La phrase reste une seule clé traduite, et la bande suit le morceau même s'il passe à la ligne |
| La coche change dans `PointCircle` et dans le guide du rapprochement, qui redessine le même rond. Étendu pendant les phases : la coche tracée sert aussi à la carte du mois d'un objectif, à l'écran de fin d'onboarding et au toast | Ce sont les deux seuls endroits de l'app qui dessinent l'état pointé |
| Les widgets ne suivent que la police ; leur rond plein reste | Ils ne sont pas dessinés dans le document validé |
| Le haut d'un mois à combler porte un bouton, sans « Plus tard » | C'est l'état validé : la carte `TightMonthCard` et sa mémoire de refus disparaissent |
| La ligne « Report de … » s'affiche dans Revenus sous « À pointer » comme sous « Tout », et c'est elle qui ouvre le mois précédent | Le haut validé ne porte plus cette ligne, et « À pointer » est le filtre par défaut : sans cela le report et son lien disparaîtraient |
| Sur l'Accueil, la phrase d'état ne disparaît que si des prévisions sont dépassées ou si le mois est à combler ; les autres phrases existantes (« il te reste moins que prévu », « À ce rythme… », premier mois) restent, sans surlignage. Renversé en phase 4 pour la phrase de premier mois : elle disparaît | Seul « pile sur ton plan » est dessiné ; retirer les autres laisserait un écart sans explication à l'écran |
| La courbe de l'Accueil perd son trait de plan et gagne une aire sous le trait réel | C'est la planche validée ; les trois tests du trait de plan sont réécrits |
| Le premier jour d'un premier mois dessine le point du jour et le pointillé jusqu'à la fin de la période, sans aire | C'est la planche « Accueil, premier jour » : le plan est déjà une donnée, tracé en pointillé comme la tendance des autres jours ; l'assertion contraire de `ContextualCreationUITests` est inversée, et la page ne saute plus quand la courbe arrive le deuxième jour |
| Sur Budgets, la grille remplace le bloc « Mois clos » : un mois clos s'ouvre par sa case | La grille montre déjà les douze mois avec leur reste ; garder la liste repliée dirait deux fois la même chose |
| Sur Objectifs, seuls les objectifs en cours deviennent des tuiles ; « En pause » et « Atteints » restent en liste | Seule la tuile d'un objectif en cours est dessinée |
