import { beforeEach, describe, expect, it } from 'vitest';
import { LOCALE_ID, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { Asset, SeparatedAccountMovements } from 'pulpe-shared';

import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  buildComparison,
  money,
  ReconcileCompareStep,
  suggestionList,
  type ComparisonInput,
} from './reconcile-compare-step';

const ASSURANCE = createMockBudgetLine({
  id: 'line-assurance',
  name: 'Assurance',
  amount: 100,
});
const ESSENCE = createMockTransaction({
  id: 'tx-essence',
  name: 'Essence',
  amount: 60,
  transactionDate: '2026-11-18T10:00:00+01:00',
});
// Left aside by the default input: a second check of the month closes what Essence leaves.
const PHARMACIE = createMockTransaction({
  id: 'tx-pharmacie',
  name: 'Pharmacie',
  amount: 40,
  transactionDate: '2026-11-19T10:00:00+01:00',
});

// Pulpe holds 1 050.00 checked, the accounts 950.00: 100.00 to find.
function input(overrides: Partial<ComparisonInput> = {}): ComparisonInput {
  return {
    onAccountsCents: 95_000,
    chosen: [],
    offered: [],
    separatedAccounts: [],
    earlier: [],
    period: { month: 11, year: 2026 },
    currency: 'CHF',
    realizedBalance: 1050,
    available: 900,
    budgetLines: [ASSURANCE],
    transactions: [ESSENCE],
    comparedBefore: null,
    realizedBefore: null,
    isDismissed: false,
    isOnList: false,
    touched: [],
    isShowingOthers: false,
    payDayOfMonth: null,
    today: new Date(2026, 10, 23),
    ...overrides,
  };
}

// PUL-391: the bank holds 25 000.00, Pulpe has 5 000.00 checked, and Chantier
// Dupont (20 000.00) sits on the same bank account.
const CHANTIER = {
  id: 'chantier',
  name: 'Chantier Dupont',
  currency: 'CHF',
  direction: 'own',
  inPulpe: false,
  separatedFromBudget: true,
  archivedAt: null,
  latestValue: 20_000,
  recordedValue: 20_000,
  latestRecordedAt: '2026-11-01T08:00:00.000Z',
} as Asset;
const COMMUN = {
  ...CHANTIER,
  id: 'commun',
  name: 'Compte commun',
  latestValue: 3_000,
  recordedValue: 3_000,
} as Asset;
const CARRELEUR = createMockTransaction({
  id: 'tx-carreleur',
  name: 'Carreleur',
  amount: 3_000,
  kind: 'expense',
  accountId: 'chantier',
  checkedAt: null,
  transactionDate: '2026-11-20T10:00:00+01:00',
});
const COMMUN_COURSES = createMockTransaction({
  id: 'tx-courses',
  name: 'Courses',
  amount: 3_000,
  kind: 'expense',
  accountId: 'commun',
  checkedAt: null,
  transactionDate: '2026-11-20T10:00:00+01:00',
});
const sections = (...transactions: (typeof CARRELEUR)[]) =>
  [CHANTIER, COMMUN].map((account) => ({
    accountId: account.id,
    accountName: account.name,
    budgetLines: [],
    transactions: transactions.filter((t) => t.accountId === account.id),
  }));
const SEPARATED = {
  budgetLines: [],
  transactions: [],
  realizedBalance: 5_000,
  available: 5_000,
} as const;

// Accounts 6 000.00 above Pulpe: no expense of the month can explain money that came in.
const SIX_THOUSAND_MORE = { onAccountsCents: 705_000 };

describe('suggestionList', () => {
  const row = (id: string, checked = false) => ({
    id,
    source: 'transaction' as const,
    kind: 'expense' as const,
    name: id,
    amount: 10,
    date: null,
    settles: false,
    month: null,
    checked,
  });
  const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

  it('should keep a touched row at its place and fill the others in order', () => {
    const list = suggestionList(
      [row('a'), row('c'), row('d')],
      [{ row: row('b', true), index: 1 }],
    );

    expect(ids(list)).toEqual(['a', 'b', 'c', 'd']);
    expect(list[1].checked).toBe(true);
  });

  it('should list a touched row once even when it is ranked again unchecked', () => {
    const list = suggestionList(
      [row('a'), row('b'), row('c')],
      [{ row: row('b'), index: 2 }],
    );

    expect(ids(list)).toEqual(['a', 'c', 'b']);
  });

  it('should keep an unchecked touched row when nothing else is ranked', () => {
    expect(ids(suggestionList([], [{ row: row('a'), index: 3 }]))).toEqual([
      'a',
    ]);
  });
});

