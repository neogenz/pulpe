---
status: pending
---

# Instruction: Web : réglage, champ « Compte », sections, bloc d'effet, À pointer

## Architecture projection

```txt
.
└── frontend/projects/webapp/
    ├── public/i18n/
    │   ├── fr.json ✏️
    │   ├── en.json ✏️
    │   ├── de.json ✏️
    │   └── it.json ✏️
    └── src/app/
        ├── testing/net-worth-fixtures.ts ✏️
        ├── core/
        │   ├── asset/net-worth.ts ✏️
        │   ├── budget-template/budget-templates-api.ts ✏️
        │   └── budget/
        │       ├── excel-export.service.ts ✏️
        │       └── excel-export.service.spec.ts ✏️
        ├── pattern/
        │   ├── account-picker/
        │   │   ├── account-picker-field.ts ✏️
        │   │   └── account-picker-field.spec.ts ✏️
        │   └── movement-effect/
        │       ├── movement-effect-block.ts ✅
        │       └── movement-effect-block.spec.ts ✅
        └── feature/
            ├── net-worth/
            │   ├── net-worth-page.ts ✏️
            │   ├── net-worth-page.spec.ts ✏️
            │   ├── services/net-worth-store.ts ✏️
            │   └── components/
            │       ├── asset-form-dialog.ts ✏️
            │       ├── asset-form-dialog.schema.ts ✏️
            │       ├── asset-form-dialog.spec.ts ✏️
            │       ├── net-worth-asset-row.ts ✏️
            │       └── net-worth-asset-row.spec.ts ✏️
            ├── settings/
            │   ├── settings-page.ts ✏️
            │   └── settings-page.spec.ts ✏️
            ├── budget/budget-details/
            │   ├── budget-line/create/dialog.ts ✏️
            │   ├── budget-line/edit/dialog.ts ✏️
            │   ├── store/budget-details-store.ts ✏️
            │   ├── store/budget-details-store.spec.ts ✏️
            │   ├── view-models/budget-item-data-builder.ts ✏️
            │   ├── view-models/budget-item-data-builder.spec.ts ✅
            │   ├── view-models/budget-details.view-model.ts ✏️
            │   ├── transaction-import/transaction-import.view-model.ts ✏️
            │   ├── transaction-import/transaction-import.view-model.spec.ts ✏️
            │   ├── transaction-import/transaction-import-dialog.ts ✏️
            │   └── components/
            │       ├── budget-items-container.ts ✏️
            │       ├── separated-account-section.ts ✅
            │       ├── edit-transaction-form/edit-transaction-form.ts ✏️
            │       └── edit-transaction-form/edit-transaction-dialog.ts ✏️
            ├── budget-templates/details/
            │   ├── services/template-line-store.ts ✏️
            │   ├── services/template-details-store.ts ✏️
            │   ├── services/template-details-store.spec.ts ✏️
            │   └── components/
            │       ├── edit-template-line-dialog.ts ✏️
            │       └── template-lines-grid.ts ✏️
            └── current-month/
                ├── services/dashboard-store.ts ✏️
                ├── services/dashboard-store.spec.ts ✏️
                └── components/
                    ├── add-transaction-form.ts ✏️
                    ├── add-transaction-dialog.ts ✏️
                    ├── add-transaction-bottom-sheet.ts ✏️
                    └── dashboard-unchecked-forecasts.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Fixtures `net-worth-fixtures.ts` et détail du jeu d'essai ; en local, `pnpm dev` sur la base locale remise par `bun run supabase:reset`, flag `net_worth` allumé | disponible 6 000, fortune 25 000 | browser |
| Happy path | Créer Chantier Dupont sur « Compter dans mon budget du mois : non » (CA1) ; Mon patrimoine (CA3) | texte d'aide affiché sur non ; badge « Séparé du budget », fortune 25 000 | browser |
| Happy path | Réglages > Compte par défaut ; menu de Chantier Dupont (CA5) ; Revolut défaut passé sur non (CA6) | Chantier Dupont absent des deux ; « Revolut ne sera plus ton compte par défaut », puis « Aucun » | browser |
| Happy path | Champ « Compte » d'une prévision (CA7) ; Menuisier, Acompte, Carreleur sur Chantier Dupont (CA8–CA11) | groupe « Séparés du budget » ; section titrée, badge, « Entrées 10 000 · Sorties 8 000 », disponible 6 000 | browser |
| Happy path | Bloc d'effet sur Courses 80 (CA24), Carreleur (CA25), Charpente, Chantier Lyon, Carte pro (CA26), Menuisier modifié (CA27) | textes et chiffres du ticket, le bouton d'enregistrement désigne le bloc par `aria-describedby` | browser |
| Happy path | Modèle avec Assurance chantier (CA21, CA28) ; import rattaché à Carreleur (CA12, CA23) ; À pointer (CA30) ; objectif Voyage (CA31) | section du modèle hors totaux et « Le disponible de départ du modèle ne bouge pas » ; Carreleur sous Chantier Dupont ; groupe par compte, « Tout est pointé » seulement après ; objectif 500, disponible 6 000 | browser |
| Edge case  | Menuisier repassé sur Compte courant puis retour (CA13) ; compte archivé (CA18) ; mouvement sans compte (CA14) | sort puis revient dans la section, disponible 1 000 puis 6 000 ; section gardée, absent du champ ; reste au budget | browser |
| Edge case  | Flag éteint (CA4, CA28) avec un mouvement séparé existant | ni réglage ni champ ni bloc ; la section s'affiche, titrée par le nom du compte | browser |
| Edge case  | Export Excel d'un mois avec Chantier Dupont (CA20) | bloc par compte séparé hors des sommes du mois | system |
| Teardown   | `bun run supabase:reset` | base locale remise | system |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Mois de novembre : hero Disponible 6 000  │
├──────────────────────────────────────────────┤
│ (2) Prévisions et mouvements du budget        │
├──────────────────────────────────────────────┤
│ (3) Chantier Dupont   [Séparé du budget]      │
│     Ne compte pas dans Disponible à dépenser  │
│     Entrées 10 000 · Sorties 8 000            │
│     Carreleur · Menuisier · Acompte Dupont    │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (4) Formulaire : montant, nature, Compte      │
│     Aucun / mes comptes / mes dettes /        │
│     Séparés du budget                         │
│ (5) Ton disponible ne bouge pas               │
│     Chantier Dupont : 20 000 → 19 920         │
│ (6) [Enregistrer]                             │
└──────────────────────────────────────────────┘
```

