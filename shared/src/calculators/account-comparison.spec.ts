import { describe, expect, it, vi } from 'vitest';
import type {
  Asset,
  BudgetLine,
  SeparatedAccountMovements,
  Transaction,
} from '../../schemas.js';
import { buildComparison, suggestionList } from './account-comparison.js';
import { rankedPointingCandidates } from './account-reconciliation.js';

vi.mock(import('./account-reconciliation.js'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    rankedPointingCandidates: vi.fn(actual.rankedPointingCandidates),
  };
});
const ranking = vi.mocked(rankedPointingCandidates);

const DUPONT = 'chantier-dupont';

describe('buildComparison', () => {
  const STAMP = '2026-11-18T10:00:00.000Z';
  const assurance = {
    id: 'l-assurance',
    budgetId: 'budget-1',
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: 'Assurance',
    amount: 100,
    kind: 'expense',
    recurrence: 'fixed',
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: STAMP,
    updatedAt: STAMP,
  } satisfies BudgetLine;
  // Realized by its real income: the API refuses to check it, « À pointer » never lists it.
  const withdrawal: BudgetLine = {
    ...assurance,
    id: 'l-withdrawal',
    name: 'Retrait épargne',
    kind: 'income',
    sourceSavingsGoalId: 'goal-1',
  };
  const essence: Transaction = {
    id: 't-essence',
    budgetId: 'budget-1',
    budgetLineId: null,
    name: 'Essence',
    amount: 60,
    kind: 'expense',
    transactionDate: STAMP,
    checkedAt: null,
    createdAt: STAMP,
    updatedAt: STAMP,
  };
  const base = {
    onAccountsCents: 95_000,
    realizedBalance: 1050,
    available: 900,
    budgetLines: [assurance, withdrawal],
    transactions: [essence],
    chosen: [],
    separatedAccounts: [],
    currency: 'CHF' as const,
    comparedBefore: null,
    realizedBefore: null,
    isDismissed: false,
    payDayOfMonth: null,
    today: new Date(2026, 10, 18),
  };

  it("ranks this month's items from both sources, the exact one highlighted", () => {
    const comparison = buildComparison(base);

    expect(comparison.gap).toBe(-100);
    expect(comparison.screen).toBe('suggestions');
    expect(
      comparison.suggestions.map(({ name, source, settles }) => ({
        name,
        source,
        settles,
      })),
    ).toEqual([
      { name: 'Assurance', source: 'budgetLine', settles: true },
      { name: 'Essence', source: 'transaction', settles: false },
    ]);
    expect(comparison.suggestions[1]?.date).toBe(STAMP);
    // Assurance and Essence are shown; the withdrawal is not on « À pointer ».
    expect(comparison.othersCount).toBe(0);
    expect(comparison.note).toEqual({ before: 900, after: 800 });
  });

  describe('a touched row', () => {
    const pharmacie: Transaction = {
      ...essence,
      id: 't-pharmacie',
      name: 'Pharmacie',
      amount: 40,
    };
    const open = { ...base, transactions: [essence, pharmacie] };

    it('keeps its place once checked, instead of leaving the list', () => {
      const first = buildComparison(open);
      const index = first.suggestions.findIndex(({ id }) => id === 't-essence');
      const touched = [
        { row: first.suggestions[index], index, isChecked: true },
      ];

      const after = buildComparison({
        ...open,
        transactions: [{ ...essence, checkedAt: STAMP }, pharmacie],
        touched,
        onList: true,
      });

      expect(after.suggestions[index]).toMatchObject({
        id: 't-essence',
        isChecked: true,
      });
      expect(after.suggestions).toHaveLength(first.suggestions.length);
    });

    it('stays on the list even when the gap closes', () => {
      const first = buildComparison({ ...open, realizedBalance: 1000 });
      const index = first.suggestions.findIndex(({ id }) => id === 't-essence');

      const closed = buildComparison({
        ...open,
        realizedBalance: 940,
        onAccountsCents: 94_000,
        transactions: [{ ...essence, checkedAt: STAMP }, pharmacie],
        touched: [{ row: first.suggestions[index], index, isChecked: true }],
        onList: true,
      });

      expect(closed.gap).toBe(0);
      expect(closed.screen).toBe('suggestions');
    });
  });

  describe('suggestionList', () => {
    const row = (id: string) =>
      ({ id }) as Parameters<typeof suggestionList>[0][number];

    it('puts a touched row back at its index among the others in their order', () => {
      const list = suggestionList(
        [row('a'), row('b'), row('c')],
        [{ row: row('c'), index: 0 }],
      );

      expect(list.map(({ id }) => id)).toEqual(['c', 'a', 'b']);
    });

    it('lists a touched row once when it is ranked again, at the end past the last place', () => {
      const list = suggestionList(
        [row('a'), row('b'), row('c')],
        [{ row: row('b'), index: 2 }],
      );

      expect(list.map(({ id }) => id)).toEqual(['a', 'c', 'b']);
      expect(suggestionList([], [{ row: row('a'), index: 3 }])).toHaveLength(1);
    });
  });

  it('never lists an item checked before the comparison opened', () => {
    const comparison = buildComparison({
      ...base,
      transactions: [{ ...essence, checkedAt: STAMP }],
    });

    expect(comparison.suggestions.map(({ name }) => name)).toEqual([
      'Assurance',
    ]);
  });

  it('ranks a movement that closes the gap without highlighting an amount other than the gap', () => {
    const courses = {
      ...assurance,
      id: 'l-courses',
      name: 'Courses',
      checkedAt: STAMP,
    };
    const migros = {
      ...essence,
      id: 't-migros',
      name: 'Migros',
      amount: 120,
      budgetLineId: courses.id,
    };

    expect(
      buildComparison({
        ...base,
        onAccountsCents: 103_000,
        budgetLines: [courses],
        transactions: [migros],
      }),
    ).toMatchObject({
      gap: -20,
      suggestions: [{ name: 'Migros', settles: false }],
    });
  });

  it('tells a saving among the shown suggestions, whatever its source', () => {
    const epargne = { ...assurance, name: 'Épargne', kind: 'saving' as const };
    const pilier = { ...essence, name: 'Pilier 3a', kind: 'saving' as const };
    const hasSaving = (items: Partial<typeof base>) =>
      buildComparison({ ...base, ...items }).hasSaving;

    expect(hasSaving({})).toBe(false);
    expect(hasSaving({ budgetLines: [epargne] })).toBe(true);
    expect(hasSaving({ budgetLines: [], transactions: [pilier] })).toBe(true);
    // 300 would cross the 100 gap: not shown, so not spoken of.
    expect(hasSaving({ budgetLines: [{ ...epargne, amount: 300 }] })).toBe(
      false,
    );
  });

  it('lists the other items after the suggestions once « Voir les autres » is tapped, on the same screen', () => {
    const more = { ...base, onAccountsCents: 120_000 };
    const closed = buildComparison(more);
    const opened = buildComparison({ ...more, showOthers: true });

    expect(closed.suggestions).toEqual([]);
    expect(closed.othersCount).toBe(2);
    expect(opened.suggestions).toMatchObject([
      { name: 'Assurance', isChecked: false, settles: false },
      { name: 'Essence', isChecked: false, settles: false },
    ]);
    expect(opened).toMatchObject({ othersCount: 0, screen: closed.screen });
  });

  it("offers in « Voir les autres » only what the app's own rule keeps", () => {
    const comparison = buildComparison({
      ...base,
      onAccountsCents: 120_000,
      othersToPoint: ({ transactions }) => ({ budgetLines: [], transactions }),
    });

    expect(comparison.others.map(({ name }) => name)).toEqual(['Essence']);
  });

  it('counts in « Voir les autres » a movement under a checked prévision when the app passes no rule of its own', () => {
    const courses: BudgetLine = {
      ...assurance,
      id: 'l-courses',
      name: 'Courses',
      amount: 400,
      checkedAt: STAMP,
    };
    const migros: Transaction = {
      ...essence,
      id: 't-migros',
      name: 'Migros',
      amount: 250,
      budgetLineId: courses.id,
    };
    const comparison = buildComparison({
      ...base,
      budgetLines: [...base.budgetLines, courses],
      transactions: [...base.transactions, migros],
    });

    expect(comparison.suggestions.map((row) => row.name)).not.toContain(
      'Migros',
    );
    // « À pointer » lists Assurance, Essence and Migros; the first two are suggested.
    expect(comparison.othersCount).toBe(1);
  });

  it('counts what the checks found, then matches', () => {
    const afterEssence = buildComparison({
      ...base,
      realizedBalance: 990,
      transactions: [{ ...essence, checkedAt: STAMP }],
      comparedBefore: 1050,
      realizedBefore: 1050,
    });
    expect(afterEssence).toMatchObject({
      gap: -40,
      compared: 990,
      comparedBefore: 1050,
      realized: 990,
      realizedBefore: 1050,
      found: 60,
    });
    // Assurance would leave 60, further from zero than the 40 left.
    expect(afterEssence.suggestions).toEqual([]);

    const matched = buildComparison({
      ...base,
      onAccountsCents: 99_000,
      realizedBalance: 990,
      transactions: [{ ...essence, checkedAt: STAMP }],
      comparedBefore: 1050,
    });
    expect(matched).toMatchObject({
      gap: 0,
      screen: 'matched',
      found: 60,
      matched: { stillPlanned: -90, remaining: 900 },
    });
  });

  it.each([
    { compared: 1100, found: 0 }, // the gap grew from 50 to 100
    { compared: 980, found: 30 }, // the gap shrank from 50 to 20
  ])(
    'counts as found only what brought the gap nearer zero ($compared => $found)',
    ({ compared, found }) => {
      expect(
        buildComparison({
          ...base,
          onAccountsCents: 100_000,
          realizedBalance: compared,
          comparedBefore: 950,
        }),
      ).toMatchObject({ comparedBefore: 950, found });
    },
  );

  it('strikes nothing through when the checks left the figure where it was', () => {
    expect(
      buildComparison({ ...base, comparedBefore: 1050, realizedBefore: 1050 }),
    ).toMatchObject({ comparedBefore: null, realizedBefore: null });
  });

  it('compares the struck figure to the cent, not as floats', () => {
    expect(
      buildComparison({
        ...base,
        realizedBalance: 0.3,
        comparedBefore: 0.3,
        realizedBefore: 0.1 + 0.2,
      }).realizedBefore,
    ).toBeNull();
  });

  it('falls back on the gap screens once the suggestions are dismissed', () => {
    const dismissed = (onAccountsCents: number) =>
      buildComparison({ ...base, onAccountsCents, isDismissed: true });

    expect(dismissed(93_000)).toMatchObject({
      screen: 'largeGap',
      note: { before: 900, after: 780 },
    });
    expect(dismissed(104_760)).toMatchObject({
      screen: 'smallGap',
      note: { before: 900, after: 897.6 },
    });
  });

  describe('separated accounts chosen (PUL-391)', () => {
    const dupont: Asset = {
      id: DUPONT,
      categoryId: 'type-accounts',
      name: 'Chantier Dupont',
      currency: 'CHF',
      direction: 'own',
      inPulpe: false,
      separatedFromBudget: true,
      archivedAt: null,
      latestValue: 20_000,
      recordedValue: 20_000,
      latestRecordedAt: '2026-11-01T10:00:00.000Z',
      convertedValue: 20_000,
      suggestion: null,
    };
    const commun = {
      ...dupont,
      id: 'commun',
      name: 'Compte commun',
      latestValue: 3000,
    };
    const carreleur: Transaction = {
      ...essence,
      id: 't-carreleur',
      name: 'Carreleur',
      amount: 3000,
      accountId: DUPONT,
    };
    const section = (
      accountId: string,
      transactions: Transaction[],
    ): SeparatedAccountMovements => ({
      accountId,
      accountName: '',
      budgetLines: [],
      transactions,
    });
    const onBank = {
      ...base,
      onAccountsCents: 2_500_000,
      realizedBalance: 5000,
      budgetLines: [],
      transactions: [],
      chosen: [dupont],
    };

    it('takes the chosen value off the bank total and finds no gap (CA3)', () => {
      expect(buildComparison(onBank)).toMatchObject({
        onAccounts: 25_000,
        deductions: [{ name: 'Chantier Dupont', value: 20_000 }],
        forBudget: 5000,
        gap: 0,
        screen: 'matched',
      });
    });

    it('a second chosen account moves the gap, and removing it brings it back (CA4)', () => {
      expect(
        buildComparison({ ...onBank, chosen: [dupont, commun] }),
      ).toMatchObject({
        forBudget: 2000,
        gap: -3000,
      });
      expect(buildComparison(onBank).gap).toBe(0);
    });

    it("offers a chosen account's unchecked movement, never an unchosen one's (CA8)", () => {
      const comparison = buildComparison({
        ...onBank,
        onAccountsCents: 2_200_000,
        separatedAccounts: [
          section(DUPONT, [carreleur]),
          section('commun', [
            { ...carreleur, id: 't-other', name: 'Autre', accountId: 'commun' },
          ]),
        ],
      });

      expect(comparison.gap).toBe(-3000);
      expect(comparison.suggestions).toMatchObject([
        { name: 'Carreleur', source: 'transaction', settles: true },
      ]);
      expect(comparison.othersCount).toBe(0);
    });

    it("settles once the movement is pointed and the account's value read again (CA5)", () => {
      expect(
        buildComparison({
          ...onBank,
          onAccountsCents: 2_200_000,
          chosen: [{ ...dupont, latestValue: 17_000 }],
          separatedAccounts: [
            section(DUPONT, [{ ...carreleur, checkedAt: STAMP }]),
          ],
        }),
      ).toMatchObject({ gap: 0, deductions: [{ value: 17_000 }] });
    });

    it("never counts a chosen account's savings withdrawal, pointed income or not", () => {
      const comparison = buildComparison({
        ...onBank,
        onAccountsCents: 2_200_000,
        separatedAccounts: [
          {
            accountId: DUPONT,
            accountName: '',
            budgetLines: [{ ...withdrawal, id: 'l-w', accountId: DUPONT }],
            transactions: [
              {
                ...carreleur,
                id: 't-in',
                kind: 'income',
                budgetLineId: 'l-w',
                checkedAt: STAMP,
              },
              carreleur,
            ],
          },
        ],
      });

      // Only Carreleur is left to point.
      expect(comparison.suggestions).toHaveLength(1);
      expect(comparison.othersCount).toBe(0);
    });

    it('hands the ranking the separated candidates only once an account is chosen', () => {
      ranking.mockClear();
      const sections = [section(DUPONT, [carreleur])];

      buildComparison({ ...onBank, chosen: [], separatedAccounts: sections });
      expect(ranking.mock.calls[0]?.[3]).toBeUndefined();

      buildComparison({ ...onBank, separatedAccounts: sections });
      expect(ranking.mock.calls[1]?.[3]).toMatchObject({ accounts: [dupont] });
    });

    it('offers no separated movement without a chosen account', () => {
      expect(
        buildComparison({
          ...onBank,
          chosen: [],
          onAccountsCents: 502_000,
          separatedAccounts: [section(DUPONT, [carreleur])],
        }).suggestions,
      ).toEqual([]);
    });

    describe('the account worth the gap (PUL-388 C)', () => {
      const notChosen = {
        ...onBank,
        chosen: [],
        offered: [dupont, commun],
      };

      it('lists the unchosen account whose value is the gap', () => {
        expect(buildComparison(notChosen).gapMatches).toMatchObject([
          { name: 'Chantier Dupont' },
        ]);
      });

      it('lists nothing once it is chosen, or when there is no gap', () => {
        expect(
          buildComparison({ ...notChosen, chosen: [dupont] }).gapMatches,
        ).toEqual([]);
        expect(
          buildComparison({
            ...notChosen,
            onAccountsCents: 500_000,
          }).gapMatches,
        ).toEqual([]);
      });
    });

    describe('the earlier months (PUL-388 D)', () => {
      const october: Transaction = { ...carreleur, id: 't-october' };
      const earlierOf = (year: number) => ({
        months: [
          {
            budgetId: '00000000-0000-4000-8000-0000000000b0',
            month: 10,
            year,
            separatedAccounts: [section(DUPONT, [october])],
          },
        ],
        period: { month: 11, year: 2026 },
      });
      const atBank = { ...onBank, onAccountsCents: 2_200_000 };

      it("offers a chosen account's earlier movement with its month", () => {
        const comparison = buildComparison({
          ...atBank,
          earlier: earlierOf(2026),
        });

        expect(comparison.suggestions).toMatchObject([
          {
            id: 't-october',
            source: 'transaction',
            settles: true,
            earlier: { month: 10, year: 2026, showsYear: false },
          },
        ]);
      });

      it('reads the last write of a tapped earlier row, even while the page still lists it unchecked', () => {
        const input = { ...atBank, earlier: earlierOf(2026) };
        const [row] = buildComparison(input).suggestions;
        if (!row) throw new Error('no suggestion');
        const isChecked = (last: boolean) =>
          buildComparison({
            ...input,
            touched: [{ row, index: 0, isChecked: last }],
          }).suggestions[0]?.isChecked;

        expect(isChecked(true)).toBe(true);
        expect(isChecked(false)).toBe(false);
      });

      it("adds the year when it differs from the compared month's", () => {
        expect(
          buildComparison({ ...atBank, earlier: earlierOf(2025) })
            .suggestions[0]?.earlier,
        ).toMatchObject({ year: 2025, showsYear: true });
      });

      it('counts it among the others to point, and offers nothing from an account not chosen', () => {
        const unchosen = buildComparison({
          ...atBank,
          chosen: [],
          onAccountsCents: 502_000,
          earlier: earlierOf(2026),
        });

        expect(unchosen.suggestions).toEqual([]);
        expect(unchosen.othersCount).toBe(0);
      });

      it('does not count an earlier row the page never lists among the others', () => {
        const wrongWay = {
          ...october,
          id: 't-wrong-way',
          kind: 'income' as const,
        };
        const comparison = buildComparison({
          ...atBank,
          onAccountsCents: 2_300_000,
          earlier: {
            ...earlierOf(2026),
            months: [
              {
                ...earlierOf(2026).months[0],
                separatedAccounts: [section(DUPONT, [wrongWay])],
              },
            ],
          },
        });

        expect(comparison.othersCount).toBe(0);
      });

      it("leaves this month's rows without a month", () => {
        expect(
          buildComparison({
            ...atBank,
            separatedAccounts: [section(DUPONT, [carreleur])],
          }).suggestions[0]?.earlier,
        ).toBeNull();
      });
    });
  });

  describe('salary early', () => {
    // 6 000 more on the accounts, nothing to check that could explain it.
    const more = {
      ...base,
      onAccountsCents: 705_000,
      budgetLines: [],
      transactions: [],
    };

    it('asks within five days of pay day, and names the day', () => {
      expect(
        buildComparison({
          ...more,
          payDayOfMonth: 25,
          today: new Date(2026, 10, 23),
        }),
      ).toMatchObject({ screen: 'salaryEarly', nextPayDay: 25 });
      expect(
        buildComparison({
          ...more,
          payDayOfMonth: 25,
          today: new Date(2026, 10, 10),
        }).screen,
      ).toBe('moreOnAccounts');
      expect(
        buildComparison({ ...more, today: new Date(2026, 10, 23) }).screen,
      ).toBe('moreOnAccounts');
    });

    it("takes the next period's own start, and on pay day itself the one after", () => {
      // Pay day 31: March's period starts on February 28th.
      const february = (day: number) =>
        buildComparison({
          ...more,
          payDayOfMonth: 31,
          today: new Date(2027, 1, day),
        });

      expect(february(22).screen).toBe('moreOnAccounts');
      expect(february(23)).toMatchObject({
        screen: 'salaryEarly',
        nextPayDay: 28,
      });
      expect(february(26)).toMatchObject({
        screen: 'salaryEarly',
        nextPayDay: 28,
      });
      expect(february(28).screen).toBe('moreOnAccounts');
    });

    it('finds the next pay day across the new year', () => {
      expect(
        buildComparison({
          ...more,
          payDayOfMonth: 25,
          today: new Date(2026, 11, 23),
        }),
      ).toMatchObject({ screen: 'salaryEarly', nextPayDay: 25 });
    });
  });
});
