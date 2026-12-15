---
status: pending
---

# Instruction: Phase 3 — Web : cadre commun `ui/step-guide` et passage des 3 guides dessus, contenus inchangés

## Architecture projection

```txt
.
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
                    ├── ui/
                    │   ├── index.ts ✏️
                    │   └── step-guide/
                    │       ├── index.ts ✅
                    │       ├── step-guide.ts ✅
                    │       └── step-guide.spec.ts ✅
                    ├── pattern/
                    │   └── reconcile-accounts/
                    │       ├── reconcile-guide.ts ✏️
                    │       └── reconcile-guide.spec.ts ✏️
                    └── feature/
                        └── net-worth/
                            └── components/
                                ├── net-worth-intro-dialog.ts ✏️
                                ├── net-worth-intro-dialog.spec.ts ✏️
                                ├── separated-guide-dialog.ts ✏️
                                └── separated-guide-dialog.spec.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | `StepGuide` monté dans un hôte de test avec 3 étapes, un modèle de scène qui pose une animation CSS et un modèle de texte par étape ; `matchMedia` et `getAnimations` simulés | cadre affiché sur l'étape 1 | cli |
| Happy path | Bouton principal sur les étapes 1 et 2 | étape suivante, scène reconstruite ; sur la dernière, sortie `completed` | cli |
| Happy path | « Retour » sur l'étape 2 | étape 1, scène reconstruite (animation rejouée) ; « Retour » absent sur l'étape 1 (CA14) | cli |
| Happy path | Animations de la scène terminées | icône « Rejouer l'animation » visible au-dessus de l'illustration, en haut à droite (CA15 à jour du 2026-12-15) ; un clic reconstruit la scène sans changer d'étape (CA15) | cli |
| Edge case | `prefers-reduced-motion: reduce` | icône « Rejouer » jamais affichée, scène à son état final (CA15) | cli |
| Edge case | Lecteur d'écran sur les points | `role="img"` et `aria-label` « Étape 2 sur 3 », aucun point cliquable ni focusable (CA16) | cli |
| Edge case | Guide Patrimoine sur sa dernière étape | « Plus tard » absent comme aujourd'hui ; guides comparaison et comptes séparés : « Passer » sur chaque scène (CA16) | browser |
| Edge case | Première visite, « ? », Échap, clic à côté, téléphone (375×812) | même effet qu'avant pour chaque guide, plein écran sur téléphone (CA17) | browser |
| Edge case | 1280×800, 1280×720, 390×664, 375×560, 375×548, en `fr` puis `de` | aucun débordement ni texte coupé dans les 3 guides, toutes scènes (CA18) | browser |
| Teardown | Effacer `pulpe-reconcile-guide-seen` et les drapeaux « déjà vu » des deux guides de Mon patrimoine dans le stockage local | prochaine ouverture = première visite | browser |

## Wireframe

```txt
┌──────────────────────────────────────────┐
│                         (1) [Passer]      │
│ ┌──────────────────────────────────────┐ │
│ │ (2) Illustration animée     (3) [↻]  │ │
│ └──────────────────────────────────────┘ │
│ (4) Titre de la scène                     │
│     Phrase de la scène                    │
│ (5) [← Retour]     • ━ •     [Suivant]    │
└──────────────────────────────────────────┘
```

1. Sortie du guide (« Passer », ou « Plus tard » pour Patrimoine) en haut à droite, absente quand le parent ne donne pas de libellé. « Passer » y est déjà pour la comparaison et les comptes séparés ; « Plus tard » est aujourd'hui en haut sur téléphone mais dans `mat-dialog-actions` sur ordinateur (`net-worth-intro-dialog.ts:209-223`) : sa place finale est celle validée dans le prototype de la phase 1.
2. Scène fournie par le guide (modèle `ng-template`), reconstruite à chaque étape, Retour ou Rejouer.
3. « Rejouer l'animation », visible une fois les animations finies, jamais en mouvement réduit.
4. Texte fourni par le guide ; tous les textes des étapes sont posés invisibles dans la même cellule pour garder la hauteur du plus long.
5. « Retour » à partir de l'étape 2, points d'étape non cliquables, bouton principal (libellé donné par le guide) ; sur téléphone plein écran, disposition validée dans le prototype de la phase 1.

## Tasks to do

### `1)` Créer `ui/step-guide` (CA13 à CA16)

> Un composant de la couche UI porte la navigation des guides, sans aucun service applicatif.

1. Créer `frontend/projects/webapp/src/app/ui/step-guide/step-guide.ts` (sélecteur `pulpe-step-guide`, `OnPush`) : `step = model.required<number>()`, `count = input.required<number>()`, `primaryLabel = input.required<string>()`, `skipLabel = input<string | null>(null)`, sorties `completed` et `skipped` ; le bouton principal avance tant que `step() < count() - 1`, puis émet `completed`.
2. Scène et texte par `contentChild` de deux `ng-template` (contexte `{ $implicit: step }`) ; la scène est rendue dans un bloc dont la clé change à chaque étape et à chaque « Rejouer », pour reconstruire son DOM et rejouer ses animations CSS ; les textes de toutes les étapes sont rendus invisibles (`aria-hidden`, `visibility: hidden`) dans la même cellule de grille, comme `reconcile-guide.ts` le fait aujourd'hui.
3. « Rejouer » : après rendu, attendre `Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished))` sur l'illustration, puis montrer un `matIconButton` (`replay`, `aria-label` = clé `common.replayAnimation` « Rejouer l'animation ») ; ne jamais le montrer si `matchMedia('(prefers-reduced-motion: reduce)')` correspond. API navigateur seulement : aucune injection de `core/`.
4. « Retour » (`common.back`, déjà « Retour ») en bas à gauche dès `step() > 0` ; points d'étape `role="img"` avec `aria-label` = nouvelle clé `common.stepOf` (« Étape N sur M », paramètres Transloco `step` et `total`), jamais cliquables ; styles des points et de la mise en page repris de `reconcile-guide.ts:145-249` (y compris `:host-context(.full-screen-dialog)` et la règle de zoom de la scène).
5. `index.ts` du dossier et export dans `ui/index.ts` ; nouvelles clés `common.replayAnimation` et `common.stepOf` en `fr` / `en` / `de` / `it` ; `slopcheck --strict` sur ces textes FR (CA26).
6. `step-guide.spec.ts` : tous les cas du Test Scope (avance, `completed`, Retour absent puis présent, scène reconstruite au Retour et au Rejouer, Rejouer après la fin des animations seulement, pas de Rejouer en mouvement réduit, `aria-label` des points, `skipped`, `skipLabel` nul = pas de bouton). Casser une fois la condition de Retour pour voir un test échouer.

### `2)` Passer le guide de comparaison sur le cadre (CA13, CA16, CA17)

> `reconcile-guide.ts` ne garde que ses scènes, ses textes et ses événements PostHog.

1. Remplacer dans `reconcile-guide.ts` le gabarit `.top` / `.bottom` / points / bouton principal par `<pulpe-step-guide>` avec `[(step)]`, `[count]="scenes.length"`, `[primaryLabel]` (clé `currentMonth.reconcile.guide.<guideAction>`), `[skipLabel]` (« Passer »), `(completed)` → `finish('completed')`, `(skipped)` → `finish('skipped')` ; garder `afterNextRender` (focus du titre), `#end` et l'événement unique de fin.
2. Retirer les styles devenus inutiles et la clé `currentMonth.reconcile.guide.stepOf` des 4 fichiers de traduction (`catalog-parity.spec.ts` refuse les clés orphelines).
3. `reconcile-guide.spec.ts` : adapter les sélecteurs (`reconcile-guide-dots`, `reconcile-guide-primary`, `reconcile-guide-skip` gardés en `data-testid` via des entrées ou attributs du cadre) et garder verts les tests existants (ouverture, focus, `completed` une fois, `skipped` depuis toute scène, fermeture de l'extérieur).

### `3)` Passer les deux guides de Mon patrimoine sur le cadre (CA13, CA16, CA17)

> `net-worth-intro-dialog.ts` et `separated-guide-dialog.ts` ne gardent plus leurs points ni leurs boutons de navigation.

1. `net-worth-intro-dialog.ts` : remplacer `mat-dialog-actions` (lignes 209-235) et les points `aria-hidden` par `<pulpe-step-guide>` ; `skipLabel` = « Plus tard » sur les étapes où `action() === 'next'`, `null` sur la dernière (réponse de Maxime à Q4) ; `completed` → `close(action === 'add' ? 'add' : 'close')` ; événement `NET_WORTH_INTRO_SKIPPED` avec `step` inchangé.
2. `separated-guide-dialog.ts` : remplacer `.top` (points + « Passer ») et le bouton principal par `<pulpe-step-guide>` ; retirer la clé `netWorth.separatedGuide.stepOf` des 4 fichiers de traduction.
3. Garder les comportements d'ouverture et de fermeture de chaque dialogue (ouverture par `NetWorthDialogService.openIntro` et par le formulaire de compte, Échap et clic à côté selon la configuration actuelle de `MatDialog`, plein écran sur téléphone).
4. `net-worth-intro-dialog.spec.ts` et `separated-guide-dialog.spec.ts` : adapter les sélecteurs, garder verts les tests d'événements et de résultat de fermeture.

### `4)` Vérifier dans l'app réelle et commiter

> Les 3 guides partagent le même cadre sans régression de mise en page.

1. `frontend/e2e/tests/features/account-reconciliation.spec.ts` : adapter les tests du guide (lignes 150 et 229) au cadre, ajouter Retour et Rejouer, et étendre la boucle de tailles à 1280×800, 1280×720, 390×664, 375×560 et 375×548.
2. Lancer `cd frontend && pnpm exec ng test --include "**/step-guide.spec.ts"`, puis les specs des 3 guides et de `catalog-parity`, `pnpm quality` (dont le lint des frontières de couches) et l'e2e de la comparaison.
3. Jouer CA13 à CA18 dans l'app locale pour les 3 guides : chaque scène en `fr` et `de`, aux 5 tailles de CA18, clair et sombre, mouvement réduit émulé (DevTools) ; vérifier `grep -n "step-dot" reconcile-guide.ts net-worth-intro-dialog.ts separated-guide-dialog.ts` vide.
4. Commit local unique, sans push : `feat(webapp): cadre commun des guides avec retour et rejouer (PUL-398)`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | CA13 (partie cadre), CA14, CA15, CA16 : `ui/step-guide` n'injecte aucun service de `core/`, passe le lint des frontières, cache Retour sur l'étape 1 et rejoue la scène au Retour, montre Rejouer une fois les animations finies et jamais en mouvement réduit, annonce « Étape N sur M » sur des points non cliquables. |
| 2 | CA13, CA16, CA17 : `reconcile-guide.ts` utilise le cadre, n'a plus de points ni de bouton de navigation propres, garde « Passer » sur chaque scène, l'ouverture automatique, « ? » qui relance depuis la scène 1, Échap et le plein écran. |
| 3 | CA13, CA16, CA17 : les deux guides de Mon patrimoine utilisent le cadre, gardent « Plus tard » / « Passer » là où ils existaient, leurs événements et leurs effets d'ouverture et de fermeture. |
| 4 | CA18 : aucun débordement ni texte coupé aux 5 tailles en `fr` et `de` pour les 3 guides, e2e et `pnpm quality` verts, un seul commit local. |
