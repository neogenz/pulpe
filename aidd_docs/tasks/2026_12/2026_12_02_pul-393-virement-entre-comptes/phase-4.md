---
status: pending
---

# Instruction: Couche D : web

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
        ├── core/
        │   ├── asset/
        │   │   ├── asset-api.ts ✏️
        │   │   └── asset-api.spec.ts ✏️
        │   └── date/
        │       ├── entry-date.ts ✅
        │       └── entry-date.spec.ts ✅
        ├── pattern/
        │   ├── account-picker/
        │   │   ├── account-picker-field.ts ✏️
        │   │   └── account-picker-field.spec.ts ✏️
        │   └── movement-effect/
        │       ├── movement-effect-block.ts ✏️
        │       └── movement-effect-block.spec.ts ✏️
        ├── testing/net-worth-fixtures.ts ✏️
        └── feature/net-worth/
            ├── net-worth-page.ts ✏️
            ├── net-worth-page.spec.ts ✏️
            ├── components/
            │   ├── entry-date.ts ❌
            │   ├── entry-date.spec.ts ❌
            │   ├── transfer-form-dialog.ts ✅
            │   ├── transfer-form-dialog.spec.ts ✅
            │   ├── asset-form-dialog.ts ✏️
            │   ├── asset-form-dialog.spec.ts ✏️
            │   ├── asset-form-dialog.schema.ts ✏️
            │   ├── asset-form-dialog.schema.spec.ts ✏️
            │   ├── net-worth-asset-row.ts ✏️
            │   └── net-worth-asset-row.spec.ts ✏️
            ├── detail/
            │   ├── asset-detail-page.ts ✏️
            │   └── asset-detail-page.spec.ts ✏️
            └── services/
                ├── net-worth-dialog.service.ts ✏️
                ├── net-worth-dialog.service.spec.ts ✏️
                ├── net-worth-store.ts ✏️
                └── net-worth-store.spec.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Specs Vitest avec le jeu d'essai du ticket servi par `injectNetWorthResource` simulé (`testing/net-worth-fixtures.ts`), flag `net_worth` allumé, horloge au 12 novembre | page, détail et dialogues prêts | cli |
