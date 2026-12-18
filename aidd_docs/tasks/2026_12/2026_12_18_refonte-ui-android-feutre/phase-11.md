---
status: pending
---

# Instruction: Écrans sans planche, sombre, accessibilité, langues, règles écrites, contrôles

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── DESIGN.md  ✏️
├── aidd_docs/
│   └── memory/
│       └── design.md  ✏️
└── android/
    ├── DESIGN.md  ✏️
    ├── maestro/
    │   └── store-screenshots.yaml  ✏️
    └── src/
        ├── app/
        │   ├── (main)/(tabs)/(net-worth)/asset/[id].tsx  ✏️
        │   └── (main)/(tabs)/(net-worth)/net-worth.tsx  ✏️
        ├── core/
        │   ├── i18n/
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   ├── tips/
        │   │   ├── tooltip.spec.tsx  ✏️
        │   │   └── tooltip.tsx  ✏️
        │   └── ui/
        │       ├── hero.tsx  ✏️
        │       ├── route-error-boundary.spec.tsx  ✏️
        │       ├── route-error-boundary.tsx  ✏️
        │       ├── theme.spec.ts  ✏️
        │       └── theme.ts  ✏️
        └── features/
            ├── budget-details/
            │   └── spread/
            │       └── components/
            │           └── spread-occurrences-sheet.tsx  ✏️
            ├── current-month/
            │   └── components/
            │       ├── realized-balance-sheet.spec.tsx  ✏️
            │       ├── realized-balance-sheet.tsx  ✏️
            │       ├── reconcile-compare-step.spec.tsx  ✏️
            │       ├── reconcile-compare-step.tsx  ✏️
            │       ├── reconcile-reasons-sheet.spec.tsx  ✏️
            │       └── reconcile-reasons-sheet.tsx  ✏️
            └── net-worth/
                └── components/
                    ├── asset-detail-skeleton.tsx  ✏️
                    ├── asset-form-sheet.spec.tsx  ✏️
                    ├── asset-form-sheet.tsx  ✏️
                    ├── net-worth-hero.tsx  ✏️
                    ├── net-worth-intro-sheet.spec.tsx  ✏️
                    ├── net-worth-intro-sheet.tsx  ✏️
                    ├── net-worth-skeleton.tsx  ✏️
                    ├── transfer-sheet.spec.tsx  ✏️
                    └── transfer-sheet.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Pour la tâche 1, build de preuve fait avec `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth` ; pour la suite, build de preuve sans la variable ; horloge au 7 novembre 2026 | Avec la variable, cinq onglets dont Patrimoine ; sans, quatre onglets | cli |
| Happy path   | Ouvrir Patrimoine, un compte, « Nouveau compte », un virement | Fond papier, grand titre et montants en Poppins, chiffre du haut sans carte blanche, montants à saisir sans cadre, aucun élément cassé | system |
| Happy path   | Ouvrir « Suivi du budget », la deuxième étape de la comparaison des comptes, « Voir les mois lissés » | Titres Poppins, lignes et boutons de la direction, coche à la main là où une ligne est pointée | system |
| Happy path   | Refaire les douze captures de la phase 1 | Douze fichiers sous `evidence/apres/` | system |
| Edge case    | Parcourir les quatre onglets, un mois, une feuille d'ajout, Compte, la saisie du code en mode sombre | Fond `#121611`, encre `#F5F3EF`, surlignage `#2E6B3C`, piste de jauge `#3E8E52`, coche `#CFE8D6` ; aucun texte illisible | system |
| Edge case    | TalkBack sur l'Accueil et un mois | Chaque montant est lu une fois ; la coche dit « Pointé » ; le surlignage, l'anneau et « commence par là » ne sont pas lus | system |
| Edge case    | Taille de texte 1.3 puis 2.0 sur l'Accueil, un mois, Budgets, Objectifs, l'onboarding | Aucun texte coupé ni recouvert ; les grilles passent sur moins de colonnes si besoin | system |
| Edge case    | Animations réduites | La coche et le surlignage apparaissent sans tracé ; rien ne bouge seul | system |
| Edge case    | Allemand, anglais, italien sur les mêmes écrans | Aucun texte en français, aucun bouton coupé | system |
| Edge case    | `grep -rn "Manrope\|#F2F1EC" android/src android/assets android/app.json android/DESIGN.md DESIGN.md aidd_docs/memory/design.md` | Aucune ligne qui concerne Android | cli |
| Edge case    | Les cinq parcours de la CI et le parcours d'onboarding, en local, à la taille de texte 1.3 | Les six passent | cli |
| Teardown     | Remettre la taille de texte, la langue, le thème, l'horloge et les échelles d'animation | Émulateur comme avant | system |

## Tasks to do

### `1)` Écrans sans planche

> Ce qui n'est pas dessiné hérite proprement de la direction.

