---
status: done
---

# Instruction: Web, inversion De/Vers et ligne « Compté dans »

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
                    └── feature/
                        └── net-worth/
                            └── components/
                                ├── transfer-form-dialog.spec.ts ✏️
                                └── transfer-form-dialog.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Ouvrir « Noter un virement » depuis « Compte courant » avec « Épargne » dans la même devise | « De » et « Vers » remplis | system |
| Happy path | Appuyer sur le bouton d'inversion | « De » = Épargne, « Vers » = Compte courant, le résumé suit | system |
| Edge case | « Vers » vide | Bouton grisé | system |
| Edge case | Édition d'un virement dont le « Vers » enregistré est archivé | Bouton grisé | system |
| Edge case | Ligne « Création de … » ou virement dont un compte a été supprimé | Bouton absent | system |
| Edge case | Inverser « budget → compte séparé » | Le choix Épargne ou Dépense disparaît, la description par défaut devient « Virement de … », le résumé dit revenu | system |
| Edge case | Description tapée à la main puis inversion | La description tapée reste | system |
| Edge case | Édition d'un virement dont le compte « De » enregistré est archivé | Après inversion, « Vers » reste vide et l'enregistrement est bloqué | system |
| Happy path | Basculer Épargne puis Dépense sur un virement budget → séparé | La ligne du résumé passe de « Compté dans ce que tu mets de côté » à « Compté dans tes dépenses du mois » | system |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Noter un virement                        │
│ Montant · Date                               │
│ (2) [ De : Compte courant          ▾ ]       │
│ (3)              [⇅]                         │
│ (4) [ Vers : Épargne               ▾ ]       │
│ (5) Compté dans le budget comme              │
│     [ Épargne | Dépense ]                    │
│ (6) Résumé des effets + ligne « Compté dans »│
├──────────────────────────────────────────────┤
│                       Annuler  Noter         │
└──────────────────────────────────────────────┘
```

1. Titre de la fenêtre (inchangé).
2. Champ « De » (inchangé).
3. Bouton d'inversion `swap_vert`, centré entre les deux champs, grisé si un champ est vide ou quand « De » ne propose pas le « Vers » actuel (`isAccountOffered`), absent si les comptes sont verrouillés.
4. Champ « Vers » et son indice (inchangés).
5. Choix Épargne ou Dépense, seulement pour budget → compte séparé (inchangé).
6. Résumé de la phase 1, avec la ligne `countedAs` quand le choix est visible.

## Tasks to do

### `1)` Bouton d'inversion

> Un appui échange les deux comptes avec la règle d'échange existante.

1. `swap()` appelle `setFrom(this.toId())` : `keptTransferTo` renvoie déjà l'ancien « De » comme « Vers » quand il est proposé, sinon `null`.
2. Bouton `matIconButton` `swap_vert` entre les deux `pulpe-account-picker-field`, `aria-label` traduit, `data-testid="transfer-swap-button"`, `[disabled]` si `fromId()` ou `toId()` est `null` ou quand « De » ne propose pas le « Vers » actuel (`isAccountOffered`), rendu seulement hors `areAccountsLocked()`.
3. Clé `netWorth.transfer.swap` en fr, en, de, it.

### `2)` Ligne « Compté dans »

> Changer Épargne ou Dépense change une ligne visible du résumé.

1. Passer `[countedAs]="isBudgetToSeparated() ? crossSideKind() : null"` au bloc.

### `3)` Tests

> Chaque scénario du Test Scope a son test.

1. Ajouter les tests du bouton (échange, grisé, absent, sens inversé vers un revenu, description tapée gardée, compte archivé en édition) et de la ligne `countedAs`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Le bouton échange « De » et « Vers », il est grisé si un champ est vide ou quand « De » ne propose pas le « Vers » actuel (`isAccountOffered`), et absent quand les comptes sont verrouillés. |
| 1 | Inverser un virement budget → compte séparé retire le choix Épargne ou Dépense. |
| 2 | Basculer Épargne ou Dépense change la ligne « Compté dans … » du résumé. |
| 3 | `ng test --include "**/transfer-form-dialog.spec.ts"` passe. |
