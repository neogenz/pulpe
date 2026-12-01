---
status: pending
---

# Instruction: Android : annonce avant d'enregistrer, suppression avec « Archiver plutôt »

## Architecture projection

```txt
.
├── android/src/app/(main)/(tabs)/(net-worth)/net-worth.tsx ✏️
├── android/src/app/(main)/(tabs)/(net-worth)/asset/[id].tsx ✏️
└── android/src/
    ├── core/
    │   ├── api/endpoints.ts ✏️
    │   └── i18n/catalogs/
    │       ├── fr.json ✏️
    │       ├── en.json ✏️
    │       ├── de.json ✏️
    │       └── it.json ✏️
    └── features/
        ├── budget-details/components/impact-confirm-sheet.tsx ✏️
        └── net-worth/
            ├── net-worth-api.ts ✏️
            ├── net-worth-keys.ts ✏️
            ├── net-worth-queries.ts ✏️
            ├── budget-impact-message.ts ✅
            ├── budget-impact-message.spec.ts ✅
            ├── asset-detail-screen.spec.tsx ✏️
            └── components/
                ├── asset-form-sheet.tsx ✏️
                ├── asset-form-sheet.spec.tsx ✏️
                ├── delete-asset-dialog.tsx ✏️
                └── delete-asset-dialog.spec.tsx ✅
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Fixtures jest du jeu de cas ([planner-notes.md](./planner-notes.md#the-shared-case-set-same-inputs-same-expected-text-in-the-three-apps-tests)), `core/testing/net-worth-accounts.ts` ; en local, l'app Expo sur l'API locale et la base du jeu d'essai, flag `net_worth` allumé | disponible de novembre 11’000 | system |
| Happy path | Modifier Chantier Dupont, réglage sur non, Enregistrer (CA1) | `ImpactConfirmSheet` : « 3 mouvements d'octobre à novembre quittent ton budget. Ton disponible de novembre passe de 11’000 à 6’000. » | system |
| Happy path | Annuler (CA1) | retour à la feuille, `updateAsset` jamais appelé | system |
| Happy path | Confirmer (CA2) | `PATCH`, puis l'Accueil et le détail du mois relus : sections, report 0, disponible 6’000 | system |
| Happy path | Remettre sur oui (CA4) ; séparer Compte courant (CA5) | annonce de retour 6’000 → 11’000 ; phrase « Compte courant ne sera plus ton compte par défaut. » et réglage « Aucun » | system |
| Happy path | Ouvrir le modèle après CA2 (CA6) | la ligne de Chantier Dupont dans sa section | system |
| Happy path | Après CA2, supprimer Chantier Dupont depuis la liste, la feuille ou le détail (CA10) | annonce de CA4, phrase d'historique, « Supprimer », « Archiver plutôt », « Annuler » ; « Archiver plutôt » archive | system |
| Edge case  | Compte sans mouvement (CA8) ; compte séparé sans mouvement supprimé | enregistrement direct ; `DeleteAssetDialog` d'aujourd'hui | system |
| Edge case  | Compte archivé (CA9) | ni « Modifier » ni ligne pressable (inchangé) ; supprimé séparé avec mouvements : annonce sans « Archiver plutôt » | system |
| Edge case  | Calcul à blanc en échec | erreur dans la feuille de confirmation, Confirmer désactivé, rien d'écrit | system |
| Teardown   | jest sans état partagé ; `bun run supabase:reset` | base locale remise | system |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) AssetFormSheet : Compter dans mon budget  │
│     du mois [ non ]             [Enregistrer] │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (2) Séparer Chantier Dupont du budget ?       │
│     3 mouvements d'octobre à novembre         │
│     quittent ton budget.                      │
│     Ton disponible de novembre passe de       │
│     11’000 à 6’000.                           │
│ (3) [Confirmer]                               │
│     [Annuler]                                 │
└──────────────────────────────────────────────┘
┌──────────────────────────────────────────────┐
│ (4) Supprimer Chantier Dupont ?               │
│     annonce de CA4 · phrase d'historique      │
│ (5) [Supprimer] [Archiver plutôt] [Annuler]   │
└──────────────────────────────────────────────┘
```

