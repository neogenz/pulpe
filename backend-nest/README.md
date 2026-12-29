# Pulpe API

API NestJS 11 exécutée avec Bun. Supabase fournit PostgreSQL, Auth et RLS ; les contrats HTTP
partagés viennent de `pulpe-shared`; les montants financiers sont chiffrés en AES-256-GCM.

## Développement local

Depuis la racine, installer les dépendances avec `pnpm install`. Puis :

```bash
cd backend-nest
cp .env.example .env.local
bun run supabase:start:local
supabase status -o env
openssl rand -hex 32
```

Reporter `API_URL`, `ANON_KEY` (ou `PUBLISHABLE_KEY`) et `SERVICE_ROLE_KEY` (ou `SECRET_KEY`)
dans les trois variables `SUPABASE_*` de `.env.local`, puis remplacer
`ENCRYPTION_MASTER_KEY` par la sortie OpenSSL. Démarrer ensuite l'API :

```bash
bun run dev:local
```

L'API répond sous `http://localhost:3000/api/v1`, Swagger sous
`http://localhost:3000/docs`, et le health check sous `http://localhost:3000/health`.

## Commandes

```bash
bun run build
bun test
bun test path/to/file.spec.ts
bun run test:integration
bun run quality
bun run lint:arch
bun run generate-types:local
```

Après une migration, appliquer la migration locale puis régénérer
`src/types/database.types.ts`. Ne jamais lancer de reset ou de push forcé sur une base liée.

## Architecture

Chaque module a trois couches : `domain/` n'importe aucune autre couche, et un use case n'importe
jamais un point d'entrée (contrôleur, mapper, outil MCP, tâche planifiée). Il injecte par leur
classe ses repositories et les use cases des autres modules, voir
l'[ADR-0020](../docs/adr/0020-class-as-injection-token.md). Les contrôleurs exposent des DTOs Zod
et les repositories possèdent la frontière de persistance et de chiffrement.

Swagger est l'inventaire des endpoints ; ne maintenir aucun catalogue parallèle dans ce
README.

## Repères

- [Bootstrap NestJS](src/main.ts)
- [Module racine](src/app.module.ts)
- [Modules métier](src/modules/)
- [Projet Supabase](supabase/)
- [Contrats partagés](../shared/README.md)

## Références

- [Architecture](docs/ARCHITECTURE.md)
- [Base de données](docs/DATABASE.md)
- [Erreurs et logs](../.claude/rules/05-workflows-and-processes/error-handling-backend.md)
- [ADRs](../docs/adr/README.md)
- [Chiffrement](../docs/ENCRYPTION.md)
