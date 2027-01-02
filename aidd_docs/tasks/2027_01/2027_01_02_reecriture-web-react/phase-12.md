---
status: pending
---

# Instruction: Retrait d'Angular

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── .claude/
│   ├── agent-memory/
│   │   └── frontend-developer/
│   │       ├── MEMORY.md  ✏️
│   │       └── reference_rxresource_reload_and_retry_gotchas.md  ❌
│   ├── agents/
│   │   ├── frontend-developer.md  ✏️
│   │   ├── tech-lead.md  ✏️
│   │   └── ux-ui-designer.md  ✏️
│   ├── code-review/
│   │   └── eval/
│   │       └── cases.yaml  ✏️
│   ├── launch.json  ✏️
│   ├── rules/
│   │   ├── 00-architecture/
│   │   │   ├── api-contracts.md  ✏️
│   │   │   ├── feature-dialog-services.md  ❌
│   │   │   └── frontend-layers.md  ❌
│   │   ├── 01-standards/
│   │   │   ├── coding-rules.md  ✏️
│   │   │   └── storage-access.md  ✏️
│   │   ├── 02-programming-languages/
│   │   │   └── typescript.md  ✏️
│   │   ├── 03-frameworks-and-libraries/
│   │   │   ├── 3-zod@4-runtime-imports.md  ✏️
│   │   │   ├── angular-button-spinner.md  ❌
│   │   │   ├── angular-signals.md  ❌
│   │   │   ├── angular-store-pattern.md  ❌
│   │   │   ├── frontend-form-schemas.md  ✏️
│   │   │   ├── transloco-i18n.md  ❌
│   │   │   ├── web-styling.md  ❌
│   │   │   └── webapp-currency-formatting.md  ✏️
│   │   ├── 05-workflows-and-processes/
│   │   │   ├── error-handling.md  ✏️
│   │   │   ├── posthog-events.md  ✏️
│   │   │   └── posthog-privacy.md  ✏️
│   │   └── 07-quality-assurance/
│   │       └── testing-vitest.md  ✏️
│   └── skills/
│       ├── design-audit/
│       │   └── references/
│       │       └── audit-protocol.md  ✏️
│       ├── drive-local-app/
│       │   └── SKILL.md  ✏️
│       ├── product-designer/
│       │   └── SKILL.md  ✏️
│       ├── product-owner/
│       │   ├── SKILL.md  ✏️
│       │   └── references/
│       │       └── user-story-format.md  ✏️
│       ├── release/
│       │   ├── SKILL.md  ✏️
│       │   └── scripts/
│       │       └── validate-whats-new-release.ts  ✏️
│       └── verify/
│           ├── SKILL.md  ✏️
│           └── references/
│               └── triggers.md  ✏️
├── .dockerignore  ✏️
├── .github/
│   ├── actions/
│   │   └── setup-workspace/
│   │       └── action.yml  ✏️
│   ├── scripts/
│   │   ├── ci-security.test.mjs  ✏️
│   │   ├── classify-ci-changes.mjs  ✏️
│   │   ├── classify-ci-changes.test.mjs  ✏️
│   │   ├── lexicon.test.mjs  ✏️
│   │   └── staging-proof.test.mjs  ✏️
│   └── workflows/
│       ├── ci.yml  ✏️
│       └── claude-code-review.yml  ✏️
├── .gitignore  ✏️
├── .mcp.json  ✏️
├── .vscode/
│   └── settings.json  ✏️
├── .worktreeinclude  ✏️
├── CLAUDE.md  ✏️
├── CONTRIBUTING.md  ✏️
├── DESIGN.md  ✏️
├── PRODUCT.md  ✏️
├── README.md  ✏️
├── aidd_docs/
│   └── memory/
│       ├── architecture.md  ✏️
│       ├── codebase-map.md  ✏️
│       ├── design.md  ✏️
│       ├── forms.md  ✏️
│       ├── navigation.md  ✏️
│       ├── package.md  ✏️
│       └── testing.md  ✏️
├── android/
│   ├── DESIGN.md  ✏️
│   ├── README.md  ✏️
│   ├── docs-android/
│   │   ├── DEPENDENCIES.md  ✏️
│   │   └── RELEASE.md  ✏️
│   └── src/
│       └── core/
│           ├── crypto/
│           │   └── pbkdf2.ts  ✏️
│           └── ui/
│               └── theme.ts  ✏️
├── backend-nest/
│   └── src/
│       └── common/
│           └── constants/
│               └── error-definitions.spec.ts  ✏️
├── docs/
│   ├── CI.md  ✏️
│   ├── CSP.md  ✏️
│   ├── DEPLOYMENT.md  ✏️
│   ├── ENCRYPTION.md  ✏️
│   ├── FRONTEND_CONFIG.md  ✏️
│   ├── I18N.md  ✏️
│   ├── INDEX.md  ✏️
│   ├── MONITORING.md  ✏️
│   ├── SPREAD.md  ✏️
│   ├── TROUBLESHOOTING.md  ✏️
│   └── VERSIONING.md  ✏️
├── frontend/  ❌
├── ios/
│   ├── DESIGN.md  ✏️
│   ├── Pulpe/
│   │   ├── Core/
│   │   │   └── Auth/
│   │   │       └── AuthService.swift  ✏️
│   │   └── Features/
│   │       └── Onboarding/
│   │           └── OnboardingState.swift  ✏️
│   └── PulpeTests/
│       └── Features/
│           └── SavingsGoals/
│               └── GoalPlanSimulatorTests.swift  ✏️
├── landing/
│   └── DESIGN.md  ✏️
├── package.json  ✏️
├── pnpm-lock.yaml  ✏️
├── pnpm-workspace.yaml  ✏️
├── shared/
│   └── src/
│       └── currency.ts  ✏️
├── skills-lock.json  ✏️
├── sync-env.sh  ✏️
├── vercel.json  ✏️
└── web/
    ├── .env.e2e  ✅
    ├── .env.example  ✅
    ├── e2e/  ✅
    ├── package.json  ✏️
    ├── playwright.config.ts  ✅
    ├── public/  ✅
    ├── scripts/
    │   ├── check-no-inline-scripts.ts  ✅
    │   ├── csp-entries.ts  ✅
    │   ├── generate-build-info.js  ✅
    │   ├── generate-config.ts  ✅
    │   └── upload-sourcemaps.js  ✅
    ├── src/
    │   ├── core/  ✏️
    │   └── features/
    │       └── whats-new/  ✏️
    ├── turbo.json  ✏️
    └── vite.config.ts  ✏️
