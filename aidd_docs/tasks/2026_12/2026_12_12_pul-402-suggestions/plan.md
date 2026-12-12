---
objective: "Un utilisateur connecté (hors démo) envoie une idée, un problème ou une question depuis le web, iOS ou Android ; le message est enregistré dans Supabase et devient un ticket Linear en Triage de PUL quand la clé est présente."
status: pending
---

# Plan: PUL-402 « Une idée ? Un souci ? »

Source: Linear PUL-402 (spec, section 7 rules, AC1-AC35)

## Phases

| #   | Phase | File | Depends on |
| --- | ----- | ---- | ---------- |
| 1   | Contrat partagé, table `user_suggestion`, route `POST /suggestions` | [`phase-1.md`](./phase-1.md) | none |
| 2   | Web : entrée du menu et formulaire | [`phase-2.md`](./phase-2.md) | 1 |
| 3   | iOS : ligne de « Aide » et feuille | [`phase-3.md`](./phase-3.md) | 1 |
| 4   | Android : ligne du support et feuille | [`phase-4.md`](./phase-4.md) | 1 |
| 5   | Confidentialité, Nouveautés, contrôles transverses | [`phase-5.md`](./phase-5.md) | 1, 2, 3, 4 |

## External sources

| URL | What it settled |
| --- | --------------- |
| https://linear.app/developers/graphql | Personal API key goes raw in `Authorization` (no `Bearer`); `POST https://api.linear.app/graphql`; `issueCreate(input)` returns `success` and `issue` |
| https://linear.app/docs/api-and-webhooks | Keys can be scoped to a team and to issue creation |

## Impact

| Category | Verdict and evidence | Handled in |
| -------- | -------------------- | ---------- |
| runtime | Linear API reachable only with `LINEAR_API_KEY` on Railway production (Maxime); without it the backend stores and skips the ticket (AC10). Real ticket unverified until AC35 | 1, AC35 by Maxime |
| runtime | Backend has no PostHog error capture today (`grep captureException backend-nest/src` is empty; `POSTHOG_API_KEY` is a personal key for person deletion, not a project token) | 1, decision D1 |
| runtime | Manual actions for Maxime: `LINEAR_API_KEY` and `POSTHOG_PROJECT_TOKEN` on Railway production; AC35 on preview | none (outside the repo) |
| runtime | Diagnostics off stops `suggestion_sent`: web `core/analytics/analytics.ts:56`, iOS `AnalyticsService.swift:135` `guard isEventCapturingEnabled`, Android SDK opt-out in `core/observability/analytics.ts` (observed in code, not run) | 2, 3, 4 |
| runtime | iOS turns a Nest error body into `.serverError` and loses the 429 status (`APIClient.statusCodeError`, `APIError.codeMapping`): the daily-limit code must be mapped | 3 |
| regression | Web menu: `page-tour-button` moves above « Paramètres » so the new entry sits between « Paramètres » and « À propos » (AC13); no e2e asserts the old order | 2 |
| regression | Android « Donner mon avis » and « Noter Pulpe » had no test; phase 4 adds one | 4 |
| regression | Star rating feedback untouched: tests in `backend-nest/src/modules/feedback`, `feedback-dialog.spec.ts`, `FeedbackViewModelTests`, `FeedbackUITests`, `feedback-sheet.spec.tsx`; risk low (new files, only `AccountView.swift`, `settings/index.tsx`, `main-layout.ts` gain a row); no safety-net phase | 2, 3, 4, 5 |
| regression | `AnalyticsServiceTests` asserts the exact set of event names: adding `suggestion_sent` needs both sides | 1 |
| architecture | New hexagonal module `suggestion/` beside `feedback/` (ports for repository, Linear, error reporter, clock). Writes as the user under RLS; count and ticket number with the service role because clients get no SELECT/UPDATE | 1 |
| documentation | `backend-nest/supabase/tests/README.md` row; privacy notice (web page opened by iOS and Android, landing short page); `.env.example`; `ANALYTICS_EVENTS` JSDoc | 1, 5 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `CLAUDE.md` critical rules: generate `database.types.ts`, never destructive Supabase on a linked DB | new table |
| `.claude/rules/05-workflows-and-processes/posthog-events.md` | `suggestion_sent` in `ANALYTICS_EVENTS` and `AnalyticsEvent.swift`, no free text |
| `import * as z from 'zod'`, one schema per endpoint, `strictObject` | shared contract |
| Lexicon: no « transaction », tutoiement, fr/en/de/it complete | AC26 |
| `ios/CLAUDE.md`: `xcodegen --use-cache`, dedicated « Pulpe Tests » simulator, check the executed test count | iOS phase |
| Migration contract: `REVOKE` forbidden in expand | migration is `contract` + `safe-after v0.67.0` |

## Decisions

| Decision | Why |
| -------- | --- |
| D1 (decided 2026-12-12, after a detour through « log only ») — Linear failure is logged at error level AND reported through a port `captureException` whose adapter POSTs a `$exception` event to PostHog's capture API with `fetch` and a new optional `POSTHOG_PROJECT_TOKEN` (public `phc_` token, same as the web), disabled without it | Ticket asks for PostHog; the backend has no capture today; no new dependency; Maxime adds one Railway variable. A revoked or expired Linear key silently stops every ticket: PostHog Error Tracking is read daily and can alert, Railway logs are not |
| D2 (approved 2026-12-12) — AC28 checked at the release that ships the module: `/release` builds « Nouveautés » from `feat:` commits; this PR writes none of `releases.json`, `releases-data.ts`, `whats-new-releases.ts` | Those files are keyed by the shipping version, owned by `/release`, and its single-commit invariant forbids pre-filling |
| Daily limit counted then inserted without lock | Two parallel requests at count 4 can give 6 rows; one extra message is harmless, a lock costs an RPC |
| Row id generated by the backend (`randomUUID`) | Insert under RLS cannot return the row without a SELECT grant |