| Happy path | Menu « Actions pour Compte courant », puis bouton du détail (CA1) | « Noter un virement » juste après « Modifier » ; à côté de « Modifier » sur le détail ; dialogue ouvert avec « De : Compte courant » | browser |
| Happy path | Montant 600 (CA2) | « Vers » sur Revolut ; bloc « Ton disponible ne bouge pas », « Compte courant : 5 000 → 4 400 », « Revolut : 200 → 800 » ; « Noter le virement » envoie `{ fromAssetId, toAssetId, amount: 600 }` sans `transferredAt` | browser |
| Happy path | Ligne « Virement vers Revolut » du détail touchée, montant 700, enregistrer ; puis « Supprimer le virement », confirmer (CA8, CA9) | « Modifier le virement » rempli ; bloc 4 400 → 4 300 et 800 → 900 ; `PATCH` du montant seul ; étape « Supprimer ce virement ? » avec 4 300 → 5 000 et 900 → 200 ; `DELETE` | browser |
| Happy path | Création de Chantier Martin, séparé, 3 000, question sur Compte courant (CA11) | « Cet argent est sur un de tes comptes ? » sur « Non » par défaut ; « Compte courant passera de 5 000 à 2 000 » ; `fundedFromAssetId` envoyé | browser |
| Edge case  | « Vers » depuis Compte courant ; « De » choisi sur le compte de « Vers » ; sans Revolut ; depuis Chantier Dupont ; « De » Chantier Lyon (CA4 à CA7) | phrase CA4 ; échange ; « Aucun compte possible », phrase CA4, bouton grisé ; Chantier Martin seul et phrase CA6 avec le nom ; « Aucun autre compte en EUR. » | browser |
| Edge case  | Date du 10 novembre (CA10) ; date après aujourd'hui | `transferredAt` = début du 10 en heure locale ; ligne « Revolut : déjà compris dans ta saisie du 11 novembre » ; le sélecteur n'offre pas demain | browser |
| Edge case  | Ligne « Création de Chantier Martin » touchée (CA14, CA15) | titre « Création de Chantier Martin », seul le montant se modifie, « Supprimer la ligne » → « Supprimer cette ligne ? » | browser |
| Edge case  | Dette, compte archivé, Chantier Lyon (CA1) ; question pour une dette, une valeur 0, en modification, ou sans compte proposé (CA13) | aucune action « Noter un virement » ; aucune question | browser |
| Edge case  | Libellés en anglais (« Transfer to Revolut », « Opening of Chantier Martin ») ; ligne de virement d'un compte supprimé ; ligne grise d'un virement compris | libellés traduits ; « Virement vers un compte supprimé » et « un compte supprimé » en lecture seule, montant, date et suppression ouverts ; légende « Déjà compris dans ta saisie du … » gardée | browser |
| Edge case  | Formulaires existants qui lisent `AccountPickerField` et le bloc d'effet (Prévision, imprévu, ligne de modèle, compte par défaut) | inchangés, specs existantes vertes | cli |
| Teardown   | Fin des specs | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Noter un virement                         │
│ (2) Montant [ 600 ]        Date [ 12.11.2026 ]│
│ (3) De   [ Compte courant                  ▾ ]│
│ (4) Vers [ Revolut                         ▾ ]│
│ (5) Les comptes séparés du budget ne sont pas │
│     proposés. Pour mettre de l'argent …       │
│ (6) Ton disponible ne bouge pas               │
│     Compte courant : 5 000 → 4 400            │
│     Revolut : 200 → 800                       │
│ (7) [Annuler]            [Noter le virement]  │
│ (8) Supprimer le virement                     │
├──────────────────────────────────────────────┤
│ (9) Détail · historique                       │
│   ⇄ Virement vers Revolut   12 nov.    −600 > │
│     Saisie                  1 nov.    5 000   │
└──────────────────────────────────────────────┘
```

1. Titre : « Noter un virement », « Modifier le virement » en modification, le libellé traduit `creation` pour une ligne de création ; la phrase de PUL-394 viendra dessous.
2. Montant et date (aujourd'hui par défaut, `max` aujourd'hui) ; la date est en lecture seule pour une ligne de création.
3. « De » : `AccountPickerField` sur `transferFrom`, sans « Aucun », groupes et badge « Séparé du budget » ; en lecture seule pour une ligne de création ou un compte supprimé.
4. « Vers » : `transferTo` avec « De » ; changer « De » passe par `keptTransferTo` ; vide, il affiche « Aucun compte possible ».
5. Phrase de `transferToHint` (CA4, CA6, CA7), absente quand `null`.
6. Bloc d'effet de `transferEffect`, ligne « déjà compris » pour `includedIn`, ocre quand un compte passe sous zéro.
7. Actions ; « Noter le virement » grisé sans « Vers » ou sans montant > 0 ; « Enregistrer » en modification.
8. Suppression en modification seulement : « Supprimer le virement » ou « Supprimer la ligne », puis une étape de confirmation avec le même bloc.
9. Ligne de virement de l'historique : icône `swap_horiz` (« Virement »), libellé traduit tiré de `transfer.label` (jamais `name`), touchable ; les autres lignes ne changent pas.

## Tasks to do

### `1)` La date d'une saisie hors de la fonctionnalité

> Le bloc d'effet, partagé, formate la date d'une saisie comme la page.

1. Déplacer `feature/net-worth/components/entry-date.ts` et sa spec vers `core/date/entry-date.ts` ; mettre à jour `asset-form-dialog.ts`, `net-worth-asset-row.ts`, `asset-detail-page.ts`.

### `2)` Le champ de compte pour « De », « Vers » et la question (CA4 à CA7, CA11, CA13)

> Un seul champ de compte sert toutes les listes, sans filtrer lui-même.

1. `account-picker-field.ts` : `request = input<AccountListRequest | null>(null)` qui remplace `list` quand il est posé ; `noneKey = input<string | null>('netWorth.link.none')` (`null` : pas de choix vide) ; `emptyKey = input<string | null>(null)` (posé : le champ reste affiché, désactivé, avec ce texte, au lieu de se cacher).
2. Specs : les trois variantes, `noneKey` `null`, `emptyKey`, les listes existantes inchangées.

### `3)` La ligne « déjà compris » du bloc d'effet (CA10)

> Le bloc dit qu'une saisie comprend déjà le virement au lieu d'un « 200 → 200 ».

1. `movement-effect-block.ts` : une ligne `includedIn` lit `movementEffect.included` (« {name} : déjà compris dans ta saisie du {date} »), date par `formatEntryDate` ; `effect` accepte un `MovementEffect` de `transferEffect` tel quel.
2. Spec : la ligne `includedIn`, les lignes existantes inchangées, aucune figure quand `delta` vaut 0.

### `4)` Le dialogue du virement (CA2, CA4 à CA10, CA14, CA15)

> Noter, modifier et supprimer un virement ou une ligne de création se fait dans un seul dialogue.

1. `transfer-form-dialog.ts` (signal forms, comme `asset-form-dialog.ts:314-321`), données `{ fromId } | { transfer }`, régions du Wireframe ; « De » et « Vers » par la tâche 2 avec `selectedId` enregistré en modification (le « Vers » enregistré seulement tant que « De » est celui enregistré, `keptTransferTo` avec `stored`) ; effet par `transferEffect` sur `injectNetWorthResource` ; date par `matDatepicker` `[max]` (comme `edit-transaction-form.ts:196-222`), début du jour local quand la date n'est pas aujourd'hui (`planner-notes.md` « Day and instant ») ; ligne de création : seul le montant ; compte supprimé : « un compte supprimé » en lecture seule.
2. Création : `{ fromAssetId, toAssetId, amount, transferredAt? }` ; modification : seulement les champs changés, `transferredAt: null` pour aujourd'hui.
3. Suppression : étape « Supprimer ce virement ? » ou « Supprimer cette ligne ? » avec le bloc (`after: null`), puis `DELETE`.
4. `transfer-form-dialog.spec.ts` : chaque ligne du Test Scope sur le dialogue.

### `5)` Les entrées : menu, détail et historique (CA1, CA3, CA8, CA14)

> « Noter un virement » s'offre là où le ticket le dit, et une ligne de virement s'ouvre d'un toucher.

1. `net-worth-asset-row.ts` : `AssetRowAction` gagne `'transfer'` ; entrée juste après « Modifier » (`:182-189`) quand `offersTransfer` ; `net-worth-page.ts` `onAction` (`:509-559`) ouvre le dialogue.
2. `asset-detail-page.ts` : bouton « Noter un virement » à côté de « Modifier » (`:69-90`) quand `offersTransfer` ; une entrée `movement` avec `transfer` devient un bouton avec l'icône (`:186-220`), nommé par `netWorth.transfer.label.<kind>`, la clé `…Elided` quand `label.nameStartsWithVowel` est vrai (`from` et `creation`), sans aucune règle d'élision dans l'app, ou sa forme `…Deleted` quand `label.name` est `null`, qui ouvre le dialogue sur ce virement ; la légende grise reste.
3. `net-worth-dialog.service.ts` : `openTransfer(data)` ; `net-worth-store.ts` : `addTransfer`, `updateTransfer`, `removeTransfer` par `#write` (invalidation `['assets']`, `:59-67`) ; `asset-api.ts` : `createTransfer$`, `updateTransfer$`, `deleteTransfer$` sans invalider le budget.
4. Specs : menu (ordre, absent sur dette, archivé, Chantier Lyon), bouton du détail, ligne touchable seulement avec `transfer`, appels d'API ; `testing/net-worth-fixtures.ts` gagne une entrée de virement et une de création ; `['assets']` rafraîchit déjà l'historique (invalidation par préfixe, `asset-history-store.ts:36`), une spec du store le prouve après `addTransfer`.

