import { describe, expect, it } from 'vitest';
import type { BudgetLine, Transaction } from '../../schemas.js';
import { moneyDifference } from '../money.js';
import {
  availableAfterNote,
  bankBalance,
  bankBreakdown,
  chosenUncheckedMovements,
  comparisonScreen,
  gapClosedByChecks,
  gapMatchingAccounts,
  isEmptyPlan,
  isSalaryMaybeEarly,
  matchedBreakdown,
  parseAccountAmount,
  partlySpentBudgetLines,
  planAccountLinks,
  rankedPointingCandidates,
  reconciliationVerdict,
  summarizeRows,
  type RowAccount,
  type SeparatedCandidates,
} from './account-reconciliation.js';
import type { EffectAccount } from './movement-effect.js';

// Same numeric fixtures as
// `ios/PulpeTests/Features/CurrentMonth/AccountReconciliationTests.swift`, so a
// drift between the twins fails an assertion on one side or the other.

describe('parseAccountAmount', () => {
  it.each(['', '   '])('reads %j as a blank amount', (text) => {
    expect(parseAccountAmount(text)).toEqual({ status: 'blank' });
  });

  it.each([
    ['12', 1_200],
    ['12,5', 1_250],
    ['12.05', 1_205],
    ['0.01', 1],
    [' 7 ', 700],
    ['0', 0],
    ['999999999.99', 99_999_999_999],
  ])('reads %j to the cent', (text, cents) => {
    expect(parseAccountAmount(text)).toEqual({ status: 'valid', cents });
  });

  it.each([
    ['-0.01', -1],
    ['−40', -4_000],
    ['-12,30', -1_230],
  ])('reads a typed or pasted minus in %j as an overdraft', (text, cents) => {
    expect(parseAccountAmount(text)).toEqual({ status: 'valid', cents });
  });

  it.each([
    '12.',
    '.5',
    '12,345',
    '1,234.5',
    "1'234",
    '1 234',
    'abc',
    '1e3',
    '12.3.4',
    '--5',
    '+5',
    '-',
    '1234567890',
    'NaN',
    'inf',
    'Infinity',
    '١٢',
  ])('refuses %j instead of reading it as zero', (text) => {
    expect(parseAccountAmount(text)).toEqual({ status: 'invalid' });
  });
});

describe('summarizeRows', () => {
  const own = (amountText: string) => ({ amountText, side: 'own' as const });
  const owe = (amountText: string) => ({ amountText, side: 'owe' as const });
  const totalOf = (...amounts: string[]) =>
    summarizeRows(amounts.map(own)).totalCents;

  it('adds up in cents, so 0.1 + 0.2 is exactly 0.30', () => {
    expect(totalOf('0.1', '0.2')).toBe(30);
  });

  it('subtracts an overdrawn account', () => {
    expect(totalOf('1500.25', '-200,50', '0.01')).toBe(129_976);
    expect(totalOf('-80')).toBe(-8000);
  });

  it('skips blank rows, and still counts a zero balance', () => {
    expect(totalOf('', '12', '  ')).toBe(1_200);
    expect(totalOf('0')).toBe(0);
  });

  it('has no total without one filled amount', () => {
    expect(totalOf()).toBeNull();
    expect(totalOf('')).toBeNull();
    expect(totalOf('', ' ')).toBeNull();
  });

  it('withholds the total over one refused amount, even among blank rows', () => {
    expect(totalOf('100', '', '12.')).toBeNull();
    expect(totalOf('', 'abc')).toBeNull();
  });

  it('keeps nine-digit balances on several accounts exact', () => {
    expect(totalOf(...Array<string>(3).fill('999999999.99'))).toBe(
      299_999_999_997,
    );
  });

  it('takes what I owe off what I have, whatever sign was typed', () => {
    const expected = {
      totalCents: 320_000,
      haveCents: 400_000,
      oweCents: 80_000,
      hasOwe: true,
    };

    expect(summarizeRows([own('4000'), owe('800')])).toEqual(expected);
    expect(summarizeRows([own('4000'), owe('-800')])).toEqual(expected);
    expect(summarizeRows([own('4000')]).hasOwe).toBe(false);
  });
});

