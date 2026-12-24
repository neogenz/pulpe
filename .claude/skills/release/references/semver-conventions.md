# SemVer Conventions

Pulpe uses a **single unified product version** following **Semantic Versioning**: `MAJOR.MINOR.PATCH`

Pulpe is a **product**, not a library. There are no external consumers of `pulpe-frontend`, `pulpe-shared`, etc. — every npm package in the workspace exists only to be assembled into the same shipped app. The version users see (About dialog, GitHub release, landing) must be one number, full stop.

## Tag Format

One tag per release:

```
vX.Y.Z    (e.g. v1.7.0)
```

The **root `package.json`** (`pulpe-workspace`) is the single source of truth for the product version. All sub-packages mirror it — see "Single-Version Lockstep" below.

No other tags are created — no per-package tags, no date-based tags.

## Single-Version Lockstep

The five npm sub-packages (`frontend`, `landing`, `backend-nest`, `shared`, `android`) and the Expo manifest `android/app.json` always carry the **same version as the root**, whether or not their own files changed: the version is a product label, not a per-package contract. Step 6 of the skill writes all seven fields in one command and `ci-security.test.mjs` refuses a tree where one differs.

## Version Bump Mapping

| Commit Type                    | Bump      | When                                          |
| ------------------------------ | --------- | --------------------------------------------- |
| `feat!:` or `BREAKING CHANGE:` | **MAJOR** | API incompatibility, removed features         |
| `feat:`                        | **MINOR** | New user-facing feature (backward compatible) |
| `fix:`                         | **PATCH** | Bug fix (backward compatible)                 |
| `perf:`                        | **PATCH** | Only if user-visible performance improvement  |

The product version bump is the **highest bump** across all affected packages.

Commits that do NOT trigger a release: `chore:`, `refactor:`, `test:`, `ci:`, `docs:`, `style:`, `build:`.

## Bump Guidelines

| Scenario                 | Bump  | Example                                |
| ------------------------ | ----- | -------------------------------------- |
| Remove/rename public API | MAJOR | Suppression d'un endpoint REST         |
| Add new feature          | MINOR | Ajout du mode sombre                   |
| Add optional parameter   | MINOR | Nouveau filtre optionnel               |
| Fix incorrect behavior   | PATCH | Correction de l'affichage des montants |
| Visible perf improvement | PATCH | Temps de chargement reduit de 50%      |

## Release notes

The user-facing release notes live in:

1. **GitHub Release** — `vX.Y.Z` notes (Step 9 of the skill)
2. **`landing/data/releases.json`** — public changelog page on pulpe.app
3. **`whats-new-releases.ts`** — in-app toast for webapp users
4. **`backend-nest/src/modules/whats-new/domain/releases-data.ts`** — curated in-app dialog for iOS users

## iOS Alignment

iOS `MARKETING_VERSION` is independent from the product version and changes only for an approved user-facing iOS release. A release that ships only technical iOS changes increments the build number instead. See `references/ios-release.md` for details.
