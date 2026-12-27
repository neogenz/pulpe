---
description: Compatibility checklist for API contract changes — Zod request/response schemas, DTOs, endpoint signatures
paths:
  - "shared/schemas.ts"
  - "shared/**/*.ts"
  - "backend-nest/src/**/*.controller.ts"
  - "backend-nest/src/**/dto/**/*.ts"
---

# API Contract Changes

## Pre-flight: classify the change

Avant de toucher un schema `*CreateSchema` / `*UpdateSchema` / `*ResponseSchema` ou un endpoint, classifier:

| Type de changement | Cassant pour clients déployés ? |
|---|---|
| Ajouter champ optionnel (request) | Non |
| Ajouter champ (response) | Non — clients ignorent |
| Renommer champ | **OUI** — break |
| Retirer champ (request) | Risque — vieux clients envoient encore |
| Retirer champ (response) | **OUI** — break |
| `z.object` → `z.strictObject` | **OUI** — extra fields → 400 |
| Tightening validator (max plus petit, regex stricte, `.min()`) | **OUI** — vieux input rejeté |
| Loosening validator (max plus grand, optional → required removed) | Non |
| Required → optional | Non |
| Optional → required | **OUI** — break |
| Changer type (`string` → `number`) | **OUI** — break |
| Changer URL/verbe endpoint | **OUI** — break |
| Changer status code | Risque — clients qui matchent par status |

## Mandatory checklist for breaking changes

Pour chaque changement marqué **OUI** ou **Risque**:

### 1. Inventaire des clients

Vérifier l'impact sur:
- **Webapp prod** (Angular) — tous les fichiers de `git grep 'inject(ApiClient)' -- frontend/projects/webapp/src/app`, et les deux schémas de formulaire restants : `asset-form-dialog.schema.ts`, `savings-goal-form-dialog.schema.ts`
- **iOS App Store** — chaque version encore acceptée (plancher `MIN_IOS_VERSION`), lue au tag `v<version>` de la dernière release qui la porte (`iosVersion` dans `landing/data/releases.json` ; 1.14.2 → `v0.67.0`). Les modèles de l'arbre de travail ne déclarent que les champs que l'app lit : un champ absent ici peut rester exigé par une version installée
- **iOS TestFlight builds en circulation** — vérifier si DTOs alignés
- **Android** (test fermé Google Play) — `android/src` ; chaque version installée lit les réponses avec la copie des schémas `pulpe-shared` qu'elle embarque
- **Assistants connectés** (serveur MCP) — les outils de `backend-nest/src/modules/mcp`

### 2. Vérifier alignement DTO ↔ schema

```bash
# iOS DTOs, au tag de la version installée
git grep -nE "struct .*: .*(Encodable|Decodable|Codable)" <tag> -- ios/Pulpe
git grep -nw "<champ>" <tag> -- ios/Pulpe

# Webapp + Android + outils MCP
grep -rn "<schemaName>" frontend/projects/webapp/src android/src backend-nest/src/modules/mcp --include="*.ts" --include="*.tsx"
```

Pour chaque client: champ par champ, le DTO/struct doit matcher le nouveau schema.

### 3. Choisir une stratégie

**Option A — Backward compat** (préféré si possible):
- Ajouter le nouveau champ optional/nullable à côté de l'ancien
- Supporter les 2 chemins lecture
- Marquer l'ancien `@deprecated` dans JSDoc
- Retirer après ≥1 release majeure iOS App Store

**Option B — Bump endpoint version**:
- Nouveau endpoint sous `/v2/...`
- Garder `/v1/...` redirect vers ancienne logique ou alias schema
- Sunset documenté

**Option C — Synchronized release** (acceptable si webapp-only ou si ni iOS ni Android n'ont encore publié la fonctionnalité):
- Confirmer que tous les clients déployés ont DTOs alignés au moment du merge
- Documenter la fenêtre de risque (ex: "builds TestFlight et Google Play antérieurs au YYYY-MM-DD cassent")

### 4. Post-merge monitoring

Pour `Risque` ou `OUI` shippé:
- Watch backend logs / PostHog error tracking pendant ≥7 jours pour `ZodValidationException`, `unrecognized_keys`, status 400 anormaux
- Set up un agent `/schedule` pour audit dans 7 jours si pas couvert par alerting

## Exemple : PUL-287 — `POST /v1/budget-lines/spread` (intent-based body)

Le body de la création additive passe de tranches pré-calculées côté client à une intention matérialisée côté serveur :

- **Avant** : `{ name, kind, tranches[], FX? }` (le client envoyait les tranches `{year, month, amount}` déjà construites)
- **Après** : `{ name, kind, mode, months[], perMonthAmount|totalAmount, perMonthOriginalAmount?|totalOriginalAmount?, FX?, spreadGroupId? }` (`months[]` = liste de `{year, month}` ; le serveur réplique `perMonthAmount` en mode `perMonth` ou divise `totalAmount` en mode `total`)
- **Classification** : retrait de champ (request) + ajout de champs + `strictObject` → **OUI / breaking**
- **Stratégie** : **Option C — Synchronized release**. La feature de lissage n'a **jamais été releasée** (branches WIP uniquement, tous les clients shippent ensemble) → **aucun client en circulation** ne porte l'ancien body, donc **pas de fenêtre de risque à documenter ni de monitoring post-merge** requis. Aucune compat ascendante : l'ancien chemin `tranches[]` est supprimé, pas déprécié.

## Anti-patterns observés

| Don't | Do |
|---|---|
| Bump `z.object` → `z.strictObject` sans audit clients | Vérifier DTOs iOS, Android et outils MCP 1:1 d'abord |
| Retirer champ optional "puisque personne l'utilise" | Grep frontend + iOS + Android + backend, vérifier vraie absence |
| Affirmer "déjà en prod, pas de risque" sans `git branch --contains <sha>` | Vérifier sur quelle branche le commit vit avant |
| Ajouter validator strict sans tester payloads existants | Logger payloads prod un cycle, puis bump |

## Strict mode (`z.strictObject`)

Tous les `*CreateSchema` / `*UpdateSchema` / `*BulkUpdateSchema` dans `shared/schemas.ts` sont strict. Read schemas (`*Schema`) restent loose (additive DB).

Webapp parse client-side avec `requestSchema` dans `ApiClient.post$/patch$/put$` — extras → `ZodError` local. iOS structs `Encodable` auto-synth omettent `nil` → pas de fuite de champ.

**Quand ajouter un nouveau strict schema:**
1. Vérifier DTO iOS, corps envoyés par Android et form webapp 1:1
2. Vérifier qu'aucune mutation côté serveur n'injecte un champ extra avant validation
3. Tester e2e webapp + iOS et Android en local avant merge

## Reference

- Schemas source: `shared/schemas.ts`
- Backend pipe: `backend-nest/src/app.module.ts` (`ZodValidationPipe`)
- Frontend parser: `frontend/projects/webapp/src/app/core/api/api-client.ts`
- iOS DTOs: `ios/Pulpe/Domain/Models/*.swift`, au tag de la version installée
