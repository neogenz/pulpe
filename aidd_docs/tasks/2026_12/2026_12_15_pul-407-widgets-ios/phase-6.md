---
status: pending
---

# Instruction: Vérification de bout en bout, captures et contrôles pré-PR

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Supabase local, API sur le port 3000, build `PulpeLocal` signé par défaut, compte démo connecté (code PIN 1234) | App déverrouillée sur décembre 2026 | system |
| Setup        | Créer dans l'app les budgets de janvier à juillet 2027 du compte démo | 8 mois à venir avec budget, 4 « à créer » | system |
| Happy path   | Poser les deux widgets dans toutes leurs tailles, captures en clair puis en sombre | 6 captures par mode, rangées dans `widgets/apres/` du dossier de notes partagé | system |
| Happy path   | Pointer « Loyer » depuis le widget, ouvrir l'app | « Loyer » pointé dans « À pointer », compteur 21 | system |
| Happy path   | Dépointer « Loyer » depuis le widget | « Loyer » de nouveau à pointer, compteur 22 | system |
| Happy path   | App en arrière-plan plus de 30 s, « + Noter une dépense » | Code PIN d'abord, puis la feuille ; une dépense de test de 12 CHF enregistrée apparaît dans le mois | system |
| Edge case    | Suite complète `PulpeTests` | Tous les tests passent, nombre exécuté supérieur ou égal à 3134 plus les nouveaux | cli |
| Teardown     | Supprimer la dépense de test de 12 CHF, garder les budgets 2027 | Compte démo revenu à son état de départ plus les budgets 2027 | system |

## Tasks to do

### `1)` Parcours réels dans le simulateur

> Prouver que les deux widgets marchent de bout en bout sur le compte démo local.

1. Créer les budgets 2027 par l'app, poser les widgets, faire chaque parcours « system » du Test Scope.
2. Ranger les captures après (toutes tailles, clair et sombre) à côté des captures avant.

### `2)` Contrôles pré-PR

> Les contrôles que la CI et lefthook exigent, sur le HEAD final.

1. `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -only-testing:PulpeTests CODE_SIGNING_ALLOWED=NO` (`docs/CI.md`, job `test-ios`), en lisant le nombre de tests exécutés.
2. `xcodebuild test -scheme PulpeUITests -destination 'platform=iOS Simulator,name=Pulpe Tests' -only-testing:PulpeUITests/ReconcileResumeAfterLockUITests -only-testing:PulpeUITests/BudgetOpensFromListUITests CODE_SIGNING_ALLOWED=NO` (`docs/CI.md`, mêmes preuves UI que la CI ; la première couvre la reprise après verrou touchée en phase 1).
3. `swiftlint lint --strict` sur les fichiers Swift changés (`lefthook.yml`, hook `swiftlint`).
4. `pnpm test:lexicon` (`package.json`, aucun « transaction » à l'écran) ; il ne lit que le catalogue et `ios/Pulpe`, donc vérifier aussi qu'aucun texte littéral de `ios/PulpeWidget` n'échappe au catalogue.

### `3)` Revues

> Un regard indépendant avant de présenter le travail.

1. Revue de finition design (`impeccable-finish-reviewer`) contre la maquette « Liste à cocher » et `ios/DESIGN.md`.
2. Revue de code par un sous-agent indépendant, limitée aux commits de cette branche, puis passe sur les commentaires.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | Captures avant / après présentées ; pointage, dépointage et ajout constatés dans l'app sur le compte démo. |
| 2 | `** TEST SUCCEEDED **` avec un nombre de tests exécutés non nul pour chaque commande ; SwiftLint et le lexique sans erreur. |
| 3 | Chaque point des revues est corrigé ou expliqué. |
