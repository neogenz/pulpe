# Documentation Pulpe

Le [README racine](../README.md) couvre l'installation et les commandes courantes.
Cet index route vers les documents qui possèdent un sujet durable ; les plans d'exécution
vivent dans `aidd_docs/tasks/`.

## Produit et design

- [PRODUCT.md](../PRODUCT.md) — stratégie, public et principes produit.
- [DESIGN.md](../DESIGN.md) — règles visuelles communes.
- [Design web](../frontend/DESIGN.md), [iOS](../ios/DESIGN.md),
  [Android](../android/DESIGN.md) et [landing](../landing/DESIGN.md) — extensions par plateforme.

## Métier

- [Règles métier](BUSINESS_RULES.md) — index des invariants transverses.
- [Workflow métier](BUSINESS_WORKFLOW.md) — cycle Mois Type, budget, Prévu et Réel.
- [Scénarios](SCENARIOS.md) — scénarios fonctionnels de la webapp.
- [Objectifs d'épargne](SAVINGS.md) — progression, plan et retraits.
- [Lissage](SPREAD.md) — étalement et report d'une dépense.
- [Consentement](CONSENT.md) — contrat de consentement à l'inscription.

## Architecture

- [Architecture backend](../backend-nest/docs/ARCHITECTURE.md) et
  [ADRs](adr/README.md).
- [Base de données](../backend-nest/docs/DATABASE.md).
- [Erreurs et logs backend](../.claude/rules/05-workflows-and-processes/error-handling-backend.md).
- [Stores et cache Angular](../.claude/rules/03-frameworks-and-libraries/angular-store-pattern.md).
- [Machine d'état d'authentification iOS](../ios/docs/auth-state-machine.md) et
  [vérifications à la main](../ios/docs/auth-manual-checklist.md).

## Sécurité et exploitation

- [Chiffrement](ENCRYPTION.md) — architecture split-key AES-256-GCM.
- [CSP](CSP.md) — politiques web et dette `unsafe-inline`.
- [CI](CI.md) — jobs et gates GitHub Actions.
- [Déploiement](DEPLOYMENT.md) — preview, production et migrations.
- [Troubleshooting](TROUBLESHOOTING.md).
- [Configuration frontend](FRONTEND_CONFIG.md).
- [Monitoring](MONITORING.md) — PostHog : collecte, releases et sourcemaps.
- [Versioning produit](VERSIONING.md) et [versioning iOS](IOS_VERSIONING.md).

## Contexte agents

- [AGENTS.md](../AGENTS.md) — instructions partagées par les agents.
- [Mémoire AIDD](../aidd_docs/memory/README.md) — état concis du projet.
