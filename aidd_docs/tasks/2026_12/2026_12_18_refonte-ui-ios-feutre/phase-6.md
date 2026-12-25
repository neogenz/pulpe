---
status: done
---

# Instruction: Onboarding et montants sans cadre

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── ios/
    ├── DESIGN.md  ✏️
    └── Pulpe/
        ├── Resources/
        │   └── Localizable.xcstrings  ✏️
        ├── Features/
        │   ├── Onboarding/
        │   │   ├── OnboardingFlow.swift  ✏️
        │   │   ├── OnboardingStepView.swift  ✏️
        │   │   ├── PostOnboardingHandoffView.swift  ✏️
        │   │   ├── Components/
        │   │   │   ├── OnboardingTopBar.swift  ✏️
        │   │   │   ├── OnboardingSegmentedProgress.swift  ✏️
        │   │   │   ├── OnboardingBudgetRing.swift  ✏️
        │   │   │   └── OnboardingSectionHeader.swift  ✏️
        │   │   └── Steps/
        │   │       ├── FirstNameStep.swift  ✏️
        │   │       ├── RegistrationStep.swift  ✏️
        │   │       ├── IncomeStep.swift  ✏️
        │   │       ├── ChargesStep.swift  ✏️
        │   │       ├── SavingsStep.swift  ✏️
        │   │       └── BudgetPreviewStep.swift  ✏️
        │   ├── CurrentMonth/
        │   │   └── Reconciliation/
        │   │       └── ReconcileAccountsSheet+AccountLink.swift  ✏️
        │   └── SavingsGoals/
        │       └── Simulator/
        │           └── GoalPlanSimEditRow.swift  ✏️
        └── Shared/
            └── Components/
                └── HeroAmountField.swift  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Réinstaller l'app sur le simulateur, sans compte | Écran de bienvenue | system |
| Happy path   | Parcourir prénom, inscription, revenus, charges, épargne, aperçu, dernière étape | Fond papier derrière chaque étape, barre d'étape claire ; à partir des charges, le haut de l'écran est celui du budget du mois (chiffre surligné, jauge deux tons) et se met à jour à chaque montant saisi | system |
| Happy path   | Saisir le revenu | Un seul grand chiffre avec son curseur, sans cadre ; « Ajouter un autre revenu » dessous ; la pastille « CHF » dans la barre d'étape | system |
| Happy path   | Saisir les charges fixes | Des lignes nues : le nom à gauche, le montant à droite, sans boîte autour ; la légende du haut dit « Charges 3’021.50 », sans épargne | system |
| Edge case    | Toucher la pastille « CHF » à l'étape revenus | La feuille de changement de devise s'ouvre | system |
| Edge case    | Saisir des charges supérieures au revenu | Le haut passe en ocre avec « À combler », comme la planche « Onboarding · À combler » | system |
| Edge case    | S'inscrire avec un e-mail déjà utilisé | Message d'erreur de la planche « Email déjà utilisé » ; les champs e-mail et mot de passe gardent leur cadre | system |
| Edge case    | Ouvrir « Comparer avec mes comptes » depuis « À pointer » | Lignes nues par compte, total « En tout » toujours là, aucun cadre autour des montants | system |
| Edge case    | Ajuster un mois dans le simulateur d'un objectif | Le montant s'édite sans boîte | system |
| Edge case    | Clavier ouvert sur un petit écran | Le bouton « Continuer » reste visible | system |
| Edge case    | Lancer `OnboardingFlowTests` et `OnboardingStateTests` | Les tests passent sans modification : aucune logique d'étape touchée | cli |
| Teardown     | Supprimer le compte créé pendant le test | Base de test comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ (1) ‹  ▬▬▬▬ ▭▭▭               CHF    │   │ (1) ‹  ▬▬▬ ▭▭▭▭               CHF    │
├──────────────────────────────────────┤   ├──────────────────────────────────────┤
│ (2)  ▓3’178▓.50 CHF                   │   │ (5) Combien gagnes-tu par mois ?      │
│      Disponible à dépenser            │   │     Ton salaire net.                  │
│      ████████░░░░░░░ 49 % engagé      │   │                                       │
│      Charges 3’021.50                 │   │ (6)        6’200 | CHF                │
├──────────────────────────────────────┤   │                                       │
│ (3) Quelles sont tes charges fixes ?  │   │ (7)  + Ajouter un autre revenu        │
│     Logement                          │   │                                       │
│     Loyer                     1’850   │   │                                       │
│     Assurances et abonnements         │   │                                       │
│     Assurance maladie        412.50   │   │                                       │
│     Forfait téléphone            39   │   │                                       │
├──────────────────────────────────────┤   ├──────────────────────────────────────┤
│ (4) [ Continuer ]                     │   │ (4) [ Continuer ]                     │
└──────────────────────────────────────┘   └──────────────────────────────────────┘
        plusieurs montants : lignes nues           un seul montant : un grand chiffre