1. Feuille du compte d'aujourd'hui ; Enregistrer demande le calcul à blanc quand le réglage change.
2. `ImpactConfirmSheet` par-dessus la feuille (comme le report d'un mouvement) : titre « Séparer {nom} du budget ? » ou « Remettre {nom} dans le budget ? », une phrase par paragraphe, la phrase du compte par défaut en dernier (CA5).
3. Confirmer enregistre et ferme la feuille ; Annuler ramène à la feuille.
4. `ImpactConfirmSheet` ouvert par `DeleteAssetDialog` pour un compte séparé dont des mouvements reviennent.
5. Confirmer destructif « Supprimer », choix secondaire « Archiver plutôt » (absent pour un compte archivé), Annuler.

## Tasks to do

### `1)` Le calcul à blanc et les caches

> L'app lit les chiffres de l'annonce et relit le budget après un changement de côté.

1. `endpoints.ts` : `assetBudgetImpact(id)` ; `net-worth-api.ts` : `fetchAssetBudgetImpact(id, separatedFromBudget)` avec `assetBudgetImpactResponseSchema` et le paramètre de requête ; `net-worth-keys.ts` : `budgetImpact(id, separatedFromBudget)`.
2. `net-worth-queries.ts` : `useAssetBudgetImpact(id | null, separatedFromBudget)` (`enabled` quand l'id est posé, `staleTime: 0`, `gcTime: 0`, comme `delete-month-action.tsx`) ; `useUpdateAsset` invalide en plus `budgetKeys.all` et `templateKeys.all` quand `changes.separatedFromBudget` est posé ; `useDeleteAsset` fait de même après toute suppression (le balayage de `useDeleteBudget` ; la mutation ne connaît que l'id, et les mouvements perdent leur compte dans tous les cas, comme sur le web).

### `2)` La phrase de l'annonce

> Une fonction pure compose l'annonce avec le jeu de cas commun aux trois apps.

1. `budget-impact-message.ts` : `budgetImpactMessage(impact, { leaving, defaultAccountName, t, locale })` → phrases séparées par `\n`, mois par `formatMonthName` (`core/ui/date-format.ts`), année quand elle diffère de `currentMonth.year`, élision par `elidesMonth`, pluriel `one`/`other` d'i18n-js, montants par `formatAmount`.
2. Clés nouvelles dans `fr.json`, `en.json`, `de.json`, `it.json` (`catalog-parity.spec.ts`).
3. `budget-impact-message.spec.ts` : les huit cas du jeu commun, textes du ticket mot pour mot.

### `3)` L'annonce dans la feuille du compte

> Changer le réglage d'un compte qui a des mouvements demande une confirmation chiffrée.

1. `impact-confirm-sheet.tsx` : choix secondaire facultatif (`secondaryLabel`, `onSecondary`), comme `secondary` sur iOS ; aucun appelant existant ne change.
2. `asset-form-sheet.tsx`, `submit()` : quand `separatedFromBudget` change, lire le calcul à blanc avant `updateAsset.mutateAsync` ; `movementCount` 0 → enregistrer comme aujourd'hui (CA8) ; sinon ouvrir `ImpactConfirmSheet` (message de la tâche 2, `separatedDefaultWarning` en dernier quand le compte est le défaut, CA5) ; Confirmer enregistre puis ferme (CA2) ; Annuler ramène à la feuille (CA1) ; échec → `error` de la feuille de confirmation.
3. `asset-form-sheet.spec.tsx` : CA1 (annuler n'appelle pas `updateAsset`), CA2, CA4, CA5, CA8.

### `4)` La suppression d'un compte séparé

> Supprimer un compte séparé qui a des mouvements annonce leur retour et propose d'archiver.

1. `delete-asset-dialog.tsx` : pour un compte séparé, lire `useAssetBudgetImpact(id, false)` ; `movementCount` > 0 → `ImpactConfirmSheet` (annonce de CA4 puis `netWorth.deleteMessage`, Confirmer destructif « Supprimer », secondaire « Archiver plutôt » pour un compte actif) ; sinon le dialogue d'aujourd'hui. Prop nouvelle `onArchive`.
2. `net-worth.tsx` et `asset/[id].tsx` : passer `onArchive` (le `PATCH` `archived: true` d'aujourd'hui, puis `invalidateUserSettings()`).
3. `delete-asset-dialog.spec.tsx` : CA10 (annonce, « Archiver plutôt » appelle `onArchive`, « Supprimer » appelle `onConfirm`), compte séparé sans mouvement et compte du budget (dialogue d'aujourd'hui), compte archivé (pas d'« Archiver plutôt ») ; `asset-detail-screen.spec.tsx` : archiver depuis la confirmation.

### `5)` Le parcours dans l'app

> Le ticket se rejoue sur Android contre l'API locale.

1. Rejouer CA1 à CA6, CA8 à CA10 dans l'app Expo ; l'Accueil relit le report sans relancer l'app (CA2).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `cd android && pnpm exec jest src/features/net-worth` vert ; un changement de réglage invalide `["budgets"]` et `["templates"]`. |
| 2 | `pnpm exec jest src/features/net-worth/budget-impact-message.spec.ts src/core/i18n/catalog-parity.spec.ts` vert : les huit cas. |
| 3 | `pnpm exec jest src/features/net-worth/components/asset-form-sheet.spec.tsx src/features/budget-details` vert : CA1, CA2, CA4, CA5, CA8 ; les appelants existants d'`ImpactConfirmSheet` inchangés. |
| 4 | `pnpm exec jest src/features/net-worth/components/delete-asset-dialog.spec.tsx src/features/net-worth/asset-detail-screen.spec.tsx` vert : CA10, compte archivé. |
| 5 | Chaque CA rejoué noté ; `cd android && pnpm run quality` vert. |
