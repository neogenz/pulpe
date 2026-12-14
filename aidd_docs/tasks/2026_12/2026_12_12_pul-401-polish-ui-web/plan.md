---
objective: "Remettre un coup de propre sur toute l'interface web de Pulpe (desktop et mobile, clair et sombre) sans changer son identité : un design system Material 3 appliqué de façon cohérente, des animations et transitions courtes qui montrent ce qui change, et les défauts fonctionnels relevés pendant l'audit corrigés."
status: pending
---

# Plan : PUL-401 — Coup de propre de l'interface web (Material 3, desktop et mobile)

Source : [PUL-401](https://linear.app/pulpe/issue/PUL-401/coup-de-propre-de-linterface-web-audit-material-3-desktop-et-mobile). Audit du 12 décembre 2026 sur `origin/main` `037a616b0`, app lancée en local (base Supabase locale, compte seed avec 24 mois de budgets, comptes démo jetables pour les actions qui modifient les données), tous les écrans à 1440×900 et 390×844, en clair et en sombre, avec les transitions ralenties à 10 %. Grilles de lecture : skills `impeccable` (polish, critique, animate, audit) et `make-interfaces-feel-better`, règles de `frontend/DESIGN.md`.

Détail de chaque constat (observation, preuve, fichier:ligne, correction proposée, verdict du vérificateur) : [`audit.md`](./audit.md).

## En bref

- 95 constats relevés par 6 auditeurs (un par zone d'écrans), puis contre-vérifiés par 2 vérificateurs qui cherchaient à les réfuter dans le code et dans l'app : 90 retenus, dont 34 ajustés (gravité ou correction revue), 5 réfutés.
- Gravité des constats retenus : P0 1, P1 8, P2 54, P3 27.
- L'identité visuelle tient : palette sémantique, Manrope et DM Sans, navigation cohérente entre desktop et mobile, propriétaire du défilement bien aligné sur les breakpoints, accessibilité du shell soignée. Le travail est un coup de propre, pas une refonte.
- Les écarts viennent surtout de fondations incomplètes (poids typographiques M3 laissés par défaut, jetons de mouvement et de rayon contournés, composants Material peu réglés globalement) et d'un mouvement absent là où il aurait du sens (listes qui sautent, récompense de pointage jamais vue, transitions de page en double exposition).

## Phases

| # | Phase | Constats | Gravité max | Dépend de |
| - | ----- | -------- | ----------- | --------- |
| 1 | Correctifs fonctionnels relevés pendant l'audit | 6 | P0 | aucune |
| 2 | Fondations du design system | 24 | P1 | aucune |
| 3 | Mouvement et satisfaction | 15 | P1 | 2 |
| 4 | Cohérence des composants | 23 | P1 | 2 |
| 5 | Mode sombre et couleur sémantique | 9 | P2 | 2 |
| 6 | Mise en page écran par écran | 13 | P2 | 2, 4 |

La phase 1 peut partir tout de suite dans sa propre PR (petits correctifs ciblés, indépendants du reste). Les phases 2 à 6 forment le coup de propre ; la 2 passe en premier car elle corrige à la source une bonne part des écarts des phases suivantes.

## Phase 1 — Correctifs fonctionnels relevés pendant l'audit

Des défauts réels, pas du style : ils bloquent ou trompent. Chacun est petit et livrable seul, avant le reste.

| # | Correction | Constats | Gravité | Effort | Fichiers principaux |
| - | ---------- | -------- | ------- | ------ | ------------------- |
| 1.1 | Pages d'entrée sans défilement sur desktop : sur un portable (1366×768), « Créer mon compte » et la suite du formulaire sont hors écran et inatteignables à la souris | ENTRY-1 | P0 | S | `styles.scss`, `layout/auth-layout.ts`, `feature/maintenance/maintenance-page.ts`, `pattern/force-update/force-update-gate.ts` |
| 1.2 | Création de modèle : la page navigue vers des routes `/app/...` qui n'existent pas, l'utilisateur atterrit sur le tableau de bord après « Créer », « Retour » ou « Annuler » | TEMPLATESGOALS-1 | P1 | S | `feature/budget-templates/create/create-template-page.ts`, `app.routes.ts` |
| 1.3 | Erreur du détail d'un modèle : bloc rouge saturé, texte à 2.6:1 et bouton « Réessayer » invisible ; passer au `StateCard` comme le détail d'objectif | TEMPLATESGOALS-2 | P1 | S | `feature/budget-templates/details/template-detail.ts` |
| 1.4 | Tuile d'un mois en déficit : affiche « Disponible 5'825 CHF » en rouge sans signe ; libellé « Déficit » et signe moins, aussi pour le lecteur d'écran | budget-1 | P1 | S | `ui/calendar/month-tile.ts` |
| 1.5 | Mois passés en `opacity-60` : le texte passe sous le contraste AA | budget-2 | P1 | S | `ui/calendar/month-tile.ts` |
| 1.6 | Titre du mois tronqué (« Décembre ... ») et décentré sur mobile | budget-3 | P1 | S | `feature/budget/budget-details/budget-details-page.html` |

## Phase 2 — Fondations du design system

Réglages globaux faits une fois (thème Material, jetons, styles partagés). Ils corrigent d'un coup une grande partie des écarts vus écran par écran.

| # | Correction | Constats | Gravité | Effort | Fichiers principaux |
| - | ---------- | -------- | ------- | ------ | ------------------- |
| 2.1 | Échelle typographique M3 : les poids restent à 400 (display, headline, title), d'où des `font-bold` posés à la main qui divergent. Régler display 800 / headline 700 / title 600 avec `mat.theme-overrides`, un utilitaire unique pour le titre de page, `subhead-weight: 600` pour les titres de dialog | SHELL-SYSTEM-3, NETWORTH-SETTINGS-6, TEMPLATESGOALS-10 | P2 | M | `styles.scss`, `feature/current-month/current-month.ts`, `feature/budget/budget-list/budget-list-page.ts`, `feature/budget-templates/list/template-list-page.ts` |
| 2.2 | Focus visible sur tous les composants Material (items de menu, options, chips, onglets, toggles) avec `mat.strong-focus-indicators`, à la place du contour maison limité aux boutons et liens | SHELL-SYSTEM-2 | P2 | S | `styles.scss` |
| 2.3 | Jetons de mouvement complets : ajouter durée et courbe de sortie, déclarer `--ease-*` dans `@theme` (la classe `ease-emphasized` ne génère aucune règle aujourd'hui), remplacer la quarantaine de durées en dur, supprimer `transition-all`, animer les barres en `scaleX` | SHELL-SYSTEM-9, budget-9, dashboard-10 | P2 | M | `styles.scss`, `styles/vendors/_tailwind.css`, `ui/dashboard-hero/dashboard-hero.ts`, `feature/current-month/components/dashboard-savings-summary.ts` |
| 2.4 | Jetons de rayon utilisables en Tailwind (panel 16, card 24, hero 32) ; surface principale à 16 px au lieu de 12 (elle englobe des cartes plus arrondies qu'elle) ; migrer les `rounded-lg`/`rounded-xl` | SHELL-SYSTEM-4, TEMPLATESGOALS-9 | P2 | M | `layout/main-layout.ts`, `ui/error-alert/error-alert.ts`, `styles/vendors/_tailwind.css`, `styles.scss` |
| 2.5 | Finitions de base : lissage des polices, `text-wrap: balance` sur les titres et `pretty` sur les textes, nettoyage du CSS mort et des jetons non définis | NETWORTH-SETTINGS-11, SHELL-SYSTEM-13 | P2 | S | `styles.scss`, `styles/_base.scss`, `styles/vendors/_tailwind.css` |
| 2.6 | Boutons : hauteur 48 px réglée une fois dans `LoadingButton` (aujourd'hui 40 px, la classe `h-12` perd contre le jeton Material), CTA démo à 52 px, ombre du CTA principal qui ne s'applique jamais (sélecteur mort), couleurs de `mat-icon` ignorées, 9 spinners recodés dans les réglages | ENTRY-2, ENTRY-3, NETWORTH-SETTINGS-8 | P1 | M | `styles.scss`, `ui/loading-button/loading-button.ts`, `feature/welcome/welcome-page.ts`, `frontend/DESIGN.md` |
| 2.7 | Feuilles M3 : bottom sheet aux coins carrés sur téléphone, ombre M2 et sortie (375 ms) plus lente que l'entrée ; en-tête de feuille qui défile ; side sheet qui cumule glissement et zoom à l'ouverture puis disparaît en 75 ms | SHELL-SYSTEM-6, dashboard-6, SHELL-SYSTEM-7 | P2 | M | `styles/_dialogs.scss`, `styles/_reconcile-dialog.scss`, `feature/current-month/services/add-transaction-dialog.service.ts`, `feature/current-month/components/add-transaction-bottom-sheet.ts` |
| 2.8 | Snackbar et FAB : options par défaut uniques (57 appels réglés un par un, de 3 à 8 s), FAB stylé une seule fois avec `mat.fab-overrides` au lieu de 3 copies, FAB qui remonte quand un snackbar s'affiche sur mobile, mouvement du FAB sans rebond | SHELL-SYSTEM-11, dashboard-4, budget-10, TEMPLATESGOALS-12, TEMPLATESGOALS-17 | P2 | M | `core/core.ts`, `feature/settings/settings-page.ts`, `core/currency/form/stale-rate-notifier.ts`, `feature/current-month/current-month.ts` |
| 2.9 | Barre d'outils défilée : ombre grise M2 qui disparaît en sombre ; passer à un changement de ton de surface | SHELL-SYSTEM-5 | P3 | S | `layout/main-layout.ts` |
| 2.10 | Rail de navigation : survol qui remplit et zoome les icônes, toute la navigation qui s'atténue à chaque changement de page, `transition-all` | SHELL-SYSTEM-8 | P2 | S | `layout/main-layout.ts` |

Suite hors phase 2 (balayage à faire en phase 4) : la règle DESIGN.md sur les couleurs de `mat-icon` est encore enfreinte à une quinzaine d'endroits (`text-primary` sans `!` dans `settings-page.ts`, `whats-new-toast.ts`, `tags-settings-page.ts`, panneaux de répartition, `budget-detail-panel`, `create-template-form`), et `complete-profile-page.ts` garde un `h-12` mort sur un `matButton` (à remplacer par `pulpe-button-48`).

## Phase 3 — Mouvement et satisfaction

Ce qui rend l'app agréable au quotidien : chaque action doit montrer ce qui a changé, vite et sans effet gratuit. Durées 150 à 300 ms, sortie plus rapide que l'entrée, alternative sobre avec « réduire les animations ».

| # | Correction | Constats | Gravité | Effort | Fichiers principaux |
| - | ---------- | -------- | ------- | ------ | ------------------- |
| 3.1 | Transitions de page : aujourd'hui un fondu enchaîné du navigateur où les deux pages se superposent, même avec « réduire les animations ». Passer à un fondu rapide du seul contenu (sortie ~100 ms, entrée ~200 ms avec 8 px de montée), sans déformation de la boîte, coupé en mouvement réduit | SHELL-SYSTEM-1, NETWORTH-SETTINGS-4, TEMPLATESGOALS-6, ENTRY-6, budget-8 | P2 | M | `styles.scss`, `core/core.ts`, `feature/budget/budget-details/components/budget-items-container.ts`, `feature/budget/budget-details/components/budget-grid/budget-grid.ts` |
| 3.2 | Entrée et sortie des éléments de liste avec `animate.enter` / `animate.leave` d'Angular 22 (aucune utilisation aujourd'hui) : classes partagées, appliquées aux listes qui changent sur place (prévisions, mouvements, objectifs, modèles, comptes) | SHELL-SYSTEM-10, TEMPLATESGOALS-5, NETWORTH-SETTINGS-3 | P2 | M | `styles.scss`, `feature/current-month/components/dashboard-recent-transactions.ts`, `feature/savings-goals/list/*`, `feature/net-worth/components/net-worth-groups.ts` |
| 3.3 | Récompense de pointage enfin visible : fondu croisé de l'icône, halo réutilisé depuis la récompense existante, la ligne attend la fin de la récompense puis se replie en hauteur pour que les voisines glissent au lieu de sauter | dashboard-3, budget-4 | P1 | M | `feature/current-month/components/dashboard-unchecked-forecasts.ts`, `styles.scss`, `ui/check-reward/check-reward.directive.ts`, `feature/budget/budget-details/components/budget-items-container.ts` |
| 3.4 | Ouvertures, replis et étapes de guides : « Aller plus loin » qui saute, groupes du patrimoine sans transition, guides en dialog qui sautent d'une étape à l'autre | dashboard-15, NETWORTH-SETTINGS-5 | P2 | M | `feature/current-month/current-month.ts`, `styles.scss`, `feature/net-worth/components/net-worth-intro-dialog.ts`, `feature/net-worth/components/separated-guide-dialog.ts` |
| 3.5 | Progression des objectifs : barre remplie au premier affichage en `scaleX` (le moment fort de la page manque), graphique de projection qui rejoue son dessin après coup | TEMPLATESGOALS-16, TEMPLATESGOALS-7 | P2 | S | `feature/savings-goals/detail/savings-goal-detail-page.ts`, `feature/savings-goals/detail/components/goal-projection-chart.ts`, `feature/savings-goals/detail/components/goal-projection-chart.config.ts` |
| 3.6 | Onboarding : quitter `@angular/animations` (déprécié, seul usage de l'app) et respecter « réduire les animations » ; recoupe PUL-176 | ENTRY-7 | P2 | S | `feature/complete-profile/complete-profile-page.ts`, `feature/complete-profile/components/onboarding-live-preview.ts` |

## Phase 4 — Cohérence des composants

Un même élément doit avoir le même aspect partout. On réutilise les composants partagés de `ui/` et `pattern/` au lieu des copies locales.

| # | Correction | Constats | Gravité | Effort | Fichiers principaux |
| - | ---------- | -------- | ------- | ------ | ------------------- |
| 4.1 | Montants : règle Stable Amount partout (chiffres tabulaires, unité en retrait, même précision sur un même écran, pas de « .00 » forcé) ; une même prévision affiche un autre chiffre et un autre libellé selon desktop ou mobile | NETWORTH-SETTINGS-2, TEMPLATESGOALS-11, budget-7, budget-6 | P2 | M | `feature/net-worth/net-worth-page.ts`, `feature/net-worth/components/net-worth-asset-row.ts`, `feature/net-worth/components/net-worth-section.ts`, `feature/net-worth/detail/asset-detail-page.ts` |
| 4.2 | États vide, chargement et erreur : blocs faits main avec icônes agrandies, à remplacer par `StateCard` et des squelettes ; un spinner en caractère braille | dashboard-11, budget-14, NETWORTH-SETTINGS-9, ENTRY-11, ENTRY-13 | P2 | M | `feature/current-month/components/dashboard-next-month.ts`, `feature/current-month/components/dashboard-future-projection-chart.ts`, `feature/current-month/components/dashboard-history-chart.ts`, `feature/current-month/components/dashboard-savings-summary.ts` |
| 4.3 | Une seule recette pour les en-têtes de section et les « cartes de lignes » (copiées 6 fois, construites de 3 façons), y compris l'espace triplé au-dessus de « Ce que j'ai » | dashboard-16, NETWORTH-SETTINGS-7, TEMPLATESGOALS-8, NETWORTH-SETTINGS-1 | P2 | M | `feature/current-month/components/dashboard-unchecked-forecasts.ts`, `feature/current-month/components/dashboard-recent-transactions.ts`, `feature/current-month/components/dashboard-savings-summary.ts`, `feature/current-month/components/dashboard-next-month.ts` |
| 4.4 | Actions destructives : « Supprimer » rempli en rouge est l'action dominante des pages de détail ; le passer dans un menu, garder le rouge pour la confirmation, prévenir avant qu'un modèle utilisé ne mène à « suppression impossible » | TEMPLATESGOALS-3 | P1 | M | `feature/budget-templates/details/template-detail.ts`, `feature/budget-templates/details/components/template-empty-state.ts`, `feature/savings-goals/detail/savings-goal-detail-page.ts` |
| 4.5 | Champs de formulaire et recherche : trois styles de recherche, champs mélangés dans un même formulaire, flèches natives sur le champ montant, sélecteur de langue lourd style M2, champ PIN générique | dashboard-2, budget-12, dashboard-12, ENTRY-14, ENTRY-15 | P2 | M | `feature/current-month/components/add-transaction-form.ts`, `styles/_reconcile-dialog.scss`, `feature/budget/budget-list/create-budget/templates-list.ts`, `feature/budget/budget-list/search-transactions-dialog/search-transactions-dialog.ts` |
| 4.6 | Budget du mois : formes et chips mélangées sur une même ligne, en-têtes numériques du tableau mal alignés, carte « Informations du budget » technique avec des `!important` | budget-11, budget-13, budget-18 | P2 | M | `feature/budget/budget-details/components/budget-table/budget-tag-filter.ts`, `feature/budget/budget-details/components/budget-grid/budget-grid-card.ts`, `feature/budget/budget-details/components/budget-grid/budget-grid.ts`, `styles/_chips.scss` |
| 4.7 | Overlays mobiles et dialogs d'ajout et d'édition qui divergent | budget-15 | P2 | M | `feature/budget/budget-details/budget-line/create/dialog.ts`, `feature/budget/budget-details/budget-line/edit/dialog.ts`, `feature/budget/budget-details/budget-details-dialog.service.ts`, `feature/budget/budget-list/budget-list-page.ts` |

## Phase 5 — Mode sombre et couleur sémantique

Le mode sombre suit le système (pas de bascule dans l'app). Les couleurs gardent leur sens : revenu bleu, dépense ambre, épargne verte, rouge rare.

| # | Correction | Constats | Gravité | Effort | Fichiers principaux |
| - | ---------- | -------- | ------- | ------ | ------------------- |
| 5.1 | Revenu qui perd son bleu en sombre ; pills financières déséquilibrées (conteneur ambre bien plus pâle) | dashboard-1, budget-17 | P2 | S | `styles/_financial-colors.scss` |
| 5.2 | Graphiques qui gardent l'ancien thème après un changement clair/sombre ; recoupe PUL-161 | dashboard-13 | P2 | S | `feature/current-month/components/dashboard-history-chart.ts`, `feature/current-month/components/dashboard-future-projection-chart.ts`, `core/theme/theme.service.ts` |
| 5.3 | Graphique d'objectif : ligne cible en ambre dépense et projection en bleu revenu, couleurs empruntées à d'autres sens | TEMPLATESGOALS-4 | P2 | S | `feature/savings-goals/detail/components/goal-projection-chart.config.ts`, `feature/savings-goals/detail/components/goal-projection-chart.ts`, `feature/savings-goals/detail/savings-goal-detail-page.ts` |
| 5.4 | Carte d'entrée plus sombre que la page (effet de trou), séparateur d'année presque noir en clair et blanc vif en sombre | ENTRY-8, TEMPLATESGOALS-14 | P2 | S | `styles.scss`, `feature/savings-goals/detail/components/goal-month-timeline.ts` |
| 5.5 | Jetons Pulpe au lieu des jetons Material bruts dans le patrimoine ; or « early adopter » hors palette, bannière démo annoncée comme alerte ; thème du tour guidé (spotlight non concentrique, états invisibles en sombre) | NETWORTH-SETTINGS-12, SHELL-SYSTEM-14, dashboard-8 | P2 | M | `feature/net-worth/net-worth-page.ts`, `feature/net-worth/components/net-worth-section.ts`, `styles/_financial-colors.scss`, `app.routes.ts` |

## Phase 6 — Mise en page écran par écran

Les ajustements propres à un écran, une fois les fondations en place.

| # | Correction | Constats | Gravité | Effort | Fichiers principaux |
| - | ---------- | -------- | ------- | ------ | ------------------- |
| 6.1 | Entrée : en-tête partagé (cinq styles de titre aujourd'hui), étape 3 de l'onboarding cassée et progression affichée deux fois, rythme lâche entre champs, petites cibles tactiles, étape 1 mobile sans action collante | ENTRY-4, ENTRY-5, ENTRY-9, ENTRY-10, ENTRY-12 | P2 | L | `feature/auth/login/login.ts`, `feature/auth/enter-vault-code/enter-vault-code.ts`, `feature/auth/reset-password/reset-password.ts`, `feature/maintenance/maintenance-page.ts` |
| 6.2 | Tableau de bord : noms coupés sur téléphone (la colonne montant réserve 112 px), lignes du héros à plus de 100 caractères et carte d'épargne flottante sur desktop | dashboard-14, dashboard-17 | P3 | S | `feature/current-month/components/dashboard-unchecked-forecasts.ts`, `feature/current-month/components/dashboard-recent-transactions.ts`, `ui/dashboard-hero/dashboard-hero.ts`, `feature/current-month/components/dashboard-savings-summary.ts` |
| 6.3 | Liste des budgets : pas de point d'arrivée après création, mois courant enfoui sur mobile | budget-16 | P2 | M | `feature/budget/budget-list/budget-list-page.ts`, `ui/calendar/year-calendar.ts` |
| 6.4 | Objectifs et modèles : cartes d'objectif sans progression et ~270 px par carte sur mobile, page de création au double gouttière et champs étirés à 1200 px, petits écarts (deux jeux d'icônes, emoji dans certains titres) | TEMPLATESGOALS-13, TEMPLATESGOALS-15, TEMPLATESGOALS-18 | P2 | L | `feature/savings-goals/components/savings-goal-card.ts`, `shared/src/calculators/savings-goal-progress`, `feature/budget-templates/create/create-template-page.ts`, `feature/budget-templates/create/components/create-template-form.ts` |
| 6.5 | Patrimoine mobile : actions de l'en-tête renvoyées seules sur une ligne | NETWORTH-SETTINGS-10 | P2 | S | `feature/net-worth/net-worth-page.ts`, `styles.scss` |
| 6.6 | Page `/design-system` : en faire le vrai catalogue de référence, elle a dérivé de l'usage réel | SHELL-SYSTEM-12 | P3 | M | `feature/design-system/design-system-page.ts`, `app.routes.ts` |

## Phase 7 — Vérification et documentation

- Captures avant/après aux mêmes tailles (1440×900, 1366×768, 390×844), en clair et en sombre, pour chaque écran touché.
- Captures de mouvement (`impeccable motion-capture`) en normal et en « réduire les animations » pour les transitions de page, les feuilles, le pointage et les listes, relues par l'agent `impeccable-motion-reviewer`.
- `impeccable detect` sur `frontend/projects/webapp/src`, puis les contrôles du projet (`pnpm quality`, tests unitaires, e2e) sur le HEAD final.
- `frontend/DESIGN.md` mis à jour : section Motion (jetons de durée et de courbe, entrée et sortie de liste, transition de page, mouvement réduit), rôles de rayon Tailwind, règle des actions destructives.

## Décisions à valider avant l'implémentation

| Décision | Proposition | Pourquoi |
| -------- | ----------- | -------- |
| Animations de liste | Introduire `animate.enter` / `animate.leave` d'Angular 22 avec deux classes partagées, seulement sur les listes qui changent sur place | C'est la voie native d'Angular 22 (aucune dépendance), et c'est ce qui manque le plus au ressenti : aujourd'hui tout apparaît et disparaît d'un coup |
| Transition de page | Fondu rapide du seul contenu, coupé en mouvement réduit, à la place du fondu enchaîné du navigateur | Le fondu actuel superpose les deux pages pendant 250 ms ; la règle « seul le contenu participe à la View Transition » reste tenue |
| Bouton Supprimer des pages de détail | Dans un menu « ⋮ », rouge réservé au bouton de confirmation | Règle « une seule action principale » de `DESIGN.md` et rouge rare ; le même motif existe déjà sur les lignes de modèle |
| Découpage des PR | Une PR « phase 1 » (bugs) tout de suite, puis une PR par phase pour la suite | Des PR relisibles, et les bugs n'attendent pas le reste |

## Hors périmètre

- Landing, iOS, Android, nouvelles fonctionnalités.
- Bascule de thème dans l'app (le thème suit le système, aucun constat ne la demande).
- Page 404 dédiée : l'adresse inconnue renvoie aujourd'hui au tableau de bord ; à décider à part.

## Non vérifié pendant l'audit

Parcours OAuth Apple/Google réels, consentement MCP avec une vraie demande, formulaire de nouveau mot de passe avec un lien valide, erreur et blocage du PIN, mode maintenance réel, largeurs tablette 600 à 960 px, Safari et Firefox (Chromium headless seulement), profil de performance image par image, dialog de fusion des tags (elle n'existe pas : la page tags est en lecture seule). La cause du retour en haut de page après un pointage n'a pas été reproduite (constat réfuté, à surveiller).

## Reportés après revue de la phase 4

Non traités en phase 4, à reprendre dans une phase suivante : précision des montants du panneau de détail, de la méta des lignes patrimoine et de la page détail d'un compte (4.1) ; avertissement « modèle utilisé » avant suppression (4.4) ; états vides patrimoine et connexions, mcp sans demande, lien de réinitialisation invalide, double retour forgot-password, spinner enter-vault (4.2) ; flèches natives d'amount-input, dialogue de recherche globale, sélecteur de langue /welcome (4.5, ENTRY-14 à décider par Maxime) ; ordre des champs et aide des tags de l'édition de ligne (4.7) ; icône de menu et style des lignes pointées (budget-6) ; helper partagé de précision des montants.

## Reportés après revue de la phase 6

Non traités en phase 6 : étape 3 de l'onboarding qui quitte encore le monde halo pour le panneau du layout principal, seule la double progression est corrigée, le déplacement de route attend le go de Maxime (ENTRY-5) ; progression sur les cartes d'objectifs, la liste n'a pas le montant épargné et demande un changement d'API (TEMPLATESGOALS-13) ; emoji de tête restant dans le titre du détail de modèle et dans le dialogue de propagation, et icônes d'en-tête de groupe à unifier avec les pastilles et la grille du budget (TEMPLATESGOALS-18) ; unité CHF de l'aperçu en direct encore à la taille du chiffre (ENTRY-12) ; action « Ouvrir » du snackbar de création et libellé de Planifier sous xl (budget-16). Les lignes 6.1 et 6.4 du tableau ne sont donc que partiellement faites.
