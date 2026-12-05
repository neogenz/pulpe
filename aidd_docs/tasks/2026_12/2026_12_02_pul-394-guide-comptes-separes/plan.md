---
objective: "La première fois que je passe un compte sur « Compter dans mon budget du mois » non, un guide « Séparé du budget » en trois scènes s'ouvre par-dessus le formulaire du compte, se revoit par « Comment ça marche ? », respecte « Réduire les animations » et le lecteur d'écran et envoie ses trois événements PostHog ; ma première comparaison terminée sur l'appareil dit une fois, à qui suivait déjà un compte, qu'elle ne change plus leurs valeurs ; le formulaire « Noter un virement » dit sous son titre que Pulpe n'envoie pas d'argent ; le tout sur le web, iOS et Android, sans changement d'API ni de base."
status: implemented
---

# Plan: PUL-394 : comprendre les comptes séparés et la nouvelle comparaison

Source: Linear PUL-394 (story 6 de l'epic PUL-388 « Séparer un compte de mon budget »), sur PUL-389 à PUL-393 livrées sur `feat/pul-388-comptes-separes` (`6802e6560`) ; choix, textes fr/en/de/it, traçabilité CA1 à CA9, risques et interdits dans [planner-notes.md](./planner-notes.md)

## Phases

| #   | Phase                                                                                               | File                         | Depends on |
| --- | --------------------------------------------------------------------------------------------------- | ---------------------------- | ---------- |
| 1   | Couche A : événements PostHog partagés, leur jumeau iOS et les règles métier                         | [`phase-1.md`](./phase-1.md) | none       |
| 2   | Couche B : web (guide, lien, message de la comparaison, sous-titre du virement)                      | [`phase-2.md`](./phase-2.md) | 1          |
| 3   | Couche C : iOS (guide, lien, message de la comparaison, sous-titre du virement)                      | [`phase-3.md`](./phase-3.md) | 1          |
| 4   | Couche D : Android (guide, lien, message de la comparaison, sous-titre du virement)                  | [`phase-4.md`](./phase-4.md) | 1          |
| 5   | Branche : vérifications d'ensemble, ticket rejoué sur les trois apps, mouvements réduits et lecteur d'écran | [`phase-5.md`](./phase-5.md) | 2, 3, 4    |

## External sources

| URL  | What it settled |
| ---- | --------------- |
| none | none            |

## Impact

| Category      | Verdict and evidence | Handled in |
| ------------- | -------------------- | ---------- |
| runtime       | Aucun changement d'API, de base, de schéma partagé ni de dépendance. « Suivi avant la comparaison » se lit dans la liste de comptes que chaque comparaison charge déjà (`inPulpe`, `shared/schemas.ts:3174` ; web `reconcile-accounts-dialog.ts:203-204`, iOS `ReconcileAccountsFlow.swift:55`, Android `reconcile-accounts-sheet.tsx:168-170`), le compte par défaut dans les réglages que chaque app tient déjà (web `user-settings-store.ts:62`, iOS `UserSettingsStore.swift:12`, Android `user-settings-queries.ts:22`), et « vu » dans une clé par appareil (web `storage-schemas.ts`, scope `app` ; iOS `UserDefaults.standard` ; Android MMKV). Trois événements PostHog nouveaux, sans montant ni libellé. | 1, 2, 3, 4 |
| regression    | La comparaison ne se ferme plus d'elle-même à la fin quand le message est dû : web `#complete` (`reconcile-accounts-dialog.ts:609-619`), iOS `report(entry:)` et `finish()` (`ReconcileCompareStepView.swift:441-458`), Android `record()` et `leave()` (`reconcile-accounts-sheet.tsx:486-505`). Le suivi des comptes s'écrit toujours au même moment (web et Android à la fin, iOS à la disparition, `ReconcileAccountsSheet+LinkedAccounts.swift:6-19`) et `account_reconciliation_completed` part une fois. Les specs et l'e2e qui terminent une comparaison avec un compte suivi (`reconcile-accounts-dialog.spec.ts`, `reconcile-accounts-sheet.spec.tsx`, `frontend/e2e/tests/features/account-reconciliation.spec.ts`) partent avec le message déjà vu. Risque moyen, couvert par ces suites et le rejeu. | 2, 3, 4, 5 |
| regression    | Le formulaire d'un compte gagne un lien et une ouverture au passage du réglage sur non ; l'annonce de PUL-390 reste à l'enregistrement (`asset-form-dialog.ts:480-525`, `AssetFormSheet.swift:86`, `asset-form-sheet.tsx:284-286`, `:520`). Android cache le formulaire sous le guide comme sous l'annonce : le brouillon vit dans `AssetFormSheet` (`:105-118`), il revient tel quel. Risque faible, couvert par les specs des formulaires et le rejeu de CA5. | 2, 3, 4, 5 |
| architecture  | Aucune nouvelle couche ni dépendance. Chaque app gagne un guide copié de ses deux guides existants (modèle de contenu avec chiffres dérivés, porte « vu », session d'événements à une seule fin) et une porte « message de la comparaison » à côté de celle du guide de la comparaison. Aucun calculateur partagé : l'exemple est une illustration, pas une formule (`.claude/rules/00-architecture/formula-mirrors-ts-swift.md`, « Do not extend the doctrine »), comme `GUIDE_GAP` (`reconcile-guide.model.ts`) et `ReconcileGuideSample.gap`. | 2, 3, 4 |
| documentation | `docs/BUSINESS_RULES.md` « Patrimoine » : une puce pour le guide après la ligne 78 (l'explication de la page) et une phrase pour le message dans la puce du rapprochement (ligne 76). Aucun catalogue d'événements dans la doc (`.claude/rules/05-workflows-and-processes/posthog-events.md`) : la JSDoc d'`ANALYTICS_EVENTS` en tient lieu. Textes exacts dans [planner-notes.md](./planner-notes.md) « Docs updates ». | 1 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/05-workflows-and-processes/posthog-events.md` | Trois événements partagés : `ANALYTICS_EVENTS` (JSDoc avec la propriété `source`), `AnalyticsEvent.swift` et `AnalyticsServiceTests.webEventNames` dans le même changement, et un test d'une seule fin par ouverture sur chaque plateforme. |
| `.claude/rules/05-workflows-and-processes/posthog-privacy.md` | Seule `source` part (`auto` ou `help`) : aucun montant, aucun nom de compte. |
| `.claude/rules/00-architecture/formula-mirrors-ts-swift.md` | Aucun calculateur partagé ne change : pas de jumeau Swift à écrire, et l'exemple du guide ne devient pas une formule partagée. |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md`, `CLAUDE.md` § Vocabulary (`pnpm test:lexicon`) | Textes en fr/en/de/it sur le web et Android (`catalog-parity.spec.ts` des deux apps), dans `Localizable.xcstrings` sur iOS ; « Pointé », « Disponible à dépenser », jamais « transaction ». |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md`, `ios/CLAUDE.md` | Nombre de tests exécutés lu, simulateur dédié `Pulpe Tests`, `xcodegen generate --use-cache` après l'ajout de fichiers. |
| `.claude/rules/07-quality-assurance/testing-vitest.md` | Specs web écrites avant le code et vues rouges, `ng test --include` pour cibler. |
| Mémoire du projet : « jamais présenter une feuille pendant qu'une autre se ferme » (iOS, ticket), « Never two modals at once » (Android, `reconcile-accounts-sheet.tsx:571`) | Le guide s'ouvre par-dessus un formulaire qui reste affiché ; le message de la comparaison est une page de la comparaison, pas une feuille ouverte pendant qu'elle se ferme. |
| `CLAUDE.md` § Scope Discipline (~300 LOC nettes) | Chaque phase d'app dépasse ce seuil (un guide pèse 450 à 640 lignes aujourd'hui) : accepté par le ticket, à garder au plus près des guides existants, sans composant partagé nouveau. |

## Decisions

| Decision | Why |
| -------- | --- |
| Le message de CA8 est une dernière page de la comparaison, montrée après la fin à la place du formulaire, que « Compris » ou toute sortie ferme comme avant. | iOS ne peut pas présenter une feuille pendant que la comparaison se ferme, et le web et Android ont deux et trois appelants qui devraient chacun l'enchaîner ; une page tient en un composant par app, là où le guide de la comparaison vit déjà. |
| La première comparaison terminée sur l'appareil, comptes lus, décide une fois : elle note la clé, et n'affiche le message que si un compte qu'elle préremplit était suivi à son ouverture. | Le message vise qui mettait ses comptes à jour par l'ancienne comparaison ; qui ne suivait rien ne l'a jamais connue, et ses comptes deviennent suivis sous la nouvelle règle. |