### `6)` La question à la création d'un compte séparé (CA11 à CA13)

> Un compte séparé qui prend son argent sur un compte du budget le dit à la création.

1. `asset-form-dialog.ts` : sous le réglage « Compter dans mon budget du mois » (`:217-247`), en création seulement, `AccountPickerField` sur `creationSource` (devise, sens, côté, valeur du formulaire), libellé « Cet argent est sur un de tes comptes ? », choix vide « Non » ; caché quand la liste est vide ; phrase « {name} passera de {before} à {after} » tirée de `transferEffect` (`toAssetId` `null`).
2. `asset-form-dialog.schema.ts` : `AssetFormValue.fundedFromAssetId` ; `buildAssetCreate` (`:105-116`) l'envoie seulement quand `creationSource` le propose encore (valeur passée à 0, dette, compte remis dans le budget ou autre devise après le choix : rien n'est envoyé).
3. Specs du formulaire et du schéma : question présente, absente (dette, 0, négatif, modification, rien à proposer), phrase, valeur envoyée.

### `7)` Textes et preuves de la couche

> Les textes existent dans les quatre langues, et chaque règle a vu son test rouge une fois. Dans chaque tâche de la phase, les specs s'écrivent avant le code et se voient d'abord rouges ; la cassure puis le rétablissement prouvent en plus les assertions qui touchent du code existant.

