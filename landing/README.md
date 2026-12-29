# Pulpe Landing

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](../LICENSE)
[![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-black?logo=vercel)](https://vercel.com)

Site marketing prérendu construit avec Next.js 16, React 19 et Tailwind CSS v4.

## Développement

Depuis la racine :

```bash
pnpm install
pnpm build:landing
```

Depuis `landing/` :

```bash
pnpm dev        # http://localhost:3001
pnpm build      # build Next.js dans .next/
pnpm test
pnpm lint
pnpm type-check
```

Copier `.env.example` vers `.env.local` pour les réglages PostHog locaux. Les valeurs de
production sont injectées par Vercel.

## Structure

- [`app/`](app/) : pages, styles globaux et métadonnées ;
- [`components/`](components/) : sections marketing, guides et primitives UI ;
- [`content/`](content/) : textes des quatre langues ;
- [`data/`](data/) : notes de version ;
- [`lib/`](lib/) : code partagé entre les pages (langues, routes, métadonnées, montants, PostHog) ;
- [`public/`](public/) : assets statiques ;
- [`scripts/`](scripts/) : génération des images et des modèles de budget, vérifications des liens et du site publié,
  releases PostHog.

`proxy.ts` choisit la langue de la racine et les pages d'accueil sont régénérées chaque
heure. `vercel.json` déploie ce projet séparément et
redirige `/app/*` vers `https://app.pulpe.app`.

Voir [DESIGN.md](DESIGN.md) pour les règles visuelles et
[DEPLOYMENT.md](../docs/DEPLOYMENT.md) pour la topologie de déploiement.
