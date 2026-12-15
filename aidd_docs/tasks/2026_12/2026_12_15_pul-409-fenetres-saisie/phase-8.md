---
status: pending
---

# Instruction: Vérification finale et PR prête à relire

## Architecture projection

```txt
.
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Happy path | Contrôles sur le HEAD final | Tout vert | cli |
| Happy path | Parcours virement et résumé sur web, iOS, Android | Même comportement sur les trois | system |

## Tasks to do

### `1)` Contrôles du projet

> Le HEAD final passe tous les contrôles.

1. `pnpm quality`, `ng build`, `ng test`, iOS `xcodebuild test`, Android `quality`.

### `2)` Revue indépendante des commits iOS et Android

> Un relecteur extérieur, limité aux commits de la session.

1. Corriger chaque constat confirmé.

### `3)` PR

> Description à jour, toujours en brouillon.

1. Mettre à jour la description, dire ce qui attend Maxime.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Contrôles verts sur le HEAD final. |
| 2 | Aucun constat confirmé ouvert. |
| 3 | PR brouillon à jour, ni fusionnée ni déployée. |
