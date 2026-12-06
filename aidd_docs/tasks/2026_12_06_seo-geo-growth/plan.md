# SEO and AI-citation growth for pulpe.app

Source: treg rea-seo playbook of 2026-12-06 (BudgetHub.ch vs Pulpe, Switzerland).
Branch: `seo/geo-growth-2027`, one local commit per phase, no push.

## Findings that shape the plan

- `/de` has 396 Google impressions and 0 clicks. 311 of them are the bare query
  « pulpe » at position 7: in German « Pulpe » is a dictionary word (dental and fruit
  pulp), so no title rewrite turns that into clicks. `/de` needs non-brand German pages.
- AI answers cite comparison pages that open with the answer, show a priced table, a
  « pour qui » line, honest limits, a FAQ and a year. Pulpe's comparison is cited 11
  times but is half the length of BudgetHub's (38 citations).
- Pulpe is named in 0 of 18 answers about « sans connexion bancaire / sans abonnement /
  open source ». The repo has no LICENSE file although the README shows an MIT badge:
  « open source » copy waits on Maxime's choice (add the MIT file, or say « code source
  public »).
- BudgetHub's Excel template family brings ~30 % of its Google visits, German first.

## Phases

1. **AI-readability.** `robots.txt` names the AI search and user bots; `llms.txt` states
   free, no subscription, no ads, no bank connection, Swiss, public code, and lists the
   guides in every language; SoftwareApplication gains `isAccessibleForFree`; German
   home title and description name Switzerland and « kostenlos ».
2. **Multilingual guide plumbing.** Italian guide section (`/it/guida-budget/<slug>`),
   translation links between FR/DE/IT versions of the same guide (hreflang in metadata
   and sitemap), language-aware related links.
3. **Comparison refresh.** « Meilleure app de budget en Suisse : comparatif 2027 » with
   ~10 apps, prices checked on each official site and sourced, « idéal pour », limits,
   FAQ; same page in German (refresh) and Italian (new), linked together.
4. **Criteria pages.** « App de budget sans connexion bancaire » and the open-source or
   public-code page, FR + DE, answer first, table, FAQ.
5. **Free Swiss yearly budget template.** One `.xlsx` (12 months, Swiss irregular
   expenses, formulas, no invented amounts) in DE/FR/IT with a landing page per language.
6. **German guides.** Adapt « comment faire son budget », « exemple de budget mensuel »
   and « combien épargner » into Swiss German pages.
7. **Checks and report.** `pnpm quality`, landing build, browser pass (desktop + 390 px,
   each language), final French report with outreach drafts and the baseline.

## Acceptance criteria

- Every new page is in the sitemap, has one H1, the answer in its first paragraph, a
  FAQ with FAQPage JSON-LD, a visible updated date, and renders its text without JS.
- Translated guides list each other as hreflang alternates; untranslated ones list none.
- Each competitor fact on a page comes from that app's own site; unverifiable facts are
  left out.
- `pnpm quality` and the landing build pass on the final HEAD.

## Out of scope (Maxime only)

Push, PR, deploy, directory sign-ups (G2, AlternativeTo, Product Hunt), outreach mails,
Search Console indexing requests, adding a licence without his go.
