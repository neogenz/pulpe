---
status: pending
---

# Instruction: Bascule

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── .github/
│   └── workflows/
│       └── production-finalize.yml  ✏️
├── aidd_docs/
│   ├── memory/
│   │   └── deployment.md  ✏️
│   └── tasks/
│       └── 2027_01/
│           └── 2027_01_02_reecriture-web-react/
│               └── parite.md  ✅
├── docs/
│   ├── CSP.md  ✏️
│   ├── DEPLOYMENT.md  ✏️
│   ├── MONITORING.md  ✏️
│   ├── SCENARIOS.md  ✏️
│   ├── TROUBLESHOOTING.md  ✏️
│   └── VERSIONING.md  ✏️
├── frontend/
│   ├── .gitignore  ✏️
│   ├── e2e/
│   │   ├── config/
│   │   │   └── react-ready.ts  ❌
│   │   └── tests/
│   │       └── features/
│   │           └── served-under-v2.spec.ts  ❌
│   ├── playwright.config.ts  ✏️
│   └── scripts/
│       ├── generate-build-info.js  ✏️
│       └── upload-sourcemaps.js  ✏️
├── vercel.json  ✏️
└── web/
    ├── package.json  ✏️
    ├── scripts/
    │   ├── check-bundle.ts  ✏️
    │   └── publish-under-v2.ts  ❌
    └── vite.config.ts  ✏️
```

Trois releases au moins : la vérification de version, `/v2/` en production, puis la bascule.

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Suite commune verte sur les deux cibles, `/v2/` en production | Maxime l'utilise avec son propre compte | browser |
| Happy path   | Ouvrir `https://app.pulpe.app/` après la bascule | App React, même session, même PIN, mêmes montants | browser |
| Happy path   | Ouvrir une adresse `/v2/…` gardée en favori | La même page, sans `/v2/` | browser |
| Edge case    | Onglet Angular ouvert avant la bascule, changer de page | Un rechargement, puis l'app React | browser |
| Edge case    | Onglet rechargé à la bascule, resté ouvert pendant un retour arrière, changer de page | Un nouveau rechargement, puis l'app Angular | browser |
| Edge case    | Lien de mot de passe oublié sur un iPhone et sur un Android | L'app du téléphone s'ouvre, comme avant | system |
| Edge case    | Anciens liens `/app/…`, `/legal/…`, `/mcp-consent` | La bonne page | browser |
| Edge case    | Retour arrière, puis release suivante sans `vercel promote` | `production-finalize.yml` échoue et nomme la version servie | cli |
| Edge case    | `build-info.json` absent | La vérification échoue au lieu de lire la page HTML | cli |
| Edge case    | `config.json`, `i18n/fr.json`, `build-info.json` ou un fichier de `.well-known/` absent de `web/dist` | La construction échoue | cli |
| Teardown     | `vercel promote` après l'exercice | La dernière version répond, et la suivante se rattache seule | cli |

## Tasks to do

### `1)` Vérifier la version réellement servie

> Sans cela, un retour arrière rend la release suivante invisible.

1. `generate-build-info.js` écrit aussi `build-info.json` (version, commit) dans le dossier `public/` que les deux apps servent.
2. `production-finalize.yml` compare cette version à celle attendue. Pas `staging-proof.yml` : il lit la page de connexion de Vercel, pas l'app (voir Impact dans `plan.md`).
3. Publier cette vérification dans une release à part.

### `2)` Ouvrir `/v2/` en production

> Un vrai compte, de vrais mois.

1. Retirer la condition `VERCEL_ENV`, sans annonce ni lien.
2. Relire un enregistrement de session de production avant d'aller plus loin : aucun montant ni texte saisi.
3. Maxime utilise `/v2/` au quotidien, changement de mois compris ; chaque défaut est corrigé avant la suite.

### `3)` Prouver que les parcours sont les mêmes

> Une liste, pas une impression.

1. Dérouler `docs/SCENARIOS.md` dans les deux apps sur le même compte ; noter chaque ligne dans `parite.md`, avec les écarts voulus.
2. Ajouter les parcours absents du document : Apple, Turnstile, devise et convertisseur, langue, objectifs d'épargne, patrimoine et virements, comparaison des comptes, import de relevé, étalement, planification de plusieurs mois, historique d'un tag, tags, assistants et consentement MCP, visite guidée, nouveautés, suggestion et avis, et les comportements sans test nommés dans les phases 3, 4, 5 et 8.
3. Faire relire `web/` par un agent indépendant : session, clé du PIN, masques, consentement.

