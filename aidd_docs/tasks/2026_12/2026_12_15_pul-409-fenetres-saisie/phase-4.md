---
status: done
---

# Instruction: Web, préchargement du détail d'un élément du patrimoine

## Architecture projection

```txt
.
└── frontend/
    └── projects/
        └── webapp/
            └── src/
                └── app/
                    ├── core/
                    │   └── asset/
                    │       ├── asset-history.spec.ts ✅
                    │       └── asset-history.ts ✅
                    └── feature/
                        └── net-worth/
                            ├── components/
                            │   ├── net-worth-asset-row.spec.ts ✏️
                            │   └── net-worth-asset-row.ts ✏️
                            └── detail/
                                └── asset-history-store.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Page « Mon patrimoine » avec deux comptes | Aucune requête `/assets/:id/history` | browser |
| Happy path | Survoler la ligne « Compte courant » | Une requête `GET /assets/<id>/history` | browser |
| Happy path | Cliquer ensuite | Le détail s'affiche sans nouvelle requête | browser |
| Edge case | Survoler deux fois dans les 30 s | Toujours une seule requête | browser |
| Edge case | Cliquer pendant le préchargement | La page reprend la requête en cours, aucune seconde requête | system |
| Edge case | Focus clavier ou toucher | Même préchargement | browser |
| Edge case | Le préchargement échoue | Aucune erreur non attrapée ; le clic recharge normalement | system |
| Edge case | Ligne archivée (pas de bouton) | Rien n'est préchargé | system |

## Tasks to do

### `1)` Helper partagé

> Une seule clé et un seul chargeur pour le premier page du détail.

1. `core/asset/asset-history.ts` : `assetHistoryKey(id)` = `['assets', 'history', id]`, `loadAssetHistory$(api, id)` = `api.getHistory$(id).pipe(map((r) => r.data))`, `injectAssetHistoryPrefetch()` qui rend une fonction `(id) => void` : elle sort si `api.cache.get(key)?.fresh`, sinon `cache.prefetch(...)` avec l'erreur attrapée.
2. `AssetHistoryStore.firstPage` lit la clé et le chargeur du helper.

### `2)` Déclencheurs sur la ligne

> Survol, focus ou toucher lancent le chargement.

1. Sur le bouton `asset-row-open-button` : `(pointerenter)` (souris, stylet, toucher) et `(focus)` appellent la fonction rendue par `injectAssetHistoryPrefetch()`.
2. Aucun préchargement de tous les éléments à l'arrivée.

### `3)` Tests

> Une seule requête par élément, reprise au clic.

1. `asset-history.spec.ts` : pas de requête si l'entrée est fraîche, une requête sinon, erreur avalée.
2. `net-worth-asset-row.spec.ts` : survol et focus appellent le préchargement avec l'id de la ligne.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `AssetHistoryStore` et le préchargement partagent la clé `['assets','history',id]` et le même chargeur. |
| 2 | Survoler ou toucher un élément lance le chargement de son détail une seule fois ; le clic qui suit l'affiche sans nouvelle requête. |
| 3 | Les deux specs passent. |
