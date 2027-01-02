---
status: pending
---

# Instruction: Socle React servi sous `/v2/`

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── .claude/
│   ├── launch.json  ✏️
│   ├── rules/
│   │   ├── 00-architecture/
│   │   │   └── api-contracts.md  ✏️
│   │   ├── 03-frameworks-and-libraries/
│   │   │   ├── 3-zod@4-runtime-imports.md  ✏️
│   │   │   └── webapp-currency-formatting.md  ✏️
│   │   └── 05-workflows-and-processes/
│   │       ├── posthog-events.md  ✏️
│   │       └── posthog-privacy.md  ✏️
│   └── skills/
│       ├── release/
│       │   └── SKILL.md  ✏️
│       └── verify/
│           └── references/
│               └── triggers.md  ✏️
├── .github/
│   ├── scripts/
│   │   ├── ci-security.test.mjs  ✏️
│   │   ├── classify-ci-changes.mjs  ✏️
│   │   └── classify-ci-changes.test.mjs  ✏️
│   └── workflows/
│       ├── ci.yml  ✏️
│       └── claude-code-review.yml  ✏️
├── .vercelignore  ✏️
├── DESIGN.md  ✏️
├── aidd_docs/
│   └── memory/
│       ├── architecture.md  ✏️
│       ├── codebase-map.md  ✏️
│       ├── package.md  ✏️
│       └── testing.md  ✏️
├── docs/
│   ├── CI.md  ✏️
│   ├── DEPLOYMENT.md  ✏️
│   ├── VERSIONING.md  ✏️
│   └── adr/
│       ├── 0021-react-web-app.md  ✅
│       └── README.md  ✏️
├── frontend/
│   ├── e2e/
│   │   ├── config/
│   │   │   └── react-ready.ts  ✅
│   │   └── tests/
│   │       └── features/
│   │           ├── csp-violations.spec.ts  ✏️
│   │           └── served-under-v2.spec.ts  ✅
│   ├── playwright.config.ts  ✏️
│   ├── projects/
│   │   └── webapp/
│   │       ├── public/
│   │       │   ├── fonts/  ✅
│   │       │   └── init/
│   │       │       └── theme.js  ✏️
│   │       └── src/
│   │           └── app/
│   │               └── core/
│   │                   └── i18n/
│   │                       └── catalog-parity.spec.ts  ✏️
│   └── scripts/
│       └── check-no-inline-scripts.ts  ✏️
├── package.json  ✏️
├── pnpm-lock.yaml  ✏️
├── pnpm-workspace.yaml  ✏️
├── vercel.json  ✏️
└── web/
    ├── AGENTS.md  ✅
    ├── CHANGELOG.md  ✅
    ├── CLAUDE.md  ✅
    ├── DESIGN.md  ✅
    ├── assets/  ✅
    ├── components.json  ✅
    ├── docs/  ✅
    ├── eslint.config.js  ✅
    ├── index.html  ✅
    ├── package.json  ✅
    ├── scripts/
    │   ├── check-bundle.ts  ✅
    │   ├── check.mjs  ✅
    │   ├── journey.js  ✅
    │   ├── pages.mjs  ✅
    │   ├── previews.js  ✅
    │   ├── previews.mjs  ✅
    │   ├── publish-under-v2.ts  ✅
    │   ├── read.mjs  ✅
    │   ├── serve.mjs  ✅
    │   └── tokens.mjs  ✅
    ├── src/
    │   ├── bundle.css  ✅
    │   ├── bundle.tsx  ✅
    │   ├── components/  ✅
    │   ├── core/  ✅
    │   ├── examples/  ✅
    │   ├── features/
    │   │   └── shell/  ✅
    │   ├── icons.ts  ✅
    │   ├── lib/  ✅
    │   ├── main.tsx  ✅
    │   ├── pulpe/  ✅
    │   ├── routes/  ✅
    │   ├── screens/  ✅
    │   ├── styles.css  ✅
    │   ├── theme.css  ✅
    │   ├── tokens.css  ✅
    │   └── tokens.ts  ✅
    ├── tokens.json  ✅
    ├── tsconfig.json  ✅
    ├── turbo.json  ✅
    ├── vite.bundle.config.ts  ✅
    ├── vite.config.ts  ✅
    └── vitest.config.ts  ✅
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Se connecter au staging sur l'app actuelle avec un compte de test, saisir le PIN | Ce mois-ci s'affiche | browser |
| Happy path   | Ouvrir `/v2/` dans le même onglet | Coque React, même mois, même « Disponible », ni connexion ni PIN redemandés | browser |
| Edge case    | Ouvrir `/v2/` dans un nouvel onglet, appareil non mémorisé | La page du PIN de l'app actuelle s'ouvre ; une fois le PIN saisi, `/v2/` marche dans cet onglet | browser |
| Edge case    | Ouvrir `/v2/` sur un appareil réglé en sombre | Sombre dès le premier affichage, dans les polices de Pulpe | browser |
| Edge case    | Recharger une page profonde de `/v2/` | La page React revient, pas l'app Angular | browser |
| Edge case    | Session expirée pendant un appel | Un seul renouvellement, l'appel repart une fois, la page reste | browser |
| Edge case    | Fichier disparu après une mise en ligne, encore absent après le rechargement | Un seul rechargement dans la minute, puis l'écran d'erreur, et l'erreur arrive dans PostHog | browser |
| Edge case    | Sur iPhone, quitter Safari puis revenir sur `/v2/` | Les montants sont relus, et la page ne reste jamais bloquée en chargement | browser |
| Edge case    | Se déconnecter, puis revenir en arrière dans le navigateur | Aucun montant ne réapparaît | browser |
| Edge case    | Montants masqués, ouvrir une confirmation | Le titre et la question se lisent, seuls les montants sont floutés (PUL-427) | browser |
| Edge case    | Relire l'enregistrement d'une session de test | Ni montant, ni nom, ni note lisible | system |
| Edge case    | Ouvrir `/v2/` en production | L'app actuelle répond : rien n'y est copié | browser |
| Teardown     | Se déconnecter depuis `/v2/` | La page de connexion de l'app actuelle s'ouvre, et `/v2/` y renvoie aussi | browser |

