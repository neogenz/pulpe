---
status: done
---

# Instruction: Connect the annual example to everyday use

## Architecture projection

```txt
landing/
  components/sections/HeroMountain.tsx   Show the usual amount and both costs from yearPlan
  components/sections/HowItWorks.tsx     Pair the three steps with the existing iPhone capture
  components/pages/Home.tsx              Render the closing invitation once
  content/dictionaries/{fr,de,en,it}.ts  Keep the same meaning across the four locales
  app/accessibility.test.tsx             Check the amounts, reading order and product copy
  DESIGN.md                              Document the presentation of the example
```

## User Journey

```mermaid
flowchart TD
  A[Read the monthly allowance] --> B[Compare July and December]
  B --> C[Read the three steps and inspect the current month]
  C --> D[Read the creator's note and start a budget]
```

## Test Scope

```mermaid
journey
  section Setup
    Run the landing locally => home responds: 5: cli
  section Happy path
    Open home => usual amount and two expenses explain both balances: 5: browser
    Follow the setup link => three steps and a separate daily example appear: 5: browser
    Read the creator section => public code and signup links remain available: 5: browser
  section Edge case - Narrow phone
    At 320 pixels => read the pins => no clipping or collisions: 5: browser
  section Edge case - Local currency
    Euro locale => load the trail => all five values use euros: 5: browser
  section Edge case - Reduced motion
    Motion reduced => open home => the finished trail is visible: 5: browser
```

## Wireframe

```txt
┌──────────────────────────────┐
│ 1 Navigation, promise, links │
│ 2 Trail with three markers   │
│ 3 Reader reviews             │
│ 4 Steps   │ Caption + phone  │
│ 5 Creator, invitation, links │
└──────────────────────────────┘
```

1. The introduction identifies the annual budget.
2. The three markers explain a typical month and two exceptions.
3. Existing reviews provide first-hand accounts.
4. The steps precede the phone on narrow screens so the new example has context.
5. The founder explains the project before the final invitation.

## Tasks to do

### `1)` Make the monthly projection and actual spending distinct

1. Use the shared amounts and visitor currency on both layouts.
2. Explain reuse, one-off expenses, savings goals and manual checking in three steps.
3. Identify the iPhone example and retain the founder's story and source link.
4. Verify the five sections, four locales, seasonal layouts and existing links.

## Test acceptance criteria

| Task | Acceptance criteria |
| --- | --- |
| 1 | A usual 1,400 less 900 in July leaves 500. A 1,200 December expense leaves 200. The screen shows a separate budget. The capsule, parallax, demo, signup and reduced motion still work. |
