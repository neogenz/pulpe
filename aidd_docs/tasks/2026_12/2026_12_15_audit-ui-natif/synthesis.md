# Audit UI/UX des apps iOS et Android : synthèse

Demande : faire le tour de tous les écrans iOS et Android (dialogs, sélecteurs, transitions, menus, onboarding, champs) pour voir ce qui rend l'interface « un peu fade et random », et viser une app belle, agréable et très finie, avec du code standard et idiomatique sur chaque plateforme.

Ce document est la synthèse. Le détail des 739 constats est dans [`audit.md`](./audit.md), la liste des 1 809 éléments d'interface recensés dans [`inventory.md`](./inventory.md). Ce n'est pas encore un plan d'implémentation : chaque phase retenue aura le sien.

## Méthode et limites

- `origin/main` `a2a08ab6d`, 15 décembre 2026. 18 lecteurs (9 zones par plateforme) ont lu chaque fichier d'interface en entier, avec `DESIGN.md`, `ios/DESIGN.md`, `android/DESIGN.md` et les grilles des skills `impeccable` et `make-interfaces-feel-better`.
- Vu à l'écran sur les vraies apps (backend local, compte de test) : 11 écrans iOS (bienvenue, connexion, code, dialog de clé, Accueil haut et bas, Budgets, détail d'un mois, ajout d'une dépense, Objectifs et son introduction, Patrimoine et son introduction) et 3 écrans Android (bienvenue, connexion et code, Accueil). Mode clair seulement.
- Contre-vérifié par une seconde lecture du code, tous confirmés : `ANDROID-GOALS-TEMPLATES-01` (le champ est recréé à chaque chiffre), `IOS-ENTRY-05` (nouveau code demandé une seule fois), `IOS-BUDGET-LIST-02` (l'année est réinitialisée à chaque retour sur la liste), `IOS-ACCOUNT-07` (la ligne « Mot de passe » n'est pas conditionnée au mode de connexion), `IOS-SYSTEM-01` (toasts de 3 secondes, aucune annonce VoiceOver), `ANDROID-SYSTEM-01` (Paper calcule 7 x `roundness`, soit 56 dp).
- Non fait : contre-vérification des 733 autres constats (l'audit web PUL-401 l'avait faite pour tous), mode sombre, grandes polices, transitions filmées, parcours complet des écrans secondaires. Les constats marqués « À vérifier dans l'app » dans `audit.md` attendent cette vérification, qui se fera au moment de corriger.

## En bref

| | Éléments recensés | Constats | P0 | P1 | P2 | P3 |
| - | - | - | - | - | - | - |
| iOS | 958 | 362 | 0 | 40 | 224 | 98 |
| Android | 851 | 377 | 1 | 42 | 247 | 87 |

- Le seul P0 : sur Android, dans le simulateur de plan d'un objectif, le champ « Même montant chaque mois » se vide après chaque chiffre, donc on ne peut pas saisir 200 (`ANDROID-GOALS-TEMPLATES-01`).
- La discipline de base est réelle : presque aucune valeur en dur, chiffres tabulaires, cibles de 44 pt, Dynamic Type soigné, vocabulaire cohérent. Le problème n'est pas la rigueur, c'est ce qu'elle produit à l'écran.

## Pourquoi c'est « random »

1. **Les échelles n'ont jamais été taillées.** Sur iOS : 17 rayons, 12 courbes d'animation plus 12 ressorts écrits à la main, 71 styles de texte, 19 opacités, 5 recettes de carte, 6 looks de champ, 5 modèles d'état vide. Tout est un token, donc le lint passe, et l'écran a quand même l'air assemblé de pièces. Sur Android, 9 rayons différents à l'écran parce que le réglage `roundness: 8` de Paper se multiplie partout (dialogs à 56 dp, deux fois les feuilles).
2. **L'ancien design est encore là.** iOS : bannière d'erreur à liseré (27 usages), feuille « mois précédent » et « solde réalisé » en vert forêt, cartes au rayon 30, polices de montant de l'ancienne version. Les écrans principaux sont migrés à environ 85 %, les états et les feuilles secondaires beaucoup moins.
3. **La même chose est refaite par écran.** iOS : quatre écrans de code avec quatre en-têtes, trois boutons retour dessinés à la main, deux introductions (Objectifs en plein écran, Patrimoine en feuille) avec deux boutons « Plus tard » et deux puces « Exemple » différents. Android : le même montant en Roboto 16 sur l'Accueil et en Manrope 17 dans le budget, trois façons de confirmer une suppression.
4. **Trois mondes visuels à l'entrée d'iOS** : bienvenue vert forêt, connexion mi-forêt mi-papier, code sur papier. Android n'a aucune surface de marque.
5. **Défauts vus à l'écran sur iOS** : le bouton « + » flottant recouvre des montants et le bouton « Nouvel objectif » ; le détail d'un mois a son propre « + » (voulu dans le code, `BudgetDetailsView.swift:292`) alors que `ios/DESIGN.md` le dit masqué sur les pages poussées ; le titre de page disparaît sans passer dans la barre, l'avatar flotte sur les lignes en défilant.