describe('planAccountLinks', () => {
  const rows = (...accounts: RowAccount[]) =>
    accounts.map((account) => ({ account }));
  const asset = (id: string): RowAccount => ({ kind: 'asset', id });

  it('follows a picked account once, and stops following one no row holds', () => {
    expect(
      planAccountLinks(
        rows(asset('kept'), asset('new'), asset('new'), { kind: 'free' }),
        ['kept', 'dropped'],
      ),
    ).toEqual({ links: ['new'], unlinks: ['dropped'] });
  });

  it('is empty when I finish with the accounts already followed', () => {
    expect(isEmptyPlan(planAccountLinks(rows(asset('kept')), ['kept']))).toBe(
      true,
    );
    expect(isEmptyPlan(planAccountLinks([], ['kept']))).toBe(false);
  });
});

describe('reconciliationVerdict', () => {
  it('calls accounts equal to the balance to the cent up to date', () => {
    expect(reconciliationVerdict(30, 0.3)).toEqual({ kind: 'upToDate' });
  });

  it('quantizes float noise on the balance before comparing', () => {
    expect(reconciliationVerdict(30, 0.30000000000000004)).toEqual({
      kind: 'upToDate',
    });
    expect(reconciliationVerdict(30, 0.1 + 0.2)).toEqual({ kind: 'upToDate' });
  });

  it('turns one cent more on the accounts into a one-cent income, with no tolerance', () => {
    expect(reconciliationVerdict(125_041, 1250.4)).toEqual({
      kind: 'income',
      amount: 0.01,
    });
  });

  it('turns one cent less on the accounts into a one-cent expense, never a saving', () => {
    expect(reconciliationVerdict(125_039, 1250.4)).toEqual({
      kind: 'expense',
      amount: 0.01,
    });
  });

  it('compares an overdraft against a deeper checked deficit by sign', () => {
    expect(reconciliationVerdict(-15_000, -200)).toEqual({
      kind: 'income',
      amount: 50,
    });
  });

  it('keeps a large gap exact to the cent', () => {
    expect(reconciliationVerdict(299_999_999_997, 0)).toEqual({
      kind: 'income',
      amount: 2_999_999_999.97,
    });
  });
});