### `4)` Répéter le retour arrière

> Un exercice réel, avec l'accord de Maxime.

1. Relire dans Vercel le forfait et la durée de conservation des mises en ligne. Sur Pro, toute version déjà servie en production se restaure : les releases iOS et Android continuent pendant la surveillance. Sur Hobby, seule la précédente se restaure : aucune autre release jusqu'à la fin de la surveillance.
2. Revenir à la version d'avant, constater `build-info.json`, puis `vercel promote`.
3. Écrire l'exception et la marche à suivre dans `docs/DEPLOYMENT.md`, qui exclut aujourd'hui tout retour arrière. Y noter, le jour de la bascule, l'identifiant de la dernière mise en ligne Angular.

### `5)` Basculer

> Un commit, dans une release mineure annoncée dans les nouveautés.

1. `vercel.json` : sortie `web/dist`, framework Vite, `/v2/…` redirigé sans être permanent, empreinte du script Angular retirée de la CSP.
2. `web/dist` doit contenir ce que l'app Angular servait pour les deux : `publicDir` copie son dossier `public/`, et un `prebuild` dans `web/package.json` lance d'abord `generate:config` et `generate:build-info`, comme celui de `frontend/` aujourd'hui. `check-bundle.ts` fait échouer la construction si un de ces fichiers manque.
3. Garder l'installation de `pulpe-frontend`, dont les scripts servent encore.
4. Envoyer les source maps de `web/dist`, rangées dans `assets/`.
5. Supprimer `react-ready.ts` et `served-under-v2.spec.ts` : toute la suite tourne sur les deux apps, à la racine.

### `6)` Surveiller, puis relever le minimum

> Le retour arrière reste ouvert tant que la surveillance dure. Durée et seuils sont des propositions, à confirmer par Maxime avant la bascule.

1. Surveiller 14 jours au moins, changement de mois compris. Suivre dans PostHog les erreurs `web_stack: react`, les connexions, les PIN et les mouvements créés, face à la semaine d'avant.
2. Revenir en arrière dès un seul cas confirmé : montant faux, session perdue, PIN juste refusé, montant ou texte saisi lisible dans un enregistrement.
3. Revenir en arrière aussi quand la même erreur React bloque deux personnes en 24 heures. Après 24 heures sans connexion ni mouvement sur le web, alors que chaque jour de la semaine d'avant en avait, chercher la cause ; si elle n'est pas trouvée dans l'heure, revenir en arrière.
4. Correctif urgent pendant ces 14 jours : si le défaut est mineur, une release normale, et le retour arrière reste possible. S'il est grave, le retour arrière d'abord ; ensuite, une release qui porte le correctif prouvé ou qui annule le commit de bascule, puis `vercel promote`. Sans cette promotion, la vérification de version arrête toutes les releases, iOS et Android compris.
5. Relever `MIN_WEB_VERSION` seulement ensuite, avec l'accord de Maxime. « Quand bumper `MIN_*` », dans `docs/VERSIONING.md`, ne prévoit que trois cas : y ajouter la réécriture complète d'un client, une fois le retour arrière écarté. Dès la bascule, inscrire le minimum visé dans « Planchers en attente ».
6. Pour revenir en arrière après cela, rabaisser le minimum d'abord, sinon tout le monde reste bloqué.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Une version servie différente de la release fait échouer la finalisation, vu une fois sur une valeur faussée |
| 2    | Maxime a passé un changement de mois sous `/v2/` sans revenir à l'app actuelle |
| 3    | `parite.md` n'a plus aucune ligne sans réponse, et la relecture n'a plus de point bloquant |
| 4    | L'exercice est daté dans `docs/DEPLOYMENT.md`, avec le forfait constaté |
| 5    | Toutes les adresses du tableau de test répondent en production, et la CSP ne signale aucune violation |
| 6    | La durée et les seuils confirmés par Maxime sont dans `docs/DEPLOYMENT.md` avant la bascule ; le minimum est relevé après la surveillance, et un ancien onglet demande la mise à jour |
