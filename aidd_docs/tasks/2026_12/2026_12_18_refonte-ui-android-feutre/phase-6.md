---
status: pending
---

# Instruction: Feuilles de saisie et montants sans cadre

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    └── src/
        ├── core/
        │   ├── i18n/
        │   │   ├── phase6-mutations-i18n.spec.ts  ✏️
        │   │   ├── phase7-actions-i18n.spec.ts  ✏️
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   └── ui/
        │       ├── amount-field.spec.ts  ✏️
        │       ├── amount-field.tsx  ✏️
        │       ├── sheet.spec.tsx  ✏️
        │       └── sheet.tsx  ✏️
        └── features/
            ├── budget-details/
            │   ├── components/
            │   │   ├── budget-line-sheet.spec.tsx  ✏️
            │   │   ├── budget-line-sheet.tsx  ✏️
            │   │   ├── catch-up-sheet.spec.tsx  ✏️
            │   │   └── catch-up-sheet.tsx  ✏️
            │   ├── savings-withdrawal/
            │   │   └── components/
            │   │       └── savings-withdrawal-sheet.tsx  ✏️
            │   └── spread/
            │       └── components/
            │           ├── spread-existing-sheet.spec.tsx  ✏️
            │           ├── spread-existing-sheet.tsx  ✏️
            │           └── spread-form-section.tsx  ✏️
            ├── current-month/
            │   └── components/
            │       ├── calculation-sheet.spec.tsx  ✏️
            │       ├── calculation-sheet.tsx  ✏️
            │       ├── month-recap-sheet.tsx  ✏️
            │       ├── reconcile-accounts-sheet.spec.tsx  ✏️
            │       ├── reconcile-accounts-sheet.tsx  ✏️
            │       ├── reconcile-accounts-step.tsx  ✏️
            │       └── reconcile-linked-account-row.tsx  ✏️
            └── transactions/
                └── components/
                    ├── movement-line-picker.spec.tsx  ✏️
                    ├── movement-line-picker.tsx  ✏️
                    ├── movement-line-question.tsx  ✏️
                    ├── movement-origin.tsx  ✏️
                    ├── transaction-sheet.spec.tsx  ✏️
                    └── transaction-sheet.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test avec un mois en cours, des prévisions, un objectif, deux comptes à comparer | Le mois et l'Accueil s'ouvrent | system |