## Wireframe

```txt
┌───────────────┬────────────────────────────────────────┐
│ (1) Menu      │ (3) Bandeau du mode démo               │
│  Accueil      ├────────────────────────────────────────┤
│  Budgets      │ (4) Titre de la page       [ action ]  │
│  Objectifs    │                                        │
│  Modèles      │ (5) Page                               │
│  Patrimoine   │  ┌──────────────────────────────────┐  │
│               │  │ Mois en cours, disponible        │  │
│ (2) Compte    │  └──────────────────────────────────┘  │
└───────────────┴────────────────────────────────────────┘
```

1. Menu : les cinq pages principales ; étroit sur tablette, une barre en bas sur téléphone.
2. Compte : réglages, apparence, à propos, déconnexion ; en haut à droite sur téléphone, où il mène aussi au patrimoine.
3. Bandeau : seulement en mode démo.
4. Titre : masquer les montants, aide, actualiser. Un lien retour au-dessus remplace le fil d'Ariane.
5. Page : pour cette phase, le mois en cours en lecture seule. La planche de la phase 1 gagne.

## Tasks to do

### `1)` Créer le paquet `web/`

> Aussi strict que l'app actuelle, dès le premier fichier.

1. React 19, Vite, TypeScript 6, Tailwind 4, Vitest et Testing Library ; Zod, supabase-js et posthog-js aux versions de `frontend/`. `noUncheckedIndexedAccess` reste coupé, comme dans `frontend/` : avec cette option, les graphiques de beUI ne passent pas le contrôle de types.
2. Déclarer `build`, `test`, `lint`, `type-check`, `typecheck:spec` et `format:check` : Turborepo saute sans rien dire ce qui manque. `web/turbo.json` ajoute à la clé de cache tout ce que `web` lit dans `frontend/`.
3. `build` finit par `check-no-inline-scripts.ts`, qui reçoit la page à lire en paramètre : il ne connaît aujourd'hui que celle d'Angular.
4. ESLint : couches `core`, `components`, `pulpe`, `features`, `routes` ; règles des hooks ; accessibilité ; refus de `import { z } from 'zod'`. ESLint et Prettier sautent `src/components/` : ces pièces ne se modifient pas, et la moitié n'a pas notre mise en forme.
5. `AGENTS.md` porte les règles React, `CLAUDE.md` la seule ligne `@AGENTS.md`. `web/DESIGN.md` renvoie vers `tokens.json`, les fiches et `planches.md` (créé en phase 1) ; le `DESIGN.md` de la racine dit que `web/` suit le sien jusqu'à la phase 12.
6. ADR 0021 : pourquoi React, pourquoi à côté d'Angular, ce qui est écarté.