describe('buildComparison', () => {
  it('should never list an item checked before the comparison opened', () => {
    const view = buildComparison(
      input({
        transactions: [{ ...ESSENCE, checkedAt: '2026-11-19T10:00:00Z' }],
      }),
    );

    expect(view.suggestions.map(({ name }) => name)).toEqual(['Assurance']);
  });

  it('should stay on the list while on it, whatever the gap', () => {
    const touched = [
      {
        row: buildComparison(input()).suggestions[1],
        index: 1,
      },
    ];
    const view = buildComparison(
      input({
        onAccountsCents: 105_000,
        transactions: [{ ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' }],
        isOnList: true,
        touched,
      }),
    );

    expect(view.gap).toBe(0);
    expect(view.screen).toBe('suggestions');
    expect(view.suggestions.find((r) => r.id === 'tx-essence')?.checked).toBe(
      true,
    );
  });

  it('should rank the month items that close a gap of 100.00', () => {
    const view = buildComparison(input());

    expect(view.gap).toBe(-100);
    expect(view.screen).toBe('suggestions');
    expect(
      view.suggestions.map(({ name, source, settles }) => ({
        name,
        source,
        settles,
      })),
    ).toEqual([
      { name: 'Assurance', source: 'budgetLine', settles: true },
      { name: 'Essence', source: 'transaction', settles: false },
    ]);
    expect(view.othersCount).toBe(0);
  });

  // The link opens the budget on « À pointer », which hides a checked prévision
  // with its movements, and a goal withdrawal once realized: it counts only what shows there.
  it('should count only the items the budget shows under « À pointer »', () => {
    const loyer = createMockBudgetLine({
      id: 'line-loyer',
      name: 'Loyer',
      amount: 100,
      checkedAt: '2026-11-02T10:00:00Z',
    });
    const withdrawal = createMockBudgetLine({
      id: 'line-withdrawal',
      name: 'Retrait voyage',
      amount: 500,
      kind: 'income',
      sourceSavingsGoalId: 'goal-1',
    });
    const view = buildComparison(
      input({
        // Accounts above Pulpe: no expense is suggested, every item is an « other ».
        onAccountsCents: 120_000,
        budgetLines: [ASSURANCE, loyer, withdrawal],
        transactions: [
          ESSENCE,
          createMockTransaction({
            id: 'tx-loyer',
            budgetLineId: loyer.id,
            name: 'Loyer',
            amount: 120,
          }),
          createMockTransaction({
            id: 'tx-withdrawal',
            budgetLineId: withdrawal.id,
            name: 'Retrait voyage',
            amount: 500,
            kind: 'income',
            checkedAt: '2026-11-03T10:00:00Z',
          }),
        ],
      }),
    );

    expect(view.suggestions).toEqual([]);
    // Assurance and Essence: the 120 on the checked Loyer and the realized withdrawal stay hidden.
    expect(view.othersCount).toBe(2);
  });

  it('should list the other items to check after the suggestions once « Voir les autres » is pressed', () => {
    const view = buildComparison(
      input({ onAccountsCents: 120_000, isShowingOthers: true }),
    );

    expect(view.suggestions.map((row) => row.id).sort()).toEqual(
      [ASSURANCE.id, ESSENCE.id].sort(),
    );
    expect(view.suggestions.every((row) => !row.checked && !row.settles)).toBe(
      true,
    );
    expect(view.othersCount).toBe(0);
    expect(view.screen).toBe(
      buildComparison(input({ onAccountsCents: 120_000 })).screen,
    );
  });

  it('should keep the figure before the first check and rank what is left', () => {
    const view = buildComparison(
      input({
        realizedBalance: 990,
        transactions: [
          { ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' },
          PHARMACIE,
        ],
        comparedBefore: 1050,
      }),
    );

    expect(view.gap).toBe(-40);
    expect(view.compared).toBe(990);
    expect(view.comparedBefore).toBe(1050);
    expect(
      view.suggestions.map(({ name, settles }) => [name, settles]),
    ).toEqual([['Pharmacie', true]]);
  });

  // Same rule as iOS `found(gap:totalCents:)`: accounts 1 000.00, Pulpe 950.00 before the checks.
  it.each([
    { compared: 1100, found: 0 }, // the gap grew from 50.00 to 100.00
    { compared: 980, found: 30 }, // the gap shrank from 50.00 to 20.00
  ])(
    'should count as found only what brought the gap nearer zero ($compared => $found)',
    ({ compared, found }) => {
      const view = buildComparison(
        input({
          onAccountsCents: 100_000,
          realizedBalance: compared,
          comparedBefore: 950,
        }),
      );

      expect(view.comparedBefore).toBe(950);
      expect(view.found).toBe(found);
    },
  );

  it('should rank a movement that closes the gap without highlighting an amount other than the gap', () => {
    const courses = createMockBudgetLine({
      id: 'line-courses',
      name: 'Courses',
      amount: 100,
      checkedAt: '2026-11-02T10:00:00Z',
    });
    const migros = createMockTransaction({
      id: 'tx-migros',
      name: 'Migros',
      amount: 120,
      budgetLineId: 'line-courses',
    });
    const view = buildComparison(
      input({
        onAccountsCents: 103_000,
        budgetLines: [courses],
        transactions: [migros],
      }),
    );

    expect(view.gap).toBe(-20);
    expect(
      view.suggestions.map(({ name, settles }) => [name, settles]),
    ).toEqual([['Migros', false]]);
  });

  it('should strike the realized balance only once a check moved it', () => {
    expect(
      buildComparison(input({ realizedBalance: 990, realizedBefore: 1050 }))
        .realizedBefore,
    ).toBe(1050);
    expect(
      buildComparison(input({ realizedBefore: 1050 })).realizedBefore,
    ).toBeNull();
  });

  it('should tell a saving among the shown suggestions, whatever its source', () => {
    const epargne = createMockBudgetLine({
      id: 'line-epargne',
      name: 'Épargne',
      amount: 100,
      kind: 'saving',
    });
    const pilier = createMockTransaction({
      id: 'tx-pilier',
      name: 'Pilier 3a',
      amount: 40,
      kind: 'saving',
    });
    const movement = buildComparison(
      input({ budgetLines: [], transactions: [pilier] }),
    );

    expect(buildComparison(input()).hasSaving).toBe(false);
    expect(buildComparison(input({ budgetLines: [epargne] })).hasSaving).toBe(
      true,
    );
    // 300.00 would cross the 100.00 gap: not shown, so not spoken of.
    expect(
      buildComparison(input({ budgetLines: [{ ...epargne, amount: 300 }] }))
        .hasSaving,
    ).toBe(false);
    expect(movement.hasSaving).toBe(true);
    expect(movement.suggestions[0]).toMatchObject({
      source: 'transaction',
      kind: 'saving',
    });
  });

  it('should end on matched with what is still planned and the month to spend', () => {
    const view = buildComparison(input({ onAccountsCents: 105_000 }));

    expect(view.screen).toBe('matched');
    expect(view.matched).toEqual({
      stillPlanned: -150,
      remaining: 900,
    });
  });

  // Pay day 25: the period ends on the 24th, so the 23rd leaves 2 days and the 19th leaves 6.
  it('should say the salary may be early only within 5 days of a pay day other than 1', () => {
    const screen = (overrides: Partial<ComparisonInput>) =>
      buildComparison(input({ ...SIX_THOUSAND_MORE, ...overrides }));

    const early = screen({ payDayOfMonth: 25 });
    expect(early.screen).toBe('salaryEarly');
    expect(early.nextPayDay).toBe(25);
    expect(
      screen({ payDayOfMonth: 25, today: new Date(2026, 10, 19) }).screen,
    ).toBe('moreOnAccounts');
    expect(screen({ payDayOfMonth: null }).screen).toBe('moreOnAccounts');
    expect(
      screen({ payDayOfMonth: 1, today: new Date(2026, 10, 28) }).screen,
    ).toBe('moreOnAccounts');
  });

  // Pay day 31: March starts on 28 February, which is also where February ends.
  it('should count to the next period start in February with a pay day of 31', () => {
    const february = (day: number) =>
      buildComparison(
        input({
          ...SIX_THOUSAND_MORE,
          payDayOfMonth: 31,
          today: new Date(2026, 1, day),
        }),
      );

    for (const day of [23, 26]) {
      expect(february(day)).toMatchObject({
        screen: 'salaryEarly',
        nextPayDay: 28,
      });
    }
    expect(february(22).screen).toBe('moreOnAccounts');
    // The 28th is pay day itself: nothing to wait for.
    expect(february(28).screen).toBe('moreOnAccounts');
  });

  it('should pick the small or the large gap once the suggestions are dismissed', () => {
    const small = buildComparison(
      input({ onAccountsCents: 104_760, isDismissed: true }),
    );
    const large = buildComparison(
      input({ onAccountsCents: 93_000, isDismissed: true }),
    );

    expect(small.screen).toBe('smallGap');
    expect(small.note).toEqual({ before: 900, after: 897.6 });
    expect(large.screen).toBe('largeGap');
    expect(large.note).toEqual({ before: 900, after: 780 });
  });
});

describe('buildComparison with separated accounts', () => {
  it('should take the chosen account off the bank total and find no gap (CA3)', () => {
    const view = buildComparison(
      input({ ...SEPARATED, onAccountsCents: 2_500_000, chosen: [CHANTIER] }),
    );

    expect(view.onAccounts).toBe(25_000);
    expect(view.deductions).toEqual([
      { accountId: 'chantier', name: 'Chantier Dupont', value: 20_000 },
    ]);
    expect(view.forBudget).toBe(5_000);
    expect(view.gap).toBe(0);
    expect(view.screen).toBe('matched');
    expect(view.realized).toBe(5_000);
  });

  it('should move the gap with a second account, then back when it is dropped (CA4)', () => {
    const base = { ...SEPARATED, onAccountsCents: 2_500_000 };
    const both = buildComparison(
      input({ ...base, chosen: [CHANTIER, COMMUN] }),
    );
    const dropped = buildComparison(input({ ...base, chosen: [CHANTIER] }));

    expect(both.forBudget).toBe(2_000);
    expect(both.gap).toBe(-3_000);
    expect(dropped.forBudget).toBe(5_000);
    expect(dropped.gap).toBe(0);
  });

  it('should offer a chosen account movement, never the one of an account not chosen (CA8)', () => {
    const view = buildComparison(
      input({
        ...SEPARATED,
        onAccountsCents: 2_200_000,
        chosen: [CHANTIER],
        separatedAccounts: sections(CARRELEUR, COMMUN_COURSES),
      }),
    );

    expect(view.gap).toBe(-3_000);
    expect(view.suggestions.map(({ name }) => name)).toEqual(['Carreleur']);
    expect(view.suggestions[0].settles).toBe(true);
    expect(view.othersCount).toBe(0);
  });

  it('should settle once the movement is pointed and the value read again (CA5, CA8)', () => {
    const view = buildComparison(
      input({
        ...SEPARATED,
        onAccountsCents: 2_200_000,
        chosen: [{ ...CHANTIER, latestValue: 17_000 } as Asset],
        separatedAccounts: sections({ ...CARRELEUR, checkedAt: '2026-11-21' }),
      }),
    );

    expect(view.gap).toBe(0);
    expect(view.deductions[0].value).toBe(17_000);
  });

  it('should not list a goal withdrawal already consumed by a pointed income of a chosen account', () => {
    const withdrawal = createMockBudgetLine({
      id: 'line-withdrawal',
      name: 'Retrait voyage',
      amount: 500,
      kind: 'income',
      accountId: CHANTIER.id,
      sourceSavingsGoalId: 'goal-1',
    });
    const view = buildComparison(
      input({
        ...SEPARATED,
        onAccountsCents: 2_500_000,
        chosen: [CHANTIER],
        separatedAccounts: [
          {
            accountId: CHANTIER.id,
            accountName: CHANTIER.name,
            budgetLines: [withdrawal],
            transactions: [
              createMockTransaction({
                id: 'tx-withdrawal',
                budgetLineId: withdrawal.id,
                accountId: CHANTIER.id,
                amount: 500,
                kind: 'income',
                checkedAt: '2026-11-03T10:00:00Z',
              }),
            ],
          },
        ],
      }),
    );

    expect(view.othersCount).toBe(0);
  });

  it("should keep today's comparison with no account chosen", () => {
    const view = buildComparison(
      input({ separatedAccounts: sections(CARRELEUR) }),
    );

    expect(view.deductions).toEqual([]);
    expect(view.forBudget).toBe(view.onAccounts);
    expect(view.suggestions.map(({ name }) => name)).toEqual([
      'Assurance',
      'Essence',
    ]);
  });
});

describe('ReconcileCompareStep', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: LOCALE_ID, useValue: 'fr-CH' },
      ],
    });
  });

  async function render(
    comparisonInput: ComparisonInput,
    inputs: Record<string, unknown> = {},
  ) {
    const fixture = TestBed.createComponent(ReconcileCompareStep);
    fixture.componentRef.setInput(
      'comparison',
      buildComparison(comparisonInput),
    );
    fixture.componentRef.setInput('currency', 'CHF');
    fixture.componentRef.setInput('hasOwe', false);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const text = (id: string) =>
      Array.from(host.querySelectorAll(`[data-testid="${id}"]`), (element) =>
        element.textContent?.replace(/[ \n\t]+/g, ' ').trim(),
      );
    return { host, text };
  }

  it('should title the gap and name where each suggestion comes from', async () => {
    const { host, text } = await render(input());

    expect(text('reconcile-step-heading')).toEqual([
      'Tes comptes ont 100.00 CHF de moins que Pulpe',
    ]);
    expect(text('reconcile-suggestion-detail')).toEqual([
      'Prévue ce mois',
      '18 nov.',
    ]);
    const amounts = host.querySelectorAll(
      '[data-testid="reconcile-suggestion-amount"]',
    );
    expect(amounts[0].classList).toContain('bg-primary-container');
    expect(amounts[1].classList).not.toContain('bg-primary-container');
    expect(host.querySelector('[data-testid="reconcile-found"]')).toBeNull();
    expect(host.textContent).toContain(
      "Pointe les dépenses que tu vois dans l'app de ta banque.",
    );
  });

  it('should ask for incomes when the accounts hold more, and turn the small gap example around', async () => {
    const salaire = createMockBudgetLine({
      id: 'line-salaire',
      name: 'Salaire',
      amount: 100,
      kind: 'income',
    });
    const more = await render(
      input({ onAccountsCents: 115_000, budgetLines: [salaire] }),
    );
    expect(more.host.textContent).toContain(
      "Pointe les revenus que tu vois dans l'app de ta banque.",
    );

    const small = await render(
      input({ onAccountsCents: 105_240, isDismissed: true }),
    );
    expect(small.text('reconcile-small-gap')[0]).toContain(
      'Café · payé 3.00 · noté 3.80',
    );
  });

  // « Masquer les montants » blurs every `.ph-no-capture`: the words must stay readable.
  it('should mask the amount of the heading, never its words', async () => {
    const gap = await render(input());
    const masked = (host: HTMLElement) =>
      Array.from(
        host.querySelectorAll(
          '[data-testid="reconcile-step-heading"] .ph-no-capture',
        ),
        (element) => element.textContent,
      );

    expect(masked(gap.host)).toEqual([money(100, 'CHF')]);
    expect(
      gap.host.querySelector('[data-testid="reconcile-step-heading"]')
        ?.classList,
    ).not.toContain('ph-no-capture');

    const matched = await render(input({ onAccountsCents: 105_000 }));
    expect(masked(matched.host)).toEqual([]);
  });

  // A keyboard user keeps their place: a touched row stays under the focus, checked or not.
  it('should keep the focus on a row after it is checked and unchecked', async () => {
    const fixture = TestBed.createComponent(ReconcileCompareStep);
    const checked: string[] = [];
    fixture.componentInstance.check.subscribe((row) => checked.push(row.id));
    fixture.componentInstance.uncheck.subscribe((row) =>
      checked.push(`un-${row.id}`),
    );
    const first = buildComparison(input());
    fixture.componentRef.setInput('comparison', first);
    fixture.componentRef.setInput('currency', 'CHF');
    fixture.componentRef.setInput('hasOwe', false);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const rows = () =>
      Array.from(
        host.querySelectorAll<HTMLElement>(
          '[data-testid="reconcile-suggestion"]',
        ),
      );
    const essenceAt = rows().findIndex((row) =>
      row.textContent?.includes('Essence'),
    );
    rows()[essenceAt].focus();
    rows()[essenceAt].click();
    expect(checked).toEqual(['tx-essence']);

    const touched = [{ row: first.suggestions[essenceAt], index: essenceAt }];
    fixture.componentRef.setInput(
      'comparison',
      buildComparison(
        input({
          realizedBalance: 1110,
          transactions: [{ ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' }],
          comparedBefore: 1050,
          isOnList: true,
          touched,
        }),
      ),
    );
    await fixture.whenStable();

    expect(rows()[essenceAt].getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(rows()[essenceAt]);

    rows()[essenceAt].click();
    expect(checked).toEqual(['tx-essence', 'un-tx-essence']);
    expect(document.activeElement).toBe(rows()[essenceAt]);
  });

  it('should keep a touched row out of the click while a write is out', async () => {
    const fixture = TestBed.createComponent(ReconcileCompareStep);
    let emitted = 0;
    fixture.componentInstance.check.subscribe(() => emitted++);
    fixture.componentRef.setInput('comparison', buildComparison(input()));
    fixture.componentRef.setInput('currency', 'CHF');
    fixture.componentRef.setInput('hasOwe', false);
    fixture.componentRef.setInput('isBusy', true);
    await fixture.whenStable();

    (
      fixture.nativeElement.querySelector(
        '[data-testid="reconcile-suggestion"]',
      ) as HTMLElement
    ).click();

    expect(emitted).toBe(0);
  });

  // posthog-privacy: wrap the amount, never the label or the sentence around it.
  it('should mask each amount of step 2, never its labels or sentences', async () => {
    const masked = (host: HTMLElement, scope: string) =>
      Array.from(
        host.querySelectorAll(`[data-testid="${scope}"] .ph-no-capture`),
        (element) => element.textContent?.trim(),
      );
    const unmasked = (host: HTMLElement, selector: string) =>
      Array.from(host.querySelectorAll(selector)).every(
        (element) => element.closest('.ph-no-capture') === null,
      );

    const figures = await render(
      input({
        realizedBalance: 990,
        transactions: [],
        comparedBefore: 1050,
        realizedBefore: 1050,
      }),
    );
    // The old figure twice: struck on screen, then read out after the new one.
    expect(masked(figures.host, 'reconcile-figures')).toEqual(
      [950, 1050, 990, 1050, 60].map((amount) => money(amount, 'CHF')),
    );
    expect(unmasked(figures.host, '[data-testid="reconcile-figures"] dt')).toBe(
      true,
    );
    expect(unmasked(figures.host, '[data-testid="reconcile-found"]')).toBe(
      true,
    );

    const matched = await render(input({ onAccountsCents: 105_000 }));
    expect(masked(matched.host, 'reconcile-matched')).toHaveLength(3);
    expect(unmasked(matched.host, '[data-testid="reconcile-matched"] dt')).toBe(
      true,
    );

    const large = await render(
      input({ onAccountsCents: 93_000, isDismissed: true }),
    );
    expect(masked(large.host, 'reconcile-large-gap')).toHaveLength(1);
    expect(masked(large.host, 'reconcile-large-gap')[0]).toContain('120.00');
    expect(unmasked(large.host, '[data-testid="reconcile-large-gap"]')).toBe(
      true,
    );
  });

  it('should strike the figure before the checks and show what they found', async () => {
    const { text } = await render(
      input({
        realizedBalance: 990,
        transactions: [],
        comparedBefore: 1050,
        realizedBefore: 1050,
      }),
    );

    expect(text('reconcile-compared-before')).toEqual(['1’050.00 CHF']);
    expect(text('reconcile-found')).toEqual(['60.00 CHF trouvés']);
    expect(text('reconcile-step-heading')[0]).toContain('40.00');
  });

  // A screen reader hears « 990.00 CHF au lieu de 1 050.00 CHF », never two bare amounts.
  it('should read the old figure after the new one, as « au lieu de »', async () => {
    const { host, text } = await render(
      input({
        realizedBalance: 990,
        transactions: [],
        comparedBefore: 1050,
        realizedBefore: 1050,
      }),
    );
    const instead = host.querySelector(
      '[data-testid="reconcile-compared-instead"]',
    );

    expect(
      host
        .querySelector('[data-testid="reconcile-compared-before"]')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(instead?.classList).toContain('sr-only');
    expect(text('reconcile-compared-instead')).toEqual([
      `au lieu de ${money(1050, 'CHF')}`,
    ]);
    expect(instead?.querySelector('.ph-no-capture')?.textContent).toBe(
      money(1050, 'CHF'),
    );
    expect(
      host
        .querySelector('[data-testid="reconcile-compared"]')
        ?.compareDocumentPosition(instead as Node),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect((await render(input())).text('reconcile-compared-instead')).toEqual(
      [],
    );
  });

  it('should speak of card purchases and offer to remove « Je dois » when one is listed', async () => {
    const { host, text } = await render(input(), {
      hasOwe: true,
      oweTotal: 800,
    });

    expect(text('reconcile-remove-owe-button')).toEqual([
      'Retirer « Je dois 800.00 CHF »',
    ]);
    // Only the amount is masked, inside one inline run: the button's flex
    // layout would otherwise drop the space before it.
    const masked = host.querySelector(
      '[data-testid="reconcile-remove-owe-button"] .ph-no-capture',
    );
    expect(masked?.textContent).toBe(money(800, 'CHF'));
    expect(masked?.parentElement?.textContent).toBe(
      text('reconcile-remove-owe-button')[0],
    );
  });

  it('should title matched alone, with no sentence under it', async () => {
    const { host, text } = await render(input({ onAccountsCents: 105_000 }));

    expect(text('reconcile-step-heading')).toEqual(['Pareil des deux côtés']);
    expect(host.querySelector('[data-testid="reconcile-figures"]')).toBeNull();
    expect(text('reconcile-matched')[0]).toContain('Encore prévu −150.00');
    expect(text('reconcile-matched')[0]).toContain('À dépenser ce mois 900.00');
  });

  // Accounts 1 020.00 = 1 020.00 checked; 700.00 left to spend.
  it('should start the matched card from the accounts figure, unsigned', async () => {
    const { host } = await render(
      input({
        onAccountsCents: 102_000,
        realizedBalance: 1020,
        available: 700,
      }),
    );

    expect(
      Array.from(
        host.querySelectorAll('[data-testid="reconcile-matched"] > div'),
        (row) => [
          row.querySelector('dt')?.textContent?.trim(),
          row
            .querySelector('dd.ph-no-capture, dd .ph-no-capture')
            ?.textContent?.trim(),
        ],
      ),
    ).toEqual([
      ['Sur tes comptes', money(1020, 'CHF')],
      ['Encore prévu', `−${money(320, 'CHF')}`],
      ['À dépenser ce mois', money(700, 'CHF')],
    ]);
  });

  it('should speak of savings in the lead when one is suggested, unless a « Je dois » row is listed', async () => {
    const withSaving = input({
      budgetLines: [
        createMockBudgetLine({
          id: 'line-epargne',
          name: 'Épargne',
          amount: 100,
          kind: 'saving',
        }),
      ],
    });

    expect((await render(withSaving)).host.textContent).toContain(
      "Pointe les dépenses et l'épargne que tu vois dans l'app de ta banque.",
    );
    const card = await render(withSaving, { hasOwe: true });
    expect(card.host.textContent).toContain(
      'Pointe les achats faits avec ta carte.',
    );
    expect(card.host.textContent).not.toContain("l'épargne");
  });

  it('should show what is left to spend in green only when it is not negative', async () => {
    const toSpend = async (available: number) =>
      (await render(input({ onAccountsCents: 105_000, available }))).host
        .querySelector('[data-testid="reconcile-to-spend"]')
        ?.classList.value.split(' ');

    expect(await toSpend(0)).toContain('text-primary');
    const overspent = await toSpend(-50);
    expect(overspent).toContain('text-on-surface');
    expect(overspent).not.toContain('text-primary');
  });

  it('should keep every amount on one line', async () => {
    const { host } = await render(input());

    for (const amount of host.querySelectorAll(
      '[data-testid="reconcile-suggestion-amount"], [data-testid="reconcile-figures"] dd > *, [data-testid="reconcile-figures"] dd',
    )) {
      expect(amount.className + amount.textContent).toMatch(
        /whitespace-nowrap|\u00a0/,
      );
    }
    expect(host.textContent).not.toMatch(/\d CHF/);
  });
  it('should tell when to come back on pay day', async () => {
    const { text } = await render(
      input({ ...SIX_THOUSAND_MORE, payDayOfMonth: 25 }),
    );

    expect(text('reconcile-salary-early')).toEqual([
      'Ton salaire est arrivé en avance ? Reviens comparer le 25, jour de ta paie.',
    ]);
  });

  it('should ask about a card only while no « Je dois » row is listed, and send back to step 1', async () => {
    const fixture = TestBed.createComponent(ReconcileCompareStep);
    fixture.componentRef.setInput(
      'comparison',
      buildComparison(input({ onAccountsCents: 185_000 })),
    );
    fixture.componentRef.setInput('currency', 'CHF');
    fixture.componentRef.setInput('hasOwe', false);
    let addOwe = 0;
    fixture.componentInstance.addOwe.subscribe(() => (addOwe += 1));
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const card = () =>
      host.querySelector('[data-testid="reconcile-card-question"]');

    expect(card()?.textContent).toContain(
      'Tu as payé par carte de crédit, PayPal ou Klarna ?',
    );
    expect(
      host.querySelector('[data-testid="reconcile-large-gap"]')?.textContent,
    ).toContain('Tu vois +800.00');
    host
      .querySelector<HTMLElement>('[data-testid="reconcile-card-owe-button"]')
      ?.click();
    expect(addOwe).toBe(1);

    fixture.componentRef.setInput('hasOwe', true);
    await fixture.whenStable();
    expect(card()).toBeNull();
  });

  it('should read « À la banque », one « Dont » line per chosen account and « Pour ton budget » (CA3)', async () => {
    const { text } = await render(
      input({
        ...SEPARATED,
        onAccountsCents: 2_200_000,
        chosen: [CHANTIER],
        separatedAccounts: sections(CARRELEUR),
      }),
    );

    expect(text('reconcile-at-bank')).toEqual([money(22_000, 'CHF')]);
    expect(text('reconcile-deduction')).toEqual([`−${money(20_000, 'CHF')}`]);
    expect(text('reconcile-for-budget')).toEqual([money(2_000, 'CHF')]);
    expect(text('reconcile-figures')[0]).not.toContain('Sur tes comptes');
    expect(text('reconcile-figures')[0]).toContain('Dont Chantier Dupont');
  });

  it('should show the same lines in « Pareil des deux côtés », an overdraft added back', async () => {
    const overdrawn = { ...CHANTIER, latestValue: -500 } as Asset;
    const { text } = await render(
      input({
        ...SEPARATED,
        onAccountsCents: 450_000,
        chosen: [overdrawn],
      }),
    );

    expect(text('reconcile-step-heading')).toEqual(['Pareil des deux côtés']);
    expect(text('reconcile-deduction')).toEqual([`+${money(500, 'CHF')}`]);
    expect(text('reconcile-for-budget')).toEqual([money(5_000, 'CHF')]);
  });

  it('should write a negative « Pour ton budget » with the minus of the « Dont » lines', async () => {
    const { text } = await render(
      input({
        ...SEPARATED,
        onAccountsCents: 500_000,
        chosen: [CHANTIER],
      }),
    );

    expect(text('reconcile-for-budget')).toEqual([`−${money(15_000, 'CHF')}`]);
  });

  it('should keep « Sur tes comptes » with no chosen account', async () => {
    const { host, text } = await render(input());

    expect(text('reconcile-figures')[0]).toContain('Sur tes comptes');
    expect(
      host.querySelector('[data-testid="reconcile-for-budget"]'),
    ).toBeNull();
  });
});

describe('the gap equals a separated account (PUL-391)', () => {
  const MORE_BY_CHANTIER = {
    ...SEPARATED,
    onAccountsCents: 2_500_000,
    offered: [CHANTIER, COMMUN],
  };

  it('should name the unchecked account worth exactly the gap, then nothing once chosen', () => {
    const open = buildComparison(input(MORE_BY_CHANTIER));
    const chosen = buildComparison(
      input({ ...MORE_BY_CHANTIER, chosen: [CHANTIER] }),
    );

    expect(open.gap).toBe(20_000);
    expect(open.gapMatches.map(({ name }) => name)).toEqual([
      'Chantier Dupont',
    ]);
    expect(chosen.gap).toBe(0);
    expect(chosen.gapMatches).toEqual([]);
  });

  it('should name nothing for another gap', () => {
    const view = buildComparison(
      input({ ...MORE_BY_CHANTIER, onAccountsCents: 2_600_000 }),
    );

    expect(view.gapMatches).toEqual([]);
  });

  describe('on screen', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          provideZonelessChangeDetection(),
          ...provideTranslocoForTest(),
          { provide: LOCALE_ID, useValue: 'fr-CH' },
        ],
      });
    });

    async function show(balanceRows: number) {
      const fixture = TestBed.createComponent(ReconcileCompareStep);
      fixture.componentRef.setInput(
        'comparison',
        buildComparison(input(MORE_BY_CHANTIER)),
      );
      fixture.componentRef.setInput('currency', 'CHF');
      fixture.componentRef.setInput('hasOwe', false);
      fixture.componentRef.setInput('balanceRows', balanceRows);
      const taken: string[] = [];
      fixture.componentInstance.takeGapMatch.subscribe((id) => taken.push(id));
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      document.body.append(host);
      return {
        host,
        taken,
        line: host
          .querySelector('[data-testid="reconcile-gap-match"]')
          ?.textContent?.replace(/[\s\u202f\u00a0]+/g, ' ')
          .trim(),
        button: host.querySelector<HTMLElement>(
          '[data-testid="reconcile-gap-match-button"]',
        ),
      };
    }

    it('should ask « sur ce compte ? » with one balance and offer to take it out', async () => {
      const view = await show(1);

      expect(view.line).toContain(
        'Chantier Dupont vaut 20’000.00 CHF : son argent est sur ce compte ? Oui, le retirer',
      );
      view.button?.click();
      expect(view.taken).toEqual(['chantier']);
    });

    it('should name its account to a screen reader and hand the focus to the heading once taken', async () => {
      const view = await show(1);
      const describedBy = view.button?.getAttribute('aria-describedby');

      expect(view.host.querySelector(`#${describedBy}`)?.textContent).toContain(
        'Chantier Dupont',
      );
      view.button?.click();
      expect(document.activeElement).toBe(
        view.host.querySelector('.step-heading'),
      );
      view.host.remove();
    });

    it('should ask « sur un de ces comptes ? » with several balances', async () => {
      const view = await show(2);

      expect(view.line).toContain('son argent est sur un de ces comptes ?');
    });
  });
});

