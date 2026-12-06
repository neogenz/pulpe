---
status: pending
---

# Instruction: Couche C : serveur (routes, refus, valeur et historique, rekey, docs), modèle par défaut

## Architecture projection

```txt
.
├── backend-nest/src/
│   ├── common/utils/
│   │   ├── side-accounts.ts ✏️
│   │   └── side-accounts.spec.ts ✏️
│   └── modules/
│       ├── asset/
│       │   ├── asset.module.ts ✏️
│       │   ├── asset-transfer.integration.spec.ts ✅
│       │   ├── domain/
│       │   │   ├── asset.entity.ts ✏️
│       │   │   ├── asset.formulas.ts ✏️
│       │   │   ├── asset.formulas.spec.ts ✏️
│       │   │   └── ports/asset-repository.port.ts ✏️
│       │   ├── application/
│       │   │   ├── create-asset-transfer.use-case.ts ✅
│       │   │   ├── create-asset-transfer.use-case.spec.ts ✅
│       │   │   ├── update-asset-transfer.use-case.ts ✅
│       │   │   ├── update-asset-transfer.use-case.spec.ts ✅
│       │   │   ├── remove-asset-transfer.use-case.ts ✅
│       │   │   ├── remove-asset-transfer.use-case.spec.ts ✅
│       │   │   ├── create-asset.use-case.ts ✏️
│       │   │   ├── create-asset.use-case.spec.ts ✏️
│       │   │   ├── get-net-worth.use-case.ts ✏️
│       │   │   ├── get-net-worth.use-case.spec.ts ✏️
│       │   │   ├── get-asset-history.use-case.ts ✏️
│       │   │   └── get-asset-history.use-case.spec.ts ✏️
│       │   └── infrastructure/
│       │       ├── http/
│       │       │   ├── asset.controller.ts ✏️
│       │       │   ├── asset-history.http.spec.ts ✏️
│       │       │   ├── asset-transfer.http.spec.ts ✅
│       │       │   └── dto/asset-swagger.dto.ts ✏️
│       │       └── persistence/
│       │           ├── supabase-asset.repository.ts ✏️
│       │           └── supabase-asset.repository.spec.ts ✏️
│       ├── encryption/
│       │   ├── encryption.integration.spec.ts ✏️
│       │   └── infrastructure/
│       │       ├── crypto/
│       │       │   ├── aes-gcm.crypto-service.ts ✏️
│       │       │   └── aes-gcm.crypto-service.spec.ts ✏️
│       │       └── persistence/
│       │           ├── supabase-encryption-key.repository.ts ✏️
│       │           ├── supabase-encryption-key.repository.spec.ts ✏️
│       │           └── schemas/
│       │               ├── rpc-payload.schemas.ts ✏️
│       │               └── rpc-payload.schemas.spec.ts ✏️
│       └── account-deletion/application/cleanup-expired-deletions.use-case.ts ✏️
├── docs/
│   ├── BUSINESS_RULES.md ✏️
│   └── ENCRYPTION.md ✏️
└── .claude/rules/05-workflows-and-processes/encryption-backend.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Specs unitaires avec dépôts simulés et le jeu d'essai de `planner-notes.md` ; spec d'intégration sur la base locale où la phase 2 a appliqué la migration par `psql -f` (sinon l'appliquer ainsi, une seule fois ; un `bun run supabase:reset` seulement si `psql` ne peut pas l'appliquer, et alors la phase s'arrête et demande d'abord au conducteur), `RUN_INTEGRATION_TESTS=true bun --env-file=.env.local test <spec>` | Compte courant 5 000, Revolut 200 (saisie du 11 novembre), Chantier Dupont 20 000, Salaire 6 000 | system |
| Happy path | `POST /v1/assets/transfers` 600 Compte courant → Revolut (CA2) | 201 ; `GET /v1/assets` : 4 400 et 800, fortune nette et disponible du mois inchangés, aucune ligne de budget ni total touché | api |
| Happy path | `GET /v1/assets/:id/history` des deux comptes (CA3) | `name` « Virement vers Revolut » −600 et « Virement de Compte courant » +600, `transfer.label` `{ kind: 'to', name: 'Revolut' }` et `{ kind: 'from', name: 'Compte courant' }`, `supersededAt` `null` | api |
| Happy path | `PATCH` montant 700, puis comptes et date ; `DELETE` (CA8, CA9) | 4 300 et 900 ; lignes déplacées ; lignes retirées, 5 000 et 200 | api |
| Happy path | `POST /v1/assets` Chantier Martin 3 000 séparé avec `fundedFromAssetId` Compte courant, puis montant 3 500, puis suppression de la ligne (CA11, CA14, CA15) | 2 000 et 3 000, une seule ligne d'historique chacun ; 1 500 et 3 500 ; 5 000 et 0, la saisie de départ réapparaît | api |
| Edge case  | Virement daté du début du 10 puis du 11 novembre (CA10) ; nouvelle saisie de Revolut après CA2 | Revolut reste 200, ligne `supersededAt` = saisie du 11, listée sous la première saisie ; la nouvelle saisie grise le virement | api |
| Edge case  | Chantier Dupont depuis Compte courant, CHF vers EUR, Crédit auto, Ancien, même compte deux fois, date future, `transferredAt` d'une ligne de création (CA4, CA7, CA10, CA14) | 400 `ERR_BUSINESS_RULE_VIOLATION`, rien d'écrit | api |
| Edge case  | Modifier le montant d'un virement dont « Vers » est archivé ou passé de l'autre côté ; changer « De » d'un tel virement ; `PATCH { fromAssetId: Chantier Dupont }` sur Compte courant → Revolut | 200 ; « De » changé : la paire entière suit les listes (400 sinon) ; 400, la paire passerait d'un côté à l'autre | api |
| Edge case  | Financement d'une dette, d'une valeur 0, d'un compte du budget, depuis un compte séparé ou d'une autre devise (CA13) | 400, aucun compte créé | api |
| Edge case  | Supprimer Revolut après CA2, puis Compte courant | Compte courant garde 4 400 et « Virement vers un compte supprimé » ; la ligne orpheline disparaît | api |
| Edge case  | Virement inconnu ou d'un autre utilisateur | 404 `ERR_ASSET_NOT_FOUND` | api |
| Edge case  | Changement de PIN d'un utilisateur qui a un virement (spec d'intégration du chiffrement) | montants relus avec la nouvelle clé, ancienne clé refusée | system |
| Teardown   | Nettoyage de la spec d'intégration comme les specs voisines (ses utilisateurs et leurs lignes supprimés) ; aucun reset | base remise | system |

## Tasks to do

### `1)` Les refus à l'écriture (CA4 à CA7, CA10, CA13, CA14)

> L'API refuse ce que les listes partagées ne proposent pas, seulement pour un compte posé ou changé.

1. `side-accounts.ts` : `assertTransferAccounts(accounts, { from, to, stored })` et `assertFundingAccount(accounts, request)` sur `isAccountOffered` avec les demandes de `planner-notes.md` « API » : « De » inchangé passe comme choix enregistré, le « Vers » enregistré seulement tant que « De » est inchangé ; message `'this transfer account cannot be chosen'`, `ERR_BUSINESS_RULE_VIOLATION`.
2. `side-accounts.spec.ts` : chaque refus du Test Scope, l'acceptation d'un compte inchangé archivé ou passé de l'autre côté, le refus d'un « De » changé qui ferait passer la paire d'un côté à l'autre.

### `2)` La valeur et l'historique d'un compte avec ses virements (CA2, CA3, CA10, CA11, CA15)

> Un compte vaut sa dernière saisie plus ce qui a bougé depuis, virements compris, et son historique le montre une fois par virement.

1. `asset.entity.ts` : `AssetTransfer` (type partagé), `AssetCreateInput.funding?: { fromAssetId: string; amount: number }`.
2. `asset.formulas.ts` : `NetWorthInput.transfers` obligatoire ; `assetValueCents` ajoute `transferredSince` (`account-value.ts`) ; `assetHistory(asset, snapshots, movements, rate, transfers, names)` liste chaque virement une fois, cache la saisie de départ d'un compte financé tant que sa ligne de création existe ; `transferLabel(transfer, assetId, names)` rend `{ kind, name, nameStartsWithVowel }` (seule règle de qui est nommé, `name` `null` pour un compte supprimé ; `nameStartsWithVowel` par la seule règle d'élision, voyelle accentuée ou non, `false` quand `name` est `null`) et le `name` français en découle avec la même règle (« Virement d'Épargne ») et les trois formes « un compte supprimé » ; `asset.formulas.spec.ts` couvre « Épargne », « Écureuil », « Revolut » et un compte supprimé.
3. `asset.formulas.spec.ts` : cas 11 de `planner-notes.md` et les cas d'historique du Test Scope, l'invariant « effets non dépassés = valeur − saisie » avec mouvements et virements mêlés, l'ordre et le curseur (`pageOf`) avec un virement au même instant qu'une saisie.
4. `get-net-worth.use-case.ts` : `findTransfers({ since })` quand `since` existe ; `get-asset-history.use-case.ts` : `findTransfers({ assetId: id })` passé à `computeNetWorth` (`:93-99`, valeur et projection du détail) comme à `assetHistory`, avec les noms des comptes (`findAllWithLatestValue`, archivés compris) ; specs mises à jour, dont la valeur du détail égale à la somme de l'historique.

### `3)` Le dépôt des virements et la création financée (CA2, CA8, CA9, CA11)

> Le montant ne quitte jamais l'API en clair, et la création financée passe par la fonction atomique.

1. `asset-repository.port.ts` : `findTransfers(filter: { since?: string; assetId?: string })`, `findTransfer(id)`, `insertTransfer(input)`, `updateTransfer(id, patch)`, `deleteTransfer(id)` ; `insertAsset` lit `funding`.
2. `supabase-asset.repository.ts` : montants chiffrés et déchiffrés par `ENCRYPTION_PORT` (comme `:216-220`, `:422`) ; `insertAsset` passe `p_value` chiffré de 0 et `p_funded_from_asset_id` / `p_funded_amount` chiffré quand `funding` existe ; `transferredAt` absent → défaut `now()` de la base, `null` en modification → `new Date().toISOString()` ; `delete` (`:487`) retire ensuite les virements dont les deux comptes sont `NULL`.
3. `supabase-asset.repository.spec.ts` : chiffrement à l'écriture, déchiffrement à la lecture, arguments de la fonction de création financée, nettoyage après suppression.

### `4)` Les routes et les cas d'usage (CA2, CA6, CA8, CA9, CA11, CA14, CA15)

> Noter, modifier et supprimer un virement, et créer un compte financé, passent par l'API comme toute écriture d'un compte.

1. `create-asset-transfer.use-case.ts`, `update-asset-transfer.use-case.ts`, `remove-asset-transfer.use-case.ts` : lecture des comptes (`fetchSideAccounts`), refus de la tâche 1, date future refusée, ligne de création limitée au montant, 404 sur un virement inconnu ; aucune invalidation du cache serveur (aucun chiffre du budget ne change, `cache-invalidation-backend.md`), commentaire d'une ligne qui le dit.
2. `create-asset.use-case.ts` : `fundedFromAssetId` → `assertFundingAccount`, puis `funding` vers le dépôt.
3. `asset.controller.ts` : `@Post('transfers')`, `@Patch('transfers/:id')`, `@Delete('transfers/:id')` déclarés avant les routes `:id`, `ParseUUIDPipe` sur l'id, DTO `createZodDto` dans `asset-swagger.dto.ts` ; `asset.module.ts` déclare les trois cas d'usage.
4. Specs des trois cas d'usage et de `create-asset.use-case.spec.ts` : chaque ligne du Test Scope sur dépôts simulés ; `asset-transfer.http.spec.ts` : corps strict refusé (clé inconnue, montant 0), id non UUID, réponses `{ success, data }` ; `asset-history.http.spec.ts` : une entrée avec `transfer` traverse la sérialisation.

### `5)` Le rekey des virements

> Changer de PIN ou récupérer son compte re-chiffre aussi les virements, en un seul appel atomique.

1. `aes-gcm.crypto-service.ts` : `#hasEncryptedOwnedRows` (`:553-601`) interroge aussi `asset_transfer` par `#queryHasRows` ; `reEncryptAllUserData` (`:1008`) lit `id, amount` des virements de l'utilisateur, les re-chiffre, ajoute `assetTransfers` au payload et au comptage (`:1075-1076`).
2. `rpc-payload.schemas.ts` : `rekeyAssetTransferRpcPayloadSchema` strict `{ id, amount }` et sa liste ; `RekeyRpcPayloads.assetTransfers` (`supabase-encryption-key.repository.ts:21-30`) ; `rekeyUserData` appelle `rekey_user_encrypted_data_with_asset_transfers` avec `p_asset_transfers` (`:281-293`).
3. Specs : `aes-gcm.crypto-service.spec.ts`, `rpc-payload.schemas.spec.ts`, `supabase-encryption-key.repository.spec.ts` (nom de la RPC, `:640`) ; `encryption.integration.spec.ts` (`:417-445`) : un virement relu avec la nouvelle clé après changement de PIN.