| Happy path   | Toucher le bouton d'ajout de l'Accueil, saisir 84.30, choisir une prévision, valider | Feuille sans poignée, fermeture à gauche, titre Poppins ; grand montant nu avec son curseur, sans cadre ; le champ de texte « Description » garde son cadre ; le mouvement est créé | system |
| Happy path   | Ouvrir « Autre prévision » depuis la feuille | La liste ressemble à `Ajouter-toutes`, retour par la flèche de la feuille | system |
| Happy path   | Modifier une prévision, puis en créer une | Les feuilles ressemblent à `Prevision-modifier` et `Ajouter-prevoir` ; le bloc d'impact montre le nouveau disponible et l'ancien barré | system |
| Happy path   | Ouvrir « Le calcul », le bilan du mois précédent, « Comparer avec mes comptes » | Les feuilles ressemblent à `Calcul`, `Bilan`, `Rapprochement` ; les montants de compte se saisissent sans cadre ; le total reste affiché | system |
| Edge case    | Saisir une dépense imprévue, puis un revenu venant de l'épargne | Les feuilles ressemblent à `Ajouter-imprevu` et `Ajouter-retrait` | system |
| Edge case    | Lisser une dépense, couvrir un mois avec l'épargne, rattraper un dépassement | Les feuilles ressemblent à `Lissage`, `Couvrir`, `Rattraper` | system |
| Edge case    | Valider un montant vide ou nul | Le message d'erreur existant s'affiche sous le montant, lu par TalkBack | system |
| Edge case    | Ouvrir le clavier sur un petit écran, taille de texte 1.3 | Le montant de 52 reste visible au-dessus du clavier, le bouton principal reste atteignable | system |
| Edge case    | Montant à six chiffres avec centimes | Le chiffre rétrécit ou passe en dessous sans sortir de la feuille | system |
| Edge case    | TalkBack sur le montant | Le champ annonce son libellé et sa valeur une fois | system |
| Edge case    | `maestro test maestro/add-operation.yaml` | Le parcours passe : `transaction-description` et les boutons de la feuille répondent | cli |
| Teardown     | Supprimer les mouvements et prévisions de test | Mois comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1) ✕        Nouvelle dépense         │
│      Dépense │ Revenu │ Épargne       │
├──────────────────────────────────────┤
│ (2)          18.60▏ CHF               │
│ (3)  ┌─────────────────────────────┐  │
│      │ Billet Lausanne             │  │
│      └─────────────────────────────┘  │
│ (4)  C'était prévu dans ton budget ?  │
│      Transport · reste 88 │ Autre     │
│      Non, c'est un imprévu            │
│ (5)  Ton disponible ne bouge pas      │
│      Déjà sur mon compte         ( )  │
│      Date         Aujourd'hui, 3 nov. │
│ (6)  [      Ajouter 18.60 CHF      ]  │
└──────────────────────────────────────┘
```

1. En-tête de feuille : fermeture à gauche, titre Poppins SemiBold 17, pas de poignée ; nature en segments.
2. Le montant : seul, grand, sans cadre, avec son curseur et sa devise.
3. Un champ de texte garde son cadre.
4. La question de la prévision : la prévision proposée avec son reste, « Autre », ou un imprévu.
5. Le bloc d'impact, puis les autres choix en lignes.
6. Le bouton principal en pilule, collé en bas de la feuille, qui redit le montant.

## Tasks to do

### `1)` La feuille

> Toutes les feuilles prennent l'en-tête et le bouton des planches.

1. Dans `sheet.tsx` (`FormModal`), passer le titre au rôle Poppins SemiBold 17, placer le bouton de fermeture à gauche (identifiant `form-modal-close` gardé ; la flèche `form-modal-back` le remplace sur un écran imbriqué), garder l'absence de poignée et le fond `#F6F5F1`.
2. Donner à `FormModal` un emplacement de bas de feuille pour le bouton principal en pilule (`ActionButton`), au-dessus du clavier et de la barre du système.
3. Adapter `sheet.spec.tsx`.

### `2)` Le montant sans cadre

> Un montant ne porte jamais de cadre ; un champ de texte le garde.

1. Dans `amount-field.tsx`, retirer le mode à contour et donner deux formes : `hero`, un grand chiffre Poppins ExtraBold 52 avec curseur, devise et une ligne de légende ; `row`, un montant nu aligné à droite dans une ligne (Poppins SemiBold 17). Garder le nom du composant, ses propriétés, le clavier décimal, le libellé d'accessibilité et le message d'erreur.
2. Adapter `amount-field.spec.ts`.
3. Passer en `hero` les feuilles à un seul montant : `transaction-sheet.tsx`, `budget-line-sheet.tsx`, `savings-withdrawal-sheet.tsx`.
4. Dans `reconcile-linked-account-row.tsx`, le champ du solde garde son propre champ de saisie (clavier numérique, signe moins d'un solde négatif, que `AmountField` n'accepte pas) et perd seulement son contour ; le champ de texte du même fichier garde son cadre.
5. Les autres appels (`goal-form-sheet`, `goal-plan-simulator-sheet`, `template-line-sheet`, `asset-form-sheet`, `transfer-sheet`, onboarding) changent d'aspect dès cette phase et sont réglés sur leur planche dans les phases 7, 8 et 11.

### `3)` Saisie d'un mouvement

> La feuille d'ajout et de modification suit ses cinq planches.

1. Dans `transaction-sheet.tsx`, suivre `Ajouter-noter` (dans une prévision), `Ajouter-imprevu`, `Ajouter-retrait` et `Mouvement` (titre « Modifier ») : ordre des blocs, légende sous le montant, lignes de choix, bouton en bas.
2. Dans `movement-line-picker.tsx` et `movement-line-question.tsx`, suivre `Ajouter-toutes`.
3. Dans `movement-origin.tsx`, suivre le choix d'origine de `Ajouter-retrait` avec les deux origines que l'app connaît déjà.
4. Ne pas construire ce que les planches dessinent et que l'app ne sait pas faire : « Réserver un montant pour plus tard », « Lisser sur plusieurs mois » sur un mouvement, « D'un objectif | À remettre ». Les écrire dans le commit.
5. Garder le sélecteur de date Material, le choix de tags, le compte séparé et la conversion de devise, fonctions sans planche, avec les lignes et les pastilles de la direction.
6. Adapter `transaction-sheet.spec.tsx` et `movement-line-picker.spec.tsx`.