```

1. Barre de l'étape, sur papier : retour, avancement, pastille de devise qui ouvre le changement de devise.
2. Le haut du budget du mois, repris tel quel et recalculé à chaque saisie.
3. La question, puis les montants en lignes nues regroupées par thème.
4. Le bouton de l'étape, collé en bas.
5. La question et sa précision.
6. Le montant unique, saisi comme un grand chiffre.
7. L'action secondaire de l'étape.

## Tasks to do

### `1)` Gabarit d'étape sur papier

> L'onboarding quitte la zone forêt pour le papier et le haut du mois.

1. Dans `OnboardingFlow`, remplacer le fond forêt derrière les étapes par le papier et retirer le thème sombre forcé sur la barre.
2. Dans `OnboardingTopBar`, passer le bouton retour et la pastille aux couleurs du papier, et montrer la pastille de devise dès l'étape revenus.
3. Dans `OnboardingStepView`, remplacer la zone forêt et la carte remontée par la zone haute et le contenu sur papier ; garder le bouton collé en bas et la gestion du clavier.
4. Dans `OnboardingBudgetRing.swift`, recomposer `OnboardingBudgetZone` et `OnboardingAvailableBand` avec `HeroAmount` surligné, sa légende et `AvailableSplit` (libellé « Charges »), à partir des montants de `OnboardingState` ; l'anneau lui-même reste pour l'écran de bienvenue.
5. Quand les charges dépassent le revenu, utiliser l'état « à combler » de la phase 3.

### `2)` Étapes

> Chaque étape suit sa planche.

1. `FirstNameStep` : le prénom s'écrit en grand avec la note « enchanté », comme la planche « Onboarding · Prénom ».
2. `RegistrationStep` : champs e-mail et mot de passe avec leur cadre, sur papier.
3. `IncomeStep` : remplacer `CurrencyField` par `HeroAmountField` et retirer le choix « francs ou euros », repris par la pastille de la barre.
4. `ChargesStep` et `SavingsStep` : lignes nues, suggestions en pastilles.
5. `BudgetPreviewStep` : haut du mois avec la note « chaque mois », puis les trois lignes Revenus, Charges fixes, Épargne prévue.
6. `PostOnboardingHandoffView` : titre « Une dernière chose », « deux gestes » surligné par la balise de la phase 4, trois conseils, bouton « C'est parti ».

### `3)` Montants sans cadre ailleurs

> Un montant ne porte jamais de cadre ; un champ de texte le garde.

1. Dans `OnboardingSectionHeader`, retirer la boîte de `OnboardingAmountRow` : nom à gauche, montant à droite, aligné sur le bord.
2. Dans `ReconcileAccountsSheet+AccountLink`, retirer le cadre des montants de compte ; la ligne de total « En tout » (`reconcileTotal`) ne change pas.
3. Dans `GoalPlanSimEditRow`, retirer la boîte autour du montant éditable.
4. Supprimer `CurrencyField.swift`, qui n'a plus d'appel.

### `4)` Textes et règle écrite

> Les textes nouveaux existent dans les quatre langues et le document de design suit.

1. Ajouter à `Localizable.xcstrings`, avec l'allemand, l'anglais et l'italien : « enchanté », « chaque mois », « Charges », « Une dernière chose », la phrase « deux gestes » avec sa balise, et les trois conseils de la dernière étape s'ils manquent.
2. Retirer les textes de la zone forêt et du choix « francs ou euros » qui n'ont plus d'appel.
3. Dans `ios/DESIGN.md`, réécrire la section des champs : montants sans cadre (un seul, un grand chiffre ; plusieurs, des lignes nues), champs de texte avec cadre.

### `5)` Écarts relevés aux planches

> Ce que la comparaison planche par planche a trouvé et que les tâches 1 à 4 ne disent pas.

1. Barre d'étape : plus de compteur « n/6 » (les planches Prénom et Inscription étirent l'avancement jusqu'au bord) ; segments faits et en cours à l'encre, à venir en beige ; bouton retour en rond papier bordé ; pastille de devise blanche, texte à l'encre.
2. Prénom et Inscription n'ont pas de haut : ni « Dans 2 minutes, ton budget est prêt », ni cadenas « Salut ». L'inscription gagne sous les critères la ligne « Tes montants seront chiffrés : personne d'autre ne les voit. ».
3. Revenus n'a pas de haut non plus : le grand chiffre est aligné à gauche, à la taille du chiffre du mois (Poppins 60), sans le libellé « Revenu mensuel net » ; la phrase « Chaque charge et chaque épargne va le réduire » sort.
4. Charges et Épargne gardent leurs cartes blanches par groupe (la planche les dessine) ; le montant d'une ligne est en Poppins semi-gras, et un montant vide affiche « 0 » en gris ; le titre d'un groupe et la note sous sa carte sont décalés de 16 pt, le titre à 6 pt de sa carte, sauf « Suggestions », posé sur les pastilles sans décalage ; le disque d'icône d'une ligne fait 28 pt.
5. Aperçu : titre seul à gauche (« Ton budget respire, Léa. »), sans phrase dessous ; la note sous les lignes devient « Ces montants deviennent ton modèle : chaque nouveau mois repart de là. ». À combler : titre « Tu vois où tu en es, Léa. », un encadré ocre qui dit l'écart et propose « Revoir mon épargne » (ou « Revoir mes charges » quand les charges seules dépassent le revenu), les montants des lignes restent à l'encre, bouton « Valider et affiner ».
6. Une dernière chose : titre Poppins 34, trois conseils séparés par un filet sans carte, le premier sur un rond vert plein, le deuxième avec la coche tracée à la main, le troisième sur un rond gris ; textes courts de la planche ; chaque conseil a 20 pt de marge verticale, le titre commence à 32 pt du haut. Le chargement entre l'aperçu et cet écran passe aussi sur papier.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Aucune étape n'affiche de fond forêt, barre comprise ; le haut des étapes charges, épargne et aperçu se recalcule à chaque saisie ; la pastille de devise ouvre le changement dès l'étape revenus |
| 2    | Les dix planches de la rangée « Onboarding » sont reproduites ; `OnboardingFlowTests` et `OnboardingStateTests` passent sans modification |
| 3    | Aucun montant de l'onboarding, de « Comparer avec mes comptes » ou du simulateur d'objectif n'est entouré d'un cadre ; `CurrencyField` n'existe plus ; « En tout » est toujours affiché |
| 4    | En allemand, anglais et italien, aucun texte nouveau n'apparaît en français ; `ios/DESIGN.md` décrit la règle des montants |
| 5    | Chaque capture de la rangée « Onboarding » montre la barre d'étape sans compteur, les textes et la composition de sa planche ; aucun écran de la fin de l'onboarding (aperçu, chargement, dernière chose) n'est forêt |
