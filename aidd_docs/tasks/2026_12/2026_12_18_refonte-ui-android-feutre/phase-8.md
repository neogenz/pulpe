---
status: pending
---

# Instruction: Onboarding

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    ├── maestro/
    │   └── onboarding.yaml  ✏️
    └── src/
        ├── app/
        │   ├── (main)/post-onboarding.tsx  ✏️
        │   └── (onboarding)/index.tsx  ✏️
        ├── core/
        │   └── i18n/
        │       ├── phase3-pre-main-i18n.spec.ts  ✏️
        │       └── catalogs/
        │           ├── de.json  ✏️
        │           ├── en.json  ✏️
        │           ├── fr.json  ✏️
        │           └── it.json  ✏️
        └── features/
            └── onboarding/
                ├── onboarding-accessibility.spec.tsx  ✏️
                ├── components/
                │   ├── currency-picker.tsx  ✏️
                │   ├── onboarding-month-hero.spec.tsx  ✅
                │   ├── onboarding-month-hero.tsx  ✅
                │   ├── progress-dots.tsx  ✏️
                │   ├── running-total.tsx  ❌
                │   ├── step-scaffold.spec.tsx  ✏️
                │   ├── step-scaffold.tsx  ✏️
                │   ├── submission-overlay.tsx  ✏️
                │   ├── suggestion-grid.tsx  ✏️
                │   ├── transaction-dialog.spec.tsx  ✏️
                │   ├── transaction-dialog.tsx  ✏️
                │   └── transaction-list.tsx  ✏️
                └── steps/
                    ├── budget-preview-step.tsx  ✏️
                    ├── charges-step.tsx  ✏️
                    ├── first-name-step.tsx  ✏️
                    ├── income-step.tsx  ✏️
                    ├── registration-step.tsx  ✏️
                    └── savings-step.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | App installée sans session, backend local | L'écran de bienvenue s'affiche | system |
| Happy path   | « S'inscrire », saisir un prénom | Fond papier ; question « Comment tu t'appelles ? » en Poppins ; le prénom s'écrit en grand avec la note « enchanté » | system |
| Happy path   | Créer le compte | Champs e-mail et mot de passe avec leur cadre ; les trois critères du mot de passe se cochent en direct | system |
| Happy path   | Saisir un revenu de 6’200 | Un seul grand montant sans cadre ; pastille de devise « CHF » en haut | system |
| Happy path   | Saisir des charges, puis une épargne | En haut de l'étape, le chiffre du mois surligné, « Disponible à dépenser », la jauge deux tons avec « Charges » ; le chiffre se recalcule à chaque saisie ; lignes de montants nus ; suggestions en pastilles | system |
| Happy path   | Arriver à l'aperçu | Note « chaque mois », chiffre surligné, « Ton budget respire, Léa. », trois lignes Revenus, Charges fixes, Épargne prévue, bouton « C'est parti » | system |
| Happy path   | Après le code et la clé | « Une dernière chose », « deux gestes » surligné, les conseils, bouton « C'est parti » | system |
| Edge case    | E-mail déjà utilisé | Bandeau « Cet email est déjà utilisé. Tu as peut-être déjà un compte ? » et bouton « Me connecter avec cet email », comme `Onboarding-erreur` | system |
| Edge case    | Épargne plus grande que ce qui reste après les charges | Chiffre négatif en ocre, « À combler », « Tu vois où tu en es, Léa. », boutons « Revoir mon épargne » et « Valider et affiner », comme `Onboarding-a-combler` | system |
| Edge case    | Ajouter une charge depuis l'étape des charges | La feuille ressemble à `Onboarding-ajout`, montant sans cadre | system |
| Edge case    | Quitter l'app à l'étape des charges et revenir | Le brouillon reprend au même endroit, avec ses montants | system |
| Edge case    | Clavier ouvert, taille de texte 1.3 | Le bouton « Continuer » reste atteignable, le chiffre du haut reste visible | system |
| Edge case    | `maestro test maestro/onboarding.yaml` | Le parcours passe avec les textes mis à jour | cli |
| Teardown     | Supprimer le compte créé | Base locale comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ ←    • • ● • •                 [CHF] │   │ ←    • • • ● •                 [CHF] │
│ (1)  Combien gagnes-tu par mois ?    │   │ (3)  ▓3’178▓.50 CHF                   │
│      Ton salaire net…                │   │      Disponible à dépenser            │
│ (2)        6’200▏                    │   │      ███████▕░░░░░░ 49 % engagé       │
│                                      │   │      Charges 3’021.50                 │
│      ＋ Ajouter un autre revenu       │   │ (4)  Quelles sont tes charges fixes ? │
│                                      │   │ (5)  Loyer                    1’850   │
│ (6)  [         Continuer          ]  │   │      Assurance maladie       412.50   │
└──────────────────────────────────────┘   │ (6)  [         Continuer          ]  │
          revenus                          └──────────────────────────────────────┘
                                                     charges