1. Patrimoine : `net-worth.tsx`, `asset/[id].tsx`, `net-worth-hero.tsx` et les deux squelettes sortent de `HeroZone` (chiffre avec `HeroAmount`, sans surlignage imposé) ; `asset-form-sheet.tsx`, `transfer-sheet.tsx` et `net-worth-intro-sheet.tsx` prennent la feuille de la phase 6 et les montants sans cadre.
2. Dans `hero.tsx`, retirer la carte blanche de `HeroZone` et les pièces qui n'ont plus d'appel.
3. `realized-balance-sheet.tsx`, `reconcile-compare-step.tsx`, `reconcile-reasons-sheet.tsx`, `spread-occurrences-sheet.tsx` : titres Poppins, boutons en pilule, coche à la main pour un état pointé.
4. `tooltip.tsx` et `route-error-boundary.tsx` : infobulle sur papier, écran d'erreur avec la forme de `placeholder-screen.tsx`.
5. Parcourir l'inventaire Android de l'audit (`inventory.md`, lignes 1012 à 1908) et corriger tout élément restant qui porte encore l'ancien fond, un disque coché, un montant encadré ou un titre hors rôle.
6. Adapter, s'ils deviennent rouges, les tests voisins des fichiers touchés : `tooltip.spec.tsx`, `route-error-boundary.spec.tsx`, `realized-balance-sheet.spec.tsx`, `reconcile-compare-step.spec.tsx`, `reconcile-reasons-sheet.spec.tsx`, `asset-form-sheet.spec.tsx`, `net-worth-intro-sheet.spec.tsx`, `transfer-sheet.spec.tsx`.
7. Lister dans le message du commit les écrans vérifiés, les écarts corrigés et ceux laissés.

### `2)` Mode sombre

> Le sombre validé, et les autres écrans avec les mêmes couleurs.

1. Comparer à l'émulateur les neuf planches de la rangée « Mode sombre » (déjà capturées en phases 3, 4 et 5) et corriger les écarts restants.
2. Parcourir les autres écrans en sombre et corriger ce qui devient illisible ; ajouter à `theme.spec.ts` les paires de contraste des couleurs nouvelles (surlignage, coche, jauge) dans les deux thèmes.

### `3)` Accessibilité et langues

> Les marques à la main ne gênent ni la lecture ni TalkBack.

1. Vérifier TalkBack, les tailles de texte 1.3 et 2.0 et les animations réduites sur l'Accueil, le mois, Budgets, Objectifs et l'onboarding.
2. Vérifier l'allemand, l'anglais et l'italien sur les mêmes écrans.
3. Corriger ce qui coupe ou se chevauche, dans les catalogues ou dans l'écran.

### `4)` Règles écrites

> Les documents décrivent l'app livrée, plus l'ancienne.

1. Relire `android/DESIGN.md` en entier contre l'app : plus de zone blanche de héros, de disque vert coché, de nom barré, de Manrope, de montant dans un champ à contour, de règle « pas de chevron » ; la table des usages Android ne garde que ceux de la table des décisions du plan.
2. `DESIGN.md` à la racine : Poppins pour Android, sans chiffres tabulaires promis ; fusionner avec les lignes que la branche iOS a changées, sans les écraser.
3. `aidd_docs/memory/design.md` : mettre à jour la ligne du système de design pour Android (Poppins, surlignage, coche), même précaution de fusion.

### `5)` Captures « après » et parcours

> Fermer la boucle ouverte en phase 1.

1. Refaire les douze captures de la phase 1 sous `evidence/apres/`.
2. Mettre à jour `android/maestro/store-screenshots.yaml` si un identifiant ou un texte qu'il lit a changé, sans refaire les visuels du Play Store.

### `6)` Contrôles avant de rendre la main

> Les contrôles que le dépôt exige, lancés sur le dernier commit.

1. Fusionner `origin/main` dans la branche.
2. À la racine : `pnpm quality` (contrôles de chaque paquet, `test:lexicon`, `test:public-surface`), `pnpm deps:check`, `pnpm build:android`.
3. Dans `android/` : `pnpm test`, et lire le nombre de tests et le tableau de couverture.
4. Sur l'émulateur, à la taille de texte 1.3 et en français : `maestro test` sur `login-vault`, `i18n`, `check-operation`, `add-operation`, `vault-resume` (les cinq de `.github/workflows/android-e2e.yml`) puis `onboarding`.
5. Un commit local, sans pousser ; dire à Maxime que le job `workspace` et le parcours Android de la CI n'ont jamais tourné sur cette branche tant qu'aucune PR n'existe.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Patrimoine et les feuilles sans planche s'affichent sur papier, sans carte blanche de héros ni montant encadré ; `grep -rn "HeroZone" android/src` ne rend plus de carte blanche ; le message du commit porte la liste des écrans vérifiés |
| 2    | Les neuf captures sombres ressemblent à leurs planches ; `theme.spec.ts` vérifie les paires de contraste nouvelles et passe |
| 3    | À la taille 2.0 et dans les trois autres langues, aucun texte coupé sur les cinq écrans ; TalkBack lit chaque montant une fois |
| 4    | La recherche de « Manrope » et de `#F2F1EC` ne rend aucune ligne qui concerne Android ; `android/DESIGN.md` décrit la coche, le surlignage, la jauge, les montants sans cadre |
| 5    | Douze captures « après » existent à côté des douze « avant » |
| 6    | `pnpm quality`, `pnpm deps:check` et `pnpm build:android` sortent 0 ; `pnpm test` affiche `Tests:` sans échec, un nombre de tests non nul et aucun seuil de couverture franchi ; les six parcours Maestro affichent leur réussite ; `git status` est propre et rien n'est poussé |
