# Pulpe Web

Application Angular 22 basée sur Signals, Angular Material 22, Tailwind CSS v4 et
`ngx-ziflux` pour le cache SWR.

## Architecture

Le code applicatif vit dans [`projects/webapp/src/app/`](projects/webapp/src/app/) :

- [`core/`](projects/webapp/src/app/core/) : infrastructure et services singleton ;
- [`layout/`](projects/webapp/src/app/layout/) : shell et navigation ;
- [`feature/`](projects/webapp/src/app/feature/) : fonctionnalités lazy-loaded et isolées ;
- [`pattern/`](projects/webapp/src/app/pattern/) : composants métier réutilisables ;
- [`ui/`](projects/webapp/src/app/ui/) : présentation générique sans logique métier.

`eslint-plugin-boundaries` applique les dépendances entre couches. Les détails utiles à
l'édition sont chargés depuis `.claude/rules/00-architecture/frontend-layers.md`.

## Développement

Depuis la racine du monorepo :

```bash
pnpm install
pnpm dev:frontend
```

Depuis `frontend/` :

```bash
pnpm start
pnpm build
pnpm test
pnpm type-check
pnpm lint
pnpm test:e2e
```

Pour un seul test :

```bash
pnpm exec ng test --include "**/foo.spec.ts"
```

Les variables publiques partent de `.env.example`; `prestart` et `prebuild` génèrent la
configuration servie dans `projects/webapp/public/config.json`.

## Références

- [Design web](DESIGN.md)
- [Configuration frontend](../docs/FRONTEND_CONFIG.md)
- [Tests E2E](e2e/README.md)
- [Stores et cache](../.claude/rules/03-frameworks-and-libraries/angular-store-pattern.md)
- [Monitoring et sourcemaps PostHog](../docs/MONITORING.md)
