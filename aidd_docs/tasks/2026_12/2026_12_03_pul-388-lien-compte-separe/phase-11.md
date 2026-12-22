---
status: pending
---

# Instruction: PUL-388 branche : vérifications d'ensemble, décisions rejouées sur les trois apps, apps installées

## Architecture projection

```txt
.
└── aidd_docs/tasks/2026_12/2026_12_03_pul-388-lien-compte-separe/
    ├── plan.md ✏️
    └── planner-notes.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 à 10 en place ; base locale à jour par le reset des phases 2 et 7 ; API et web locaux ; flag web par `localStorage.setItem('pulpe-dev-feature-flags','{"version":1,"data":{"net_worth":true},"updatedAt":""}')` ; `android/.env` avec `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth` ; flag iOS par `xcrun simctl spawn 'Pulpe Tests' defaults write app.pulpe.ios pulpe.feature_flags.net_worth -bool YES` ; jeux d'essai de `planner-notes.md` créés sur la base locale (PUL-391 : Compte pro 5 000, Chantier Dupont 20 000, Compte commun 3 000, solde pointé 5 000 ; PUL-393 : Compte courant 5 000, Salaire 5 000 pointé, Prime 1 000 non pointée) | disponible 6 000 pour le second | system |
| Happy path | `pnpm quality`, `pnpm test`, `pnpm test:lexicon` ; specs d'intégration ; boucle `psql` ; contrôle de phase des migrations ; `lint:arch` ; cible iOS entière ; `ng build` ; `pnpm --dir android quality` | verts ; `ASSERTIONS PASSED` partout ; nombre de tests iOS lu et non nul | cli |
| Happy path | Décisions A à D rejouées sur le web, le simulateur iOS et l'émulateur Android avec les chiffres de `planner-notes.md`, dont Chantier Dupont créé sur Compte pro et la question B sans réponse par défaut | mêmes chiffres sur les trois apps ; « Ajouter » grisé tant que B attend une réponse | browser |
| Edge case  | Compte porteur passé séparé, puis supprimé ; Chantier Dupont remis dans le budget | lien vidé ; « Son argent est sur » vide à la réouverture | browser |
| Edge case  | Apps iOS et Android du tag `v0.67.0` contre l'API locale de la branche : « Mon patrimoine » avec un lien posé, budget après une création « Oui », « Modifier » de Compte pro | lecture sans erreur ; Dépense « Chantier Martin » 3 000 pointée ; solde tapé enregistré entier (limite notée) | system |
| Teardown   | `git worktree remove` du worktree `v0.67.0` ; utilisateurs du jeu d'essai supprimés ; flags iOS et web retirés | base et worktrees remis | system |

## Tasks to do

### `1)` Vérifications de la branche

> Toute la branche passe les contrôles du dépôt sur le HEAD final.

1. `pnpm quality`, `pnpm test`, `pnpm test:lexicon` à la racine.
2. `cd backend-nest && SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun run test:integration` ; boucle `psql` de `backend-nest/supabase/tests/README.md` ; `node .github/scripts/check-migration-contract.cjs origin/main HEAD` à la racine ; `bun run lint:arch` ; `git diff --exit-code backend-nest/src/types/database.types.ts` après `bun run generate-types:local` et `bun run format` (le fichier commité est bien celui de la CLI).
3. iOS : `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO`, nombre exécuté lu.
4. `cd frontend && pnpm exec ng build` ; `pnpm --dir android quality`.

### `2)` Les décisions dans les trois apps

> Chaque décision est vue dans l'app réelle, avec les chiffres prévus.

1. A : créer Chantier Dupont séparé à 20 000, sans origine, « Son argent est sur » Compte pro (Maya) → lien posé, Compte pro 5 000 et disponible inchangés ; comparer avec la ligne Compte pro et 25 000 → Chantier coché d'office, aucun écart. Puis, sur un compte séparé créé sans lien, poser « Son argent est sur » Compte pro par « Modifier » ; « Modifier » Compte pro → 25 000 prérempli, « Dont Chantier Dupont −20 000 », « Pour ton budget 5 000 » ; taper 26 000 → Compte pro 6 000 ; comparer avec la ligne Compte pro → Chantier coché, 25 000 sans écart.
2. B : Chantier Martin 3 000 depuis Compte courant → question sans réponse cochée, une ligne d'effet sous chaque réponse, « Ajouter » grisé, « Son argent est sur » prérempli Compte courant ; « Oui » → Dépense 3 000 pointée en novembre, Compte courant 2 000, Chantier Martin 3 000, disponible 3 000, « Son argent est sur » Compte courant ; puis « Non » sur un autre compte → ligne de création, disponible inchangé.
3. C : sans lien, 25 000 → « Chantier Dupont vaut 20 000 : son argent est sur ce compte ? », « Oui, le retirer » → aucun écart.
4. D : « Carreleur » 3 000 en octobre sur Chantier Dupont non pointé, 22 000 → « Carreleur, octobre » proposé, pointé → Chantier Dupont 17 000, aucun écart.
5. E : un compte séparé créé sans origine n'a aucun lien.
6. Après chaque écriture : relire `GET /v1/assets` et le disponible du mois ; noter chaque décision « pilotée à la main », « couverte par un test » ou « non vérifiée » dans `planner-notes.md` « Decision traceability » ; un simulateur ou émulateur qui ne démarre pas est noté « non piloté » avec les specs de sa phase comme preuve.

### `3)` Les apps installées

> Une app d'avant l'epic lit les nouvelles réponses sans erreur.

1. `git worktree add` au tag `v0.67.0`, `pnpm install --frozen-lockfile` et `pnpm build:shared` ; iOS `xcodegen generate`, schéma `PulpeLocal` ; Android `.env` du tag et `adb reverse tcp:3000 tcp:3000`, `adb reverse tcp:54321 tcp:54321`.
2. Ouvrir « Mon patrimoine » avec un lien posé, le budget après une création « Oui », et « Modifier » Compte pro ; noter ce qui s'affiche et ce qui est enregistré.
3. Retirer le worktree ; une app du tag qui ne se construit pas est notée « non pilotée », les specs de schéma restant la preuve.

### `4)` Clôture du plan

> Le plan dit ce qui est livré.

1. Reporter dans `planner-notes.md` (« Installed apps until the forced update », « Decision traceability ») ce qui a été vu.
2. `status: implemented` dans `plan.md` une fois les tâches 1 à 3 faites.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chaque commande listée est verte sur le HEAD final, `database.types.ts` régénéré est identique au fichier commité, et le nombre de tests iOS exécutés est lu et non nul. |
| 2    | A à E sont vus avec les chiffres prévus sur le web, iOS et Android, ou notés « non pilotés » avec leur preuve : Chantier Dupont créé à 20 000 sur Compte pro est coché d'office à 25 000 ; la question B n'a aucune réponse cochée et « Ajouter » attend le choix ; le disponible ne bouge qu'avec la création « Oui » (−3 000). |
| 3    | Les apps `v0.67.0` lisent un compte lié et le budget d'une création « Oui » sans erreur ; ce que chaque app affiche est noté, ou l'app est notée « non pilotée » avec sa preuve. |
| 4    | `planner-notes.md` porte le relevé des apps installées et la preuve de chaque décision ; `plan.md` porte `status: implemented`. |
