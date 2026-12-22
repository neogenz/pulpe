---
objective: "Les deux widgets iOS de Pulpe sont refaits en « liste à cocher » : « 12 prochains mois » montre le mois en cours et les 11 suivants avec « Noter une dépense », « Ajout et pointage » pointe une ligne en un tap depuis l'écran d'accueil et ouvre l'ajout d'une dépense, jamais par-dessus l'écran du code PIN, en Manrope sur fond Pulpe en clair et en sombre."
status: in-progress
---

# Plan: PUL-407 — Widgets iOS refaits : 12 prochains mois, ajout et pointage

Source: PUL-407 (https://linear.app/pulpe/issue/PUL-407/widgets-ios-refaits-12-prochains-mois-ajout-et-pointage), composition « Liste à cocher » validée le 15 décembre 2026 (maquette `.impeccable/mocks/decision/assigned.html`, non versionnée), pointage sans code PIN validé, budgets 2027 du compte démo local autorisés pour les captures.

## Phases

| #   | Phase        | File                         | Depends on |
| --- | ------------ | ---------------------------- | ---------- |
| 1   | « Noter une dépense » attend le déverrouillage (contournement du code PIN) | [`phase-1.md`](./phase-1.md) | none |
| 2   | Données des widgets : 12 mois glissants et lignes à pointer | [`phase-2.md`](./phase-2.md) | none |
| 3   | Pointer depuis le widget : intent exécuté dans l'app | [`phase-3.md`](./phase-3.md) | 2 |
| 4   | Socle visuel (Manrope, fond Pulpe) et widget « 12 prochains mois » | [`phase-4.md`](./phase-4.md) | 2 |
| 5   | Widget « Ajout et pointage » | [`phase-5.md`](./phase-5.md) | 1, 3, 4 |
| 6   | Vérification de bout en bout, captures avant / après et contrôles pré-PR | [`phase-6.md`](./phase-6.md) | 1, 2, 3, 4, 5 |

## External sources

| URL   | What it settled   |
| ----- | ----------------- |
| https://developer.apple.com/documentation/widgetkit/adding-interactivity-to-widgets-and-live-activities | Un bouton de widget (`Button(intent:)`, iOS 17+) exécute un `AppIntent` ; un widget ne résout pas de paramètre et ne prend aucune saisie de texte, donc « ajouter » passe par un lien vers l'app. |
| https://developer.apple.com/documentation/appintents/liveactivityintent | Un intent conforme à `LiveActivityIntent` s'exécute dans le processus de l'app, pas dans l'extension : il a accès au trousseau (clé client) et à la session Supabase, comme le rafraîchissement en arrière-plan. |
| https://developer.apple.com/documentation/appintents/appintent/authenticationpolicy | `IntentAuthenticationPolicy.requiresAuthentication` exige un iPhone déverrouillé avant `perform()`. |

## Impact

| Category                                           | Verdict and evidence | Handled in         |
| -------------------------------------------------- | -------------------- | ------------------ |
| runtime | Aucune nouvelle route ni migration : le pointage appelle les routes existantes `POST /budget-lines/:id/toggle-check` et `POST /transactions/:id/toggle-check` via `BudgetLineService.toggleCheck` / `TransactionService.toggleCheck`. Nouveau framework système `AppIntents` (iOS 16+, cible iOS 18.0), aucune dépendance Swift Package. La police Manrope (`Pulpe/Resources/Fonts/Manrope-VariableFont_wght.ttf`) est ajoutée aux ressources et à `UIAppFonts` de l'extension. Réveil de l'app en arrière-plan par l'intent : non vérifié. Il suit le chemin de `BackgroundTaskService.refreshWidgetData()` (session persistée + clé du trousseau), mais la clé du trousseau est effacée à chaque démarrage à froid visible (`AppState+Bootstrap.swift`, `clearSession`) et ne revient qu'après le code PIN ou Face ID : le service vérifie la clé avant tout appel, et la phase 3 l'éprouve app terminée dans le simulateur. | 3, 4 |
| regression | Risque moyen sur le verrou au retour en avant-plan : `handlePendingDeepLink` (`PulpeApp.swift`) ouvre aujourd'hui la feuille « Nouvelle dépense » par-dessus l'écran du code PIN (reproduit dans le simulateur le 15 décembre). Le correctif touche le chemin d'avant-plan couvert par `AppStateBackgroundLockTests`, `SessionLifecycleCoordinatorTests` et l'UI test `ReconcileResumeAfterLockUITests` ; une phase de garde-fou ajoute d'abord les tests de la porte d'ouverture. | 1 |
| regression | Risque moyen sur le cache du widget : `WidgetDataCache.yearBudgets` devient `upcomingMonths` et gagne `toPoint` / `toPointCount`. Un cache écrit par la version précédente doit encore se décoder (`WidgetDataCacheTests` n'épingle aujourd'hui que l'absence de `payDayOfMonth` ; la phase 2 ajoute l'ancien format complet). Les identifiants de widgets `CurrentMonthWidget` et `YearOverviewWidget` restent : les widgets déjà posés deviennent les nouveaux. | 2 |
| regression | Risque faible sur l'app au premier plan : un pointage depuis le widget laisse `CurrentMonthStore` et `BudgetDetailCache` en cache (30 s chacun). L'intent publie une notification qui invalide les deux, pour que « À pointer » et le détail du budget ne montrent pas la ligne encore à pointer. Les retraits d'épargne prévus (`isPlannedSavingsWithdrawal`) sont refusés au pointage par le serveur (`assertNotAFakeRealization`) : ils restent hors de la liste du widget mais comptent dans le total. | 2, 3 |
| architecture | Aujourd'hui l'extension lit un cache JSON en lecture seule (`group.app.pulpe.ios`, clé `widget_budget_cache`) que seule l'app écrit. Désormais un `PointItemIntent` compilé dans les deux cibles écrit côté serveur, mais toujours depuis le processus de l'app (`LiveActivityIntent`) : l'extension ne touche jamais de secret. Le corps de `perform()` n'est compilé que dans l'app (condition `WIDGET_EXTENSION` sur la cible widget). | 3 |
| documentation | `docs/ENCRYPTION.md` § « Widget (risque accepté) » : les noms et montants des prochaines lignes à pointer sont aussi en clair dans le groupe d'app, et le pointage depuis le widget utilise la clé du trousseau sans code PIN (iPhone déverrouillé). `docs/SCENARIOS.md` § 12.23 : scénarios « pointer depuis le widget » et « Noter une dépense après le verrou ». `ios/DESIGN.md` : section des widgets (grammaire liste à cocher, tailles). | 1, 3, 4 |

## Rules

| Rule   | Why it applies |
| ------ | -------------- |
| `ios/CLAUDE.md` § XcodeGen | `project.yml` change (police, sources de l'intent, condition de compilation) : régénérer avec `xcodegen generate --use-cache`, jamais dans Xcode. |
| `.claude/rules/01-standards/no-magic-design-values.md` | S'applique à `ios/PulpeWidget/**` : couleurs, espacements, rayons et polices passent par `DesignTokens`, `Color+Pulpe` et `PulpeTypography`. |
| `ios/DESIGN.md` | Grammaire de ligne (cercle 28 pt `pointRing`, disque vert coché), vert qui agit, encre qui lit, ocre pour « dépassé », Manrope pour les montants, règle des montants stables (centimes seulement s'ils existent). |
| `.claude/rules/02-programming-languages/swift.md` | Swift 6 (`SWIFT_STRICT_CONCURRENCY: complete`) : l'intent et son service sont `Sendable`, tâches nommées. |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md` | Tests en Swift Testing, `struct` + `@Suite`, lire le nombre de tests exécutés après un `-only-testing:`. |
| `AGENTS.md` § Vocabulary, `pnpm test:lexicon` | « À pointer » / « Pointé », « prévision » ; le mot « transaction » n'apparaît jamais à l'écran. |
| `docs/I18N.md` § widget | Les textes du widget vivent dans le catalogue partagé `Pulpe/Resources/Localizable.xcstrings` (fr, en, de, it). |

## Decisions

| Decision   | Why   |
| ---------- | ----- |
| Le pointage passe par un `Button(intent:)` dont l'intent est un `LiveActivityIntent` exécuté dans l'app, avec `authenticationPolicy = .requiresAuthentication`, sans redemander le code PIN Pulpe | Validé le 15 décembre : un tap suffit, l'iPhone doit être déverrouillé, et seule l'app a la clé client et la session ; l'extension reste sans secret. Même niveau d'exposition que les montants déjà visibles sur le widget sans code PIN. |
| « Noter une dépense » reste un lien `pulpe://add-expense` vers la feuille de l'app | Un widget ne prend aucune saisie ; la feuille de l'app garde la saisie du montant, la prévision et la validation. |
| Une ligne pointée depuis le widget reste affichée cochée jusqu'à la prochaine synchronisation complète ; retaper la dépointe | Le geste reste réversible et lisible (« pointé à l'instant ») sans relire tout le budget à chaque tap. |
| Les identifiants `CurrentMonthWidget` et `YearOverviewWidget` sont gardés | Les widgets déjà posés par les utilisateurs deviennent les nouveaux au lieu de disparaître. |
