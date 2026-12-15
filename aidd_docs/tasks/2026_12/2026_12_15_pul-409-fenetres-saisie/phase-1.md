---
status: pending
---

# Instruction: Web, résumé des effets en colonnes

## Architecture projection

```txt
.
└── frontend/
    └── projects/
        └── webapp/
            ├── public/
            │   └── i18n/
            │       ├── de.json ✏️
            │       ├── en.json ✏️
            │       ├── fr.json ✏️
            │       └── it.json ✏️
            └── src/
                └── app/
                    └── pattern/
                        └── movement-effect/
                            ├── movement-effect-block.spec.ts ✏️
                            └── movement-effect-block.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Monter `MovementEffectBlock` avec un effet de dépense sur « Compte courant » 4'200 → 4'157 et un disponible 6'000 → 5'957 | Le bloc s'affiche | system |
| Happy path | Lire le bloc | Phrase « Ton disponible baisse de 43 » avec une icône, puis « Compte courant », « 4'200 », « → », « 4'157 » en gras et « −43 » | system |
| Happy path | Virement de 43 de « Compte courant » vers « Épargne » | « −43 » sur Compte courant, « +43 » sur Épargne | system |
| Edge case | Un compte passe sous zéro (20'000 → −5'000) | Le nouveau solde porte `text-financial-negative` | system |
| Edge case | Une ligne « déjà compris dans ta saisie du … » | Ni soldes ni variation | system |
| Edge case | Une dette (« Reste dû sur Carte pro ») 0 → 300 | Variation « +300 », libellé de dette gardé | system |
| Edge case | Lecteur d'écran | Le texte `sr-only` reste identique à aujourd'hui | system |
| Edge case | Fenêtre en clair puis en sombre, 390 px de large | Cadre détaché de la fenêtre, chiffres alignés, contraste ≥ 4,5:1 | browser |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Budget · décembre 2026                   │
│ (2) [↘] Ton disponible baisse de 43          │
│         6'000 → 5'957                        │
│ (3) Une fois pointée :                       │
│ (4) Compte courant −43       4'200 → 4'157   │
│     Épargne +43              1'000 → 1'043   │
│ (5) Compté dans ce que tu mets de côté       │
└──────────────────────────────────────────────┘
```

1. Mois visé, quand le mouvement atterrit dans un budget choisi (inchangé).
2. Verdict avec une icône de tendance, puis disponible avant atténué → après en gras.
3. En-tête « Une fois pointée : » quand le mouvement n'est pas pointé (inchangé).
4. Une ligne par compte : nom et variation à gauche, ancien solde atténué, flèche, nouveau solde en gras à droite, colonnes alignées entre les lignes.
5. Ligne du choix Épargne ou Dépense d'un virement (ajoutée en phase 2, entrée `countedAs`).

## Tasks to do

### `1)` Nouveau rendu du bloc

> Le résumé se détache de la fenêtre et se lit en colonnes.

1. Cadre : `rounded-panel`, `border border-outline-variant`, fond `bg-surface-container-low` à la place de `bg-surface-container` (la fenêtre est en `surface-container-high`).
2. Verdict : icône `trending_down` / `trending_up` / `trending_flat` (`aria-hidden`) devant la phrase ; chiffres du disponible dessous, avant en `text-on-surface-variant`, après en `font-semibold`.
3. Comptes : une grille commune `grid-cols-[minmax(0,1fr)_auto_auto_auto]` (nom + variation, avant, flèche, après), `tabular-nums`, `ph-no-capture` sur chaque chiffre.
4. Variation : `after − before` au centime, signée avec `−` (U+2212) ou `+`, formatée par `formatEffectFigure` dans la devise du compte ; absente pour une ligne « déjà compris » ou une variation nulle.
5. Nouveau solde négatif : `text-financial-negative` (remplace `text-pulpe-amber`, qui n'existe pas).
6. Nouvelle entrée `countedAs: 'saving' | 'expense' | null` et ses clés `movementEffect.countedAs.saving` / `.expense` (fr, en, de, it), lue aussi dans le texte `sr-only`.
7. Le texte `sr-only` garde ses clés actuelles.

### `2)` Tests du bloc

> Les tests décrivent le nouveau rendu.

1. Adapter les tests qui lisaient « Nom : avant → après » aux cellules de la grille.
2. Ajouter : variation −/+ sur un virement, absence de variation sur « déjà compris », `text-financial-negative`, ligne `countedAs`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Un virement de 43 montre « −43 » sur le compte de départ et « +43 » sur le compte d'arrivée, soldes alignés en colonnes. |
| 1 | Un solde qui passe sous zéro s'affiche en ambre (`--pulpe-financial-negative`). |
| 1 | En clair et en sombre, chaque texte du bloc mesure au moins 4,5:1 sur le fond du bloc. |
| 2 | `ng test --include "**/movement-effect-block.spec.ts"` passe, et chaque nouveau test rougit quand on casse la ligne qu'il couvre. |
