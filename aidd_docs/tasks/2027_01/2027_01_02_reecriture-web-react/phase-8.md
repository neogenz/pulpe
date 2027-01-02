---
status: pending
---

# Instruction: Objectifs d'épargne

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── frontend/
│   └── e2e/
│       └── config/
│           └── react-ready.ts  ✏️
└── web/
    └── src/
        ├── core/  ✏️
        ├── features/
        │   └── savings-goals/  ✅
        ├── pulpe/  ✏️
        └── routes/  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Un objectif en cours, un en retard, un atteint, un sans échéance | Mêmes états dans les deux apps | browser |
| Happy path   | Créer un objectif, simuler un effort, l'appliquer | Les mois à venir portent le nouvel effort, comme dans l'app actuelle | browser |
| Edge case    | Comparer l'effort par mois du détail et du simulateur | Le même montant, PUL-421 étant réglé | browser |
| Edge case    | Fermer « Nouvel objectif » rempli | Confirmation avant d'abandonner ; fermeture directe si rien n'est saisi (PUL-420) | browser |
| Edge case    | Annuler une simulation | Le plan d'avant, sans aucun envoi | browser |
| Edge case    | Retirer de l'argent pour une dépense | Le retrait apparaît dans l'objectif et dans le mois | browser |
| Edge case    | Supprimer un objectif qui a des prévisions | Même question et même effet qu'aujourd'hui | browser |
| Edge case    | Budget déjà créé où le versement de l'objectif manque | « Complète ton plan » montre les prévisions à ajouter avant de les créer | browser |
| Edge case    | Mettre en pause ou terminer un objectif, ou avancer son échéance, avec des prévisions à venir | Choix entre les retirer, les garder sans objectif et ne rien changer | browser |
| Edge case    | Objectif long, sur plusieurs années | La liste des mois reste fluide et lisible au clavier | browser |
| Teardown     | Supprimer l'objectif créé | Mois de départ | browser |

## Wireframe

```txt
┌────────────────────────────────────────────────────────┐
│ (1) Retour   nom, statut, dates                  menu  │
├───────────────────────────┬────────────────────────────┤
│ (2) Progression           │ (3) Trajectoire            │
│  épargné, cible, reste    │  réel, prévu, échéance     │
│  effort par mois          │                            │
├───────────────────────────┴────────────────────────────┤
│ (4) Plan : résumé                        [ Ajuster ]   │
├────────────────────────────────────────────────────────┤
│ (5) Mois par mois : prévu, pointé, retrait             │
├────────────────────────────────────────────────────────┤
│ (6) Simulation en cours      [ Annuler ] [ Appliquer ] │
└────────────────────────────────────────────────────────┘
```

1. En-tête : modifier, mettre en pause, terminer, supprimer.
2. Où en est l'objectif.
3. Où il va, avec un texte équivalent.
4. Le plan, et l'entrée du simulateur.
5. Chaque mois, modifiable pendant une simulation.
6. Barre fixe, seulement pendant une simulation. La planche de la phase 1 gagne.

## Tasks to do

### `1)` Liste et détail

> Chaque état d'un objectif se reconnaît sans lire la couleur.

1. Partir de `android/src/features/savings-goals/`.
2. Épargne jamais affichée comme une alerte (`DESIGN.md`).

### `2)` Créer et modifier

> Une saisie ne se perd pas en silence.

1. Formulaire avec la confirmation d'abandon de la phase 5 (PUL-420, côté web seulement).
2. Quand l'objectif s'arrête ou que son échéance avance, demander quoi faire des prévisions restantes (`goal-generation-stop-dialog.ts`).

### `3)` Simuler et appliquer

> Les formules de `pulpe-shared`, sans en réécrire une.

1. Avant cette tâche, PUL-421 est réglé dans sa propre PR : Maxime choisit la règle, puis `shared/`, le jumeau iOS et `docs/SAVINGS.md` changent ensemble.
2. Simuler sans rien envoyer, puis appliquer en un seul envoi.
3. Montants du simulateur au clavier comme à la souris.
4. Garder « Complète ton plan » (`goal-plan-repair-callout.ts`), qu'aucun test navigateur ne couvre.

### `4)` Lancer les tests communs sur React

1. Ajouter à `react-ready.ts` : `savings-goals-progress`, `savings-goal-initial-amount`, `savings-goal-withdrawals`, `savings-goal-deletion`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Les quatre objectifs du compte de test montrent les mêmes chiffres dans les deux apps |
| 2    | Un formulaire rempli ne se ferme jamais sans question, et arrêter un objectif demande quoi faire de ses prévisions |
| 3    | Le scénario chiffré de PUL-421 donne le même montant dans le détail et dans le simulateur ; « Complète ton plan » crée les mêmes prévisions dans les deux apps |
| 4    | Les quatre fichiers passent sur `react` et sur `angular` |