describe('rankedPointingCandidates over the movements of the month', () => {
  const movement = (
    id: string,
    kind: 'income' | 'expense',
    amount: number,
    options: { budgetLineId?: string; checkedAt?: string } = {},
  ) => ({
    id,
    kind,
    amount,
    budgetLineId: options.budgetLineId ?? null,
    checkedAt: options.checkedAt ?? null,
  });
  const ids = (candidates: { id: string }[]) => candidates.map(({ id }) => id);
  const candidate = (id: string, remainingGap: number) => ({
    source: 'transaction',
    id,
    remainingGap,
  });

  it('names an income not pointed yet that explains most of the gap, and what would remain', () => {
    const bonus = movement('bonus', 'income', 800);
    const dinner = movement('dinner', 'expense', 50);

    expect(rankedPointingCandidates(814.93, [], [bonus, dinner])).toEqual([
      candidate('bonus', 14.93),
    ]);
  });

  it('keeps a movement past the gap that leaves it nearer zero, not one that leaves it farther or is pointed', () => {
    const big = movement('big', 'income', 900);
    const huge = movement('huge', 'income', 1_700);
    const pointed = movement('pointed', 'income', 100, {
      checkedAt: '2026-11-01',
    });

    expect(rankedPointingCandidates(814.93, [], [big, huge, pointed])).toEqual([
      candidate('big', -85.07),
    ]);
    expect(
      rankedPointingCandidates(0, [], [movement('any', 'income', 1)]),
    ).toEqual([]);
  });

  it('puts the movement that settles the gap first', () => {
    const coffee = movement('coffee', 'expense', 20);
    const migros = movement('migros', 'expense', 84.3);

    expect(rankedPointingCandidates(-84.3, [], [coffee, migros])).toEqual([
      candidate('migros', 0),
      candidate('coffee', -64.3),
    ]);
  });

  it('measures what pointing moves under a pointée prévision, not the amount', () => {
    const groceries = {
      id: 'groceries',
      kind: 'expense' as const,
      amount: 100,
      checkedAt: '2026-11-01',
    };
    const small = movement('small', 'expense', 50, {
      budgetLineId: 'groceries',
    });
    const big = movement('big', 'expense', 150, { budgetLineId: 'groceries' });

    expect(rankedPointingCandidates(-150, [groceries], [small, big])).toEqual([
      candidate('big', -100),
    ]);
  });

  it('measures what pointing moves under a pointée planned income', () => {
    const salary = {
      id: 'salary',
      kind: 'income' as const,
      amount: 6_000,
      checkedAt: '2026-11-01',
    };
    const small = movement('small', 'income', 2_000, {
      budgetLineId: 'salary',
    });
    const big = movement('big', 'income', 6_200, { budgetLineId: 'salary' });

    expect(rankedPointingCandidates(200, [salary], [small, big])).toEqual([
      candidate('big', 0),
    ]);
  });

  it('keeps three at most', () => {
    const four = ['a', 'b', 'c', 'd'].map((id) => movement(id, 'expense', 10));

    expect(ids(rankedPointingCandidates(-100, [], four))).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});

describe('rankedPointingCandidates', () => {
  const line = (
    id: string,
    amount: number,
    checkedAt: string | null = null,
  ) => ({
    id,
    kind: 'expense' as const,
    amount,
    checkedAt,
  });
  const essence = {
    id: 'essence',
    kind: 'expense' as const,
    amount: 60,
    budgetLineId: null,
    checkedAt: null,
  };

  it('ranks budget lines, then movements of the month, by what remains', () => {
    expect(
      rankedPointingCandidates(-100, [line('assurance', 100)], [essence]),
    ).toEqual([
      { source: 'budgetLine', id: 'assurance', remainingGap: 0 },
      { source: 'transaction', id: 'essence', remainingGap: -40 },
    ]);
  });

  it('leaves out a planned savings withdrawal, which the API refuses to check', () => {
    expect(
      rankedPointingCandidates(
        -100,
        [{ ...line('retrait', 100), sourceSavingsGoalId: 'goal' }],
        [],
      ),
    ).toEqual([]);
  });

  it('measures an effect near a cent boundary from the two rounded balances', () => {
    const income = (id: string, amount: number, checkedAt: string | null) => ({
      id,
      kind: 'income' as const,
      amount,
      checkedAt,
    });
    expect(
      rankedPointingCandidates(
        0.01,
        [income('a', 100.004, '2026-11-01'), income('b', 0.004, null)],
        [],
      ),
    ).toEqual([{ source: 'budgetLine', id: 'b', remainingGap: 0 }]);
  });

  it('offers an item of the month that explains most of the gap, even past it', () => {
    const salaire = {
      ...essence,
      id: 'salaire',
      kind: 'income' as const,
      amount: 4_600,
    };
    expect(rankedPointingCandidates(4_570.48, [], [salaire])).toEqual([
      { source: 'transaction', id: 'salaire', remainingGap: -29.52 },
    ]);
  });

  it('leaves out a checked line, a movement that leaves the gap farther, and a zero gap', () => {
    const loyer = { ...essence, id: 'loyer', amount: 250 };
    expect(
      rankedPointingCandidates(
        -100,
        [line('assurance', 100, '2026-11-01')],
        [loyer],
      ),
    ).toEqual([]);
    expect(rankedPointingCandidates(0, [line('assurance', 100)], [])).toEqual(
      [],
    );
  });
});

// PUL-391, the ticket's data set: Compte pro holds the 5 000 checked this
// month; Chantier Dupont (20 000) and Compte commun (3 000) are separated, last
// entered on 1 November; we compare on 12 November.
const ENTRY = '2026-11-01T08:00:00.000Z';
const CHECKED = '2026-11-05T09:00:00.000Z';
const NOW = '2026-11-12T10:00:00.000Z';

function separatedAccount(
  id: string,
  name: string,
  latestValue: number,
): EffectAccount {
  return {
    id,
    name,
    direction: 'own',
    currency: 'CHF',
    separatedFromBudget: true,
    archivedAt: null,
    latestValue,
    latestRecordedAt: ENTRY,
  };
}

const CHANTIER = separatedAccount('chantier-dupont', 'Chantier Dupont', 20_000);
const COMMUN = separatedAccount('compte-commun', 'Compte commun', 3_000);

describe('bankBreakdown', () => {
  const breakdown = (totalCents: number, chosen: EffectAccount[]) =>
    bankBreakdown({ totalCents, realizedBalance: 5_000, chosen });

  it('CA3: 25 000 at the bank with Chantier Dupont chosen leaves 5 000 for the budget, no gap', () => {
    expect(breakdown(2_500_000, [CHANTIER])).toEqual({
      bank: 25_000,
      deductions: [
        {
          accountId: 'chantier-dupont',
          name: 'Chantier Dupont',
          value: 20_000,
        },
      ],
      forBudget: 5_000,
      compared: 25_000,
      gap: 0,
    });
  });

  it('CA4: Compte commun chosen by mistake leaves 2 000 and a gap of −3 000; removed, no gap again', () => {
    const both = breakdown(2_500_000, [CHANTIER, COMMUN]);
    const undone = breakdown(2_500_000, [CHANTIER]);

    expect(both.deductions.map(({ accountId }) => accountId)).toEqual([
      'chantier-dupont',
      'compte-commun',
    ]);
    expect([both.forBudget, both.gap]).toEqual([2_000, -3_000]);
    expect([undone.forBudget, undone.gap]).toEqual([5_000, 0]);
  });

  it('CA5: deducts the current value, after Menuisier 5 000', () => {
    const afterMenuisier = { ...CHANTIER, latestValue: 15_000 };

    expect(breakdown(2_500_000, [afterMenuisier])).toMatchObject({
      deductions: [{ value: 15_000 }],
      forBudget: 10_000,
      gap: 5_000,
    });
  });

  it('an overdrawn separated account is deducted at its negative value', () => {
    const overdrawn = { ...COMMUN, latestValue: -500 };

    expect(breakdown(2_500_000, [overdrawn])).toMatchObject({
      forBudget: 25_500,
      compared: 4_500,
      gap: 20_500,
    });
  });

  it('without a chosen account, the step stays as today', () => {
    expect(
      bankBreakdown({
        totalCents: -186_200,
        realizedBalance: -1_832.48,
        chosen: [],
      }),
    ).toEqual({
      bank: -1_862,
      deductions: [],
      forBudget: -1_862,
      compared: -1_832.48,
      gap: -29.52,
    });
  });
});

describe('rankedPointingCandidates with chosen separated accounts (PUL-391)', () => {
  function line(id: string, overrides: Partial<BudgetLine>): BudgetLine {
    return {
      id,
      budgetId: 'novembre',
      templateLineId: null,
      savingsGoalId: null,
      assetId: null,
      accountId: null,
      name: id,
      amount: 0,
      kind: 'expense',
      recurrence: 'one_off',
      isManuallyAdjusted: false,
      checkedAt: null,
      createdAt: ENTRY,
      updatedAt: ENTRY,
      ...overrides,
    };
  }

  function real(id: string, overrides: Partial<Transaction>): Transaction {
    return {
      id,
      budgetId: 'novembre',
      budgetLineId: null,
      accountId: null,
      name: id,
      amount: 0,
      kind: 'expense',
      transactionDate: CHECKED,
      createdAt: CHECKED,
      updatedAt: CHECKED,
      checkedAt: null,
      ...overrides,
    };
  }

  const separated = (
    budgetLines: BudgetLine[],
    transactions: Transaction[] = [],
    accounts: EffectAccount[] = [CHANTIER],
  ): SeparatedCandidates => ({
    accounts,
    budgetLines,
    transactions,
    baseCurrency: 'CHF',
    now: NOW,
  });

  it('CA8: offers Carreleur on Chantier Dupont, which settles the gap', () => {
    const carreleur = line('carreleur', {
      amount: 3_000,
      accountId: 'chantier-dupont',
    });
    const { gap } = bankBreakdown({
      totalCents: 2_200_000,
      realizedBalance: 5_000,
      chosen: [CHANTIER],
    });
    const pointed = bankBreakdown({
      totalCents: 2_200_000,
      realizedBalance: 5_000,
      chosen: [{ ...CHANTIER, latestValue: 17_000 }],
    });

    expect(gap).toBe(-3_000);
    expect(
      rankedPointingCandidates(gap, [], [], separated([carreleur])),
    ).toEqual([{ source: 'budgetLine', id: 'carreleur', remainingGap: 0 }]);
    expect(pointed.gap).toBe(0);
  });

  it('never offers a movement of an account not chosen, even one « Versée sur » a chosen account', () => {
    const commun = line('commun', {
      amount: 3_000,
      accountId: 'compte-commun',
    });
    const versee = line('versee', {
      kind: 'saving',
      amount: 3_000,
      accountId: 'compte-commun',
      assetId: 'chantier-dupont',
    });

    expect(
      rankedPointingCandidates(3_000, [], [], separated([commun, versee])),
    ).toEqual([]);
  });

  it('never offers a budget Épargne « Versée sur » a chosen account, nor its real: −500 + 500', () => {
    const epargne = line('epargne', {
      kind: 'saving',
      amount: 500,
      assetId: 'chantier-dupont',
    });
    const virement = real('virement', {
      kind: 'saving',
      amount: 200,
      budgetLineId: 'epargne',
    });

    expect(rankedPointingCandidates(-500, [epargne], [])).toEqual([
      { source: 'budgetLine', id: 'epargne', remainingGap: 0 },
    ]);
    expect(
      rankedPointingCandidates(-500, [epargne], [], separated([])),
    ).toEqual([]);
    expect(
      rankedPointingCandidates(-200, [epargne], [virement], separated([])),
    ).toEqual([]);
  });

  it('never offers a budget Dépense « Versée sur » a chosen account: −1 500 + 1 500', () => {
    const depense = line('depense', {
      amount: 1_500,
      assetId: 'chantier-dupont',
    });

    expect(rankedPointingCandidates(-1_500, [depense], [])).toEqual([
      { source: 'budgetLine', id: 'depense', remainingGap: 0 },
    ]);
    expect(
      rankedPointingCandidates(-1_500, [depense], [], separated([])),
    ).toEqual([]);
  });

  it('counts only what a separated prévision adds over its checked real: −600', () => {
    const chantier = line('chantier', {
      amount: 1_000,
      accountId: 'chantier-dupont',
    });
    const acompte = real('acompte', {
      amount: 400,
      budgetLineId: 'chantier',
      checkedAt: CHECKED,
    });

    expect(
      rankedPointingCandidates(-600, [], [], separated([chantier], [acompte])),
    ).toEqual([{ source: 'budgetLine', id: 'chantier', remainingGap: 0 }]);
  });

  it("chosenUncheckedMovements keeps the chosen accounts' unchecked movements, in order", () => {
    const open = line('open', { accountId: 'chantier-dupont' });
    const done = line('done', {
      accountId: 'chantier-dupont',
      checkedAt: CHECKED,
    });
    const commun = line('commun', { accountId: 'compte-commun' });
    const spent = real('spent', { accountId: 'chantier-dupont' });
    const spentOnLine = real('spent-on-line', { budgetLineId: 'open' });
    const paid = real('paid', {
      accountId: 'chantier-dupont',
      checkedAt: CHECKED,
    });
    const other = real('other', { accountId: 'compte-commun' });

    const result = chosenUncheckedMovements(
      separated([commun, open, done], [spent, paid, other, spentOnLine]),
    );

    expect(result.budgetLines.map(({ id }) => id)).toEqual(['open']);
    expect(result.transactions.map(({ id }) => id)).toEqual([
      'spent',
      'spent-on-line',
    ]);
  });
});

describe('comparisonScreen', () => {
  const screen = (
    gap: number,
    options: {
      candidateCount?: number;
      dismissed?: boolean;
      salaryMaybeEarly?: boolean;
      onList?: boolean;
    } = {},
  ) =>
    comparisonScreen({
      gap,
      candidateCount: 0,
      dismissed: false,
      salaryMaybeEarly: false,
      ...options,
    });

  it.each([
    ['matched', 0, { candidateCount: 2 }],
    ['suggestions', -100, { candidateCount: 1 }],
    ['salaryEarly', 6_000, { salaryMaybeEarly: true }],
    ['smallGap', -2.4, {}],
    ['smallGap', 3, {}],
    ['largeGap', -10, {}],
    ['moreOnAccounts', 6_000, {}],
    ['largeGap', -6_000, { salaryMaybeEarly: true }],
  ] as const)('shows %s at a gap of %d', (expected, gap, options) => {
    expect(screen(gap, options)).toBe(expected);
  });

  it('keeps the suggestions over the early salary', () => {
    expect(screen(6_000, { candidateCount: 1, salaryMaybeEarly: true })).toBe(
      'suggestions',
    );
  });

  it('skips the suggestions once dismissed', () => {
    expect(screen(-100, { candidateCount: 1, dismissed: true })).toBe(
      'largeGap',
    );
  });

  it.each([
    ['a gap of 0', 0, 0],
    ['no candidate left', -100, 0],
    ['a dismissed list', -100, 2],
  ])(
    'stays on the suggestions while on the list: %s',
    (_, gap, candidateCount) => {
      expect(
        screen(gap, {
          onList: true,
          candidateCount,
          dismissed: candidateCount > 1,
        }),
      ).toBe('suggestions');
    },
  );

  it('keeps the table unchanged when off the list', () => {
    expect(screen(0, { onList: false })).toBe('matched');
    expect(screen(-100, { onList: false })).toBe('largeGap');
  });

  it('puts the early salary before a small gap', () => {
    expect(screen(3, { salaryMaybeEarly: true })).toBe('salaryEarly');
  });
  it('compares the « Solde pointé » alone: -1 832.48 against -1 862 on the accounts', () => {
    const gap = moneyDifference(-1_862, -1_832.48);

    expect(gap).toBe(-29.52);
    expect(
      comparisonScreen({
        gap,
        candidateCount: 0,
        dismissed: false,
        salaryMaybeEarly: false,
      }),
    ).toBe('largeGap');
  });
});

describe('isSalaryMaybeEarly', () => {
  it.each([
    [6_000, 25, 3, true],
    [6_000, 25, 5, true],
    [6_000, 25, 6, false],
    [6_000, 1, 3, false],
    [6_000, null, 3, false],
    [-6_000, 25, 3, false],
  ])(
    'gap %d, pay day %s, %d days left is %s',
    (gap, payDay, days, expected) => {
      expect(
        isSalaryMaybeEarly({
          gap,
          payDayOfMonth: payDay,
          daysUntilNextPeriod: days,
        }),
      ).toBe(expected);
    },
  );
});

describe('availableAfterNote', () => {
  it('shows the available amount before and after noting the gap', () => {
    expect(availableAfterNote(1_250.4, -100)).toEqual({
      before: 1_250.4,
      after: 1_150.4,
    });
    expect(availableAfterNote(100.004, 0.004).after).toBe(100.01);
    expect(availableAfterNote(10.1, 0.2)).toEqual({
      before: 10.1,
      after: 10.3,
    });
  });
});

describe('gapClosedByChecks', () => {
  it.each([
    { onAccounts: 1_000, comparedBefore: 950, compared: 1_100, expected: 0 },
    { onAccounts: 1_000, comparedBefore: 950, compared: 980, expected: 30 },
    { onAccounts: 950, comparedBefore: 1_050, compared: 1_100, expected: 0 },
    { onAccounts: 950, comparedBefore: 1_050, compared: 1_000, expected: 50 },
    { onAccounts: 1_000, comparedBefore: 950, compared: 1_000, expected: 50 },
  ])(
    'finds $expected with accounts $onAccounts, Pulpe $comparedBefore then $compared',
    ({ expected, ...input }) => {
      expect(gapClosedByChecks(input)).toBe(expected);
    },
  );
});

describe('partlySpentBudgetLines', () => {
  it('counts every allocated movement, checked or not, as the line consumption does', () => {
    const checked = '2026-11-01';
    const partly = {
      id: 'partly',
      kind: 'expense' as const,
      amount: 600,
      checkedAt: checked,
    };
    const untouched = {
      id: 'untouched',
      kind: 'expense' as const,
      amount: 1_200,
      checkedAt: checked,
    };
    const spentAll = {
      id: 'spentAll',
      kind: 'expense' as const,
      amount: 300,
      checkedAt: checked,
    };
    const unchecked = {
      id: 'unchecked',
      kind: 'expense' as const,
      amount: 600,
      checkedAt: checked,
    };
    const open = {
      id: 'open',
      kind: 'expense' as const,
      amount: 600,
      checkedAt: null,
    };
    const spend = (
      budgetLineId: string,
      amount: number,
      checkedAt: string | null,
    ) => ({
      kind: 'expense' as const,
      amount,
      budgetLineId,
      checkedAt,
    });

    expect(
      partlySpentBudgetLines(
        [partly, untouched, spentAll, open, unchecked],
        [
          spend('partly', 200, checked),
          spend('partly', 50, null),
          spend('open', 100, checked),
          spend('spentAll', 300, checked),
          spend('unchecked', 200, null),
        ],
      ),
    ).toEqual([
      { id: 'partly', spent: 250, left: 350 },
      { id: 'unchecked', spent: 200, left: 400 },
    ]);
  });
});

describe('matchedBreakdown', () => {
  it('splits what is left to spend from what Pulpe still plans', () => {
    expect(matchedBreakdown({ available: 900, compared: 950 })).toEqual({
      stillPlanned: -50,
      remaining: 900,
    });
  });

  it('rounds the planned remainder once, near a cent boundary', () => {
    expect(
      matchedBreakdown({ available: 100.004, compared: 0.004 }).stillPlanned,
    ).toBe(100);
    // Rounding each side first would show « +0.01 » here; iOS shows nothing.
    expect(
      matchedBreakdown({ available: 100.006, compared: 100.004 }).stillPlanned,
    ).toBe(0);
  });

  it('shows nothing extra when everything lines up', () => {
    expect(matchedBreakdown({ available: 900, compared: 900 })).toEqual({
      stillPlanned: 0,
      remaining: 900,
    });
  });

  it('reads a positive remainder as still to receive', () => {
    expect(
      matchedBreakdown({ available: 1_000, compared: 950 }).stillPlanned,
    ).toBe(50);
  });
});

describe('gapMatchingAccounts (PUL-388)', () => {
  const offered = [CHANTIER, COMMUN];
  const ids = (gap: number, chosen: string[] = [], list = offered) =>
    gapMatchingAccounts(gap, list, chosen).map(({ id }) => id);

  it('names the account worth exactly the gap', () => {
    expect(ids(20_000)).toEqual(['chantier-dupont']);
    expect(ids(3_000)).toEqual(['compte-commun']);
  });

  it('names nobody for a gap of 0 or a gap a cent short', () => {
    expect(ids(0)).toEqual([]);
    expect(ids(19_999.99)).toEqual([]);
  });

  it('leaves out an account already chosen', () => {
    expect(ids(20_000, ['chantier-dupont'])).toEqual([]);
  });

  it('matches a negative gap with an overdrawn account', () => {
    const overdrawn = { ...COMMUN, latestValue: -500 };

    expect(ids(-500, [], [CHANTIER, overdrawn])).toEqual(['compte-commun']);
  });
});

describe('bankBalance (PUL-388)', () => {
  const comptePro = { latestValue: 5_000 };

  it('adds the value of the separated accounts it holds', () => {
    expect(bankBalance(comptePro, [CHANTIER])).toBe(25_000);
    expect(bankBalance(comptePro, [])).toBe(5_000);
  });

  it('subtracts an overdrawn held account and sums in cents', () => {
    expect(bankBalance(comptePro, [{ latestValue: -500 }])).toBe(4_500);
    expect(bankBalance({ latestValue: 0.1 }, [{ latestValue: 0.2 }])).toBe(0.3);
  });

  it('what is typed at the bank, minus the held accounts, is « Pour ton budget »', () => {
    const forBudget = (totalCents: number) =>
      bankBreakdown({ totalCents, realizedBalance: 0, chosen: [CHANTIER] })
        .forBudget;

    expect(forBudget(2_600_000)).toBe(6_000);
    expect(forBudget(1_500_000)).toBe(-5_000);
  });
});

describe('rankedPointingCandidates with an earlier month (PUL-388)', () => {
  const carreleur = (accountId: string): Transaction => ({
    id: 'carreleur',
    budgetId: 'octobre',
    budgetLineId: null,
    accountId,
    name: 'Carreleur',
    amount: 3_000,
    kind: 'expense',
    transactionDate: '2026-10-14T09:00:00.000Z',
    createdAt: '2026-10-14T09:00:00.000Z',
    updatedAt: '2026-10-14T09:00:00.000Z',
    checkedAt: null,
  });
  const earlier = (accountId: string): SeparatedCandidates => ({
    accounts: [CHANTIER],
    budgetLines: [],
    transactions: [carreleur(accountId)],
    baseCurrency: 'CHF',
    now: NOW,
  });

  it('offers an unchecked movement of October on a chosen account', () => {
    const separated = earlier('chantier-dupont');

    expect(rankedPointingCandidates(-3_000, [], [], separated)).toEqual([
      { source: 'transaction', id: 'carreleur', remainingGap: 0 },
    ]);
    expect(
      chosenUncheckedMovements(separated).transactions.map(({ id }) => id),
    ).toEqual(['carreleur']);
  });

  it('offers nothing for the same movement on an account not chosen', () => {
    expect(
      rankedPointingCandidates(-3_000, [], [], earlier('compte-commun')),
    ).toEqual([]);
  });
});
