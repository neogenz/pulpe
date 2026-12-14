# Review: Explain the budget behind the Matterhorn trail

- Rounds: 2
- Started: 2026-12-12

## Round 1 · r-0ea9

- Date: 2026-12-12
- By: Independent reviewer
- Diff: `04573938bf006a4a6cce09adff9d89bf51d1a792...50c9a6a29c2a08acf0753091242d6ef639f3cff0`
- Axes: code, functional, relevancy
- Verdict: approve
- Score: 4/4 met, 0 unmet, 0 unverified at runtime, 0 out of the diff

### Criteria

- [x] A usual 1’400 CHF leaves 500 CHF after 900 CHF in July taxes. The browser run for `50c9a6a29` recorded the starting amount before July at widths of 320, 390 and 1440 px.
- [x] A 1’200 CHF December expense leaves 200 CHF. The same run showed the cost and balance together at all three widths.
- [x] The three steps lead to a separate iPhone budget. Its caption precedes the screenshot, which shows 1’289.50 CHF and five entries to check (`landing/components/sections/HowItWorks.tsx:42`).
- [x] The navigation capsule, parallax and reduced motion passed in 76 layouts each in Chromium, WebKit and Firefox. Five browser profiles confirmed the demo and signup destinations, including the iPhone store link.

### Findings

- `landing/app/accessibility.test.tsx:357` The two cost checks still pass in all four languages when both costs move back inside the desktop labels. The compact layout would then hide the costs and show only the balances. Check the amounts again after excluding the `hero-long` spans. (minor, frontend)

## Round 2 · r-d25b

- Date: 2026-12-12
- By: Independent reviewer
- Diff: `04573938bf006a4a6cce09adff9d89bf51d1a792...2904fb7758c0f31f073f5d5ea4ecf716f1f14825`
- Axes: code
- Verdict: approve
- Score: not scored

The old test passed when costs appeared only in the wide labels. The new test failed for both the wide-only and compact-only versions and passed when both formats shared the amounts. All 157 landing tests passed.
