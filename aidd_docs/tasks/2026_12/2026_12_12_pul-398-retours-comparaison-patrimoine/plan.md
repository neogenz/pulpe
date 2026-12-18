---
objective: "Sur web puis iOS et Android, la comparaison « Comparer avec mes comptes » garde ses coches réversibles sans changer d'écran toute seule, son bouton et son choix « J'ai / Je dois » sont lisibles, les trois guides (comparaison, Mon patrimoine, comptes séparés) partagent un cadre avec Retour, Rejouer et swipe mobile et racontent les exemples validés par Maxime, le menu d'un compte explique compte par défaut, Archiver et Supprimer avec annulation, et le `DESIGN.md` racine porte la règle des montants d'exemple, les 33 critères de PUL-398 étant prouvés sur les trois plateformes avant un seul merge."
status: in-progress
---

# Plan: PUL-398 — Retours comparaison et Mon patrimoine : coches réversibles, cadre commun des guides, nouveaux exemples, menu d'un compte

Source: PUL-398 (https://linear.app/pulpe/issue/PUL-398) (Linear fait foi). Suite de PUL-388 et PUL-396 (PR neogenz/pulpe#989). Branche `fix/pul-398-retours-comparaison-patrimoine`, partie de `origin/main` `037a616b0` (2026-12-12).

## Phases

| # | Phase | File | Depends on |
| - | ----- | ---- | ---------- |
| 1 | Prototype animé des scènes des 3 guides, validé par Maxime avant tout code de guide (ARRÊT) | [`phase-1.md`](./phase-1.md) | none |
| 2 | Web : bouton « Comparer avec mes comptes », toggle « J'ai / Je dois », coche réversible sans saut automatique (règle `comparisonScreen` + jumeau Swift) | [`phase-2.md`](./phase-2.md) | 1 |
| 3 | Web : cadre commun `ui/step-guide` (Retour, points, bouton principal, Passer, Rejouer) et passage des 3 guides dessus, contenus inchangés | [`phase-3.md`](./phase-3.md) | 1 |
| 4 | Web : section « Montants d'exemple » du `DESIGN.md` racine et nouveaux contenus validés des 3 guides | [`phase-4.md`](./phase-4.md) | 1, 3 |
| 5 | Web : menu d'un compte (fenêtre compte par défaut animée, badge bouton, sous-textes Archiver / Supprimer, annulation de l'archivage) | [`phase-5.md`](./phase-5.md) | 1 |
| 6 | Web : vérification complète, revue indépendante, PR brouillon et test de Maxime sur l'aperçu Vercel (ARRÊT) | [`phase-6.md`](./phase-6.md) | 2, 3, 4, 5 |
| 7 | iOS : mêmes critères, cadre `StepGuide` avec swipe, coches réversibles, contenus, menu d'un compte | [`phase-7.md`](./phase-7.md) | 6 |
| 8 | Android : mêmes critères, cadre `StepGuide` avec swipe, coches réversibles, contenus, menu d'un compte | [`phase-8.md`](./phase-8.md) | 6 |
| 9 | Vérification finale multiplateforme, revue indépendante du lot, prêt pour le merge unique | [`phase-9.md`](./phase-9.md) | 7, 8 |

**Ordre et arrêts.** Les phases s'exécutent dans l'ordre du tableau. La phase 1 s'arrête jusqu'à la validation de Maxime : aucune autre phase ne démarre avant, car il y valide aussi les scènes (phases 3 et 4) (les questions Q1 à Q4 sont déjà tranchées, voir plus bas). La phase 6 s'arrête jusqu'à ce que Maxime valide l'aperçu Vercel : iOS et Android ne démarrent qu'après. Ses retours pendant les arrêts entrent dans le lot (nouvelle tâche dans la phase concernée, ou phase ajoutée avant la phase 9).

**Commit par phase.** Chaque phase validée se termine par un commit local unique de l'agent qui l'implémente (Conventional Commits, scope de la plateforme), sans push. Le push et la PR brouillon n'ont lieu qu'en phase 6, sur le feu vert explicite de Maxime ; les commits des phases 7 à 9 sont poussés sur la même PR, de nouveau sur son feu vert. Un seul merge, quand les trois plateformes sont prêtes.

**Taille.** `AGENTS.md` (« Past ~300 net LOC, stop and propose 2-3 alternatives ») : chaque phase dont le diff net dépasse ~300 lignes hors tests et traductions s'arrête et propose un découpage avant de continuer.

**Critères d'acceptation, copiés de PUL-398.** Les textes entre guillemets sont exacts. CA20 à CA25 et CA27 portent la version validée par Maxime sur le prototype de la phase 1, le 2026-12-12.

**Bouton (web)**

* **CA1** Budget du mois courant, 1280×800 et 375×812 : le bouton « Comparer avec mes comptes » a la largeur de son icône et de son libellé, centré horizontalement sous les pastilles. Rien d'autre ne bouge dans la page.

**Toggle J'ai / Je dois**