describe('earlier months of a chosen account (PUL-391)', () => {
  const OCTOBER = (separatedAccounts: SeparatedAccountMovements[]) => [
    {
      budgetId: 'budget-october',
      month: 10,
      year: 2026,
      separatedAccounts,
    },
  ];
  const earlierInput = (overrides: Partial<ComparisonInput> = {}) =>
    input({
      ...SEPARATED,
      onAccountsCents: 2_200_000,
      chosen: [CHANTIER],
      offered: [CHANTIER, COMMUN],
      earlier: OCTOBER(sections(CARRELEUR)),
      ...overrides,
    });

  it('should propose the earlier unchecked movement of a chosen account with its month', () => {
    const view = buildComparison(earlierInput());

    expect(view.forBudget).toBe(2_000);
    expect(view.gap).toBe(-3_000);
    expect(
      view.suggestions.map(({ name, month }) => ({ name, month })),
    ).toEqual([{ name: 'Carreleur', month: { month: 10, year: 2026 } }]);
    expect(view.suggestions[0].settles).toBe(true);
  });

  it('should count it among the items to point, and keep the compared month without month', () => {
    const view = buildComparison(
      earlierInput({
        separatedAccounts: sections({ ...CARRELEUR, id: 'tx-november' }),
        earlier: OCTOBER(
          sections({ ...CARRELEUR, id: 'tx-october', amount: 10 }),
        ),
      }),
    );

    expect(view.suggestions.map(({ id, month }) => [id, month])).toEqual([
      ['tx-november', null],
      ['tx-october', { month: 10, year: 2026 }],
    ]);
  });

  it('should not count earlier movements among « Voir les autres », which lists the compared month only', () => {
    const view = buildComparison(
      earlierInput({
        earlier: OCTOBER(
          sections(
            { ...CARRELEUR, id: 'tx-october-a', amount: 10 },
            { ...CARRELEUR, id: 'tx-october-b', amount: 20 },
          ),
        ),
      }),
    );

    expect(view.othersCount).toBe(0);
  });

  it('should propose nothing of an account that is not chosen', () => {
    const view = buildComparison(
      earlierInput({ chosen: [], onAccountsCents: 2_500_000 }),
    );

    expect(view.suggestions.map(({ name }) => name)).not.toContain('Carreleur');
  });

  describe('on screen', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          provideZonelessChangeDetection(),
          ...provideTranslocoForTest(),
          { provide: LOCALE_ID, useValue: 'fr-CH' },
        ],
      });
    });

    async function rows(comparisonInput: ComparisonInput) {
      const fixture = TestBed.createComponent(ReconcileCompareStep);
      fixture.componentRef.setInput(
        'comparison',
        buildComparison(comparisonInput),
      );
      fixture.componentRef.setInput('currency', 'CHF');
      fixture.componentRef.setInput('hasOwe', false);
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      return Array.from(
        host.querySelectorAll('[data-testid="reconcile-suggestion"]'),
        (row) => ({
          name: row
            .querySelector('.ph-no-capture')
            ?.textContent?.replace(/\s+/g, ' ')
            .trim(),
          detail: row
            .querySelector('[data-testid="reconcile-suggestion-detail"]')
            ?.textContent?.trim(),
        }),
      );
    }

    it('should name the month, keep the movement date, and add the year only when it is not the compared one', async () => {
      expect(await rows(earlierInput())).toEqual([
        { name: 'Carreleur, octobre', detail: '20 nov.' },
      ]);
      expect(
        await rows(
          earlierInput({
            earlier: [{ ...OCTOBER(sections(CARRELEUR))[0], year: 2025 }],
          }),
        ),
      ).toEqual([{ name: 'Carreleur, octobre 2025', detail: '20 nov.' }]);
    });

    it('should never call an earlier prévision « prévue ce mois »', async () => {
      const assurance = createMockBudgetLine({
        id: 'line-peinture',
        name: 'Peinture',
        amount: 3_000,
        kind: 'expense',
        accountId: 'chantier',
        checkedAt: null,
      });
      const [row] = await rows(
        earlierInput({
          earlier: OCTOBER([
            {
              accountId: 'chantier',
              accountName: 'Chantier Dupont',
              budgetLines: [assurance],
              transactions: [],
            },
          ]),
        }),
      );

      expect(row).toEqual({ name: 'Peinture, octobre', detail: '' });
    });
  });
});
