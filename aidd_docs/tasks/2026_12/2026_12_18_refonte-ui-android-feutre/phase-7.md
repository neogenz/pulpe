---
status: pending
---

# Instruction: Confirmations et feuilles de mois, d'objectif et de modèle

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    └── src/
        ├── app/
        │   ├── (main)/(tabs)/(templates)/template/[id].tsx  ✏️
        │   ├── (main)/budget/create.tsx  ✏️
        │   └── (main)/budget/plan.tsx  ✏️
        ├── core/
        │   ├── i18n/
        │   │   ├── phase10-templates-i18n.spec.ts  ✏️
        │   │   ├── phase4-budgets-i18n.spec.ts  ✏️
        │   │   ├── phase9-goals-planning-i18n.spec.ts  ✏️
        │   │   ├── plan-budgets-i18n.spec.ts  ✏️
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   └── ui/
        │       ├── confirm-alert.spec.tsx  ✅
        │       ├── confirm-alert.tsx  ✅
        │       ├── notice.spec.tsx  ✏️
        │       └── notice.tsx  ✏️
        └── features/
            ├── budget-details/
            │   └── components/
            │       ├── budget-detail-overlays.spec.tsx  ✏️
            │       ├── budget-detail-overlays.tsx  ✏️
            │       ├── budget-line-detail-overlays.spec.tsx  ✏️
            │       ├── budget-line-detail-overlays.tsx  ✏️
            │       ├── delete-month-action.spec.tsx  ✏️
            │       ├── delete-month-action.tsx  ✏️
            │       ├── impact-confirm-sheet.spec.tsx  ✏️
            │       └── impact-confirm-sheet.tsx  ✏️
            ├── budgets/
            │   ├── create-budget-screen.spec.tsx  ✏️
            │   └── plan-budget-screen.spec.tsx  ✏️
            ├── savings-goals/
            │   └── components/
            │       ├── goal-deletion-sheet.spec.tsx  ✏️
            │       ├── goal-deletion-sheet.tsx  ✏️
            │       ├── goal-form-sheet.spec.tsx  ✏️
            │       ├── goal-form-sheet.tsx  ✏️
            │       ├── goal-generation-stop-sheet.tsx  ✏️
            │       └── simulator/
            │           ├── goal-plan-apply-recap.tsx  ✏️
            │           └── goal-plan-simulator-sheet.tsx  ✏️
            ├── templates/
            │   └── components/
            │       ├── template-form-sheet.tsx  ✏️
            │       ├── template-line-sheet.spec.tsx  ✏️
            │       └── template-line-sheet.tsx  ✏️
            └── transactions/
                └── components/
                    └── movement-postpone-action.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test avec un mois à venir supprimable, une prévision reportable, un objectif avec un plan, un modèle utilisé par un mois et un modèle libre | Les écrans s'ouvrent | system |
