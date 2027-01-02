---
status: pending
---

# Instruction: Réglages, tags, connexions, visite guidée, nouveautés

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── frontend/
│   └── e2e/
│       └── config/
│           └── react-ready.ts  ✏️
└── web/
    ├── src/
    │   ├── core/  ✏️
    │   ├── features/
    │   │   ├── product-tour/  ✅
    │   │   ├── settings/  ✅
    │   │   ├── shell/  ✏️
    │   │   └── whats-new/  ✅
    │   ├── pulpe/  ✏️
    │   └── routes/  ✏️
    └── turbo.json  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Un compte par e-mail et un compte Google de test | Réglages ouverts | browser |
| Happy path   | Changer langue, devise et jour de paie | Effet immédiat, et l'app actuelle suit au rechargement | browser |
| Happy path   | Changer le PIN, puis utiliser la clé de secours | Les données restent lisibles | browser |
| Edge case    | Compte Google | Pas de changement de mot de passe proposé | browser |
| Edge case    | Créer un tag ailleurs, revenir sur l'onglet | Le tag est dans la liste (PUL-429) | browser |
| Edge case    | Révoquer un assistant connecté | Il disparaît de la liste et n'a plus accès | browser |
| Edge case    | Suivre la visite guidée au clavier, puis changer de page | Le focus reste dans la visite, puis revient à sa place | browser |
| Edge case    | Fermer les nouveautés dans une app | Elles ne reviennent pas dans l'autre | browser |
| Edge case    | Couper le partage de diagnostic | Plus aucun événement ni enregistrement | system |
| Edge case    | Supprimer le compte | Confirmation qui annonce le délai de trois jours, puis déconnexion | browser |
| Teardown     | Remettre les réglages de départ | Réglages de départ | browser |

## Wireframe

```txt
┌────────────────────────────────────────────────────────┐
│ (1) Réglages                                           │
├──────────────────────┬─────────────────────────────────┤
│ (2) Budget           │ devise, jour de paie, compte    │
├──────────────────────┼─────────────────────────────────┤
│ (3) Affichage        │ langue                          │
├──────────────────────┼─────────────────────────────────┤
│ (4) Tags, assistants │ liens vers leurs pages          │
├──────────────────────┼─────────────────────────────────┤
│ (5) Sécurité         │ mot de passe, PIN, clé          │
├──────────────────────┼─────────────────────────────────┤
│ (6) Données          │ diagnostic, suppression         │
└──────────────────────┴─────────────────────────────────┘
```

1. Titre ; une colonne sur téléphone.
2. Ce qui change les calculs, avec le convertisseur.
3. Langue de l'app.
4. Pages séparées.
5. Chaque action ouvre sa fenêtre.
6. La suppression est la seule action rouge. La planche de la phase 1 gagne.

## Tasks to do

### `1)` Réglages et sécurité

> Chaque réglage garde son effet sur les autres appareils.

1. Reprendre les sections actuelles de `frontend/projects/webapp/src/app/feature/settings/`, avec `android/src/features/account/` pour le convertisseur et la période de paie.
2. Changement de PIN et clé de secours sur les pièces de la phase 4.

### `2)` Tags et assistants

> Une liste relue quand on revient.

1. Partir de `android/src/features/tags/` et `android/src/features/connections/`.
2. Relire les tags au retour sur l'onglet (PUL-429).

### `3)` Visite, nouveautés, suggestions, à propos

> Ce qui entoure les pages.

1. Visite guidée avec driver.js, dans les couleurs de Pulpe, sur les pages des phases 5 à 9.
2. Nouveautés lues dans `whats-new-releases.ts` de `frontend/` ; ajouter ce dossier à la clé de cache de `web/turbo.json`.
3. Suggestion, avis et à propos dans le menu du compte.

### `4)` Lancer toute la suite commune sur React

1. Ajouter les treize fichiers restants : `settings-change-password`, `settings-change-pin`, `settings-connections`, `settings-oauth-user`, `settings-recovery-key`, `settings-tags`, `payday-settings`, `product-tour-accessibility`, `feedback-prompt`, `suggestion`, `empty-states`, `hidden-amounts`, `demo-mode`.
2. Vérifier que `react-ready.ts` contient toute la suite, sauf `served-under-v2` qui a sa propre cible.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Un réglage changé sous `/v2/` s'applique dans l'app actuelle, et inversement |
| 2    | Un tag créé sur un autre appareil apparaît au retour sur l'onglet, sans recharger |
| 3    | La visite se suit au clavier sur chaque page, et modifier les nouveautés reconstruit l'app React |
| 4    | La suite entière passe sur `react` et sur `angular`, avec le même nombre de tests |