### `6)` Preuves d'intégration et docs

> Le ticket tourne sur une vraie base, et la doc dit la règle dans le même changement.

1. `asset-transfer.integration.spec.ts` (modèle `account-side-change.integration.spec.ts`) : CA2, CA3, CA6, CA8 à CA12, CA14, CA15 avec les chiffres du ticket, disponible du mois relu ; un appel `.rpc('create_asset_with_first_snapshot', { … })` avec les six clés de l'API `v0.67.0` (`supabase-asset.repository.ts:376-383` au tag) par supabase-js, qui prouve la résolution par PostgREST.
2. `docs/BUSINESS_RULES.md`, `docs/ENCRYPTION.md`, `encryption-backend.md`, commentaire de `cleanup-expired-deletions.use-case.ts:33` : textes de `planner-notes.md` « Docs updates ».

### `7)` Preuves de la couche

> Chaque refus et chaque règle de valeur a vu son test rouge une fois. Dans chaque tâche de la phase, les specs s'écrivent avant le code et se voient d'abord rouges ; la cassure puis le rétablissement prouvent en plus les assertions qui touchent du code existant.

1. Casser une fois puis rétablir : le refus d'un compte changé ; l'acceptation d'un compte inchangé ; le refus de la date future ; la limite au montant d'une ligne de création ; `transferredSince` dans `assetValueCents` ; la saisie de départ cachée ; « d' » devant une voyelle ; `asset_transfer` dans `#hasEncryptedOwnedRows` ; le « Vers » enregistré gardé sous un « De » changé.
2. `cd backend-nest && bun test src/modules/asset src/modules/encryption src/common/utils`, `bun run type-check:full`, `bun run lint`, `bun run lint:arch`.
3. `cd backend-nest && SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun run test:integration` sur la base où la migration est appliquée par `psql -f`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chantier Dupont depuis Compte courant, CHF vers EUR, une dette, un compte archivé, le même compte deux fois, un « De » changé qui ferait passer la paire d'un côté à l'autre et un financement hors liste sont refusés en 400 ; un compte inchangé archivé ou passé de l'autre côté est accepté. |
| 2    | Après CA2, `GET /v1/assets` rend Compte courant 4 400 et Revolut 800 sans changer la fortune nette ; l'historique montre « Virement vers Revolut » −600 et « Virement de Compte courant » +600 avec leurs `transfer.label`, et un compte supprimé donne `name` `null` dans le label et « Virement vers un compte supprimé » dans `name` ; le virement de CA10 est listé avec `supersededAt` du 11 novembre et Revolut reste 200 ; Chantier Martin financé n'a qu'une ligne, « Création de Chantier Martin » +3 000. |
| 3    | Aucun montant de virement n'est écrit en clair ; la création financée appelle la fonction avec les deux paramètres chiffrés ; supprimer les deux comptes d'un virement ne laisse aucune ligne. |
| 4    | Les trois routes répondent 201, 200 et 200 au cas nominal, 400 aux refus, 404 à un virement inconnu ; une ligne de création n'accepte que `amount`. |
| 5    | Le payload du rekey porte chaque virement de l'utilisateur ; la spec d'intégration relit un virement avec la nouvelle clé après changement de PIN. |
| 6    | La spec d'intégration passe avec les chiffres du ticket et l'appel aux six clés de `v0.67.0` crée un compte ; les docs portent les textes de `planner-notes.md`. |
| 7    | Chaque cassure listée fait échouer au moins un test ; les commandes listées sont vertes. |