| Happy path   | Supprimer une prévision depuis son menu | Alerte centrée comme `Prevision-supprimer` : titre en question, texte, bouton de suppression en pilule rouge pâle, « Annuler » en texte dessous ; après validation, le message du bas ressemble à `Prevision-supprimee` et « Annuler » rétablit la ligne | system |
| Happy path   | Reporter une prévision au mois suivant | Alerte centrée comme `Reporter`, avec le bloc d'impact | system |
| Happy path   | Supprimer un mois à venir depuis le menu du mois | Alerte centrée comme `Mois-supprimer` | system |
| Happy path   | Créer un mois, puis planifier plusieurs mois | Pages avec le contenu de `Mois-nouveau` et `Mois-plusieurs` : lignes de choix, modèles avec leur disponible, bloc d'impact, bouton « Créer novembre 2027 » ou « Créer 5 mois » | system |
| Happy path   | Créer un objectif, ajuster son plan, appliquer | Les feuilles ressemblent à `Objectif-form`, `Objectif-simulateur`, `Objectif-recap` ; montants sans cadre | system |
| Happy path   | Créer un modèle, modifier une ligne, répondre à « Et novembre ? » | Les feuilles ressemblent à `Modele-nouveau`, `Modele-ligne` ; la question « Et novembre ? » ressemble à `Modele-propager` : une feuille, deux choix, un bouton | system |
| Edge case    | Mettre un objectif en pause, puis le supprimer | Les feuilles ressemblent à `Objectif-pause` et `Objectif-supprimer` | system |
| Edge case    | Supprimer un modèle libre | Alerte centrée comme `Modele-supprimer` | system |
| Edge case    | Toucher hors de l'alerte pendant qu'une suppression est en cours | L'alerte ne se ferme pas ; le bouton montre l'attente | system |
| Edge case    | Retour système sur une alerte ouverte | L'alerte se ferme sans rien supprimer | system |
| Edge case    | Taille de texte 2.0 sur l'alerte de suppression d'un mois | Le texte défile dans l'alerte, les deux boutons restent visibles | system |
| Teardown     | Recréer le mois, la prévision et le modèle supprimés ; remettre l'objectif en cours | Compte comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐
│          (écran assombri)             │
│   ┌──────────────────────────────┐   │
│   │ (1) Supprimer Courses ?      │   │
│   │ (2) Ses 7 mouvements         │   │
│   │     deviennent des imprévus… │   │
│   │     Seul novembre est        │   │
│   │     concerné…                │   │
│   │ (3) [ Supprimer Courses ]    │   │
│   │ (4)        Annuler           │   │
│   └──────────────────────────────┘   │
└──────────────────────────────────────┘
```

1. Titre de l'alerte, en question, Poppins.
2. Texte : ce qui part, ce qui reste, ce que devient le disponible.
3. Bouton d'action en pilule pleine largeur : rouge pâle pour une suppression, vert pour une action sûre.
4. Refus en texte, dessous, jamais à côté.

## Tasks to do

### `1)` L'alerte centrée

> Une confirmation est une alerte centrée, boutons empilés.

1. Créer `confirm-alert.tsx` sur le `Dialog` de Paper : rayon 28, titre Poppins Bold 17, texte 15, un emplacement pour un bloc d'impact, bouton d'action `ActionButton` (principal ou suppression) puis refus en texte dessous ; options « occupé » et « non fermable pendant l'attente » ; le retour système ferme.
2. Écrire `confirm-alert.spec.tsx` (rôle d'alerte, ordre des boutons, fermeture bloquée pendant l'attente) et le voir échouer une fois.

### `2)` Suppressions et report d'une prévision, suppression d'un mois

> Trois confirmations du mois passent de la feuille du bas à l'alerte.

1. Dans `impact-confirm-sheet.tsx`, garder `ImpactBlock` et rendre la confirmation avec `ConfirmAlert` ; le bloc d'impact prend la forme des planches (fond `sunk`, nouveau disponible, ancien barré, une légende).
2. Dans `budget-line-detail-overlays.tsx`, suivre `Prevision-supprimer` et `Reporter` ; dans `movement-postpone-action.tsx`, la même alerte pour le report d'un mouvement.
3. Dans `delete-month-action.tsx`, suivre `Mois-supprimer` : mois en minuscules dans le titre, bouton « Supprimer décembre » ; la phrase sur les liens garde les comptes que l'app reçoit déjà, sans les noms des lignes que la planche cite (donnée absente, écart écrit dans le commit).
4. Dans `notice.tsx`, donner au message du bas la forme de `Prevision-supprimee` ; `budget-detail-overlays.tsx` garde l'action « Annuler ».
5. Ne pas construire `Prevision-pointer` (« Pointer aussi les mouvements ? ») : l'app n'a pas ce choix.
6. Adapter `impact-confirm-sheet.spec.tsx`, `budget-line-detail-overlays.spec.tsx`, `delete-month-action.spec.tsx`, `notice.spec.tsx`.

### `3)` Nouveau mois et plusieurs mois

> Deux pages qui gardent leur route et prennent le contenu des planches.

1. Dans `budget/create.tsx`, suivre `Mois-nouveau` : lignes « Mois » et « Période », question « Avec quel modèle ? », modèles en lignes cochables avec « Par défaut » et leur disponible, légende, bloc d'impact, bouton « Créer %{month} » ; le choix du mois ouvre le sélecteur existant.
2. Dans `budget/plan.tsx`, suivre `Mois-plusieurs` : lignes « Du » et « Au », modèle, « N mois choisis » et « 36 au maximum », grille de mois avec « déjà là » et « nouveau », phrase sur les mois existants, bloc d'impact, bouton « Créer N mois ».
3. Garder les morceaux de code exigés par `phase4-budgets-i18n.spec.ts` dans `create.tsx` ; adapter `create-budget-screen.spec.tsx`, `plan-budget-screen.spec.tsx` et `plan-budgets-i18n.spec.ts`.

### `4)` Feuilles d'objectif

> Cinq planches, montants sans cadre.

1. Dans `goal-form-sheet.tsx`, suivre `Objectif-form` (montants en forme `row` ou `hero` selon la planche, nom dans son cadre, sélecteur de date Material).
2. Dans `goal-plan-simulator-sheet.tsx`, suivre `Objectif-simulateur` (montant par mois nu) ; dans `goal-plan-apply-recap.tsx`, suivre `Objectif-recap` (titre « On met ton plan à jour ? »).
3. Dans `goal-generation-stop-sheet.tsx`, suivre `Objectif-pause` ; dans `goal-deletion-sheet.tsx`, suivre `Objectif-supprimer`, en gardant `isBusy={remove.isPending}` et `isBusy={stop.isPending}` exigés par `phase9-goals-planning-i18n.spec.ts`.
4. Adapter `goal-form-sheet.spec.tsx` et `goal-deletion-sheet.spec.tsx`.

### `5)` Feuilles de modèle

> Quatre planches.

1. Dans `template-form-sheet.tsx`, suivre `Modele-nouveau` (nom et description dans leur cadre, choix « Par défaut ») ; la liste de lignes que la planche montre dans la feuille n'est pas construite si l'app crée le modèle avant ses lignes.
2. Dans `template-line-sheet.tsx`, suivre `Modele-ligne` (montant `hero`, bloc d'impact) et remplacer la fenêtre de la question « Et novembre ? » par une étape de la feuille, comme sur `Modele-propager` : deux choix à sélectionner (« Le modèle et novembre », « Le modèle seulement ») avec leur effet chiffré, la note du bas, et un seul bouton dont le libellé suit le choix ; fermer la feuille annule, comme « Annuler » aujourd'hui. Adapter `budget-detail-overlays.spec.tsx` s'il devient rouge après la tâche 2.
3. Dans `template/[id].tsx`, passer la suppression du modèle et celle d'une ligne à `ConfirmAlert` comme sur `Modele-supprimer`, en gardant `dismissable={!removeLine.isPending}` et `dismissable={!removeTemplate.isPending}` exigés par `phase10-templates-i18n.spec.ts`, ou en changeant ce test dans le même commit.
4. Adapter `template-line-sheet.spec.tsx`.

### `6)` Textes et règle écrite

> Les textes changés existent dans les quatre langues et le document de design suit.

1. Ajouter ou changer dans les quatre catalogues les textes des quinze planches qui diffèrent (« Nouveau mois », « Créer %{month} », « Planifier plusieurs mois », « Du », « Au », « Avec quel modèle ? », « %{count} mois choisis », « Créer %{count} mois », « On met ton plan à jour ? », titres et boutons des alertes), avec leurs pluriels ; retirer les clés sans appel.
2. Dans `android/DESIGN.md`, décrire l'alerte centrée (quand l'utiliser, boutons empilés, rouge pour supprimer seulement) et le bloc d'impact.

### `7)` Preuves et commit

> Chaque planche de la phase a sa capture.

1. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
2. Capturer sous `evidence/phase-7/`, à côté du rendu de la planche : `Prevision-supprimer`, `Prevision-supprimee`, `Reporter`, `Mois-supprimer`, `Mois-nouveau`, `Mois-plusieurs`, `Objectif-form`, `Objectif-simulateur`, `Objectif-recap`, `Objectif-pause`, `Objectif-supprimer`, `Modele-nouveau`, `Modele-ligne`, `Modele-propager`, `Modele-supprimer`, en clair, et une alerte en sombre.
3. Un commit local, sans pousser, dont le message dit les écarts, dont `Prevision-pointer` non construite.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | `confirm-alert.spec.tsx` passe après avoir échoué une fois ; le retour système ferme une alerte sans agir |
| 2    | Les captures ressemblent à `Prevision-supprimer`, `Prevision-supprimee`, `Reporter` et `Mois-supprimer` ; supprimer, annuler la suppression et reporter marchent comme avant |
| 3    | Les captures ressemblent à `Mois-nouveau` et `Mois-plusieurs`, en page ; créer un mois et en planifier plusieurs marchent comme avant ; `phase4-budgets-i18n.spec.ts` passe |
| 4    | Les captures ressemblent aux cinq planches d'objectif ; `phase9-goals-planning-i18n.spec.ts` passe |
| 5    | Les captures ressemblent aux quatre planches de modèle ; `phase10-templates-i18n.spec.ts` passe |
| 6    | `cd android && pnpm exec jest src/core/i18n --coverage=false` passe ; `android/DESIGN.md` décrit l'alerte |
| 7    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les quinze paires capture et planche existent |
