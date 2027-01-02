---
status: pending
---

# Instruction: Design system « Feutre » web et écrans validés

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── aidd_docs/
    └── tasks/
        └── 2027_01/
            └── 2027_01_02_reecriture-web-react/
                └── planches.md  ✅
```

Pas encore de dossier `web/` : un dossier inconnu de `.github/scripts/classify-ci-changes.mjs` lance tous les contrôles, iOS compris.

Le design system existe déjà, hors du dépôt, dans `~/workspace/perso/_projets/pulpe-web-design-system/`. L'artifact Claude Design [« Pulpe Web, design system Feutre »](https://claude.ai/artifact/A5hbo1EBn92Jb5XaDFjfjf) en est généré ; il est privé et ne s'ouvre qu'avec le compte de Maxime.

- `tokens.json` : le seul endroit où une couleur, une taille ou une durée est écrite. Ce plan n'en recopie aucune.
- `src/components/` : les pièces de coss ui, beUI et interior, jamais modifiées.
- `src/pulpe/` : les composants de Pulpe, faits avec ces pièces.
- `src/screens/` : les dix pages types (accueil, budget du mois, année, objectifs, objectif, modèles, patrimoine, paramètres, connexion et code, saisie d'un mouvement).
- `docs/components/` et `docs/sections/` : une fiche par composant, et les règles communes.
- `docs/coverage.json` : pour chaque écran et chaque fenêtre de l'app actuelle, les composants qui le refont.
- `docs/icons.json` : les icônes permises, leur sens, et les icônes Material qu'elles remplacent.
- `CHANGELOG.md` : chaque écart voulu avec l'app actuelle, sa raison, et ce qui reste à valider.
- `scripts/` : `tokens.mjs` génère les tokens et contrôle les contrastes, `pages.mjs` génère l'artifact, `check.mjs` vérifie que les fiches, la couverture et le code disent la même chose, `previews.mjs` ouvre chaque aperçu et `journey.js` parcourt l'accueil comme une personne.

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Ouvrir l'artifact | Tokens, fiches des composants et pages types s'affichent | browser |
| Happy path   | Parcourir un écran sur ordinateur et téléphone, en clair et en sombre | Mêmes blocs que l'app actuelle, logo et couleurs de Pulpe, textes du catalogue français | browser |
| Edge case    | Montant négatif à six chiffres, nom long, texte allemand | Rien ne déborde à 375 pixels de large | browser |
| Edge case    | Liste de montants courts et longs | En Poppins, alignés à droite | browser |
| Edge case    | Prévision dépassée, mois à combler | Ocre, jamais rouge | browser |
| Edge case    | Champ refusé, code faux, suppression | Rouge | browser |
| Edge case    | Montants masqués | Montants floutés, titres et questions lisibles | browser |
| Edge case    | Lancer `pnpm verify` dans le dossier | Contraste d'au moins 4,5 pour un texte et 3 pour une marque, dans les deux thèmes ; rien à corriger | cli |

## Tasks to do

### `1)` Valider le design system et les pages types

> Maxime juge sur l'artifact, pas sur une description.

1. Relire avec lui les tokens, les composants et les pages types, sur ordinateur et téléphone, en clair et en sombre.
2. Corriger dans `tokens.json` ou `src/pulpe/`, jamais dans une pièce copiée, puis republier l'artifact.
3. Garder les montants en Poppins, alignés à droite : mesuré, ni Poppins ni DM Sans n'ont de chiffres à largeur fixe.

### `2)` Vérifier que chaque écran peut être refait

> `docs/coverage.json` dit avec quoi refaire chaque écran et chaque fenêtre ; la ligne `replaces` d'une fiche dit quel composant actuel elle remplace.

1. Les comparer aux routes, aux fenêtres et aux 56 composants de `frontend/projects/webapp/src/app/ui/` et `pattern/`.
2. Pour chaque manque, étendre un composant de Pulpe ou en ajouter un : coss ui d'abord, beUI pour un graphique, interior pour un détail de mouvement. Aucune version payante.

### `3)` Dessiner les écrans et les états qui manquent

> Avec Maxime, et avec les composants déjà validés.

1. Écrans sans page type : accueil public, inscription, onboarding, mot de passe oublié et clé de secours ; détail d'un modèle ; plan mois par mois d'un objectif ; détail d'un compte, virement et comparaison ; import de relevé ; tags, assistants, visite guidée et nouveautés ; consentement, pages légales, maintenance et mise à jour obligatoire.
2. États de chaque écran : vide, chargement, erreur, montants masqués, mois à court.
3. Fenêtre « Noter une dépense » : ajouter les fonctions listées en phase 5, et choisir si « C'était prévu dans ton budget ? » se pose aussi pour un revenu et une épargne, comme sur iOS et Android.

### `4)` Donner le feu vert visuel

> Maxime valide écran par écran, ou le plan s'arrête.

1. Écrire dans `planches.md` : le lien de l'artifact, la date, un oui par écran et les écarts voulus avec l'app actuelle. Aucune valeur recopiée.
2. Sans accord, garder l'app Angular ; la phase 2 peut se faire seule.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Maxime a dit oui aux tokens, aux composants et à chaque page type, sur la version publiée de l'artifact |
| 2    | Chaque route et chaque fenêtre de l'app actuelle a sa ligne dans `docs/coverage.json`, et chaque composant est nommé par une fiche |
| 3    | Chaque écran de la liste est dessiné avec ses états, sur ordinateur et téléphone |
| 4    | `planches.md` porte un oui daté pour chaque écran, ou la décision d'arrêter |
