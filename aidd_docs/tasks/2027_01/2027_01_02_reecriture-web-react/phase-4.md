---
status: pending
---

# Instruction: Entrer dans Pulpe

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
        │   ├── auth/  ✅
        │   ├── legal/  ✅
        │   ├── maintenance/  ✅
        │   ├── onboarding/  ✅
        │   └── welcome/  ✅
        ├── pulpe/  ✏️
        └── routes/  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Ouvrir `/v2/welcome` sans session | Page d'accueil publique | browser |
| Happy path   | Créer un compte, choisir un PIN, remplir l'onboarding | Le premier mois s'ouvre, et l'app actuelle montre le même | browser |
| Edge case    | Se connecter avec Google depuis `/v2/` sur le staging | Retour dans `/v2/`, session ouverte | browser |
| Edge case    | Page protégée ouverte sans session | Connexion, puis retour à cette page ; une adresse externe est refusée | browser |
| Edge case    | Session expirée, compte bloqué, suppression de compte programmée | La page de connexion dit pourquoi, avec la date de la suppression | browser |
| Edge case    | Mot de passe avec des lettres accentuées | Accepté, comme aujourd'hui | browser |
| Edge case    | Changer le PIN dans un onglet, utiliser l'autre | L'appareil reste mémorisé (PUL-430) | browser |
| Edge case    | Lien de mot de passe oublié expiré | Message clair et nouveau lien proposé | browser |
| Edge case    | Onboarding commencé dans l'app actuelle, repris sous `/v2/` dans le même onglet | Le brouillon est là | browser |
| Edge case    | Lancer le mode démo | Données de démonstration et bandeau, sans PIN | browser |
| Teardown     | Supprimer le compte créé | Le compte ne se connecte plus | browser |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1) Retour                           │
│ (2) Logo, titre, sous-titre          │
│ (3) [ Google ]  [ Apple ]            │
│                  ou                  │
│ (4) E-mail                           │
│     Mot de passe            afficher │
│     Mot de passe oublié              │
│ (5) Message d'erreur                 │
│ (6) [ Se connecter ]                 │
│ (7) Créer un compte                  │
└──────────────────────────────────────┘
```

1. Retour vers la page d'accueil publique.
2. En-tête commun à la connexion, à l'inscription et au PIN.
3. Connexion par un fournisseur, en premier.
4. Champs, avec affichage du mot de passe et lien d'oubli.
5. Erreur de la dernière tentative, lue par le lecteur d'écran.
6. Action principale, avec son état d'attente.
7. Passage à l'inscription. La planche de la phase 1 gagne.

## Tasks to do

### `1)` Connexion, inscription, mot de passe oublié

> Les mêmes comptes, les mêmes règles.

1. Partir de `android/src/core/auth/` ; garder la règle de mot de passe du web.
2. Garder `/v2/` dans l'adresse de retour de Google et d'Apple. Lire la liste des adresses de retour du projet Supabase de staging. Si elle ne couvre pas `/v2/`, demander à Maxime de l'ajouter, puis l'écrire dans `docs/DEPLOYMENT.md`.
3. Demander la réinitialisation vers `/reset-password`, sans `/v2/` : ce lien s'ouvre aussi dans les apps iOS et Android. L'écran React se teste en recopiant le lien sous `/v2/`.
4. Lire dans le tableau de bord Supabase si la production demande de confirmer l'adresse e-mail : `backend-nest/supabase/config.toml` ne règle que le local. Si oui, tester le lien reçu : il ramène à la racine, donc à l'app actuelle jusqu'à la bascule.
5. Garder les messages de `/login?reason=…` : session expirée, session perdue, compte bloqué, suppression programmée.

### `2)` Code PIN et clé de secours

> Créer, saisir, récupérer.

1. Partir de `android/src/core/vault/`.
2. Quand la clé d'un onglet est refusée, n'effacer la clé mémorisée que si c'est la même (PUL-430).

### `3)` Accueil public, démo et onboarding

> Du premier clic au premier mois.

1. Partir de `android/src/features/onboarding/` pour le brouillon, les suggestions et l'envoi.
2. Garder la protection Turnstile de la démo et l'ordre des étapes actuel.
3. Sans budget, toute page protégée mène à l'onboarding.

### `4)` Pages que d'autres ouvrent

> Assistants, stores et site vitrine ne changent rien.

1. Consentement MCP, pages légales avec leurs ancres, maintenance, mise à jour obligatoire.
2. `?lang=` et `utm_*` lus comme aujourd'hui.

### `5)` Lancer les tests communs sur React

1. Ajouter à `react-ready.ts` : `authentication`, `google-oauth`, `password-recovery`, `session`, `multi-tab-session`, `vault-code`, `complete-profile`, `mcp-consent`, `public-pages`, `forced-update`. `demo-mode` attend la phase 10 : il ouvre les réglages.
2. Lancer aussi sur React les trois pages publiques de `csp-violations`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Un compte créé dans une app se connecte dans l'autre, par e-mail, Google et Apple |
| 2    | Le PIN choisi sous `/v2/` ouvre l'app actuelle, et PUL-430 ne se reproduit plus sous `/v2/` |
| 3    | Un compte neuf arrive à son premier mois sans passer par l'app actuelle |
| 4    | Chaque adresse publique de l'app actuelle répond sous `/v2/` avec le même contenu |
| 5    | Les dix fichiers et `csp-violations` en entier passent sur `react` et sur `angular` |