```

1. La question de l'étape en Poppins ExtraBold 26, sur papier.
2. Un seul montant : un grand chiffre sans cadre.
3. Le haut du mois, recalculé à chaque saisie : chiffre surligné, légende, jauge deux tons.
4. La question de l'étape, sous le haut du mois.
5. Plusieurs montants : des lignes nues, nom à gauche, montant à droite.
6. Le bouton principal en pilule, collé en bas.

## Tasks to do

### `1)` Gabarit d'étape

> L'onboarding est sur papier, avec le haut du mois en tête des étapes de montants.

1. Dans `step-scaffold.tsx`, passer la question au rôle Poppins ExtraBold 26, le bouton du bas à `ActionButton`, la flèche de retour Material et les points de progression (`progress-dots.tsx`) aux couleurs des planches ; adapter `step-scaffold.spec.tsx`.
2. Dans `currency-picker.tsx`, présenter la devise en pastille en haut à droite dès l'étape des revenus.
3. Créer `onboarding-month-hero.tsx` : `HeroAmount` surligné, légende « Disponible à dépenser », `MonthSplit` avec le libellé « Charges », à partir des totaux que le magasin de l'onboarding calcule déjà ; état « À combler » de la phase 3 quand le résultat est négatif. Test `onboarding-month-hero.spec.tsx`.
4. Supprimer `running-total.tsx`, remplacé par ce haut.

### `2)` Étapes

> Chaque étape suit sa planche.

1. `first-name-step.tsx` : le prénom s'écrit en grand avec la note « enchanté », comme `Onboarding-prenom`.
2. `registration-step.tsx` : titre « Crée ton compte », champs avec leur cadre, critères en direct, texte légal de la planche ; état d'erreur de `Onboarding-erreur` avec le bouton « Me connecter avec cet email », qui ouvre l'écran de connexion existant.
3. `income-step.tsx` : `AmountField` en forme `hero`, « Ajouter un autre revenu » ; garder le libellé d'accessibilité « Revenu mensuel net » que lit Maestro.
4. `charges-step.tsx` et `savings-step.tsx` : haut du mois, lignes nues (`transaction-list.tsx`), suggestions en pastilles (`suggestion-grid.tsx`).
5. `transaction-dialog.tsx` : suivre `Onboarding-ajout`, montant en forme `hero` ; la proposition d'icône et le bloc d'impact de la planche ne sont construits que si l'app les calcule déjà, sinon l'écart est écrit dans le commit. Adapter `transaction-dialog.spec.tsx`.
6. `budget-preview-step.tsx` : haut du mois avec la note « chaque mois », phrase en Poppins, trois lignes ; état `Onboarding-a-combler` avec ses deux boutons, « Revoir mon épargne » ramenant à l'étape de l'épargne.
7. `(onboarding)/index.tsx` : garder l'ordre des étapes, la boîte de sortie et la reprise du brouillon ; `submission-overlay.tsx` sur papier.
8. `post-onboarding.tsx` : titre « Une dernière chose », « deux gestes » surligné par la balise de la phase 4, conseils de la planche, bouton « C'est parti ». Le troisième conseil de la planche parle des widgets de l'iPhone : garder le troisième conseil Android existant.

### `3)` Textes, parcours et règle écrite

> Les textes nouveaux existent dans les quatre langues et le parcours automatique suit.

1. Ajouter ou changer dans les quatre catalogues : « enchanté », « chaque mois », « Charges », « Une dernière chose », la phrase « deux gestes » avec sa balise, « C'est parti », « Cet email est déjà utilisé. Tu as peut-être déjà un compte ? », « Me connecter avec cet email », « Revoir mon épargne », « Valider et affiner », et les questions et légendes des étapes qui diffèrent ; retirer les clés sans appel.
2. Dans `android/maestro/onboarding.yaml`, remplacer « Ouvrir mon mois » par « C'est parti » et tout autre texte changé.
3. Adapter `onboarding-accessibility.spec.tsx`, et `phase3-pre-main-i18n.spec.ts` qui lit `progress-dots.tsx`, `transaction-dialog.tsx` et `transaction-list.tsx`.
4. Dans `android/DESIGN.md`, décrire l'onboarding : papier, haut du mois en tête, un montant en grand ou des lignes nues.

### `4)` Preuves et commit

> Chaque planche de la phase a sa capture.

1. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
2. Capturer sous `evidence/phase-8/`, à côté du rendu de la planche : `Onboarding-prenom`, `Onboarding-inscription`, `Onboarding-erreur`, `Onboarding-revenus`, `Onboarding-charges`, `Onboarding-ajout`, `Onboarding-epargne`, `Onboarding-apercu`, `Onboarding-a-combler`, `Onboarding-derniere`, en clair, et l'étape des charges en sombre.
3. Un commit local, sans pousser, dont le message dit les écarts.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Le haut des étapes charges, épargne et aperçu se recalcule à chaque saisie ; la pastille de devise ouvre le changement dès l'étape des revenus ; `onboarding-month-hero.spec.tsx` passe ; `running-total.tsx` n'existe plus |
| 2    | Les dix captures ressemblent aux dix planches de la rangée « Onboarding » ; aucun montant n'est entouré d'un cadre ; un compte se crée jusqu'à l'Accueil |
| 3    | `cd android && pnpm exec jest src/core/i18n src/features/onboarding --coverage=false` passe ; le parcours `onboarding` passe |
| 4    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les dix paires capture et planche existent |