### `4)` Prévision, lissage, épargne, rattrapage

> Les feuilles du mois suivent leurs planches.

1. Dans `budget-line-sheet.tsx`, suivre `Prevision-modifier` et `Ajouter-prevoir` : choix de nature en segments, montant `hero` avec « prévus en novembre · avant 600 », nom dans son cadre, bloc d'impact à fond `sunk` (libellé, nouveau disponible, ancien barré, une légende), choix « Quand ? ».
2. Dans `spread-existing-sheet.tsx` et `spread-form-section.tsx`, suivre `Lissage`.
3. Dans `savings-withdrawal-sheet.tsx`, suivre `Couvrir`.
4. Dans `catch-up-sheet.tsx`, suivre `Rattraper`.
5. Adapter `budget-line-sheet.spec.tsx`, `spread-existing-sheet.spec.tsx`, `catch-up-sheet.spec.tsx`.

### `5)` Le calcul, le bilan, la comparaison des comptes

> Trois feuilles de lecture, sans cadre autour des montants.

1. Dans `calculation-sheet.tsx`, suivre `Calcul` : signes « + » des planches, bouton de bas de feuille ; garder les textes épinglés par `calculation-sheet.spec.tsx` ou les changer avec le test.
2. Dans `month-recap-sheet.tsx`, suivre `Bilan`.
3. Dans `reconcile-accounts-sheet.tsx` et `reconcile-accounts-step.tsx`, suivre `Rapprochement` (première étape) ; les autres étapes sont réglées en phase 11.

### `6)` Textes et règle écrite

> Les textes changés existent dans les quatre langues et le document de design suit.

1. Ajouter ou changer dans les quatre catalogues les textes des treize planches qui diffèrent (titres de feuille, légendes sous le montant, libellés de bouton), et retirer les clés sans appel.
2. Mettre à jour `phase6-mutations-i18n.spec.ts` et `phase7-actions-i18n.spec.ts` si une valeur ou un morceau de code épinglé change.
3. Dans `android/DESIGN.md`, réécrire la section des feuilles : fermeture à gauche, pas de poignée, bouton en bas, montant sans cadre (un seul, un grand chiffre ; plusieurs, des lignes nues), champs de texte avec cadre.

### `7)` Preuves et commit

> Chaque planche de la phase a sa capture.

1. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
2. Capturer sous `evidence/phase-6/`, à côté du rendu de la planche : `Prevision-modifier`, `Ajouter-prevoir`, `Lissage`, `Couvrir`, `Rattraper`, `Mouvement`, `Ajouter-noter`, `Ajouter-toutes`, `Ajouter-imprevu`, `Ajouter-retrait`, `Calcul`, `Bilan`, `Rapprochement`, en clair, et la feuille d'ajout en sombre.
3. Un commit local, sans pousser, dont le message dit les écarts.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Toute feuille ouverte montre la fermeture à gauche, un titre Poppins et aucun contour autour du bouton du bas ; `sheet.spec.tsx` passe |
| 2    | `grep -rn 'mode="outlined"' android/src/core/ui/amount-field.tsx` ne rend rien ; le solde d'un compte de `Rapprochement` s'affiche sans contour et accepte toujours un montant négatif ; `amount-field.spec.ts` passe ; un champ de texte garde son cadre |
| 3    | Les captures ressemblent à `Ajouter-noter`, `Ajouter-toutes`, `Ajouter-imprevu`, `Ajouter-retrait` et `Mouvement` ; créer, modifier et supprimer un mouvement marchent comme avant |
| 4    | Les captures ressemblent à `Prevision-modifier`, `Ajouter-prevoir`, `Lissage`, `Couvrir` et `Rattraper` ; chaque feuille enregistre comme avant |
| 5    | Les captures ressemblent à `Calcul`, `Bilan` et `Rapprochement` ; la comparaison des comptes enregistre comme avant |
| 6    | `cd android && pnpm exec jest src/core/i18n --coverage=false` passe ; `android/DESIGN.md` décrit la règle des montants |
| 7    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les treize paires capture et planche existent ; le parcours `add-operation` passe |