## Pourquoi c'est « fade »

1. **Tout est dans la même teinte.** Page, feuille, carte, fond creusé, séparateur et bord de champ sont à un contraste de 1.05 à 1.7 les uns des autres en clair (1.03 à 1.25 en sombre). La hiérarchie repose sur l'encre seule, et un tiers des petits textes fait 11 ou 12 pt ou passe sous le contraste AA.
2. **Plus aucune surface ne porte la marque.** La refonte V2 suit le principe écrit sur le canevas « Pulpe iOS — Refonte » : « Le vert agit, l'encre se lit, un seul + pour ajouter ». Appliqué partout, il donne des écrans d'encre sur papier. Accueil, Budgets, détail du mois et Objectifs ouvrent tous sur la même carte blanche « libellé + gros montant », identique aux cartes de liste en dessous. La forêt et Manrope s'arrêtent à la porte de l'app connectée. La règle « deux zones » du `DESIGN.md` racine (zone d'émotion sur une surface de marque profonde) dit pourtant l'inverse.
3. **Pas d'image propre.** Chaque moment fort (mois vide, objectif atteint, comparaison juste, hors ligne, mise à jour) est un pictogramme dans un disque vert pâle et une phrase grise.
4. **Les chiffres ne sont pas montrés.** L'année est un nombre et une phrase, un objectif est une barre de 5 pt, un compte n'a pas de courbe, le diagramme du patrimoine est une image fixe d'un seul vert.
5. **Le mouvement n'a pas de signature.** Lancement = pictogramme, spinner gris, coupe franche. Pointer une ligne, le geste central de l'app, n'a aucune animation sur Android. Les feuilles Android montent avec leur voile sombre collé. Aucun élément ne voyage d'une liste vers son détail.
6. **La couche des états est la plus faible.** Bouton désactivé dessiné pour un style sur quatre, chargement sur voile noir, erreurs en gris iOS d'origine avec « Oups », toasts de 3 secondes jamais lus par VoiceOver, succès sans retour.

## Règles de design qui se contredisent (à trancher)

- **Héros** : `DESIGN.md` racine demande une surface de marque profonde en haut de l'écran ; `ios/DESIGN.md` et les planches V2 d'Android demandent une carte blanche sur papier (principe « l'encre se lit »). En plus, le héros livré est plus pauvre que sa propre spécification : `ios/DESIGN.md` décrit une surface menthe sans carte, un graphique de 120 pt et deux métriques, le code livre une carte blanche, 96 pt et aucune métrique (`IOS-HOME-21`, `IOS-HOME-01`).
- **Cartes iOS** : trois grammaires autorisées en même temps (rayon 22 avec ombre, carte de ligne, `FormCard` rayon 18 avec bordure).
- **Plancher de 13 pt** : la règle l'impose, les tokens fournissent 11 et 12 pt et les écrans les utilisent.
- **Mouvement** : « ressorts doux, zéro rebond » avec un amortissement inférieur à 1, qui rebondit par définition, et trop lent pour un appui.
- **Rouge** : sur Android l'erreur et la suppression définitive s'écrivent en ambre, la couleur des dépenses (13 confirmations sur 14).
- **Feuilles Android** : interdites de poignée et de glissement, donc la feuille la plus utilisée (34 formulaires) ne suit pas le doigt.
- **Titre de page iOS** : la règle dit barre de navigation native, le code met un titre de 34 pt dans le contenu et vide la barre.

## Trois directions possibles

| | Ce que ça change | Coût | Risque |
| - | - | - | - |
| A. Resserrer | Tailler les échelles, finir la migration V2, réparer états et accessibilité. Même look, cohérent. | Faible | L'app reste calme et plate : règle le « random », peu le « fade » |
| B. Papier et forêt (recommandée) | A, plus : une surface de marque pour le héros des écrans clés, un cran de contraste, Manrope sur les titres, un langage d'illustration, des graphiques là où il y a des chiffres, trois moments animés (lancement, pointage, objectif atteint) | Moyen | Amende le principe « l'encre se lit » de la V2 : l'encre reste pour les listes, le haut de l'écran devient une surface de marque |
| C. Nouveau monde visuel | Nouvelle palette et nouvelle identité, maquettes d'abord | Élevé | Refaire ce que la V2 vient de faire, sur trois plateformes |

La direction se choisit sur maquette : le canevas « Pulpe iOS — Refonte » a une nouvelle page « v3 · Direction (proposition) » avec l'Accueil actuel (A) et l'Accueil « papier et forêt » (B) côte à côte, sans toucher aux planches V1 et V2. C n'est pas maquettée : il faudrait d'abord un brief.

### Accueil iOS : direction retenue le 2026-12-16

Après une vingtaine de maquettes, la direction B telle que décrite ci-dessus est abandonnée pour l'Accueil (un fond de marque seul était un recoloriage). Ce qui est retenu, page « v3 · Accueil retenu » du canevas :

- Le chiffre centré, sans carte, sur un haut teinté menthe quand le plan est tenu et sur papier nu quand il est dépassé. Titre « Novembre » petit et centré, « Jour 10 sur 31 » dessous.
- Une phrase d'état sous le chiffre (« Tu es pile sur ton plan. » ou « 108.70 de moins que ton plan de 1’357.20 »), l'ocre sur le montant seulement. Aucun aplat orange.
- Le graphique gardé, bord à bord, sous le texte : il montre le mois qui s'écoule, il n'explique rien. Trait vert forêt presque noir, jamais le vert des boutons.
- Dessous, l'ordre actuel de l'app est conservé : la carte « À faire » d'abord (c'est l'action qui suit la consultation), puis les mouvements. Les tuiles d'enveloppes entre les deux sont une proposition.
- Clair et sombre dessinés ; iPhone Duo dessiné fermé (même écran, plus large) et ouvert (le mois à gauche, « À faire » à droite).

Reste ouvert : le seuil d'écart à partir duquel le vert s'en va, la formulation de la phrase d'écart (non testée), la place de la barre d'onglets sur l'écran ouvert du Duo, Android. Les règles Paper Canvas et Home Ledger de `ios/DESIGN.md` devront être réécrites pour ce héros sans carte. Rien n'est vérifié sur appareil.

### Quatre onglets iOS : direction retenue le 2026-12-16

Page « v3 · Feutre retenu : hybride sur les quatre onglets » du canevas. Comparée à la version sans feutre avec les règles d'impeccable et un avis externe sur captures : le feutre gagne sur l'Accueil, perd sur Modèles, d'où un mélange.

- Quatre compositions différentes, pas un gabarit répété : Accueil (chiffre centré et courbe), Budgets (grille des douze mois), Objectifs (tuiles qui se remplissent), Modèles (liste simple). Un même gabarit partout rendait les onglets indistinguables.
- Des libellés, pas de phrases : une phrase ne reste que si elle dit ce que l'écran ne montre pas.
- Le feutre marque un état ou l'élément en cours, jamais un décor : « pile sur ton plan » surligné, novembre entouré à la main, courbe de l'Accueil tracée au feutre, note « commence par là » affichée seulement s'il reste quelque chose à pointer. Le total des Objectifs est surligné aussi : choix de Maxime, contre la règle « l'accent ne sert qu'à l'action, la sélection et l'état ».
- Les marques de données restent nettes : barre d'engagement, vagues menthe des tuiles, pastille « Par défaut ». Le feutre sur une barre fine a été essayé sur le budget du mois et écarté le 2026-12-17 : un surligneur est un geste de texte, sur une barre de 10 points il bave.
- Haut du budget du mois, version préférée le 2026-12-17 (« annoté ») : le mois passe dans la barre de navigation, le total reste seul en grand et surligné, une note à la main « pour 21 jours » remplace « jour 10 sur 31 » (mois en cours seulement), et le reste de la jauge prend le vert du surligneur. Écartés : le calcul posé (répète les totaux des sections) et la carte des engagements recommandée par Astra 6.3 xhigh (descend la liste de 120 points).
- La ligne « Report d'octobre » garde ce que l'app affiche déjà (`SectionRolloverRow`) : pastille grise avec flèche de retour à la place du rond, ligne « Ce qu'il te restait fin octobre », chevron. Sans la pastille, la ligne ressemble à une ligne qui a perdu son rond. Trois états dans la liste : rond vide à pointer, coche pointé, pastille grise calculé par l'app.
- Sur le budget du mois, une ligne pointée porte une coche tracée à la main, seule, à la place du rond ; le mot « pointé » disparaît de la ligne. La coche posée sur le rond resté visible est écartée (jugée cheap). C'est un seul tracé sans filtre, pour qu'il se dessine tel quel des deux côtés : une `Shape` SwiftUI sur iOS (l'app a déjà `ProgressBarShape`), un `Path` Skia sur Android (Skia 2.6.2 est installé, pas `react-native-svg`). Tracé dans une boîte de 24 : `M5.6 12.7 C7 14 8.6 16 9.9 18.4 C12.2 13.4 15.3 9.2 19.4 5.6`, trait de 2 points, bouts ronds.
- Fond papier `#F7F6F3`, surligneur `#C2F3B5` repris de la landing. Poppins pour les titres et tous les montants, SF pour le reste : la règle « Manrope pour les titres et les montants » de `DESIGN.md` est à réécrire pour iOS si cette direction est codée.
- Plan dépassé : plus de surlignage, l'écart en ocre souligné d'un trait de feutre, courbe grise. Sombre : jetons sombres de l'app, surligneur `#2E6B3C` sous texte clair.

Sur Budgets, la grille des douze mois est retenue ; la grande carte « Novembre » seule est écartée, parce qu'elle disait « 11 mois sur 12 » sans montrer lequel manque.

Mesuré le 2026-12-16 : Poppins, tel que servi par Google Fonts, n'a pas de chiffres à largeur fixe. En gras à la taille 100, le 1 fait 37.6 de large et le 4 fait 67.7, et `tabular-nums` n'y change rien. Décision : Poppins reste sur tous les montants. L'écart entre deux montants alignés à droite reste sous 2 points pour les décimales courantes (.20, .50, .90) et monte à 10 points dans le pire cas (.11 face à .44). L'app affiche déjà les montants ronds sans décimales (`Formatters.amountFormatter`, `wholeNumber`), donc les points ne s'alignent pas aujourd'hui non plus. Passer les lignes en SF à chiffres fixes est écarté : cela ne corrigeait que cet écart mineur. À vérifier au moment de coder : les 119 `.monospacedDigit()` de l'app n'auront sans doute plus d'effet avec Poppins, à contrôler sur les chiffres qui changent sous le doigt (grand champ de saisie, disponible de l'Accueil).

Reste ouvert : la façon de dessiner les traits tremblés en SwiftUI (filtre SVG dans les maquettes), les grandes tailles de texte, le plan dépassé en sombre, le bouton + face à « Nouvel objectif », les écrans de détail, Patrimoine, Android.

## Ordre proposé

Les phases 1 à 4 valent quelle que soit la direction. La 5 est celle qui répond au « fade » et dépend du choix ci-dessus.

| # | Phase | iOS | Android | Gravité max | Dépend de |
| - | - | - | - | - | - |
| 1 | Correctifs fonctionnels relevés pendant l'audit | 13 | 12 | P0 | aucune |
| 2 | Fondations : échelles taillées (rayons, cartes, texte, contraste), ancien design retiré | 24 | 20 | P1 | règles tranchées |
| 3 | États et accessibilité : désactivé, chargement, erreur, vide, toasts, cibles, grandes polices | 88 | 81 | P1 | 2 |
| 4 | Mouvement : quatre courbes nommées, transitions de racine, feuilles, chiffres, retours haptiques | 28 | 43 | P1 | 2 |
| 5 | Identité et moments forts : héros, graphiques, illustrations, lancement, pointage, widgets | 53 | 52 | P1 | direction choisie |
| 6 | Écran par écran : composants, idiomes de plateforme, textes | 156 | 169 | P1 | 2, 3 |

Ce classement est fait par catégorie de constat. Il sert à voir les volumes ; le découpage fin se fera dans le plan de chaque phase. Effort annoncé par les lecteurs : environ 75 % de constats de moins d'une heure, 22 % d'une demi-journée, 3 % d'un jour ou plus.

## Pour rejouer l'audit dans les apps

- iOS : schéma `PulpeLocal` compilé avec la signature locale. Sans signature (`CODE_SIGNING_ALLOWED=NO`), le Keychain refuse l'accès (-34018) et l'app affiche « Connexion impossible ». « Patrimoine » se force avec `defaults write app.pulpe.ios pulpe.feature_flags.net_worth -bool YES` dans le simulateur.
- Android : APK release avec l'environnement `development` de `eas.json` et `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth`, `adb reverse` sur les ports 3000 et 54321, langue par `cmd locale set-app-locales app.pulpe.android --locales fr-CH`.
- Les fichiers bruts des lecteurs (JSON par zone, notes de mouvement, bilan des fondations) sont dans `.audit-ui-natif/` à la racine du worktree, exclu de git.