```

Quatre mentions restent, et c'est voulu :

- les ADR 0017, 0019 et 0021 : un ADR accepté ne se réécrit pas ;
- l'historique : `landing/data/releases.json` et `.impeccable/critique/` ;
- `pulpe-frontend`, nom du projet Vercel, dans `backend-nest/src/main.ts`, son test, `production-finalize.yml` et `staging-proof.yml` ;
- `NEXT_PUBLIC_ANGULAR_APP_URL` dans `landing/` : la renommer demande de changer la variable dans Vercel au même moment, et une variable absente vide les liens du site sans erreur.

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Surveillance de la phase 11 close, plusieurs releases sans retour arrière | Plus aucun événement récent de l'app Angular dans PostHog | system |
| Happy path   | Mettre en ligne sans `frontend/` | Les mêmes adresses répondent, fichiers de `.well-known/` compris | browser |
| Edge case    | Chercher `angular` (mais pas « rectangular »), `transloco`, `mat-`, `frontend/` et `pulpe-frontend` dans le dépôt suivi | Seuls restent les plans datés d'`aidd_docs/tasks/` et les quatre mentions voulues | cli |
| Edge case    | Changer un texte français | Le lexique, la parité des langues et le contrôle du backend lisent le nouveau dossier | cli |
| Edge case    | Lancer un environnement local neuf avec `sync-env.sh` | `web/.env` arrive à sa place | cli |
| Edge case    | Regarder les polices chargées | Aucun appel à Google | browser |

## Tasks to do

### `1)` Déplacer ce qui sert encore

> Avec `git mv`, pour garder l'historique.

1. Tests navigateur, dossier `public/`, scripts et fichiers d'environnement vers `web/`.
2. Nouveautés vers `web/src/features/whats-new/` ; mettre à jour la skill de release, qui lit ce fichier.
3. Retirer les renvois de `web/` vers `frontend/` : `publicDir`, `prebuild`, clé de cache, contrôles des catalogues et des scripts en ligne.

### `2)` Supprimer l'app Angular

> Le dossier, puis tout ce qui n'existait que pour elle.

1. Supprimer `frontend/` et la cible `angular` du pipeline.
2. Retirer le serveur MCP Angular, les skills Angular de `skills-lock.json` et la note sur Angular dans `setup-workspace`.
3. Sept champs de version de nouveau, et `web` sur le port local 4200, que le backend et le site vitrine attendent déjà.
4. Retirer Google Fonts de la CSP et de `vercel.json`.

### `3)` Réécrire les règles et les documents

> Ce qui reste décrit l'app qui existe.

1. Garder dans `web/AGENTS.md` ce que les règles Angular supprimées disaient d'utile à React : accords au pluriel et dates par langue, accès au stockage.
2. `DESIGN.md` : Poppins sur le web, montants alignés à droite sans chiffres à largeur fixe, rouge et ocre selon la règle de `plan.md`, haut d'écran de « Feutre ».
3. Corriger les mentions restantes trouvées par recherche, dans la même PR.
4. Fermer PUL-153, sans objet.

### `4)` Passer les contrôles du contributeur

> Ceux de `CONTRIBUTING.md`, sur le dernier commit.

1. `pnpm quality`, `pnpm test`, `pnpm test:e2e`, `pnpm deps:check`, `pnpm audit:critical`.
2. « ✅ CI Success » sur la PR, fils de relecture clos.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | `git log --follow` remonte l'historique d'un test déplacé, et rien dans `web/` ne lit `frontend/` |
| 2    | Une installation neuve ne télécharge aucun paquet `@angular`, et la CSP ne cite plus Google |
| 3    | La recherche du tableau de test ne trouve que les plans datés et les quatre mentions voulues |
| 4    | Les cinq commandes et « ✅ CI Success » sont verts sur le dernier commit |
