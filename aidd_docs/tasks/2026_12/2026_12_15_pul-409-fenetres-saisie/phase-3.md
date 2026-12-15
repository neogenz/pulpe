---
status: pending
---

# Instruction: Web, ligne au défilement des fenêtres de saisie

## Architecture projection

```txt
.
└── frontend/
    └── projects/
        └── webapp/
            └── src/
                └── app/
                    ├── feature/
                    │   ├── budget/
                    │   │   └── budget-details/
                    │   │       ├── budget-line/
                    │   │       │   ├── create/
                    │   │       │   │   └── dialog.ts ✏️
                    │   │       │   └── edit/
                    │   │       │       └── dialog.ts ✏️
                    │   │       └── components/
                    │   │           └── edit-transaction-form/
                    │   │               └── edit-transaction-dialog.ts ✏️
                    │   ├── budget-templates/
                    │   │   └── details/
                    │   │       └── components/
                    │   │           └── edit-template-line-dialog.ts ✏️
                    │   ├── current-month/
                    │   │   └── components/
                    │   │       └── add-transaction-dialog.ts ✏️
                    │   └── net-worth/
                    │       └── components/
                    │           ├── asset-form-dialog.ts ✏️
                    │           └── transfer-form-dialog.ts ✏️
                    ├── styles/
                    │   └── _dialogs.scss ✏️
                    └── ui/
                        └── dialogs/
                            ├── dialog-scroll-edges.spec.ts ✅
                            └── dialog-scroll-edges.ts ✅
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Ouvrir « Prévoir une dépense » dans une fenêtre de 390 × 700 | Le contenu dépasse la hauteur | browser |
| Happy path | Fenêtre ouverte, rien défilé | Ligne au-dessus des boutons, pas de ligne sous le titre | browser |
| Happy path | Défiler au milieu | Les deux lignes | browser |
| Happy path | Défiler tout en bas | Ligne sous le titre seulement | browser |
| Edge case | Contenu qui tient sans défiler (grand écran) | Aucune ligne | browser |
| Edge case | Le contenu grandit sans défilement (message d'erreur, choix qui apparaît) | La ligne du bas apparaît d'elle-même | browser |
| Edge case | Thème sombre | Ligne visible, couleur `outline-variant` | browser |
| Edge case | Test unitaire de la directive avec un `IntersectionObserver` simulé | Les attributs suivent l'état des sentinelles et l'observateur est déconnecté à la destruction | system |

## Tasks to do

### `1)` Directive `DialogScrollEdges`

> Dire de quel côté du contenu est caché.

1. Sélecteur `mat-dialog-content[pulpeScrollEdges]` ; crée une sentinelle vide au début et à la fin de l'hôte.
2. Un `IntersectionObserver` avec l'hôte comme racine, comme `layout/main-layout.ts` : pose `data-hidden-above` quand la sentinelle du haut sort, `data-hidden-below` quand celle du bas sort.
3. Déconnexion à la destruction ; rien côté serveur (`afterNextRender`).

### `2)` Styles

> Colorer les bordures seulement quand du contenu est caché.

1. Dans `styles/_dialogs.scss` : `[pulpeScrollEdges]` reçoit `border-top: 1px solid transparent` ; `[data-hidden-above]` la colore en `var(--mat-sys-outline-variant)`.
2. `[data-hidden-below] ~ .mat-mdc-dialog-actions` colore la bordure transparente que Material met déjà au-dessus des boutons.
3. Material remet à zéro la marge du premier et du dernier enfant de `mat-dialog-content` : les sentinelles prennent ces places, donc la remise à zéro passe au deuxième et à l'avant-dernier enfant.

### `3)` Les 7 fenêtres

> Brancher la directive sur chaque fenêtre de saisie.

1. Ajouter `pulpeScrollEdges` et l'import sur `mat-dialog-content` de : ajout de transaction, édition de transaction, création et édition de prévision, virement, ligne de modèle, élément du patrimoine.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Les attributs `data-hidden-above` et `data-hidden-below` suivent le défilement et les changements de taille du contenu. |
| 2 | Une ligne apparaît sous le titre ou au-dessus des boutons seulement quand du contenu est caché de ce côté, en clair et en sombre. |
| 3 | Les 7 fenêtres de saisie ont la ligne ; les autres fenêtres ne changent pas. |
