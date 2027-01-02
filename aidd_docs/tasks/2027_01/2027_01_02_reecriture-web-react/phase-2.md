---
status: pending
---

# Instruction: Filet de tests commun aux deux apps

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── aidd_docs/
│   └── memory/
│       └── testing.md  ✏️
└── frontend/
    ├── e2e/
    │   ├── README.md  ✏️
    │   ├── fixtures/
    │   │   └── test-fixtures.ts  ✏️
    │   ├── pages/
    │   │   └── budget-details.page.ts  ✏️
    │   ├── tests/
    │   │   └── features/
    │   │       ├── account-reconciliation.spec.ts  ✏️
    │   │       ├── authentication.spec.ts  ✏️
    │   │       ├── budget-creation.spec.ts  ✅
    │   │       ├── budget-export.spec.ts  ✅
    │   │       ├── budget-lines.spec.ts  ✏️
    │   │       ├── budget-month-navigation.spec.ts  ✏️
    │   │       ├── budget-search.spec.ts  ✏️
    │   │       ├── budget-template-deletion.spec.ts  ✏️
    │   │       ├── current-month-transactions.spec.ts  ✏️
    │   │       ├── empty-states.spec.ts  ✏️
    │   │       ├── envelope-balance.spec.ts  ✏️
    │   │       ├── forced-update.spec.ts  ✅
    │   │       ├── google-oauth.spec.ts  ✏️
    │   │       ├── hidden-amounts.spec.ts  ✅
    │   │       ├── mcp-consent.spec.ts  ✅
    │   │       ├── mobile-scroll.spec.ts  ✏️
    │   │       ├── multi-tab-session.spec.ts  ✏️
    │   │       ├── net-worth.spec.ts  ✏️
    │   │       ├── password-recovery.spec.ts  ✏️
    │   │       ├── payday-settings.spec.ts  ✏️
    │   │       ├── public-pages.spec.ts  ✅
    │   │       ├── savings-goal-deletion.spec.ts  ✏️
    │   │       ├── savings-goal-initial-amount.spec.ts  ✏️
    │   │       ├── savings-goal-withdrawals.spec.ts  ✏️
    │   │       ├── savings-goals-progress.spec.ts  ✏️
    │   │       ├── settings-tags.spec.ts  ✏️
    │   │       ├── statement-import.spec.ts  ✅
    │   │       ├── suggestion.spec.ts  ✏️
    │   │       └── vault-code.spec.ts  ✏️
    │   ├── types/
    │   │   └── e2e.types.ts  ✏️
    │   └── utils/
    │       ├── api.ts  ✏️
    │       ├── auth-bypass.ts  ✏️
    │       └── theme-color.ts  ✏️
    └── projects/
        └── webapp/
            └── src/
                └── app/
                    └── core/
                        ├── auth/
                        │   ├── auth-credentials.service.spec.ts  ✏️
                        │   ├── auth-credentials.service.ts  ✏️
                        │   ├── auth-oauth.service.spec.ts  ✏️
                        │   ├── auth-oauth.service.ts  ✏️
                        │   ├── auth-session.service.spec.ts  ✏️
                        │   ├── auth-session.service.ts  ✏️
                        │   ├── e2e-window.ts  ❌
                        │   └── index.ts  ✏️
                        ├── routing/
                        │   ├── navigation-error-handler.spec.ts  ✏️
                        │   └── navigation-error-handler.ts  ✏️
                        └── storage/
                            └── storage-keys.ts  ✏️