### `2)` Le brancher au pipeline et aux releases

> Un commit dans `web/` est contrôlé, relu et versionné comme les autres.

1. `classify-ci-changes.mjs` : `web/` lance `workspace` et `e2e`.
2. Ajouter `web` aux listes écrites en dur : versions, version de Zod, dépendances, cycles (`deps:check`), relecture automatique.
3. Skill de release et `docs/VERSIONING.md` : huit champs de version.
4. `ci.yml` : `test-e2e` tourne pour `angular` et pour `react`, chaque cible avec son propre nom de rapport.
5. La cible `react` construit l'app à la racine et ne sert que `web/dist` : les adresses des tests restent les mêmes, et une page pas encore refaite échoue au lieu d'ouvrir celle d'Angular. Chaque test vérifie d'abord que la page ouverte est bien celle de React, à une marque posée dans `index.html`.
6. `served-under-v2.spec.ts` ouvre à part l'app construite pour `/v2/` : page profonde rechargée, configuration et catalogues lus à la racine.
7. Étendre à `web/**` les règles qui valent pour les deux apps.

### `3)` Servir l'app sous `/v2/`

> Même mise en ligne, deux apps.

1. `vercel.json` : installer `pulpe-web`, le construire avec `PUBLIC_BASE_PATH=/v2/`, le copier dans `frontend/dist/webapp/browser/v2/` avant l'envoi des source maps.
2. Ajouter `web` à `ignoreCommand`, et la règle `/v2/` avant la règle générale.
3. `publish-under-v2.ts` ne copie rien quand `VERCEL_ENV` vaut `production`.
4. Lire `config.json`, catalogues et scripts `init/` à la racine, où l'app Angular les sert déjà ; en local et en test, `publicDir` pointe sur son dossier `public/`.
5. Recharger sur `vite:preloadError` avec la garde de la phase 2 : même clé, mêmes 60 secondes. Un second échec dans la minute montre l'écran d'erreur et part dans PostHog ; l'app actuelle, elle, n'en dit rien (`global-error-handler.ts`).

### `4)` Porter le cœur

> Les deux apps lisent et écrivent les mêmes valeurs dans le navigateur.

1. Stockage : mêmes clés, même enveloppe, mêmes schémas, même nettoyage à la déconnexion.
2. Clé du PIN : même dérivation, prouvée sur des valeurs calculées par l'app Angular.
3. API : les six comportements des intercepteurs actuels ; une lecture se retente deux fois, une écriture jamais ; chaque réponse passe par son schéma.
4. Données : frais 30 secondes, gardées 24 heures ; un pointage ne périme que ce qu'il change.
5. Langues : i18next sur les quatre catalogues, même ordre de choix ; `catalog-parity.spec.ts` lit aussi `web/src`. Les clés sont typées depuis `fr.json` : une clé retirée fait échouer le contrôle de types, que `pnpm quality` lance sur tous les paquets à chaque PR.
6. Connexion et PIN : jusqu'à la phase 4, ouvrir les pages de l'app actuelle par un chargement complet.
7. Garder deux comportements qu'aucun test navigateur ne couvre : relire les données au retour d'un onglet endormi (`resume-refresh.service.ts`), et recharger la page si l'on revient en arrière après une déconnexion (`open-login-page.ts`).
8. Partir de `android/src/core/api/`, `core/query/` et `core/vault/`, en remplaçant ce qui est propre au téléphone.

### `5)` Protéger les données dans la mesure d'audience

> Un montant ne sort jamais, même par oubli.

1. `Amount` et `UserText` portent le masque. Un test lit les fichiers `.tsx` et refuse ce que `replay-privacy-policy.spec.ts` refuse dans les gabarits Angular : montant ou texte saisi sans masque, masque posé sous condition, notification, nom d'un fichier choisi, liste fermée, attribut lisible.
2. Un second test refuse tout `Intl.NumberFormat` sans raison écrite, comme `amount-precision-policy.spec.ts` ; les pièces copiées en sont dispensées.
3. Porter `posthog-sdk-contract.spec.ts`, qui vérifie les masques sur un vrai enregistrement.
4. Exclure des enregistrements les bulles d'aide, les annonces vocales et le titre de la page.
5. Accepter les noms `/assets/` et `/v2/assets/` dans les erreurs, et marquer chaque événement `web_stack: react`.
6. Le flou des montants masqués vise le montant, pas la fenêtre (PUL-427).

