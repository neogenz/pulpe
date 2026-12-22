---
status: implemented
---

# Instruction: Couche A : événements PostHog partagés, leur jumeau iOS et les règles métier

## Architecture projection

```txt
.
├── shared/src/
│   ├── feature-flags.ts ✏️
│   └── feature-flags.spec.ts ✏️
├── ios/
│   ├── Pulpe/Core/Analytics/AnalyticsEvent.swift ✏️
│   └── PulpeTests/Core/Analytics/AnalyticsServiceTests.swift ✏️
└── docs/BUSINESS_RULES.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Branche au HEAD `6802e6560` | specs `shared` et cible iOS vertes | cli |
| Happy path | `feature-flags.spec.ts` lit les trois noms | `separated_account_guide_viewed`, `separated_account_guide_completed`, `separated_account_guide_skipped` | cli |
| Happy path | `AnalyticsServiceTests.eventRawValues_matchWebConvention` | l'ensemble des valeurs brutes de `AnalyticsEvent` égale `webEventNames`, trois noms compris | cli |
| Edge case  | Un nom écrit autrement d'un seul côté (cassure volontaire) | la spec TS ou le test Swift échoue | cli |
| Teardown   | Fin des suites | rien à remettre | cli |

## Tasks to do

### `1)` Les trois événements du guide

> Un seul contrat de noms pour le web, Android et iOS.

1. `shared/src/feature-flags.ts`, après `NET_WORTH_INTRO_SKIPPED` (`:212`) : `SEPARATED_ACCOUNT_GUIDE_VIEWED`, `SEPARATED_ACCOUNT_GUIDE_COMPLETED`, `SEPARATED_ACCOUNT_GUIDE_SKIPPED`, valeurs `separated_account_guide_*`, JSDoc de `planner-notes.md` « Analytics contract » (`viewed` à l'ouverture, puis une seule fin ; `completed` sur « Compris », `skipped` sur toute autre sortie ; propriété `source` `auto` ou `help` ; jamais de montant ni de nom).
2. `shared/src/feature-flags.spec.ts` : un `it` de plus, sur le modèle de celui du guide de la comparaison (`:7-17`), pour les trois noms.
3. `ios/Pulpe/Core/Analytics/AnalyticsEvent.swift`, `// MARK: - Net Worth` (`:124-129`) : `separatedAccountGuideViewed`, `separatedAccountGuideCompleted`, `separatedAccountGuideSkipped`, même commentaire court que `netWorthIntro*`.
4. `ios/PulpeTests/Core/Analytics/AnalyticsServiceTests.swift`, `webEventNames` (`:24-78`) : les trois noms après `net_worth_intro_skipped`.

### `2)` Les règles métier

> La doc dit quand le guide et le message s'ouvrent, une fois pour les trois apps.

1. `docs/BUSINESS_RULES.md` « Patrimoine » : la puce du guide après la ligne 78 et la phrase du message à la fin de la puce du rapprochement (ligne 76), textes exacts de `planner-notes.md` « Docs updates ».

### `3)` Preuves de la couche

> Chaque nom est vu rouge une fois de chaque côté. Les tests s'écrivent avant le code et se voient d'abord rouges.

1. Casser une fois puis rétablir : une lettre d'un nom dans `feature-flags.ts` (la spec échoue) ; un nom retiré de `webEventNames` (le test Swift échoue).
2. `cd shared && pnpm test`, puis `pnpm build:shared` à la racine (le web et Android lisent `ANALYTICS_EVENTS` depuis `pulpe-shared`).
3. `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AnalyticsServiceTests CODE_SIGNING_ALLOWED=NO`, nombre de tests exécutés lu et non nul.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | `ANALYTICS_EVENTS` et `AnalyticsEvent` portent les trois noms `separated_account_guide_*` ; `feature-flags.spec.ts` et `AnalyticsServiceTests` sont verts. |
| 2    | `docs/BUSINESS_RULES.md` dit que le guide s'ouvre au premier passage sur non par appareil, se revoit par « Comment ça marche ? », et que la première comparaison terminée sur l'appareil affiche le message une fois à qui suivait un compte. |
| 3    | Chaque cassure fait échouer son test ; `pnpm test` (shared), `pnpm build:shared` et la cible iOS (nombre exécuté > 0) sont verts. |
