---
status: pending
---

# Instruction: Branche : vérifications d'ensemble, ticket rejoué sur les trois apps, apps `v0.67.0`

## Architecture projection

```txt
.
└── aidd_docs/tasks/2026_12/2026_12_02_pul-393-virement-entre-comptes/
    ├── plan.md ✏️
    └── planner-notes.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 à 6 en place ; migration appliquée à la base locale partagée par `psql -v ON_ERROR_STOP=1 --single-transaction -q -f supabase/migrations/20261202140000_asset_transfers.sql` dans `backend-nest/` (variables `PG*` de `supabase/tests/README.md`), une seule fois (`SELECT to_regclass('public.asset_transfer')` dit si c'est déjà fait), comme PUL-392 ; jamais `bun run supabase:reset` sauf si `psql` ne peut pas l'appliquer, et alors la phase s'arrête et demande d'abord au conducteur ; API et web locaux ; flag web par `localStorage.setItem('pulpe-dev-feature-flags','{"version":1,"data":{"net_worth":true},"updatedAt":""}')` puis rechargement (honoré en `local`, `posthog.ts:265-280`) ; `android/.env` copié de `android/.env.example` avec `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth` ; flag iOS posé par `xcrun simctl spawn 'Pulpe Tests' defaults write app.pulpe.ios pulpe.feature_flags.net_worth -bool YES` ; jeu d'essai du ticket créé sur la base locale (Compte courant 5 000 au 1er du mois, Revolut 200 la veille, Chantier Dupont 20 000, Salaire 6 000) | disponible 6 000 | system |
| Happy path | `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine ; specs d'intégration ; boucle `psql` ; contrôle de phase des migrations ; cible iOS entière ; `ng build` | verts ; `ASSERTIONS PASSED` partout ; nombre de tests iOS lu et non nul | cli |
| Happy path | CA1 à CA15 rejoués sur le web, le simulateur iOS et l'émulateur Android | chiffres du ticket ; disponible et fortune nette relus après chaque CA | browser |
| Edge case  | Comparaison de PUL-391 après CA2 et après CA11, Chantier Martin choisi | aucun écart après CA2 ; déduction de 3 000 après CA11 (limite acceptée) | browser |
| Edge case  | Apps iOS et Android du tag `v0.67.0` contre l'API locale de la branche : historique de Compte courant après CA2, création d'un compte séparé | ligne simple « Virement vers Revolut » −600, non touchable, valeurs justes ; création sans question, valeur saisie comme CA12 | system |
| Edge case  | Changement de PIN sur le web d'un utilisateur qui a noté un virement | PIN changé, virements relus | browser |
| Teardown   | `git worktree remove` du worktree `v0.67.0` ; utilisateurs du jeu d'essai supprimés (aucun reset sans l'accord du conducteur) ; flags iOS et web retirés | base et worktrees remis | system |

## Tasks to do

### `1)` Vérifications de la branche

> Toute la branche passe les contrôles du dépôt sur le HEAD final.

1. `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine.
2. `cd backend-nest && SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun run test:integration` ; boucle `psql` de `backend-nest/supabase/tests/README.md` ; `node .github/scripts/check-migration-contract.cjs origin/main HEAD` ; `bun run lint:arch`.
3. iOS : `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO`, nombre exécuté lu.
4. `cd frontend && pnpm exec ng build` ; Android `pnpm --dir android quality`.

### `2)` Le ticket dans les trois apps

> Chaque critère est vu dans l'app réelle, avec les chiffres du ticket.

1. Web, iOS et Android : CA1 à CA15 rejoués à la main dans l'ordre du ticket, chacun repartant de l'état du jeu d'essai sauf mention ; chacun noté piloté à la main, couvert par un test, ou non vérifié (trace dans `planner-notes.md` « CA traceability »).
2. Après chaque écriture : relire `GET /v1/assets` (valeurs, fortune nette) et le disponible du mois ; CA2 : aucune ligne dans le budget, « À pointer » ni total. CA3 aussi avec un compte nommé « Épargne » (« Virement d'Épargne » sur l'autre compte, sur les trois apps), en anglais sur le web (« Transfer to Revolut »), et une fois après avoir renommé Revolut.
3. CA10 avec les deux dates (10 et 11 novembre, soit l'avant-veille et la veille du jour de test), puis une nouvelle saisie de Revolut qui grise le virement de CA2 ; le sélecteur refuse demain.
4. Comparaison (PUL-391) après CA2 et après CA11 : noter ce qu'elle affiche.
5. Changement de PIN sur le web avec un virement noté : le rekey v5 passe et les virements se relisent.
6. Si l'émulateur Android ou le simulateur iOS ne démarre pas : noter « non piloté » avec les specs de la phase comme preuve.

### `3)` Les apps installées

> Une app d'avant l'epic lit un virement comme une ligne simple et garde des valeurs justes.

1. `git worktree add` au tag `v0.67.0`, puis `pnpm install --frozen-lockfile` et `pnpm build:shared` dans ce worktree.
   - iOS : `cd ios && xcodegen generate`, schéma `PulpeLocal` et `Local.xcconfig` du tag, simulateur `Pulpe Tests`, flag posé avant le lancement (s'il repasse à faux après `refresh()`, le relevé est « non piloté » et le code du tag sert de preuve).
   - Android : `.env` du tag avec `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth`, `adb reverse tcp:3000 tcp:3000` et `adb reverse tcp:54321 tcp:54321`, client Expo du tag.
2. Après CA2 noté depuis la branche : ouvrir l'historique de Compte courant et de Revolut ; noter ce qui s'affiche et lire que les valeurs valent 4 400 et 800.
3. Créer un compte séparé de 3 000 : aucune question, Compte courant reste 5 000.
4. Retirer le worktree. Si une app du tag ne se construit pas, la noter « non pilotée » : les specs de schéma (`asset-history-schema.spec.ts`, `AssetCodableTests`) restent la preuve.

### `4)` Clôture du plan

> Le plan dit ce qui est livré.

1. Reporter dans `planner-notes.md` (« Installed apps until the forced update ») ce que les apps `v0.67.0` ont affiché, et dans « CA traceability » le mode de preuve de chaque CA.
2. `status: implemented` dans `plan.md` une fois les tâches 1 à 3 vertes.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chaque commande listée est verte sur le HEAD final, et le nombre de tests iOS exécutés est lu et non nul. |
| 2    | CA1 à CA15 sont vus avec les chiffres du ticket sur le web, iOS et Android, ou notés « non pilotés » avec leur preuve ; le disponible et la fortune nette ne bougent qu'en CA12 (fortune nette + 3 000) ; le changement de PIN passe avec un virement. |
| 3    | Avec les apps `v0.67.0`, le virement s'affiche comme une ligne simple et les valeurs sont justes, la création d'un compte séparé reste celle d'avant ; ce que chaque app affiche est noté, ou l'app est notée « non pilotée » avec sa preuve. |
| 4    | `planner-notes.md` porte le relevé des apps installées et la preuve de chaque CA ; `plan.md` porte `status: implemented`. |