1. Clés `netWorth.transfer.*` (titres, champs, boutons, phrases, vide, suppression, compte supprimé, icône) et `movementEffect.included`, `netWorth.form.fundedFrom*` dans `fr.json`, `en.json`, `de.json`, `it.json` (table « UI text » de `planner-notes.md`), dont `fromElided` et `creationElided` (même texte que la clé simple en en/de/it). Pour les libellés `creation` en en/de/it, reprendre d'abord le mot que les catalogues emploient déjà pour la création d'un compte (`grep -rni` sur « create », « creat », « erstell », « eröffn », « crea », « apert » dans les catalogues) ; à défaut, ceux de `planner-notes.md`.
2. Casser une fois puis rétablir : l'entrée de menu sans `offersTransfer` ; l'échange de « De » ; `emptyKey` ; la ligne `includedIn` ; le début du jour local ; la question hors création.
3. `cd frontend && pnpm run typecheck:spec && pnpm exec ng test --include 'src/app/feature/net-worth/**' --include 'src/app/pattern/**' --include 'src/app/core/**'` (une à une si `ng test` refuse plusieurs `--include`), puis `pnpm exec ng build` ; `pnpm test:lexicon` à la racine (la spec de parité des catalogues passe).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | `formatEntryDate` vit dans `core/date/` et la page, le détail et le formulaire l'importent de là ; leurs specs restent vertes. |
| 2    | Le champ rend les listes de `transferFrom`, `transferTo` et `creationSource`, sans « Aucun » quand `noneKey` est `null`, avec « Aucun compte possible » désactivé quand `emptyKey` est posé et la liste vide ; les formulaires existants ne changent pas. |
| 3    | Le bloc d'un virement daté du 10 novembre affiche « Revolut : déjà compris dans ta saisie du 11 novembre » ; aucune autre ligne d'effet ne change. |
| 4    | Le dialogue rend CA2, CA4 à CA10, CA14 et CA15 avec les chiffres du ticket et envoie les corps attendus. |
| 5    | « Noter un virement » suit « Modifier » dans le menu et sur le détail, absent sur Crédit auto, Ancien et Chantier Lyon ; une ligne avec `transfer` s'ouvre d'un clic, une ligne sans `transfer` reste inerte. |
| 6    | La création de Chantier Martin financé par Compte courant affiche « Compte courant passera de 5 000 à 2 000 » et envoie `fundedFromAssetId` ; la question est absente dans chaque cas de CA13. |
| 7    | Les clés existent en fr, en, de, it ; chaque cassure listée fait échouer une spec ; specs, `ng build` et `pnpm test:lexicon` verts. |
