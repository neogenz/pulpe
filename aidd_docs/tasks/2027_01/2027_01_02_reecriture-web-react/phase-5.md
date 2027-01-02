---
status: pending
---

# Instruction: Ce mois-ci et la saisie d'un mouvement

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── frontend/
│   └── e2e/
│       └── config/
│           └── react-ready.ts  ✏️
└── web/
    └── src/
        ├── core/  ✏️
        ├── features/
        │   ├── current-month/  ✅
        │   └── movement/  ✅
        ├── pulpe/  ✏️
        └── routes/  ✏️
```

« Comparer avec mes comptes » arrive en phase 9 : son bouton manque ici jusque-là.

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test avec un mois en cours, des lignes à pointer et un compte en euros | Même « Disponible » dans les deux apps | browser |
| Happy path   | Ajouter une dépense de 45.50 | Elle arrive dans « Derniers mouvements », « Disponible » baisse de 45.50, l'app actuelle affiche le même total | browser |
| Happy path   | Pointer une ligne | La coche se trace, la ligne quitte « À pointer », « Disponible » ne bouge pas | browser |
| Happy path   | Noter une dépense, choisir une prévision sous « C'était prévu dans ton budget ? » | Le mouvement se range dans la prévision, « Disponible » ne baisse que de ce qui la dépasse, et l'app actuelle montre la même chose | browser |
| Edge case    | Mois sans prévision de cette nature | La question n'est pas posée | browser |
| Edge case    | Revenu pris dans un objectif d'épargne | Aucune prévision ne peut être choisie ; un montant plus grand que l'épargne de l'objectif est refusé | browser |
| Edge case    | L'enregistrement échoue | L'état d'avant revient, avec un message ; la fenêtre reste ouverte avec la saisie | browser |
| Edge case    | Deux clics rapides sur la même ligne | Un seul envoi | browser |
| Edge case    | Quitter la page pendant un envoi | La page suivante montre déjà la modification | browser |
| Edge case    | Dépense en euros | Montant converti et taux visibles avant d'enregistrer | browser |
| Edge case    | Modifier le montant d'un mouvement dont le tag a été supprimé ailleurs | Le montant est enregistré (PUL-428) | browser |
| Edge case    | Fermer un formulaire rempli | Confirmation avant d'abandonner la saisie | browser |
| Edge case    | Lecture en échec | Message et bouton pour réessayer | browser |
| Edge case    | Mois précédent terminé, puis mois sans aucune dépense | Le bilan du mois s'affiche et se masque ; l'invitation à noter la première dépense disparaît une fois la dépense notée | browser |
| Teardown     | Supprimer les mouvements créés | Totaux de départ | browser |

## Wireframe

```txt
┌────────────────────────────────────────────────────────┐
│ (1) Novembre, période             [ Noter une dépense ]│
├───────────────────────────┬────────────────────────────┤
│ (2) Disponible à dépenser │ (3) Courbe du mois         │
│     phrase d'état         │                            │
├───────────────────────────┼────────────────────────────┤
│ (4) Prévisions à pointer  │ (5) Mouvements             │
│  coche, ligne, montant    │  ligne, prévision, montant │
│  coche, ligne, montant    │  ligne, prévision, montant │
├───────────────────────────┴────────────────────────────┤
│ (6) Aller plus loin : mois prochain, épargne, passé    │
└────────────────────────────────────────────────────────┘
```

1. En-tête : mois, période de paie, aide, actualiser, et le seul bouton plein ; sur téléphone, le bouton rond de la barre du bas.
2. Le montant qui compte ; seule la phrase d'état porte le surlignage.
3. Ce qui explique le montant, jour après jour.
4. Ce qui reste à vérifier, dans l'ordre du web actuel : la seule carte de la rangée.
5. Les derniers mouvements, à modifier sur place.
6. Replié par défaut. Une seule colonne sur téléphone, dans le même ordre. La planche de la phase 1 gagne.

## Tasks to do

### `1)` Construire les pièces partagées

> Elles servent aux phases 6 à 10.

1. Champ de montant avec devise et conversion ; choix du compte, du tag et de l'objectif ; effet du mouvement sur le mois.
2. Formulaire de mouvement, en partant de `android/src/features/transactions/`.
3. Garder ce que fait `add-transaction-form.ts` et que la page type ne montre pas encore :
   - choix de la devise avec le montant converti, si « Sélecteur de devise » est activé, et message si le taux manque ;
   - choix du compte et, pour une dépense ou une épargne, du compte d'en face, si le drapeau `net_worth` est activé ;
   - proposition de noter en dépense une épargne qui n'en est pas une ;
   - revenu pris dans un objectif d'épargne.
4. La date, toujours aujourd'hui dans la fenêtre actuelle, se choisit comme sur la page type.
5. N'envoyer les tags que s'ils ont changé (PUL-428).
6. Modifications en attente gardées hors de la page, une seule à la fois par ligne.

### `2)` Demander « C'était prévu dans ton budget ? »

> Le seul ajout de produit du plan : iOS et Android l'ont, le web non.

1. Partir de `movement-line-choices.ts`, `movement-line-question.tsx` et `movement-line-picker.tsx` dans `android/src/features/transactions/`, pour les natures choisies en phase 1.
2. Proposer d'abord la prévision la plus probable, sans la choisir d'avance ; « Non, c'est un imprévu » reste la réponse de départ ; « Autre » ouvre la liste avec une recherche.
3. Envoyer `budgetLineId`, que l'API accepte déjà à la création. Une fois une prévision choisie, retirer le choix du compte, que l'API ne lit plus. Ne jamais envoyer une prévision avec un objectif d'épargne : l'API refuse les deux ensemble.

### `3)` Afficher le mois en cours

> Les mêmes chiffres et les mêmes phrases que l'app actuelle.

1. Partir de `android/src/features/current-month/`, sans la comparaison des comptes.
2. Garder du web l'ordre de « À pointer », la phrase d'état et les arrondis au centime.
3. Le montant qui compte défile quand il change, et lui seul. Un lecteur d'écran lit le nombre entier, et un attribut qui porte un chiffre est masqué dans les enregistrements (`posthog-privacy-config.ts`).
4. États vide, chargement, erreur, et invitation à créer le mois.
5. Garder les blocs qui ne s'affichent pas toujours : bilan du mois terminé, invitation à noter la première dépense, mois prochain, et invitation à tester l'app Android si elle existe encore.

### `4)` Brancher les graphiques

> Une courbe qui se lit aussi sans couleur ni souris.

1. Courbe et historique avec les graphiques du design system.
2. Un texte équivalent pour le lecteur d'écran.

### `5)` Ouvrir la période de gel

> Décision à confirmer par Maxime avant cette phase.

1. À partir d'ici, `frontend/` ne reçoit que des corrections, chacune reportée dans `web/` si l'écran y existe.

### `6)` Lancer les tests communs sur React

1. Ajouter à `react-ready.ts` : `current-month-transactions`, `current-month-checking-history`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Un mouvement ajouté, modifié puis supprimé sous `/v2/` donne les mêmes totaux dans les deux apps, et chaque fonction de la liste a été utilisée une fois |
| 2    | Une dépense rangée dans une prévision sous `/v2/` apparaît dans cette prévision sur le web actuel et sur un téléphone |
| 3    | Sur le même compte, les deux accueils affichent les mêmes montants, la même phrase et le même ordre |
| 4    | La valeur d'un point se lit au clavier et dans le texte équivalent |
| 5    | L'accord de Maxime est daté dans la PR |
| 6    | Les deux fichiers passent sur `react` et sur `angular` |
