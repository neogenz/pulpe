---
status: pending
---

# Instruction: Phase 1 — Prototype animé des scènes des 3 guides, validé par Maxime (ARRÊT)

## Architecture projection

```txt
.
├── prototypes/
│   └── pul-398-guides/
│       └── index.html ✅
└── aidd_docs/
    └── tasks/
        └── 2026_12/
            └── 2026_12_12_pul-398-retours-comparaison-patrimoine/
                ├── plan.md ✏️
                ├── phase-2.md ✏️
                ├── phase-3.md ✏️
                ├── phase-4.md ✏️
                └── phase-5.md ✏️
```

`prototypes/` est exclu de git par une ligne ajoutée au fichier donné par `git rev-parse --git-path info/exclude` (le worktree partage ce fichier avec le dépôt principal) : jamais `.gitignore`, jamais commité.

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Ajouter `prototypes/` à `$(git rev-parse --git-path info/exclude)`, créer `prototypes/pul-398-guides/index.html` (HTML + CSS autonomes, aucune dépendance, aucun import du repo) | `git status --short` ne montre pas `prototypes/` | cli |
| Happy path | Ouvrir le prototype (headless avec le skill `dev-browser` pour les captures, puis Maxime l'ouvre dans Dia) : guide comparaison scènes 1 à 3 (CA20-CA22), conseil de l'étape 1 (CA23), guide Patrimoine slides 1 à 3 (CA24-CA25), guide comptes séparés avec ses montants proposés (Q3) | chaque scène s'anime, se rejoue (Retour, Rejouer), montre son état final en `prefers-reduced-motion: reduce` | browser |
| Edge case | Tailles 1280×800 et 375×812, clair et sombre, textes français puis allemands les plus longs connus | aucun texte coupé, montants lisibles | browser |
| Edge case | Chaque montant des 3 guides confronté aux 7 règles « Montants d'exemple » (§9 de la spec) | tableau montant → règle → OK / écart, joint au message pour Maxime | cli |
| Teardown | Après validation, les textes et montants validés sont recopiés dans `plan.md` (CA20 à CA25) et dans les phases 2 à 5 ; le prototype reste exclu de git | `git status --short` ne montre que `aidd_docs/.../plan.md` et des `phase-*.md` modifiés | cli |

## Tasks to do

### `1)` Construire le prototype animé hors du code produit

> Maxime voit et juge les scènes animées avant qu'une ligne de guide ne soit écrite dans l'app.

1. Créer `prototypes/pul-398-guides/index.html`, une page avec trois onglets (Comparaison, Patrimoine, Comptes séparés), un cadre commun Retour / points / bouton principal / Passer (ou « Plus tard » pour Patrimoine) / Rejouer, et un sélecteur de langue FR / DE pour la longueur des textes.
2. Comparaison, textes de CA20 à CA23 tels quels : scène 1 Banque 1'000 / Pulpe coché 1'000 / coche verte ; scène 2 Banque 900 / Pulpe 1'000 puis « Essence 100 » qui apparaît et se coche, 900 des deux côtés ; scène 3 « Restaurant 100 » payé par carte et coché, Pulpe 800, Banque 900, puis « Carte de crédit · Je dois 100 », 800 des deux côtés ; conseil CA23 sous « Combien as-tu aujourd'hui ? ».
3. Patrimoine, CA24 et CA25 : slide 1 Compte courant 4'000, Épargne 1'000, Voiture 5'000, total 10'000 ; slide 2 crédit 3'000, fortune nette 7'000 ; slide 3 « Épargne 1'000 » se coche, Compte courant 4'000 → 3'000, Épargne 1'000 → 2'000, sans encadré pointillé ni fortune qui monte.
4. Comptes séparés : mêmes scènes que `separated-guide-dialog.ts` (separate, spend, share) avec les montants proposés en Q3 (disponible 3'000, compte 4'000, loyer 2'000, part 1'000 → 2'000, 2'000, 3'000) et, à côté, les montants actuels pour comparer.
5. Format des montants : apostrophe des milliers dès 1'000, pas de « .00 » (règles §9) ; animation par temps (`--beat`) comme `reconcile-guide-scenes.ts`, `prefers-reduced-motion` montre l'état final.

### `2)` Vérifier les montants contre la règle et préparer la validation

> Maxime reçoit le prototype, le contrôle des montants et les questions ouvertes en un seul message.

1. Écrire le tableau montant → règle (un chiffre non nul, pas de retenue, résultat rond, 3 ou 4 montants par scène, même exemple qui s'enchaîne, séparateur et pas de « .00 », écart au premier chiffre) pour les 3 guides.
2. Passer les textes français du prototype dans un fichier de `.tmp/` et lancer (vérifier d'abord que la commande tourne : `uvx` est présent, `slopcheck` n'est pas dans le `PATH`) `uvx --from git+https://github.com/tns-research/slopcheck-fr slopcheck --strict <fichier>` : zéro BLOCK, chaque WARN relu.
3. Capturer chaque scène à 1280×800 et 375×812, clair et sombre (headless, `.tmp/`), et les montrer à Maxime. Le compte de test staging de PUL-388 (identifiant, PIN, clé de secours) est dans `.staging-account/README.md` du dépôt principal (exclu de git), avec `seed.mjs` pour en recréer un : ne jamais recopier ces valeurs ailleurs.
4. ARRÊT : attendre la validation explicite de Maxime (textes, montants, animation). Ses corrections se jouent dans le prototype jusqu'à son accord.

### `3)` Reporter la version validée dans le plan

> Le plan dit exactement ce que Maxime a validé, et rien d'autre.

1. Remplacer dans `plan.md` les textes de CA20 à CA25 par la version validée (même numérotation), et noter sous la liste la date de validation.
2. Reporter dans `phase-4.md` (et les phases 7 et 8) les montants validés du guide des comptes séparés (Q3).
3. Commit local unique, sans push : `docs(plan): PUL-398 textes et montants des guides validés` (le prototype n'est pas commité).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | Le prototype s'ouvre sans serveur ni dépendance, joue les 9 scènes, Retour et Rejouer rejouent l'animation, l'état final s'affiche en mouvement réduit, et `git status --short` ne liste pas `prototypes/`. |
| 2 | Chaque montant des 3 guides a une ligne dans le tableau de règles, `slopcheck --strict` rend zéro BLOCK, les captures existent pour les deux tailles et les deux thèmes, et Maxime a répondu explicitement. |
| 3 | `plan.md` porte les textes validés de CA20 à CA25 et plus aucune question tranchée ; un seul commit local contient uniquement les fichiers du dossier du plan. |
