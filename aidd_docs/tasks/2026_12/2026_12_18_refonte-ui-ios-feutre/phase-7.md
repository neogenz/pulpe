---
status: in-progress
---

# Instruction: Écrans restants, sombre, accessibilité, règles écrites, contrôles

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── aidd_docs/
│   └── memory/
│       └── design.md  ✏️
└── ios/
    └── DESIGN.md  ✏️
```

Les fichiers d'écran à corriger ne sont pas listés : ils se découvrent à la comparaison de la tâche 1, et la PR les nomme.

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | App à jour des phases 1 à 6 sur le simulateur, compte de test | Tous les écrans atteignables | system |
| Happy path   | Ouvrir chaque planche restante des rangées Budgets, Accueil, Objectifs, Modèles, « Compte et système » et « Entrée » | Chaque écran correspond à sa planche, ou l'écart est listé | system |
| Happy path   | Passer en sombre et rouvrir les cinq écrans principaux et leurs états de dépassement | Les neuf planches de la rangée « Mode sombre » sont reproduites : surlignage vert profond sous texte clair, coche claire, jauge blanche et verte | system |
| Edge case    | Plus grande taille de texte d'accessibilité sur l'Accueil, le mois et l'onboarding | Aucun chiffre coupé, aucune note à la main sur un autre texte | system |
| Edge case    | VoiceOver sur l'Accueil et le mois | Le montant est lu une fois, la coche dit « Pointé », le surlignage et « commence par là » ne sont pas lus | system |
| Edge case    | Allemand, anglais puis italien sur l'Accueil, le mois et l'onboarding | Aucun texte tronqué, aucun texte resté en français | system |
| Edge case    | Activer l'onglet Patrimoine (drapeau `isNetWorthEnabled`, `MainTabView.swift`) | L'onglet s'affiche sur papier avec Poppins, sans élément cassé | system |
| Edge case    | Widgets « Ajout et pointage » et « 12 prochains mois », dans toutes leurs tailles | Montants en Poppins, dessin inchangé | system |
| Edge case    | `swiftlint lint --strict` dans `ios/` | Aucune violation | cli |
| Edge case    | `xcodebuild test -scheme PulpeLocal` puis `-scheme PulpeUITests`, simulateur « Pulpe Tests » | `TEST SUCCEEDED` avec un nombre de tests exécutés non nul | cli |

## Tasks to do

### `1)` Comparer les écrans restants à leurs planches

> Les écrans qui n'ont pas eu leur phase sont vérifiés un par un, pas supposés bons.

1. Rangée « Budgets et prévisions » : Une prévision : Courses, Modifier une prévision, Supprimer une prévision, Prévision supprimée, Pointer une prévision, Lisser une prévision, Reporter au mois suivant, Couvrir avec l'épargne, Rattraper un dépassement, Nouvelle prévision, Décembre (à venir), le menu du mois, Nouveau mois, Planifier plusieurs mois, Supprimer un mois.
2. Rangée « Accueil et saisie » : sans budget, montants masqués, Proposition de rappels, À pointer (titre de barre en Poppins avec `NavTitle`), Mouvements, Modifier un mouvement, Nouvelle dépense dans une prévision, Autre prévision, Nouvelle dépense imprévue, Nouveau revenu depuis l'épargne, Le calcul, Bilan d'octobre, Comparer avec mes comptes.
3. Rangée « Objectifs » : aucun objectif, premier passage, Nouvel objectif, Ajuster mon plan, On met ton plan à jour ?, échéance dépassée, Objectif en pause, Nouvelle voiture en pause, cible atteinte, Supprimer l'objectif.
4. Rangée « Modèles » : aucun modèle, Nouveau modèle, Modifier une ligne de modèle, Appliquer au mois en cours, Supprimer un modèle.
5. Rangées « Compte et système » (16 planches) et « Entrée » (15 planches), écran de bienvenue et connexion compris.
6. Pour chaque écart, corriger dans le fichier de l'écran avec les jetons et composants des phases 1 à 3.
7. Lister dans la PR les écrans vérifiés, les écarts corrigés et ceux laissés.

### `2)` Mode sombre

> Le sombre validé, et les autres écrans avec les mêmes couleurs.

1. Comparer les neuf planches de la rangée « Mode sombre » au simulateur.
2. Parcourir les autres écrans en sombre et corriger ce qui devient illisible.

### `3)` Accessibilité et langues

> Les marques à la main ne gênent ni la lecture ni les lecteurs d'écran.

1. Vérifier les grandes tailles de texte, VoiceOver et « Réduire les animations » sur l'Accueil, le mois, Budgets, Objectifs et l'onboarding.
2. Vérifier l'allemand, l'anglais et l'italien sur les mêmes écrans.
3. Corriger ce qui coupe ou se chevauche.

### `4)` Patrimoine et widgets

> Ce qui n'est pas maquetté hérite proprement.

1. Ouvrir Patrimoine avec le drapeau `isNetWorthEnabled` et corriger ce que le changement de police ou de fond a cassé.
2. Vérifier les deux widgets dans toutes leurs tailles, écran verrouillé compris.

### `5)` Règles écrites

> Les documents décrivent l'app livrée, plus l'ancienne.

1. Dans `ios/DESIGN.md`, réécrire les règles Paper Canvas et One Ledger, retirer la mention « legacy » des zones qui n'existent plus, et relire tout le document contre l'app.
2. Dans `aidd_docs/memory/design.md`, mettre à jour la ligne du système de design (Poppins sur iOS, surlignage, coche).

### `6)` Captures après

> Fermer la boucle ouverte en phase 1.

1. Refaire les douze captures de la phase 1 et les ranger dans `evidence/apres/`.

### `7)` Contrôles avant la PR

> Les contrôles que le dépôt exige, lancés sur le dernier commit.

1. Fusionner `origin/main` dans la branche de refonte.
2. `swiftlint lint --strict` dans `ios/` (job `test-ios` de `.github/workflows/ci.yml`, et `lefthook.yml`).
3. `xcodegen generate --use-cache`, puis `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' CODE_SIGNING_ALLOWED=NO` (`ios/CLAUDE.md`).
4. `xcodebuild test -scheme PulpeUITests` avec la même destination (`ios/CLAUDE.md`).
5. `pnpm test:public-surface` : aucun fichier binaire suivi sous `aidd_docs/tasks/` (`aidd_docs/memory/testing.md`).
6. Lire le nombre de tests exécutés dans chaque journal.
7. Pousser, attendre « CI Success », puis passer la PR de brouillon à prête.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | La PR contient la liste des planches des cinq sous-tâches avec, pour chacune, « conforme » ou l'écart corrigé |
| 2    | Les neuf planches sombres sont reproduites ; aucun texte sous le plancher de contraste 4.5 sur les écrans parcourus |
| 3    | À la plus grande taille de texte et dans les trois autres langues, aucun texte coupé sur les cinq écrans ; VoiceOver lit chaque montant une fois |
| 4    | Patrimoine et les deux widgets s'affichent sans élément cassé |
| 5    | `ios/DESIGN.md` ne décrit plus de carte blanche de héros, de disque vert coché ni de Manrope ; `aidd_docs/memory/design.md` cite Poppins pour iOS |
| 6    | Douze captures « après » existent à côté des douze « avant » |
| 7    | Les quatre commandes se terminent sans erreur et chaque journal de test affiche un nombre de tests exécutés non nul ; la PR est à jour de `main`, prête, avec « CI Success » vert |