* **CA2** Étape 1, ligne tapée à la main : le choix est un `mat-button-toggle-group` au rendu identique à celui de `asset-form-dialog.ts` (coche visible sur l'option choisie, fond de sélection standard). Plus aucune classe `has-checked:bg-financial-expense-light` ni `segmentClass` dans `reconcile-accounts-step.ts`.
* **CA3** Option choisie reconnaissable sans la couleur (coche), en thème clair et sombre ; contraste texte / fond ≥ 4.5:1 dans les deux thèmes ; clavier : Tab atteint le groupe, flèches ou Espace changent l'option ; lecteur d'écran : rôle radio et état coché annoncés.
* **CA4** Les lignes issues de Mon patrimoine gardent leur pastille en lecture seule (inchangé).

**Coche réversible, sans saut automatique**

* **CA5** Taper une suggestion non cochée la coche sur le serveur immédiatement (comportement actuel). La ligne reste à sa place dans la liste, affichée cochée.
* **CA6** Retaper une ligne cochée pendant cette comparaison la décoche sur le serveur. « Dans Pulpe, déjà pointé », l'écart et le compteur « X trouvés » se recalculent.
* **CA7** Les éléments déjà cochés avant l'ouverture de la fenêtre ne sont jamais proposés au décochage.
* **CA8** Sur l'écran des suggestions, l'écran ne change plus tout seul, même quand l'écart tombe à 0 ou qu'il ne reste plus aucune suggestion non cochée.
* **CA9** Avant toute coche pendant cette comparaison, les boutons restent ceux d'aujourd'hui (« Laisser comme ça », « Aucun … ne correspond »). Dès qu'une ligne a été cochée pendant cette comparaison : quand un écart reste, « Continuer » devient le seul bouton rempli et « Aucun … ne correspond » devient un bouton texte ; à écart 0, il ne reste que « C'est bon, pareil des deux côtés » (rempli) et « Laisser comme ça ». « Continuer » et « C'est bon, pareil des deux côtés » mènent à l'écran que `comparisonScreen` calcule une fois la liste quittée (matched, smallGap, salaryEarly, largeGap, moreOnAccounts).
* **CA10** Fermer la fenêtre garde les coches et décoches faites. Un échec serveur annule l'état affiché de cette ligne et montre le message d'erreur existant.
* **CA11** Chaque ligne est un `role="checkbox"` dont `aria-checked` suit l'état réel ; après une coche ou une décoche, le focus reste sur la ligne.
* **CA12** Les lignes d'un mois précédent (comptes séparés, `#checkEarlier`) suivent CA5 à CA11.

**Cadre commun des guides**

* **CA13** Un composant de la couche `ui/` (aucun `inject()` de service applicatif, entrées / sorties seulement) est utilisé par `pattern/reconcile-accounts/reconcile-guide.ts`, `feature/net-worth/components/net-worth-intro-dialog.ts` et `feature/net-worth/components/separated-guide-dialog.ts`. Les trois ne gardent plus leurs propres points d'étape ni bouton de navigation. Le lint des frontières de couches passe.
* **CA14** « Retour » apparaît en bas à gauche à partir de la scène 2, jamais sur la scène 1. Il ramène à la scène précédente et y rejoue son animation.
* **CA15** Une icône « Rejouer » (nom accessible « Rejouer l'animation ») apparaît au-dessus de l'illustration, en haut à droite, à gauche de « Passer » ou « Plus tard » quand le guide en affiche un, une fois l'animation de la scène terminée. Elle ne recouvre jamais l'illustration, même sur un téléphone court (375×548) où l'illustration remplit son cadre. Elle rejoue l'animation de la scène courante sans changer de scène. Avec `prefers-reduced-motion: reduce`, l'icône n'apparaît pas et la scène montre son état final.
* **CA16** Les points d'étape restent non cliquables, avec « Étape N sur M » pour les lecteurs d'écran, sur les trois guides (y compris le guide Patrimoine, dont les points sont aujourd'hui `aria-hidden`). « Passer » reste sur chaque scène où il existe aujourd'hui ; le guide Patrimoine garde « Plus tard » sur les slides 1 et 2.
* **CA17** Comportements conservés : ouverture automatique à la première visite sur l'appareil, « ? » relance depuis la scène 1, Échap et clic à côté gardent leur effet actuel par guide, plein écran sur téléphone.
* **CA18** Aucun débordement ni texte coupé à 1280×800, 1280×720, 390×664, 375×560 et 375×548 (cas des PR #965 et #969), en français et en allemand (textes les plus longs).
* **CA19** iOS et Android (au portage) : mêmes contrôles ; swipe vers la gauche = scène suivante, vers la droite = scène précédente, rien vers la droite sur la scène 1. Pas de swipe sur le web.

**Contenu du guide de comparaison**

* **CA20** Scène 1, titre « Pulpe et ta banque doivent dire pareil ». Illustration : Banque 1'000, Pulpe « Déjà pointé » 1'000, coche verte. Texte : « Tout ce que tu pointes dans Pulpe est déjà passé sur ton compte. Les deux totaux sont donc égaux. »
* **CA21** Scène 2, titre « Un écart ? Pulpe te montre d'où il vient ». Illustration : Banque 900, Pulpe « Déjà pointé » 1'000 ; « Essence 100 », non cochée, apparaît puis se coche ; 900 des deux côtés. Texte : « Souvent, c'est une dépense pas encore pointée. Tu la pointes ici, c'est réglé. »
* **CA22** Scène 3, titre « Carte de crédit : le débit arrive plus tard ». Illustration : « Restaurant 100 » payé par carte et coché, Pulpe 800, Banque 900 ; une ligne « Carte de crédit · Je dois 100 » s'ajoute, avec dessous « Restaurant, pas encore sorti du compte » (EN « Restaurant, not out of the account yet », DE « Restaurant, noch nicht vom Konto abgegangen », IT « Ristorante, non ancora uscito dal conto ») qui relie la carte à l'achat pointé côté Pulpe ; 800 des deux côtés. Texte : « Tu as pointé un achat payé par carte, mais il n'est pas encore sorti de ton compte en banque. Ajoute ta carte en Je dois avec ce montant. » Légende lecteur d'écran : « Exemple : tu as pointé le restaurant de 100 CHF payé par carte. Côté banque, il n'est pas encore sorti du compte : Pulpe affiche 800 CHF, ta banque 900 CHF. Tu ajoutes ta carte de crédit en Je dois, 100 CHF : 800 CHF des deux côtés. » Bouton final « Comparer maintenant ».
* **CA23** Étape 1, sous « Combien as-tu aujourd'hui ? » : « Le plus simple : compare le jour de ta paie, juste après le débit de ta carte. »

**Contenu du guide Patrimoine**

* **CA24** Slide 1 : Compte courant 4'000, Compte épargne 1'000, Voiture 5'000, total 10'000 ; titre et texte actuels inchangés. Slide 2 : moins un crédit de 3'000, fortune nette 7'000 ; titre, texte et légende actuels inchangés. Le compte s'appelle « Compte épargne » (DE « Sparkonto ») pour ne pas porter le nom de la ligne de budget « Épargne ».
* **CA25** Slide 3, titre « Pointer déplace l'argent », texte « Ton épargne de 1'000 CHF est prise sur ton compte courant et versée sur ton compte épargne. Quand tu la pointes, Pulpe fait ce mouvement. » (EN « Checking it off moves the money » / « Your savings of 1'000 CHF are taken from your current account and paid into your savings account. When you check them off, Pulpe makes this move. », DE « Abhaken bewegt das Geld » / « Deine Ersparnis von 1'000 CHF wird von deinem Bankkonto genommen und auf dein Sparkonto eingezahlt. Wenn du sie abhakst, führt Pulpe diese Bewegung aus. », IT « Spuntare sposta i soldi » / « Il tuo risparmio di 1'000 CHF è prelevato dal tuo conto corrente e versato sul tuo conto risparmio. Quando lo spunti, Pulpe fa questo movimento. »). La phrase « Ta banque affiche un autre montant ? Tape le nouveau. » passe à la fin du texte de la slide 1. Illustration, version retenue par Maxime le 2026-12-15 : en haut « Mon budget · décembre » à gauche et l'étiquette « Exemple » à droite, comme sur les slides 1 et 2 ; la ligne « Épargne 1'000 CHF » avec sa case, « À pointer » sous le nom puis « Pointé » une fois cochée. Un trait descend de la ligne jusqu'à « Mon patrimoine », avec le sous-titre « Soldes avant pointage », qui devient « Soldes après pointage » (EN « Balances before checking » / « Balances after checking », DE « Salden vor dem Abhaken » / « Salden nach dem Abhaken », IT « Saldi prima della spunta » / « Saldi dopo la spunta »), puis se sépare en deux vers les comptes. Le libellé est entre le trait et la fourche, pas posé dessus : un sous-titre long (DE, EN sur téléphone) ne cache jamais le trait. Dessous, deux cartes côte à côte, « Pris sur · Compte courant » et « Versée sur · Compte épargne », avec un − ou un + sur l'icône du compte, le solde, et sous le solde l'étiquette du montant qui bouge : −1'000 (vrai signe moins, entourée d'un trait, texte et trait au moins 4.5:1 sur la carte en clair comme en sombre) ou +1'000 (verte). Plus de badge « Par défaut » ni de champs « Pris sur » / « Versée sur » dans la zone budget. Animation, une étape à la fois : la case se coche et « Pointé » remplace « À pointer » ; le trait se colore, puis la fourche ; les signes et les étiquettes −1'000 / +1'000 apparaissent ; les deux soldes passent ensemble de 4'000 à 3'000 et de 1'000 à 2'000, et le sous-titre devient « Soldes après pointage ». L'état final, aussi celui du mouvement réduit, se comprend seul : case cochée, « Pointé », soldes après, −1'000 et +1'000. La case du dessin ne se coche pas à la main : la scène est masquée au lecteur d'écran, qui lit la légende, et Rejouer relance l'animation. Légende lecteur d'écran : « Exemple : dans ton budget de décembre, ton épargne de 1'000 CHF est prise sur ton compte courant et versée sur ton compte épargne. Tu la pointes : dans Mon patrimoine, le compte courant perd 1'000 CHF et passe de 4'000 CHF à 3'000 CHF, le compte épargne gagne 1'000 CHF et passe de 1'000 CHF à 2'000 CHF. » Titre et texte validés par Maxime le 2026-12-14, illustration le 2026-12-15.

**Textes et montants**

* **CA26** Tous les nouveaux textes existent en FR, EN, DE et IT, sur les trois plateformes. Les textes français passent `slopcheck --strict` avec zéro BLOCK.
* **CA27** Les montants des trois guides respectent la section « Montants d'exemple » du `DESIGN.md` racine, qui existe avec les règles et sources du §9. La limite de 3 ou 4 montants se compte sur les montants affichés à l'écran, même identiques. Exception assumée : la slide 3 de « Mon patrimoine » (CA25) affiche 5 montants à la fois dans son état final (l'épargne 1'000, les soldes 3'000 et 2'000, les étiquettes −1'000 et +1'000), parce que l'avant, l'après et ce que chaque compte perd ou gagne sont justement ce qu'elle explique ; tous restent à un seul chiffre non nul, sans retenue. Montants validés du guide des comptes séparés : disponible 4'000, compte commun 3'000, loyer 2'000, ta part 1'000 (compte 3'000 → 1'000 → 2'000, disponible 4'000 → 3'000), textes inchangés hors montants ; un montant qui change se remplace sur place, sans « avant → après ». Scène 2 : aucune pastille ni flèche entre les deux cartes ; le loyer est une ligne « Loyer −2'000 » dans la carte du compte commun, la carte Disponible reste fixe avec « Ton disponible ne bouge pas ».

**Menu d'un compte**

* **CA28** Le menu d'un compte qui peut être par défaut et ne l'est pas propose « Utiliser par défaut… ». « Ne plus utiliser par défaut » n'est plus dans le menu.
* **CA29** « Utiliser par défaut… » ouvre une fenêtre avec une mini fenêtre « Ajouter une dépense » animée : le champ « Payé depuis » (le libellé du vrai formulaire d'une dépense) se remplit avec le nom du compte, puis s'entoure. Texte : « Pulpe choisira toujours ce compte par défaut quand tu ajoutes une dépense ou une épargne. Tu peux le changer à chaque fois. » Boutons « Utiliser par défaut » et « Annuler ». Confirmer le rend compte par défaut (`user_default_account`) et fait apparaître le badge. Avec mouvement réduit, l'illustration montre directement l'état final.
* **CA30** Le badge « Par défaut » est un bouton séparé, placé à côté du nom, hors du bouton qui ouvre la ligne (nom accessible explicite). Il rouvre la même fenêtre, avec « Ne plus utiliser par défaut » comme bouton principal ; confirmer retire le compte par défaut. Le choix dans Réglages est inchangé.
* **CA31** Sous « Archiver » : « Ne compte plus dans ta fortune. Tu le retrouves dans Archives. » Sous « Supprimer » : « Disparaît avec tout son historique. » La confirmation de suppression est inchangée.
* **CA32** Après « Archiver », un message en bas : « {nom} est dans les archives. » avec « Annuler ». « Annuler » désarchive le compte et, s'il était compte par défaut, lui rend ce rôle (l'archivage le retire côté serveur).

**Non-régression**

* **CA33** Sans changement : noter un écart (« Oui, noter un revenu / une dépense de X »), « Laisser comme ça », écran « pareil des deux côtés », cas « salaire en avance », comptes séparés choisis dans la comparaison, comparaison limitée au mois courant, désarchivage depuis « Voir les archives », suppression d'un compte séparé avec mouvements, compte par défaut dans Réglages et préremplissage de « Pris sur ».



**Couverture CA → phase → preuve.** « Web réel » = app locale (`pnpm dev`, compte de test staging de PUL-388) puis aperçu Vercel, à 1280×800 et 375×812, thème clair et sombre, captures rangées dans `.tmp/` du worktree (jamais commitées). « iOS réel » = simulateur via l'outil simulateur, clair et sombre ; « Android réel » = émulateur, clair et sombre. Chaque phase sépare dans son rapport ce qui a été joué à la main de ce que seuls les tests couvrent.

| CA | Phase(s) | Preuve automatisée (fichier, test à ajouter ou adapter) | Preuve dans l'app réelle |
| -- | -------- | -------------------------------------------------------- | ------------------------ |
| CA1 | 2 | `budget-details-page.spec.ts` : « le bouton Comparer prend la largeur de son contenu, centré » (classe `self-center`, pas d'étirement) | Web réel : budget du mois courant, 1280×800 et 375×812, mesurer la largeur du bouton (`getBoundingClientRect`) contre celle de la colonne ; capture avant/après de la page entière pour « rien d'autre ne bouge » |
| CA2 | 2, 7, 8 | `reconcile-accounts-step.spec.ts` : « le choix J'ai / Je dois est un mat-button-toggle-group » + `grep` vide sur `segmentClass` et `has-checked:bg-financial-expense-light` dans `reconcile-accounts-step.ts` | Web réel : étape 1, ligne tapée à la main, capture à côté du formulaire de compte (`asset-form-dialog`) ; iOS / Android : vérifier que `SegmentedPicker` est déjà utilisé (aucun changement attendu) |
| CA3 | 2, 7, 8 | `reconcile-accounts-step.spec.ts` : rôles `radiogroup` / `radio`, `aria-checked`, flèches changent l'option (rôles vérifiés dans `@angular/material` 22.2.7 `button-toggle.mjs`) | Web réel : clair et sombre, mesure du contraste texte / fond (≥ 4.5:1) via l'outil de contraste du navigateur ; Tab puis flèches puis Espace au clavier ; VoiceOver (iOS) et TalkBack (Android) annoncent l'état |
| CA4 | 2 | Test existant de `reconcile-accounts-step.spec.ts` sur `reconcile-row-side` gardé vert | Web réel : ligne issue de Mon patrimoine, pastille en lecture seule |
| CA5 | 2, 7, 8 | `reconcile-accounts-dialog.spec.ts` : « cocher une suggestion l'écrit et la garde à sa place, cochée » ; `reconcile-compare-step.spec.ts` : `suggestionList` garde l'index | Web / iOS / Android réels : cocher une suggestion, la ligne reste |
| CA6 | 2, 7, 8 | `reconcile-accounts-dialog.spec.ts` : « retaper une ligne cochée ici la décoche, écart et X trouvés recalculés » ; `dashboard-store.spec.ts` : `uncheckTransaction` | Réel : cocher puis décocher, relire « Dans Pulpe, déjà coché », l'écart et « X trouvés » |
| CA7 | 2, 7, 8 | `reconcile-compare-step.spec.ts` : « un élément coché avant l'ouverture n'est jamais dans la liste » | Réel : pointer un élément dans le budget, ouvrir la comparaison, il n'apparaît pas |
| CA8 | 2, 7, 8 | `account-reconciliation.spec.ts` (shared) et `AccountReconciliationTests.swift` : `comparisonScreen` avec `onList` ; `reconcile-accounts-dialog.spec.ts` : « l'écran reste sur la liste à écart 0 et sans suggestion restante » | Réel : cocher jusqu'à écart 0, l'écran ne change pas seul |
| CA9 | 2, 7, 8 | `reconcile-accounts-dialog.spec.ts` : libellé « Continuer » / « C'est bon, pareil des deux côtés », puis écran calculé (matched, smallGap, salaryEarly, largeGap, moreOnAccounts) ; « Laisser comme ça » et « Aucun … ne correspond » toujours là | Réel : les deux libellés, chaque écran d'arrivée atteignable |
| CA10 | 2, 7, 8 | `reconcile-accounts-dialog.spec.ts` : « fermer garde les coches », « un échec rend l'état d'avant et montre le message » | Réel : cocher, fermer, rouvrir ; échec simulé en coupant le réseau (DevTools offline) |
| CA11 | 2, 7, 8 | `reconcile-compare-step.spec.ts` : `role="checkbox"`, `aria-checked` suit l'état, focus reste sur la ligne | Web réel : clavier + lecteur d'écran (VoiceOver macOS) ; iOS VoiceOver, Android TalkBack |
| CA12 | 2, 7, 8 | `reconcile-accounts-dialog.spec.ts` : mêmes cas avec une ligne `month !== null` (`#checkEarlier`) | Réel : compte séparé choisi avec un mouvement d'un mois précédent |
| CA13 | 3 | `ui/step-guide/step-guide.spec.ts` ; `pnpm lint` (frontières `eslint-plugin-boundaries`) ; `grep` : plus de `step-dot` ni de bouton de navigation dans les 3 guides | Web réel : les 3 guides ouverts, même cadre |
| CA14 | 3, 7, 8 | `step-guide.spec.ts` : « Retour absent sur la scène 1, présent ensuite, ramène et rejoue » | Réel : 3 guides, Retour sur chaque scène |
| CA15 | 3, 7, 8 | `step-guide.spec.ts` : « Rejouer apparaît une fois les animations finies, rejoue sans changer de scène, absent en mouvement réduit » ; e2e `account-reconciliation.spec.ts` : « Rejouer au-dessus de l'illustration sur un téléphone court » | Web réel : Rejouer sur chaque scène, puis `prefers-reduced-motion: reduce` émulé (DevTools) ; iOS « Réduire les animations », Android « Supprimer les animations » |
| CA16 | 3, 7, 8 | `step-guide.spec.ts` : points non cliquables, `aria-label` « Étape N sur M » ; specs des 3 guides : « Passer » (ou « Plus tard ») présent où il l'était | Lecteur d'écran sur un guide |
| CA17 | 3, 7, 8 | Specs existantes gardées vertes : `reconcile-guide.spec.ts`, `net-worth-intro-dialog.spec.ts`, `separated-guide-dialog.spec.ts`, `reconcile-accounts-dialog.spec.ts`, `net-worth-dialog.service.spec.ts` ; e2e `account-reconciliation.spec.ts` (première ouverture, « ? ») | Réel : première visite, « ? », Échap, clic à côté, téléphone plein écran |
| CA18 | 3, 4, 7, 8 | e2e `account-reconciliation.spec.ts` étendu aux tailles listées | Web réel : 1280×800, 1280×720, 390×664, 375×560, 375×548, en `fr` et `de`, les 3 guides, toutes scènes |
| CA19 | 7, 8 | iOS `StepGuideTests.swift`, Android `step-guide.spec.tsx` : swipe gauche = suivante, droite = précédente, rien sur la scène 1 | iOS / Android réels : swipe sur les 3 guides ; web : aucun swipe |
| CA20 | 4, 7, 8 | `reconcile-guide.model.spec.ts` (à créer) et `reconcile-guide.spec.ts` : titres, textes, montants de la scène 1 | Réel : scène 1 jouée, capture |
| CA21 | 4, 7, 8 | Même fichier : scène 2, enchaînement 1'000 → 900 | Réel : scène 2 |
| CA22 | 4, 7, 8 | Même fichier : scène 3, « Je dois 100 », bouton « Comparer maintenant » | Réel : scène 3 |
| CA23 | 4, 7, 8 | `reconcile-accounts-dialog.spec.ts` : conseil sous « Combien as-tu aujourd'hui ? » | Réel : étape 1 |
| CA24 | 4, 7, 8 | `net-worth-intro.model.spec.ts` : totaux 10'000 et 7'000 dérivés de l'exemple | Réel : slides 1 et 2 |
| CA25 | 4, 7, 8 | `net-worth-intro.model.spec.ts` et `net-worth-intro-dialog.spec.ts` : « À pointer » → « Pointé », « Soldes avant / après pointage », 4'000 → 3'000, 1'000 → 2'000, signes − / +, étiquettes −1'000 / +1'000, légende lecteur d'écran | Réel : slide 3 en clair et sombre, mouvement réduit, contrastes mesurés |
| CA26 | 2, 3, 4, 5, 7, 8 | `catalog-parity.spec.ts` (web et Android), `pnpm test:lexicon` (iOS xcstrings complet en de / en / it), `slopcheck --strict` sur les textes FR ajoutés | Réel : app passée en `de` pour CA18 |
| CA27 | 1, 4, 7, 8 | Specs des 3 modèles (`reconcile-guide.model.spec.ts`, `net-worth-intro.model.spec.ts`, `separated-guide.model.spec.ts` et leurs jumeaux iOS / Android) épinglent les montants validés et leurs totaux dérivés ; la conformité à la règle est le tableau montant → règle de la phase 1 | Relecture du `DESIGN.md` racine ; prototype validé |
| CA28 | 5, 7, 8 | `net-worth-asset-row.spec.ts` : « Utiliser par défaut… » présent, « Ne plus utiliser par défaut » absent du menu | Réel : menu d'un compte |
| CA29 | 5, 7, 8 | `default-account-dialog.spec.ts` (à créer) ; `net-worth-page.spec.ts` : confirmer écrit `defaultAccountId`, badge visible | Réel : fenêtre animée, puis mouvement réduit |
| CA30 | 5, 7, 8 | `net-worth-asset-row.spec.ts` : badge est un bouton avec nom accessible ; `net-worth-page.spec.ts` : retrait | Réel : badge → fenêtre → retrait ; Réglages inchangé |
| CA31 | 5, 7, 8 | `net-worth-asset-row.spec.ts` : sous-textes exacts | Réel : menu ouvert, capture |
| CA32 | 5, 7, 8 | `net-worth-page.spec.ts` : message « {nom} est dans les archives. », « Annuler » désarchive et rend le rôle par défaut | Réel : archiver le compte par défaut puis Annuler, vérifier Réglages |
| CA33 | 2, 5, 6, 7, 8, 9 | Specs existantes gardées vertes (liste par phase) ; e2e `account-reconciliation.spec.ts` et `net-worth.spec.ts` | Réel : chaque cas de la liste rejoué en phases 6 et 9 |

**État web au 2026-12-12 (commit 99a1f2a4d), avant le test de Maxime sur l'aperçu.** « Main » = joué dans l'app locale avec le compte de démo du seed, captures dans `.tmp/pul-398-phase6/` (non commitées) ; « tests » = couvert seulement par les specs et les e2e simulés.

| CA | État web |
| -- | -------- |
| CA1, CA2, CA3, CA5 à CA9, CA11 | Main, 1280×800 et 375×812 ; CA3 contraste calculé à la main (≈ 6.8:1) |
| CA4 | Tests seuls (aucune ligne de Mon patrimoine dans la comparaison jouée) |
| CA10 | Main pour « fermer garde les coches » ; échec serveur couvert par les tests seuls |
| CA12 | Tests seuls (aucune ligne d'un mois précédent dans le compte de démo) |
| CA13 | Main (même cadre sur les 3 guides) ; lint des frontières vert |
| CA14 à CA18 | Main sur les 3 guides, mouvement réduit émulé, 5 tailles en fr et de |
| CA19 | Mobile, phases 7 et 8 |
| CA20 à CA25, CA27 | Main, comparés au prototype validé |
| CA23 | Main |
| CA26 | Tests (`catalog-parity`, `test:lexicon`, slopcheck) ; EN, DE, IT non relus par un natif |
| CA28 à CA32 | Main, Réglages relus après le choix et après « Annuler » |
| CA33 | Main pour pointage budget et Accueil, Réglages, Pris sur ; écran « salaire en avance » et suppression d'un compte séparé avec mouvements par les tests seuls |

**État iOS et Android au 2026-12-17 (phases 7 à 9).** « Main » = joué dans l'app locale avec le compte de démo du seed, sur le simulateur « iPhone 17 » (build `Local`) et l'émulateur `Pulpe_Audit_2` (fr-CH), base relue après chaque écriture ; « tests » = couvert seulement par les tests unitaires. VoiceOver et TalkBack ne se pilotent pas dans ces appareils : leurs critères reposent sur les tests.

| CA | iOS | Android |
| -- | --- | ------- |
| CA1, CA4, CA13 | Web seulement | Web seulement |
| CA2 | Main, clair et sombre ; rôles par les tests | Main, clair et sombre ; rôles par les tests |
| CA3 | Coche devant l'option choisie de chaque `SegmentedPicker`, sa place gardée sur chaque segment (test `SegmentedPickerLabelTests` : coche dessinée sur l'option choisie seulement, taille identique). Masquée à VoiceOver par le code, sans test. Main le 2026-12-18 : « Sens », « Devise », nature du mouvement, « Quand ? » ; clair, sombre, AX5, allemand ; aucun libellé coupé ni déplacé. Contraste de la coche 17,2:1 (clair), 16,0:1 (sombre) | Même coche, masquée à TalkBack (test `segmented-picker.spec.tsx`). Dès `font_scale` 1.3 les segments s'empilent, comme sur iOS en AX, et chacun garde 48 dp sans empiéter sur son voisin. Main le 2026-12-18 : « Ce que j'ai / Ce que je dois », « Devise » dans Réglages, nature de la dépense, « Wann? » ; clair, sombre, `font_scale` 1.15, 1.3 et 2.0, allemand sur un écran de 360 dp ; libellés en pleine taille, aucun coupé ni déplacé. Contraste ≥ 7,2:1 |
| CA5, CA6, CA8, CA9 | Main : coche, décoche, écart 0, « Continuer » et « C'est bon, pareil des deux côtés » | Main, mêmes cas |
| CA7, CA10, CA12 | Tests seuls | Tests seuls |
| CA11, CA16 | Tests seuls (VoiceOver non joué) | Tests seuls (TalkBack non joué) |
| CA14, CA15 | Main sur les 3 guides, mouvement réduit compris | Main sur les 3 guides, mouvement réduit compris |
| CA17 | Main (3 guides ouverts) | Main (3 guides ouverts) |
| CA18 | Main à la plus grande taille de texte (AX5) sur les 3 guides | Main à `font_scale` 2.0 sur l'intro, le guide de la comparaison, la ligne d'un compte et la fenêtre « Compte par défaut » ; le libellé « Ne plus utiliser par défaut » y finit par des points de suspension, Paper gardant ses boutons sur une ligne |
| CA19 | Tests (`StepGuideTests`) | Main : rien vers la droite sur la scène 1, gauche avance, droite recule |
| CA20 à CA23 | Main | Main |
| CA24, CA25 | Main, clair et sombre ; contraste de −1'000 calculé (14.3:1 clair, 13.3:1 sombre) ; devise de la slide 3 par les tests | Main, clair et sombre |
| CA26 | Tests (`test:lexicon`) ; EN, DE, IT non relus par un natif | Tests (`catalog-parity`) ; idem |
| CA27 | Main (guide Comptes séparés 4'000 / 3'000 / 2'000 / 1'000) | Main, mêmes montants |
| CA28, CA29, CA31 | Main | Main |
| CA30 | Main : badge à côté du nom, il ouvre le retrait | Main : badge à côté du nom (dessous à `font_scale` 2.0), il ouvre le retrait, et la ligne s'ouvre toujours par son nom |
| CA32 | Main : archiver le compte par défaut puis « Annuler » rend l'archive et le rôle | Main, même cas |
| CA33 | Main pour l'écran « pareil des deux côtés » ; le reste par les tests | Main pour la question des comptes séparés ; le reste par les tests |

**Textes du guide Comptes séparés changés sur le web après la validation (2026-12-12).** iOS et Android les reprennent dans les phases 7 et 8 : titre de la scène 2 « Le loyer ne touche pas ton disponible » (EN « Rent doesn't touch your available to spend », DE « Die Miete berührt dein Verfügbares nicht », IT « L'affitto non tocca il tuo disponibile »), l'ancien titre étant bloqué par slopcheck ; espace insécable avant « : » dans « l'argent d'un chantier : je le suis ici ». Scène 3 de la comparaison : « mais il n'est pas encore sorti de ton compte en banque » remplace « ta banque ne l'a pas encore débité », que le test du vocabulaire attrape désormais.

**Retours du test de la preview web (2026-12-12), à reprendre sur iOS et Android dans les phases 7 et 8.**

- L'avis « Je ne recopie plus tes soldes dans Mon patrimoine » est retiré : la comparaison se ferme dès qu'elle est finie. iOS retire `ReconcileValuesNotice` et sa clé « déjà vu », Android `reconcile-values-notice` et la sienne.
- « Voir les N autres à pointer » ne ferme plus la comparaison : les autres lignes à pointer s'ajoutent sous les suggestions, dans la même fenêtre, et les soldes saisis restent. La navigation vers le budget qui ouvrait sa liste « À pointer » disparaît.
- La question des comptes séparés nomme les comptes : « Tu gardes Épargne vacances ou Pilier 3a sur un de ces comptes ? » (EN « Do you keep … on one of these accounts? », DE « Liegt … auf einem dieser Konten? », IT « Tieni … su uno di questi conti? »), noms joints par une liste disjonctive de la langue.
- Une prévision liée à un compte de Mon patrimoine l'affiche sur sa carte, sa ligne du tableau et son détail : « Versée sur · Pilier 3a » pour une dépense ou une épargne vers un avoir, « Dette remboursée · Crédit auto » vers une dette, « Pris sur · Livret » pour un revenu.
- La fenêtre « Compte par défaut » (CA29) montre « Payé depuis », le libellé du vrai formulaire d'une dépense, au lieu de « Pris sur », et son texte devient « Pulpe choisira toujours ce compte par défaut quand tu ajoutes une dépense ou une épargne. Tu peux le changer à chaque fois. » (EN « Pulpe will always pick this account by default when you add an expense or savings. You can change it each time. », DE « Pulpe wählt immer standardmässig dieses Konto, wenn du eine Ausgabe oder Sparen hinzufügst. Du kannst es jedes Mal ändern. », IT « Pulpe sceglierà sempre questo conto come predefinito quando aggiungi una spesa o un risparmio. Puoi cambiarlo ogni volta. »).
- Dans cette mini fenêtre, la barre grise vide sous « Ajouter une dépense » devient le champ « Description » du vrai formulaire, rempli avec « Courses » (EN « Groceries », DE « Einkauf », IT « Spesa ») ; seul « Payé depuis » se remplit et s'entoure.
- Le sélecteur de compte d'un formulaire (« Payé depuis », « Versée sur », « Tiré de ») marque chaque compte du budget « Dans le budget » (EN « In the budget », DE « Im Budget », IT « Nel budget ») quand la liste montre aussi des comptes séparés, en face de leur « Séparé du budget » ; sans compte séparé dans la liste, rien ne s'ajoute.
- La slide 3 de « Mon patrimoine » est refaite (CA25, 2026-12-14) : titre « Pointer déplace l'argent », une zone « Mon budget · décembre » avec les champs « Pris sur » et « Versée sur » au-dessus d'une zone « Mon patrimoine », animation en quatre étapes où chaque champ s'allume avec le compte qu'il nomme, et −1'000 / +1'000 qui restent à la fin. La phrase « Ta banque affiche un autre montant ? Tape le nouveau. » passe sur la slide 1. Textes et légende dans CA25.
- Le budget dit « À pointer » et « Pointé » : la comparaison et les guides disent donc « pointer » aussi (2026-12-14). FR : « Déjà pointé », « Dans Pulpe, déjà pointé », « Pointe les dépenses que tu vois dans l'app de ta banque. », « Voir les N autres à pointer », « Tu pointes tes achats de carte à la facture ? », « Une prévision pointée n'est pas toute dépensée ? », « Pointer déplace l'argent », et les textes des scènes. EN, DE et IT gardaient déjà le mot de leur statut de budget (check, abhaken, spuntare). La consigne des comptes séparés, qui coche de vraies cases de comptes, devient « Choisis ceux dont l'argent est sur un compte que tu compares. » (EN « Choose… », IT « Scegli… », DE inchangé « Wähle… »). « Si tu coches cette case » de l'écran de connexion reste : c'est une vraie case. Un garde de `pnpm test:lexicon` refuse « coch » dans les clés `currentMonth.reconcile.*`, `netWorth.intro.*` et `netWorth.separatedGuide.*` du catalogue web ; iOS et Android ont leurs propres catalogues à passer de la même façon.
- L'illustration de la slide 3 de « Mon patrimoine » prend la version GPT du prototype (CA25, 2026-12-15) : la ligne « Épargne » se coche, un trait la relie aux deux comptes de « Mon patrimoine », les soldes changent ensemble, et chaque compte montre sous son solde ce qu'il perd ou gagne (−1'000 / +1'000). Titre, texte et exception des 5 montants (CA27) inchangés.
- « Rejouer » passe au-dessus de l'illustration, en haut à droite, à gauche de « Passer » / « Plus tard » quand le guide en affiche un (CA15, 2026-12-15) : dans un coin de l'illustration, il recouvrait le dessin sur un téléphone court (375×548) dans les trois guides.

**Questions Q1 à Q4, tranchées par Maxime le 2026-12-12** (avant la phase 1, reportées dans CA9, CA16, CA27 et CA30) :

- **Q1 (CA9)** « Continuer » apparaît dès qu'une ligne a été cochée pendant la comparaison, seul bouton rempli (`frontend/DESIGN.md:177`, « The One Primary Action Rule ») ; « Aucun … ne correspond » passe en bouton texte et disparaît à écart 0, où restent « C'est bon, pareil des deux côtés » et « Laisser comme ça ». Avant toute coche, boutons inchangés.
- **Q2 (CA30)** Le badge « Par défaut » devient un bouton frère, à côté du nom, hors du bouton d'ouverture de la ligne (`net-worth-asset-row.ts:64`, « a button never holds a button »).
- **Q3 (CA27)** La limite de 3 ou 4 montants compte les montants affichés à l'écran, même identiques. Les montants du guide des comptes séparés sont refaits dans ce lot ; validés en phase 1 : disponible 4'000, compte commun 3'000, loyer 2'000, part 1'000.
- **Q4 (CA16)** Le guide Patrimoine garde « Plus tard » tel quel, et ses points annoncent « Étape N sur M » comme les deux autres.

## External sources

| URL | What it settled |
| --- | --------------- |
| https://linear.app/pulpe/issue/PUL-398 | Spec, décisions et 33 critères d'acceptation du lot (copie lue : `lot-ticket.md`, identique selon Maxime ; Linear non relu directement) |
| https://github.com/tns-research/slopcheck-fr | Outil `slopcheck --strict` exigé par CA26 sur les textes français (`uvx --from git+https://github.com/tns-research/slopcheck-fr slopcheck --strict <fichier>`) |

## Impact

| Category | Verdict and evidence | Handled in |
| -------- | -------------------- | ---------- |
| runtime | Aucun changement serveur, base ou contrat d'API : décocher passe par les routes bascule existantes (`toggleTransactionCheck$`, `toggleBudgetLineCheck$`, lues dans `budget-details-store.ts:1421-1500` et `dashboard-store.ts:851-910`), l'annulation d'archivage par `PATCH` asset `archived: false` (`net-worth-store.ts:123`) puis `UserSettingsStore.setDefaultAccount` (`user-settings-store.ts:101`). Aucune nouvelle dépendance : `react-native-gesture-handler` `~2.32.0` déjà installé (`android/package.json:60`), `mat-button-toggle-group` déjà importé par `asset-form-dialog.ts`. Aperçu Vercel : `vercel.json` à la racine ; la revue indépendante du plan a vu le contrôle « Vercel – pulpe-frontend » réussi sur la PR #989 (non relu par l'auteur du plan). Le worktree n'a ni `node_modules` ni `frontend/.env` : la phase 2 lance `pnpm install` et `./sync-env.sh`. Compte de test staging de PUL-388 : demandé à Maxime en phase 1. `slopcheck` : `uvx` présent, commande non lancée par l'auteur du plan. iOS : simulateurs « Pulpe Tests » et « iPhone 17 » présents, aucun de la taille d'un iPhone SE ; Android : AVD et `adb` présents, `emulator` hors du `PATH` (`$ANDROID_HOME/emulator/emulator`). | 2, 5, 6 |
| regression | Risque élevé sur la comparaison : la liste ne retire plus une ligne cochée et l'écran ne change plus seul, ce qui contredit des tests existants (`reconcile-accounts-dialog.spec.ts`, `reconcile-compare-step.spec.ts` dont le passage du focus à la suggestion suivante, `reconcile-compare-step.ts:790-800`, e2e `account-reconciliation.spec.ts:610` « then ends matched once they are checked », iOS `ReconcileComparisonTests.swift` `comparison_checksWalkTheGapToMatched` et `closesToCheckList_onceMatched`, Android `reconcile-compare-step.spec.tsx` « hands the focus to the next suggestion once a check settles »). Ces tests changent dans la phase de chaque plateforme, avec la nouvelle règle cassée une fois pour voir un test échouer. Le garde `isBusy()` contre le double tap pendant une écriture reste (audit `2026_11_22_audit/tests.md`). | 2, 7, 8 |
| regression | Risque moyen sur les guides : mise en page des 3 guides refaite sur un cadre commun (cas de hauteur des PR #965 et #969), e2e `account-reconciliation.spec.ts:150` et `:229` (scènes, mouvement réduit) à adapter ; risque moyen sur le menu d'un compte (`net-worth-asset-row.spec.ts`, `net-worth-page.spec.ts`, iOS `NetWorthDefaultAccountTests.swift` `ca47_menuTitle` / `ca47_toggle`, Android `net-worth-default-account.spec.tsx`). | 3, 4, 5, 7, 8 |
| architecture | Nouveau composant `ui/step-guide` (couche UI, entrées / sorties, aucun service applicatif) porté par 3 guides ; le contrat `ReconcileAccountsDialogData` gagne `uncheckItem` (2 appelants : `budget-details-page.ts:261`, `current-month.ts:1085`) ; `comparisonScreen` (`shared/src/calculators/account-reconciliation.ts:521`) gagne l'entrée `onList`, jumeau Swift `AccountReconciliation.swift:300-308` dans le même commit ; Android lit `comparisonScreen` depuis `pulpe-shared` (`android/src/features/current-month/reconciliation.ts:266`). Même cadre `StepGuide` créé côté iOS (`ios/Pulpe/Shared/Components/`) et Android (`android/src/core/ui/`). | 2, 3, 7, 8 |
| documentation | `DESIGN.md` racine : nouvelle section « Montants d'exemple » (§9, sources incluses). `docs/BUSINESS_RULES.md:22` : une phrase sur la coche réversible pendant la comparaison (ce qui était coché avant ne se décoche jamais, l'écran ne change plus seul) ; `docs/BUSINESS_RULES.md:87` : « le désarchiver ne le rend pas » reste vrai côté serveur, ajouter que « Annuler » juste après l'archivage remet le compte par défaut depuis l'app. En-têtes des modèles de guide (`reconcile-guide.model.ts`, `net-worth-intro.model.ts`, `separated-guide.model.ts`) mis à jour. L'ancienne spec `aidd_docs/tasks/2026_11/2026_11_20_comparer-avec-mes-comptes/spec.md:110` (« Pulpe never unchecks anything ») n'est pas réécrite : c'est l'historique. | 2, 4, 5 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `AGENTS.md` § Critical Rules et `.claude/rules/00-architecture/formula-mirrors-ts-swift.md` | `comparisonScreen` change dans `shared/src/calculators/account-reconciliation.ts` : son jumeau `ios/Pulpe/Features/CurrentMonth/Reconciliation/AccountReconciliation.swift` et `AccountReconciliationTests.swift` changent dans le même commit (phase 2), même jeu de cas. |
| `.claude/rules/00-architecture/layer-ui.md` et `frontend/eslint.config.js` (`eslint-plugin-boundaries`) | Le cadre des guides vit dans `ui/` : aucun `inject()` de service de `core/`, données par entrées / sorties, l'état de l'étape appartient au parent (`model()`); `TranslocoPipe` est autorisé (déjà utilisé par `ui/language-selector`). |
| `.claude/rules/00-architecture/layer-pattern.md`, `layer-feature.md`, `feature-dialog-services.md` | Les guides restent dans leur dossier (`pattern/reconcile-accounts/`, `feature/net-worth/components/`) avec leurs scènes, textes et analytics ; la nouvelle fenêtre compte par défaut s'ouvre par `NetWorthDialogService`. |
| `.claude/rules/03-frameworks-and-libraries/angular-material-22.md`, `material-tailwind-integration.md`, `angular-signals.md` | `mat-button-toggle-group` du formulaire de compte, signaux et `model()` pour l'étape, Tailwind pour la mise en page. |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md` et `frontend/projects/webapp/src/app/core/i18n/catalog-parity.spec.ts` | Chaque nouveau texte en `fr` / `en` / `de` / `it` (`frontend/projects/webapp/public/i18n/*.json`), `fr.json` source ; Android `android/src/core/i18n/catalogs/*.json` + `catalog-parity.spec.ts` ; iOS `ios/Pulpe/Resources/Localizable.xcstrings` (clé = texte français) + `pnpm test:lexicon`. Le mot « transaction » n'apparaît jamais à l'écran. |
| `.claude/rules/06-templates-and-models/design-system.md`, `DESIGN.md` racine, `frontend/DESIGN.md:223` (« Une couleur financière est toujours doublée d'un libellé ou d'une icône ») | Toggle sans couleur de nature ; la règle des montants d'exemple va dans le `DESIGN.md` racine (commun), jamais dupliquée dans un doc de plateforme. |
| `.claude/rules/07-quality-assurance/testing-vitest.md`, `testing-swift-testing.md`, `ios/CLAUDE.md` | Tests web en Vitest (`cd frontend && pnpm exec ng test --include "**/<fichier>.spec.ts"`) ; iOS `xcodegen generate --use-cache` après ajout de fichier, `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -only-testing:PulpeTests/<Suite> CODE_SIGNING_ALLOWED=NO`, lire le nombre de tests exécutés (> 0), `swiftlint lint --strict --quiet <fichiers>`. |
| `.claude/rules/01-standards/no-magic-design-values.md` | iOS : espacements, rayons et durées du cadre `StepGuide` et de la fenêtre compte par défaut via `DesignTokens`. |
| `.claude/rules/05-workflows-and-processes/posthog-events.md`, `posthog-privacy.md` | Les événements `*_GUIDE_VIEWED / COMPLETED / SKIPPED` des 3 guides restent émis une seule fois par ouverture ; aucun montant ni nom de compte dans un événement. |
| `AGENTS.md` § Scope Discipline | Hors périmètre du ticket (objectif d'épargne relié à un compte, montants de la landing et des stores, cas de fin de mois) non touché ; suggestions hors lot seulement en fin de rapport. |
| Règle du cerveau « No code projects in the brain » et consigne du lot | Le prototype de la phase 1 n'est pas du code produit : hors du suivi git (dossier exclu par `info/exclude`), jamais commité. |

## Decisions

| Decision | Why |
| -------- | --- |
| Web d'abord, testé par Maxime sur l'aperçu Vercel, puis iOS et Android sur la même branche, un seul merge quand les trois plateformes sont prêtes | Spec « Périmètre retenu » : Maxime valide le comportement une fois sur web avant le portage ; un seul merge évite des plateformes désalignées en production. |
| La coche reste écrite tout de suite sur le serveur et se défait d'un nouveau tap, seulement pour ce qui a été coché pendant cette comparaison | Spec §3 : même comportement que la page budget ; le choix du 2026-11-20 « ne jamais décocher un élément pour comparer » reste vrai pour ce qui était coché avant. |
| L'état coché affiché se lit dans les données de la page (mise à jour optimiste et retour arrière des stores existants), pas dans un état local du dialogue ; seule exception, une ligne d'un mois précédent, que la relecture du serveur ne renvoie plus une fois cochée (`#readEarlier`, `reconcile-accounts-dialog.ts:579`) : son état vient de la dernière écriture réussie | Un échec serveur remet l'état d'avant sans code de plus (CA10) et `aria-checked` suit l'état réel (CA11). |
| Plus de saut automatique : `comparisonScreen` reçoit `onList` et renvoie `suggestions` tant que l'utilisateur n'a pas quitté la liste ; un bouton explicite la quitte | Spec §3 et CA8-CA9 : l'écran d'arrivée reste celui que la règle partagée calcule, pour web, iOS (jumeau) et Android (import direct). |
| Une ligne touchée pendant la comparaison garde sa place dans la liste, cochée ou décochée ; les autres suggestions remplissent les places restantes | CA5 « reste à sa place » et CA6 « un nouveau tap la décoche » : la ligne ne doit ni sauter ni disparaître entre deux taps. |
| Cadre commun des guides dans `ui/` (Retour, points d'étape, bouton principal, Passer, Rejouer), scènes, textes et analytics restant dans le dossier de chaque guide | Choisi avec le skill `angular-architecture` et l'e-book de Tomas Trajan : on abstrait les widgets d'interface génériques, pas la logique d'un parcours ; trois guides = trois occurrences, ce qui justifie l'abstraction. |
| Le cadre reconstruit la scène à chaque changement d'étape et à chaque « Rejouer » (scène fournie en modèle `ng-template`), et garde la hauteur du texte le plus long de toutes les étapes | Retour et Rejouer rejouent l'animation sans code dans chaque guide (CA14, CA15) ; la hauteur fixe généralise la correction de `reconcile-guide.ts` (cas des PR #965 et #969, CA18). |
| Swipe gauche / droite seulement sur iOS et Android, jamais sur le web ; sur iOS par `HorizontalPanGesture`, jamais `DragGesture` | Spec §4 et CA19 : geste natif sur téléphone ; sur le web, les boutons suffisent. Les 3 guides iOS sont dans un `ScrollView`, et `HorizontalPanGesture.swift:3-16` documente que `DragGesture` y tue le défilement (trois essais annulés). |
| Toggle « J'ai / Je dois » = le `mat-button-toggle-group` existant de `asset-form-dialog.ts:161-175`, sans couleur de nature | `frontend/DESIGN.md:223` : la couleur est toujours doublée par un libellé ou une icône, donc la coche Material suffit ; c'était le seul toggle fait main du web. Sur mobile, le `SegmentedPicker` de chaque app, déjà en place. |
| « Utiliser par défaut… » ouvre une fenêtre avec une mini fenêtre « Ajouter une dépense » animée ; le badge « Par défaut » la rouvre pour retirer le choix ; l'entrée « Ne plus utiliser par défaut » quitte le menu | Spec §8 : l'étoile n'était ni belle ni claire ; montrer l'effet (« Payé depuis » rempli) explique le réglage mieux qu'un libellé. |
| Sous-textes sous « Archiver » et « Supprimer », puis message « {nom} est dans les archives. » avec « Annuler » qui désarchive et rend le rôle par défaut | Spec §8 : la différence se lit avant de cliquer ; l'archivage retire le compte par défaut côté serveur (`docs/BUSINESS_RULES.md:87`), donc l'annulation le remet depuis l'app. |
| Règle « Montants d'exemple » dans le `DESIGN.md` racine, avec ses sources, appliquée aux 3 guides de ce lot | Spec §9 : règle commune web / iOS / Android ; limite admise, aucune étude ne teste directement des montants d'exemple dans un guide d'app. |
| Slide 3 du guide Patrimoine : deux comptes qui bougent (Compte courant 4'000 → 3'000, Épargne 1'000 → 2'000), plus de fortune nette qui monte | Avec un compte par défaut, l'épargne est prise sur ce compte : la fortune nette ne bouge pas (spec, problème 5). |
| Prototype animé des scènes validé par Maxime avant tout code de guide ; ses textes validés remplacent CA20-CA25 dans ce plan | Spec « Vérification attendue » : les textes des guides sont la base du prototype et peuvent changer. |
| Pas de passage automatique à l'écran suivant, même quand il ne reste rien à cocher | Spec §3 et problème 6 : l'écran qui change seul empêchait de décocher et surprenait. |
