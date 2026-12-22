---
status: pending
---

# Instruction: Confidentialité, Nouveautés et contrôles transverses

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── frontend/projects/webapp/
│   ├── public/i18n/{fr,en,de,it}.json                       ✏️ legal.privacy.* : Linear in infrastructure, sharing.processors, collected/use/retention items
│   └── src/app/feature/legal/components/
│       ├── privacy-policy.ts                                ✏️ Linear line in « Infrastructure et hébergement », suggestion items
│       └── privacy-policy.spec.ts                           ✏️ asserts Linear and what it receives in the 4 languages
└── landing/app/(fr)/privacy/page.tsx                        ✏️ Linear in « Sous-traitants » (the page names Supabase, Railway, Vercel, PostHog; fr only)
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | `pnpm build:shared` | ready | system |
| Happy path | open `/legal/confidentialite` (the page iOS and Android open) | Linear listed as processor with « message, e-mail, plateforme, version » | browser |
| Edge case  | `git grep -nE "lin_api_[A-Za-z0-9]+"` | no output | cli |
| Edge case  | full repo checks on final HEAD | all green | cli |

## Tasks to do

### `1)` Privacy notice

> Linear named as processor, with what it receives.

1. Add Linear to the infrastructure list and `sharing.processors` in fr, en, de, it; add suggestion items to collected, use and retention (kept with the account, ticket kept in Linear until archived).
2. Update `privacy-policy.spec.ts` and the landing short page.

### `2)` Nouveautés

> Decision D2.

1. Per D2: either nothing in this PR (the `/release` that ships the module writes the entry from the `feat:` commits), or the announcement prepared now in the release-owned files.

### `3)` Transverse checks on final HEAD

> AC30, AC31, AC33, AC34.

1. `git grep -nE "lin_api_[A-Za-z0-9]+"` empty; `.env.example` has empty `LINEAR_API_KEY=`; `.env.ci` without it; `pnpm test:public-surface`.
2. `git diff origin/main --stat -- backend-nest/src/modules/feedback frontend/projects/webapp/src/app/layout/feedback-dialog* frontend/projects/webapp/src/app/core/feedback ios/Pulpe/Shared/Components/FeedbackSheet.swift android/src/features/feedback` empty; `git diff origin/main --name-only -- backend-nest/supabase/migrations` lists only the new migration.
3. Root: `pnpm quality`, `pnpm test`, `pnpm deps:check`, `pnpm test:lexicon`, `pnpm test:migration-contract`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `ng test --include "**/privacy-policy.spec.ts"` green with Linear asserted in 4 languages (AC29) |
| 2 | AC28 per decision D2 |
| 3 | every command of task 3 green, outputs pasted in the report (AC30, AC31, AC33, AC34 local part; PR CI and Maestro smoke after push) |