### `6)` Reprendre le design system dans le dépôt

> Ensuite, une couleur ou un composant ne se change plus qu'ici.

1. Copier le dossier décrit en phase 1 dans `web/`, avec la même disposition pour que ses scripts tournent sans changement : tokens, composants, fiches, scripts. Copier aussi les pages types et les exemples, publiés dans le même fichier que les composants ; l'app ne les importe pas.
2. Ranger ses polices dans `frontend/projects/webapp/public/fonts/` : les tokens les appellent à la racine du site. Faire poser `data-theme` par `init/theme.js`, en plus de la classe d'Angular : les tokens ne lisent que lui, et sans lui la page s'ouvre en clair sur un appareil en sombre.
3. Ne plus modifier le dossier local. Quand une PR mergée change un token, un composant ou une fiche, republier l'artifact depuis `web/`.
4. Lancer `tokens.mjs --check` et `check.mjs` dans `lint` : un contrôle à part, non déclaré, serait sauté.
5. Faire passer `previews.mjs` et `journey.js` par Playwright, déjà dans le dépôt : ils pilotent aujourd'hui `dev-browser`, un outil du poste de Maxime. Les lancer alors aussi dans WebKit et Firefox, et avec les textes allemands : ces deux essais ont trouvé un défaut que Chrome ne montre pas.
6. Passer par i18next les textes de `src/pulpe/` et les mots que coss ui, beUI et interior écrivent en anglais dans leur code (« Close », « Loading », « Done », mots des graphiques) : remplir le `LocaleProvider` de beUI, donner leurs libellés aux autres pièces, et ne pas utiliser le bouton de fermeture intégré de coss.
7. `Amount` passe par `formatAmount` de `pulpe-shared` au lieu de sa propre fonction.
8. Brancher le lien de TanStack Router dans `PulpeProvider` (`link`) : sans lui, chaque lien des composants recharge toute la page. Il reçoit `href`, le routeur attend `to`.
9. Dans `fr.json`, mettre une espace insécable avant « : », « ? » et « ! » et à l'intérieur des guillemets : 215 textes ont une espace simple, et le signe peut se retrouver seul en début de ligne.

### `7)` Monter la coque

> Le cadre de toutes les pages, et une première page à lire.

1. Coque du wireframe, menu du compte avec le badge « VIP » des premiers utilisateurs, montants masqués, page du mois en lecture seule ; les autres pages du menu existent déjà, vides, derrière la connexion.
2. `react-ready.ts` : la liste des tests qui tournent sur React, d'abord `csp-violations` et `mobile-scroll`. `csp-violations` visite aussi `/dashboard`, la seule page que React sert déjà ; ses trois pages publiques tournent sur React en phase 4.

### `8)` Donner le feu vert technique

> Cinq critères mesurés sur le staging, ou le plan s'arrête.

1. Même onglet : ni connexion ni PIN redemandés.
2. Aucune violation de la CSP sur toutes les pages livrées.
3. Premier chargement à 342 kB gzip au plus, mesuré sur la page du mois.
4. Clé du PIN identique à l'octet près.
5. Aucun montant ni texte saisi dans un enregistrement relu.
6. Si un critère échoue sans correction possible, retirer `web/` et garder la phase 2.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | `pnpm quality` cite chaque contrôle de `pulpe-web` ; un import interdit entre couches et un script en ligne dans la page construite échouent |
| 2    | Une PR qui ne touche que `web/` lance `workspace` et `e2e`, pas iOS ; une version oubliée fait échouer `test:ci-security` ; la cible `react` échoue si on lui sert l'app Angular |
| 3    | Un commit qui ne touche que `web/` est mis en ligne sur le staging, et `/v2/` n'existe pas en production |
| 4    | Une valeur rangée par une app est relue par l'autre ; une lecture refusée deux fois aboutit à la troisième, une écriture refusée n'est jamais renvoyée ; une clé retirée de `fr.json` fait échouer `pnpm quality` |
| 5    | Un montant écrit sans `Amount` fait échouer le test ; une erreur React arrive dans PostHog avec son fichier d'origine |
| 6    | Une valeur changée dans `tokens.json` sans régénérer fait échouer `pnpm quality` ; en français, aucun mot anglais à l'écran ni dans les libellés lus à voix haute |
| 7    | La coque suit sa planche à 390 et 1440 pixels, dans les deux thèmes, au clavier comme à la souris |
| 8    | Les cinq mesures sont dans la PR, avec la décision de Maxime |