1. Hero du mois : chiffres calculés sur la part budget seulement (inchangé).
2. Listes existantes du budget, sans aucun mouvement séparé.
3. Section d'un compte séparé, sous les autres, une par compte, par ordre alphabétique ; ses lignes se pointent, se modifient, se suppriment.
4. Champ « Compte » groupé par la fonction partagée.
5. Bloc d'effet après le champ « Compte », dès que le montant dépasse 0.
6. Bouton d'enregistrement, `aria-describedby` vers le bloc, jamais désactivé par lui.

## Tasks to do

### `1)` Le réglage et le compte par défaut

> Un compte se crée ou se modifie séparé ; il n'est jamais proposé comme compte par défaut.

1. `asset-form-dialog.schema.ts` et `asset-form-dialog.ts` : bascule « Compter dans mon budget du mois » (oui par défaut), texte de CA1 sur non, « {nom} ne sera plus ton compte par défaut » quand le compte édité est le défaut et passe sur non ; absent flag éteint (CA4).
2. `net-worth-store.ts` : envoie `separatedFromBudget`, recharge les réglages après la séparation du compte par défaut.
3. `net-worth-asset-row.ts` : badge « Séparé du budget » ; `setDefault` caché quand `!isAccountOffered(assets, { list: 'defaultAccount' }, asset.id)`.
4. `settings-page.ts` : options = `accountChoices(assets, { list: 'defaultAccount' })`.

### `2)` Le champ « Compte »

> Le champ ne filtre plus de son côté.

1. `account-picker-field.ts` : groupes = `accountChoices(assets, { list: 'account', selectedId })`, groupe « Séparés du budget » avec le badge (CA7, CA18).

### `3)` Sections du budget

> Les mouvements séparés vivent dans une section par compte, sous les autres.

