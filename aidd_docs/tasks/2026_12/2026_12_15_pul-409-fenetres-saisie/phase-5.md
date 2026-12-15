---
status: pending
---

# Instruction: Web, vérification, PR brouillon et validation de Maxime

## Architecture projection

```txt
.
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | App locale (`pnpm dev:frontend`, Supabase local, compte seed) | Pages accessibles | browser |
| Happy path | Ouvrir les 6 fenêtres avec résumé, en clair et en sombre, à 1440 et 390 px | Captures du résumé | browser |
| Happy path | Noter un virement, inverser, basculer Épargne/Dépense | Comportements de la phase 2 | browser |
| Happy path | Faire défiler les 7 fenêtres | Lignes de la phase 3 | browser |
| Happy path | Survoler puis ouvrir un élément du patrimoine | Une seule requête de détail | browser |
| Edge case | Mesurer le contraste du texte du bloc en clair et en sombre | Au moins 4,5:1 | browser |

## Tasks to do

### `1)` Contrôles du projet

> Le HEAD web passe les contrôles.

1. `pnpm quality` à la racine, `ng build`, `ng test` du webapp.

### `2)` Revue indépendante

> Un relecteur qui n'a pas écrit le code lit seulement les commits de cette session.

1. Corriger chaque constat confirmé.

### `3)` Parcours en vrai et captures

> Chaque scénario de la phase 1 à 4 vérifié dans l'app.

1. Captures du résumé en clair et en sombre pour Maxime.

### `4)` PR brouillon

> Une seule PR vers `main`.

1. Commit local par phase, push, PR brouillon en français.
2. Estimation des lignes nettes (web) et découpage proposé si on dépasse ~300.
3. Pause : Maxime teste la preview Vercel et valide le rendu et les textes « Compté dans … » avant iOS et Android.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `pnpm quality`, `ng build` et `ng test` verts sur le HEAD final web. |
| 2 | Aucun constat confirmé ouvert. |
| 3 | Captures clair et sombre envoyées à Maxime. |
| 4 | PR brouillon ouverte, validation de Maxime reçue. |
