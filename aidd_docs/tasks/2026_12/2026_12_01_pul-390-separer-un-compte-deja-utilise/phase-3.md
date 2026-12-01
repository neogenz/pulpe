---
status: pending
---

# Instruction: Web : annonce avant d'enregistrer, suppression avec « Archiver plutôt »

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
        ├── core/asset/
        │   ├── asset-api.ts ✏️
        │   └── asset-api.spec.ts ✏️
        └── feature/net-worth/
            ├── net-worth-page.ts ✏️
            ├── net-worth-page.spec.ts ✏️
            ├── detail/
            │   ├── asset-detail-page.ts ✏️
            │   └── asset-detail-page.spec.ts ✏️
            ├── services/net-worth-dialog.service.ts ✏️
            └── components/
                ├── asset-form-dialog.ts ✏️
                ├── asset-form-dialog.spec.ts ✏️
                ├── budget-impact-message.ts ✅
                ├── budget-impact-message.spec.ts ✅
                ├── account-deletion-dialog.ts ✅
                └── account-deletion-dialog.spec.ts ✅
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Fixtures `net-worth-fixtures.ts` et réponses du calcul à blanc du jeu de cas ([planner-notes.md](./planner-notes.md#the-shared-case-set-same-inputs-same-expected-text-in-the-three-apps-tests)) ; en local, `pnpm dev` sur la base du jeu d'essai, flag `net_worth` allumé | disponible de novembre 11’000 | browser |
| Happy path | Modifier Chantier Dupont, « Compter dans mon budget du mois » sur non, Enregistrer (CA1) | dialogue : « 3 mouvements d'octobre à novembre quittent ton budget. Ton disponible de novembre passe de 11’000 à 6’000. » | browser |
| Happy path | Annuler (CA1) | retour au formulaire, aucune requête `PATCH` | browser |
| Happy path | Confirmer (CA2) | `PATCH` envoyé ; le mois et son détail rechargés : sections octobre et novembre, report 0, disponible 6’000 | browser |
| Happy path | Remettre sur oui (CA4) | « 3 mouvements d'octobre à novembre reviennent dans ton budget. Ton disponible de novembre passe de 6’000 à 11’000. » ; confirmé, tout revient | browser |
| Happy path | Séparer Compte courant, compte par défaut (CA5) | l'annonce ajoute « Compte courant ne sera plus ton compte par défaut. » ; le réglage passe à « Aucun » | browser |
| Happy path | Ouvrir le modèle après CA2 (CA6) | la ligne de Chantier Dupont est dans sa section | browser |
| Happy path | Après CA2, supprimer Chantier Dupont (CA10) | dialogue : titre « Supprimer Chantier Dupont ? », annonce de CA4, phrase d'historique, boutons Supprimer, Archiver plutôt, Annuler ; Archiver plutôt archive le compte et ses sections restent | browser |
| Edge case  | Compte sans mouvement (CA8) ; compte séparé sans mouvement supprimé (CA10) | enregistrement direct ; confirmation d'aujourd'hui | browser |
| Edge case  | Compte archivé (CA9) | aucune entrée « Modifier » dans son menu (inchangé) | browser |
| Edge case  | Compte archivé séparé avec mouvements supprimé | annonce sans « Archiver plutôt » | browser |
| Edge case  | Calcul à blanc en échec | message d'erreur dans le formulaire, rien d'enregistré | browser |
| Teardown   | `bun run supabase:reset` | base locale remise | system |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Modifier Chantier Dupont                  │
│     Compter dans mon budget du mois  [ non ]  │
│                     [Annuler] [Enregistrer]   │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (2) Séparer Chantier Dupont du budget ?       │
│     3 mouvements d'octobre à novembre         │
│     quittent ton budget. Ton disponible de    │
│     novembre passe de 11’000 à 6’000.         │
│ (3)                [Annuler] [Confirmer]      │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (4) Supprimer Chantier Dupont ?               │
│     3 mouvements d'octobre à novembre         │
│     reviennent dans ton budget. Ton disponible│
│     de novembre passe de 6’000 à 11’000.      │
│     Tout son historique de valeurs …          │
│ (5) [Supprimer] [Archiver plutôt] [Annuler]   │
└──────────────────────────────────────────────┘
```

1. Formulaire du compte existant ; Enregistrer demande le calcul à blanc quand le réglage change.
2. Annonce (`ConfirmationDialog`) : titre « Séparer {nom} du budget ? » ou « Remettre {nom} dans le budget ? », les phrases de `budgetImpactMessage` à la suite dans son seul paragraphe, plus la phrase du compte par défaut (CA5).
3. Annuler ramène au formulaire ; Confirmer ferme le formulaire avec la modification.
4. Confirmation de suppression d'un compte séparé dont des mouvements reviennent dans le budget.
5. Trois choix empilés ; « Archiver plutôt » absent pour un compte déjà archivé.

## Tasks to do

### `1)` Le calcul à blanc et les caches

> Le web lit l'annonce du serveur et relit le budget après un changement de côté.

1. `asset-api.ts` : `budgetImpact$(id, separatedFromBudget: boolean)` → `GET /assets/:id/budget-impact` avec `assetBudgetImpactResponseSchema`, jamais mis en cache.
2. `update$` : quand le corps porte `separatedFromBudget`, invalider `['budget']` et `['templates']` après la réponse, comme `delete$` le fait.
3. `asset-api.spec.ts` : chemin et paramètre de la requête ; invalidation seulement avec le réglage.

### `2)` La phrase de l'annonce

> Une fonction pure compose l'annonce depuis le catalogue, avec le jeu de cas commun aux trois apps.

1. `budget-impact-message.ts` : `budgetImpactMessage(impact, { leaving, defaultAccountName, translate, locale })` → les phrases, mois par `Intl.DateTimeFormat(locale, { month: 'long' })`, année quand elle diffère de `currentMonth.year`, élision « de » / « d' » par deux clés, singulier et pluriel par deux clés (`…One`), montants au format de l'app (`numberLocale`, de-CH).
2. Clés nouvelles dans `fr.json`, `en.json`, `de.json`, `it.json`.
3. `budget-impact-message.spec.ts` : les huit cas du jeu commun, textes du ticket mot pour mot.

### `3)` L'annonce dans le formulaire

> Changer le réglage d'un compte qui a des mouvements demande une confirmation chiffrée.

1. `asset-form-dialog.ts`, `submit()` : quand la modification porte `separatedFromBudget`, appeler `budgetImpact$` ; `movementCount` 0 → fermer comme aujourd'hui (CA8) ; sinon ouvrir `ConfirmationDialog` avec `budgetImpactMessage` et, quand `losesDefault()`, le nom du compte (CA5) ; confirmé → fermer avec la modification, annulé → rester dans le formulaire (CA1) ; échec du calcul → erreur affichée, rien d'envoyé.
2. `net-worth-page.ts` : inchangé pour l'enregistrement. `asset-detail-page.ts`, `onEdit()` : recharger les réglages après une séparation, comme la page liste (CA5).
3. `asset-form-dialog.spec.ts` : CA1 (annonce puis annulation sans fermeture), CA2 (confirmation ferme avec la modification), CA4, CA5, CA8 ; `asset-detail-page.spec.ts` : réglages rechargés.

### `4)` La suppression d'un compte séparé

> Supprimer un compte séparé qui a des mouvements annonce leur retour et propose d'archiver.

1. `account-deletion-dialog.ts` : titre, message (`whitespace-pre-line`), « Supprimer » (warn), « Archiver plutôt » (absent si `canArchive` est faux), « Annuler » ; ferme avec `'delete'`, `'archive'` ou rien.
2. `net-worth-dialog.service.ts`, `confirmDelete(asset)` : pour un compte séparé, `budgetImpact$(id, false)` ; `movementCount` > 0 → `AccountDeletionDialog` avec l'annonce de CA4 suivie de `netWorth.deleteMessage`, `canArchive` = compte actif ; sinon `ConfirmationDialog` d'aujourd'hui ; rend `'delete' | 'archive' | null`.
3. `net-worth-page.ts`, cas `'delete'` : `'archive'` → `store.setArchived(id, true)` puis rechargement des réglages ; `'delete'` → suppression d'aujourd'hui.
4. `account-deletion-dialog.spec.ts` et `net-worth-page.spec.ts` : CA10 (annonce, Archiver plutôt archive sans supprimer, Supprimer supprime), compte séparé sans mouvement et compte du budget (confirmation d'aujourd'hui), compte archivé (pas d'« Archiver plutôt »).

### `5)` Le parcours dans le navigateur

> Le ticket se rejoue sur le web contre l'API locale.

1. Rejouer CA1 à CA6, CA8 à CA10 dans le navigateur ; vérifier que le tableau de bord et le modèle déjà montés relisent après l'invalidation (CA2, CA6).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `cd frontend && pnpm exec ng test --include "**/asset-api.spec.ts"` vert. |
| 2 | `pnpm exec ng test --include "**/budget-impact-message.spec.ts"` vert : les huit cas, dont « 14 mouvements de septembre 2025 à novembre » et « Ton disponible d'avril » ; les quatre catalogues ont les mêmes clés. |
| 3 | `pnpm exec ng test --include "**/asset-form-dialog.spec.ts" --include "**/asset-detail-page.spec.ts"` vert : CA1, CA2, CA4, CA5, CA8. |
| 4 | `pnpm exec ng test --include "**/account-deletion-dialog.spec.ts" --include "**/net-worth-page.spec.ts"` vert : CA10, compte archivé. |
| 5 | Chaque CA rejoué noté ; `pnpm test:lexicon` à la racine vert ; `cd frontend && pnpm exec ng build` vert (strictTemplates) ; `pnpm run lint` vert. |