1. `budget-details-store.ts` : garde `separatedAccounts` ; pointage, modification, suppression trouvent l'élément dans une section ; une création ou un changement de compte place l'élément avec `movementSide` (ids séparés = sections ∪ comptes séparés de la fortune), puis le rechargement existant.
2. `budget-item-data-builder.ts` et `budget-details.view-model.ts` : éléments d'une section construits comme ceux du budget ; « Dépassées » et « Rattraper » ne lisent que le budget.
3. `separated-account-section.ts` : titre, badge, « Ne compte pas dans Disponible à dépenser », « Entrées X · Sorties Y » (`BudgetFormulas.calculateTotalIncome` / `calculateTotalExpenses`), lignes réutilisant les rangées existantes, filtre pointé et recherche appliqués ; rendue par `budget-items-container.ts` après les autres, même flag éteint.

### `4)` Bloc d'effet

> Chaque formulaire annonce l'effet du mouvement avant l'enregistrement.

1. `movement-effect-block.ts` : entrée = résultat de `movementEffect` (ou `templateLineEffect`) ; verdict « Ton disponible baisse de X / monte de X / ne bouge pas », « A → B », « Une fois pointée : » / « Une fois pointé : » (Revenu), une ligne par compte (« {compte} : A → B », « Reste dû sur {compte} : A → B »), chiffre négatif en encre ocre, devise du compte ; une seule lecture pour les lecteurs d'écran (CA28) ; rien flag éteint.
2. Les cinq formulaires (`create/dialog.ts`, `edit/dialog.ts`, `edit-template-line-dialog.ts`, `add-transaction-form.ts`, `edit-transaction-form.ts`) : bloc juste après `pulpe-account-picker-field`, entrée calculée par `movementEffect` à partir du mois chargé (budget + sections), de la fortune et de ses `rates`.
3. Boutons d'enregistrement (`create/dialog.ts`, `edit/dialog.ts`, `edit-template-line-dialog.ts`, `add-transaction-dialog.ts`, `add-transaction-bottom-sheet.ts`, `edit-transaction-dialog.ts`) : `aria-describedby` vers le bloc.

### `5)` Modèle, import, À pointer, export

> Les autres écrans lisent les sections du serveur.

1. `budget-templates-api.ts` : `templateLinesResponseSchema` ; `template-details-store.ts` garde `separatedAccounts`, totaux sur `data` seulement (CA21) ; `template-line-store.ts` place une ligne créée ou modifiée par `movementSide` (section ou `templateLines`), sans quoi elle compterait dans les totaux jusqu'au rechargement ; `template-lines-grid.ts` rend les sections.
2. `transaction-import.view-model.ts` et `transaction-import-dialog.ts` : prévisions avec `separatedAccountName` groupées sous leur compte, après les autres (CA12).
3. `dashboard-store.ts` : `#addTransactionMutation` place le mouvement créé par `movementSide` au lieu de l'ajouter à `transactions` ; à pointer = budget puis sections ; le nombre « … à pointer » et « Tout est pointé » les comptent (CA30) ; `dashboard-unchecked-forecasts.ts` les groupe par compte.
4. `excel-export.service.ts` : par mois, un bloc par compte séparé après les lignes du mois, hors des plages `SUM`.

### `6)` Textes

> fr, en, de, it en parité.

1. Clés nouvelles dans les quatre catalogues ; `catalog-parity.spec.ts` et `pnpm test:lexicon` verts.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `cd frontend && pnpm exec ng test --include "**/asset-form-dialog.spec.ts" --include "**/net-worth-asset-row.spec.ts" --include "**/settings-page.spec.ts" --include "**/net-worth-page.spec.ts"` vert : CA1, CA3, CA4, CA5, CA6. |
| 2 | `ng test --include "**/account-picker-field.spec.ts"` vert : CA7, CA18. |
| 3 | `ng test --include "**/budget-details-store.spec.ts" --include "**/budget-item-data-builder.spec.ts"` vert : CA11, CA13, CA14, CA18, CA22 ; dans le navigateur, la section du jeu d'essai affiche « Entrées 10 000 · Sorties 8 000 ». |
| 4 | `ng test --include "**/movement-effect-block.spec.ts"` vert : CA24–CA28 avec les textes du ticket ; dans le navigateur, le bloc suit le choix du compte et l'enregistrement reste possible sous zéro. |
| 5 | `ng test --include "**/template-details-store.spec.ts" --include "**/transaction-import.view-model.spec.ts" --include "**/dashboard-store.spec.ts" --include "**/excel-export.service.spec.ts"` vert : CA12, CA20, CA21, CA23, CA30, CA31. |
| 6 | `pnpm test:lexicon` vert ; `cd frontend && pnpm exec ng build` vert (strictTemplates). |