```

L'app Angular change sur deux points : elle perd le raccourci de connexion des tests, et un onglet peut se recharger plus d'une fois. Ses gabarits ne gagnent que des `data-testid`, là où ni rôle ni libellé ne suffit ; ils se découvrent en réécrivant les tests, et la PR les nomme.

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Lancer la suite avant tout changement | 43 fichiers, 192 tests, tous verts | cli |
| Happy path   | La relancer après réécriture | Les 192 mêmes tests passent, plus les nouveaux | cli |
| Edge case    | Chercher `mat-`, `cdk-`, `.mdc-`, `--mat-sys` et les sélecteurs de balises `pulpe-` dans `frontend/e2e` | Aucun résultat | cli |
| Edge case    | Se déconnecter dans un test, puis recharger la page | La connexion est demandée : la session simulée ne revient pas | cli |
| Edge case    | Fichier d'une ancienne version introuvable, encore introuvable après le rechargement | Un seul rechargement dans la minute ; passé 60 secondes, un nouvel essai | cli |
| Edge case    | Ouvrir le consentement MCP sans session | Connexion, puis retour au consentement avec le même identifiant | browser |
| Edge case    | Importer un relevé illisible | Message clair, rien n'est enregistré | browser |
| Edge case    | L'API répond 503 pendant l'usage | Page de maintenance, puis retour quand l'API répond | browser |
| Edge case    | Version servie sous le minimum | Écran de mise à jour, le reste est inaccessible | browser |
| Edge case    | Renommer le fichier d'association iOS | Le test échoue au lieu de lire la page HTML renvoyée à sa place | cli |

## Tasks to do

### `1)` Libérer les tests d'Angular

> Un test décrit ce que voit la personne, pas la balise.

1. Remplacer les sélecteurs des 21 fichiers par un rôle, un libellé ou, à défaut, un `data-testid`.
2. Lire la couleur du thème sur un élément affiché dans `theme-color.ts`, plus dans une variable Material.
3. Déplacer le dernier test de `vault-code.spec.ts` dans `budget-search.spec.ts` : il part de la liste des budgets, que React n'aura qu'en phase 7.
4. Comparer le nombre de tests avant et après : aucun ne disparaît.

### `2)` Couvrir les parcours sans test

> Ce que rien ne vérifie aujourd'hui serait perdu sans bruit.

1. Consentement MCP : accepter, refuser, lien expiré.
2. Budgets : créer un mois, planifier plusieurs mois, exporter en JSON et en Excel.
3. Import de relevé : fichier valide, opérations déjà importées, fichier illisible.
4. Pages légales, maintenance, et les deux fichiers de `.well-known/` lus avec leur contenu.
5. Montants masqués sur chaque page principale ; mise à jour forcée.

### `3)` Ouvrir la session des tests sans raccourci dans l'app

> Le raccourci actuel ne marche qu'en développement, et React se teste une fois construit.

1. `auth-bypass.ts` range une session Supabase simulée dans `localStorage`, comme le fait déjà un test de `vault-code.spec.ts`. La poser une seule fois par navigateur de test (`storageState` de Playwright) : reposée à chaque chargement, elle reviendrait après une déconnexion.
2. Répondre à la place de Supabase là où le raccourci évitait l'appel : connexion, inscription, lecture de la personne connectée, déconnexion, départ vers Google et Apple.
3. Retirer le raccourci de l'app Angular : `e2e-window.ts` et les trois services qui l'utilisent.
4. Ajouter une option qui range la clé du PIN comme « Ne plus me demander sur cet appareil ».

### `4)` Permettre un nouveau rechargement après une minute

> Aujourd'hui, un onglet se recharge une fois après un fichier disparu, puis plus jamais.

1. `navigation-error-handler.ts` range l'heure du dernier rechargement au lieu de `1`, sous la même clé, et en permet un nouveau après 60 secondes, comme `resume-refresh.service.ts`.
2. Le livrer dans la première release de cette phase : un onglet déjà ouvert garde l'ancien code.

### `5)` Écrire la règle

> Un nouveau test doit pouvoir tourner sur les deux apps.

1. Décrire l'ordre des sélecteurs et la session simulée dans `frontend/e2e/README.md`. Dans `testing.md`, y renvoyer et retirer la note sur `__E2E_AUTH_BYPASS__`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | La suite passe sur l'app Angular sans une seule balise ni variable propre à Angular dans `frontend/e2e` |
| 2    | Chaque parcours cité a son test, vu échouer une fois en cassant l'écran |
| 3    | La suite passe alors que `isE2EMode` et `__E2E_AUTH_BYPASS__` n'existent plus dans `frontend/`, et un test ouvre un second onglet sans que le PIN soit redemandé |
| 4    | Le test du nouvel essai après 60 secondes échoue avec l'ancienne garde et passe avec la nouvelle |
| 5    | `README.md` donne l'ordre des sélecteurs avec un exemple de chaque |
