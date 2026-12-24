import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { API_ERROR_CODES } from 'pulpe-shared';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { BudgetWithDetails } from '@modules/budget/domain/budget.entity';
import type { ReadBudgetMonthUseCase } from '@modules/budget/application/read-budget-month.use-case';
import type { UpdateBudgetLineUseCase } from '@modules/budget-line/application/update-budget-line.use-case';
import type { UpdateTransactionUseCase } from '@modules/transaction/application/update-transaction.use-case';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import { AdjustOverMonthsUseCase } from './adjust-over-months.use-case';
import type { ResolveCurrencyUseCase } from './resolve-currency.use-case';

const user = createMockAuthenticatedUser();
const TEMPLATE_LINE = 'tl-rent';

const line = (id: string, over: Partial<BudgetLine> = {}): BudgetLine =>
  ({
    id,
    name: 'Loyer',
    amount: 1600,
    kind: 'expense',
    templateLineId: null,
    ...over,
  }) as BudgetLine;

const movement = (id: string, over: Partial<Transaction> = {}): Transaction =>
  ({
    id,
    name: 'Courses',
    amount: 80,
    kind: 'expense',
    budgetLineId: null,
    ...over,
  }) as Transaction;

const month = (
  budgetLines: BudgetLine[],
  transactions: Transaction[] = [],
  separated: { budgetLines: BudgetLine[] } = { budgetLines: [] },
): BudgetWithDetails =>
  ({
    budgetLines,
    transactions,
    separatedAccounts: [
      { accountId: 'chantier', transactions: [], ...separated },
    ],
  }) as unknown as BudgetWithDetails;

/** Months are read in order from March 2027; `null` = no budget that month. */
function setup(months: (BudgetWithDetails | null)[]) {
  const readMonth = mock(
    async (m: number, y: number) => months[(y - 2027) * 12 + m - 3] ?? null,
  );
  const updateLine = mock(async (id: string, _patch: unknown) => ({ id }));
  const updateMovement = mock(async (id: string, _patch: unknown) => ({ id }));
  const resolve = mock(async (amount: number) => ({
    amount,
    targetCurrency: 'CHF',
  }));
  const useCase = new AdjustOverMonthsUseCase(
    { readMonth } as unknown as ReadBudgetMonthUseCase,
    { execute: updateLine } as unknown as UpdateBudgetLineUseCase,
    { execute: updateMovement } as unknown as UpdateTransactionUseCase,
    { execute: resolve } as unknown as ResolveCurrencyUseCase,
  );
  return { useCase, updateLine, updateMovement, resolve };
}

/** An update that writes the patch into the fixtures; the ids in `down` fail like a server error. */
function writeInto(months: BudgetWithDetails[], down: ReadonlySet<string>) {
  return async (id: string, patch: unknown) => {
    if (down.has(id)) throw new Error('db down');
    const item = months
      .flatMap((m) => [...m.budgetLines, ...m.transactions])
      .find((x) => x.id === id);
    Object.assign(item as object, patch);
    return { id };
  };
}

const from = { month: 3, year: 2027 };
const periods = (...ms: number[]) => ms.map((m) => ({ month: m, year: 2027 }));

describe('AdjustOverMonthsUseCase', () => {
  it('follows the template line across months, even when renamed there', async () => {
    const { useCase, updateLine, resolve } = setup([
      month([line('a', { templateLineId: TEMPLATE_LINE })]),
      month([
        line('b', { templateLineId: TEMPLATE_LINE, name: 'Loyer Paris' }),
        line('b-same-name', { name: 'Loyer', templateLineId: 'other' }),
      ]),
      month([line('c', { name: 'Charges', templateLineId: 'other' })]),
    ]);

    const result = await useCase.execute(
      {
        target: 'forecast',
        id: 'a',
        from,
        count: 3,
        amount: 1650,
      },
      user,
    );

    expect(result).toEqual({
      status: 'done',
      updated: periods(3, 4),
      missingMonths: [],
      unmatched: periods(5),
      alreadyNamed: [],
      failed: [],
    });
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['b', 'a']);
    expect(updateLine.mock.calls[1][1]).toEqual({
      id: 'a',
      amount: 1650,
      targetCurrency: 'CHF',
      isManuallyAdjusted: true,
    });
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  // CA22: the occurrences of a separated prévision live in its section.
  it('finds a separated forecast and its equivalents in the other months', async () => {
    const { useCase, updateLine } = setup([
      month([], [], {
        budgetLines: [line('a', { templateLineId: TEMPLATE_LINE })],
      }),
      month([], [], {
        budgetLines: [line('b', { templateLineId: TEMPLATE_LINE })],
      }),
    ]);

    const result = await useCase.execute(
      {
        target: 'forecast',
        id: 'a',
        from,
        count: 2,
        amount: 1650,
      },
      user,
    );

    expect(result).toMatchObject({ status: 'done', updated: periods(3, 4) });
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['b', 'a']);
  });

  it('falls back to name and kind in a month built from another template', async () => {
    const { useCase, updateLine } = setup([
      month([line('a', { templateLineId: TEMPLATE_LINE })]),
      month([line('b', { name: ' loyer', templateLineId: 'summer-rent' })]),
      month([line('c', { kind: 'saving', templateLineId: 'summer-rent' })]),
    ]);

    const result = await useCase.execute(
      {
        target: 'forecast',
        id: 'a',
        from,
        count: 3,
        amount: 1800,
      },
      user,
    );

    expect(result).toMatchObject({
      updated: periods(3, 4),
      unmatched: periods(5),
    });
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['b', 'a']);
  });

  it('matches a forecast without template line on trimmed name and same kind', async () => {
    const { useCase, updateLine } = setup([
      month([line('a')]),
      month([line('b', { name: '  loyer ' })]),
      month([line('c', { kind: 'saving' })]),
    ]);

    const result = await useCase.execute(
      {
        target: 'forecast',
        id: 'a',
        from,
        count: 3,
        name: 'Loyer 2027',
      },
      user,
    );

    expect(result).toMatchObject({
      updated: periods(3, 4),
      unmatched: periods(5),
    });
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['b', 'a']);
    expect(updateLine.mock.calls[0][1]).toEqual({
      id: 'b',
      name: 'Loyer 2027',
      isManuallyAdjusted: true,
    });
  });

  it('lists a month without budget and never creates it', async () => {
    const { useCase, updateLine } = setup([
      month([line('a')]),
      null,
      month([line('c')]),
    ]);

    const result = await useCase.execute(
      {
        target: 'forecast',
        id: 'a',
        from,
        count: 3,
        amount: 10,
      },
      user,
    );

    expect(result).toMatchObject({
      updated: periods(3, 5),
      missingMonths: periods(4),
    });
    expect(updateLine).toHaveBeenCalledTimes(2);
  });

  it('asks before writing when a month has several candidates', async () => {
    const { useCase, updateLine, updateMovement, resolve } = setup([
      month([line('a')]),
      month([line('b1', { amount: 1 }), line('b2', { amount: 2 })]),
    ]);
    const input = {
      target: 'forecast' as const,
      id: 'a',
      from,
      count: 2,
      amount: 10,
    };

    const first = await useCase.execute(input, user);

    expect(first).toEqual({
      status: 'ambiguous',
      months: [
        {
          period: periods(4)[0],
          candidates: [
            expect.objectContaining({ id: 'b1' }),
            expect.objectContaining({ id: 'b2' }),
          ],
        },
      ],
    });
    expect(updateLine).not.toHaveBeenCalled();
    expect(updateMovement).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();

    const answered = await useCase.execute(
      { ...input, chosenIds: ['b2'] },
      user,
    );

    expect(answered).toMatchObject({ status: 'done', updated: periods(3, 4) });
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['b2', 'a']);
  });

  it('updates the same-name movement on the equivalent forecast, without touching forecasts', async () => {
    const { useCase, updateLine, updateMovement } = setup([
      month(
        [line('fa', { templateLineId: TEMPLATE_LINE })],
        [movement('ma', { budgetLineId: 'fa' })],
      ),
      month(
        [line('fb', { templateLineId: TEMPLATE_LINE })],
        [
          movement('mb', { budgetLineId: 'fb', name: ' courses' }),
          movement('other', { budgetLineId: 'fb', name: 'Essence' }),
        ],
      ),
    ]);

    const result = await useCase.execute(
      {
        target: 'movement',
        id: 'ma',
        from,
        count: 2,
        amount: 90,
      },
      user,
    );

    expect(result).toMatchObject({ status: 'done', updated: periods(3, 4) });
    expect(updateMovement.mock.calls.map((c) => c[0])).toEqual(['mb', 'ma']);
    expect(updateLine).not.toHaveBeenCalled();
  });

  it('rejects a movement that has no forecast', async () => {
    const { useCase, updateMovement } = setup([month([], [movement('ma')])]);

    const error = await useCase
      .execute(
        { target: 'movement', id: 'ma', from, count: 1, amount: 1 },
        user,
      )
      .catch((e) => e);

    expect(error).toBeInstanceOf(BusinessException);
    expect(error.code).toBe(API_ERROR_CODES.VALIDATION_FAILED);
    expect(updateMovement).not.toHaveBeenCalled();
  });

  it('rejects unknown references', async () => {
    const { useCase } = setup([month([line('a')])]);

    const noForecast = await useCase
      .execute(
        { target: 'forecast', id: 'zzz', from, count: 1, amount: 1 },
        user,
      )
      .catch((e) => e);
    const noMovement = await useCase
      .execute(
        { target: 'movement', id: 'zzz', from, count: 1, amount: 1 },
        user,
      )
      .catch((e) => e);

    expect(noForecast.code).toBe(ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND.code);
    expect(noMovement.code).toBe(ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND.code);
  });

  it('names the missing month, not the id, when the first month has no budget', async () => {
    const { useCase } = setup([null, month([line('b')])]);

    for (const target of ['forecast', 'movement'] as const) {
      const error = await useCase
        .execute({ target, id: 'a', from, count: 2, amount: 1 }, user)
        .catch((e) => e);

      expect(error.code).toBe(ERROR_DEFINITIONS.BUDGET_NOT_FOUND.code);
    }
  });

  it('refuses two picks in one month instead of asking again, and writes nothing', async () => {
    const { useCase, updateLine } = setup([
      month([line('a')]),
      month([line('b1'), line('b2')]),
    ]);

    const error = await useCase
      .execute(
        {
          target: 'forecast',
          id: 'a',
          from,
          count: 2,
          amount: 10,
          chosenIds: ['b1', 'b2'],
        },
        user,
      )
      .catch((e) => e);

    expect(error.code).toBe(API_ERROR_CODES.VALIDATION_FAILED);
    expect(error.message).toContain('4/2027');
    expect(updateLine).not.toHaveBeenCalled();
  });

  it('records a refused month and goes on with the others', async () => {
    const { useCase, updateLine } = setup([
      month([line('a')]),
      month([line('b')]),
      month([line('c')]),
    ]);
    updateLine.mockImplementation(async (id: string) => {
      if (id === 'b') {
        throw new BusinessException(ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND, {
          id,
        });
      }
      return { id };
    });

    const result = await useCase.execute(
      {
        target: 'forecast',
        id: 'a',
        from,
        count: 3,
        amount: 5,
      },
      user,
    );

    expect(result).toMatchObject({
      updated: periods(3, 5),
      failed: [{ period: periods(4)[0], reason: 'introuvable' }],
    });
  });

  it('lists refused months in month order, the first one included', async () => {
    const { useCase, updateLine } = setup([
      month([line('a')]),
      month([line('b')]),
    ]);
    updateLine.mockImplementation(async () => {
      throw new BusinessException(ERROR_DEFINITIONS.REQUIRED_DATA_MISSING);
    });

    const result = await useCase.execute(
      {
        target: 'forecast',
        id: 'a',
        from,
        count: 2,
        amount: 5,
      },
      user,
    );

    expect(result).toMatchObject({ updated: [] });
    expect(
      (result as { failed: { period: unknown }[] }).failed.map((f) => f.period),
    ).toEqual(periods(3, 4));
  });

  it('writes the first month last, so a retry after a server failure still finds it', async () => {
    const months = [month([line('a')]), month([line('b')]), month([line('c')])];
    const { useCase, updateLine } = setup(months);
    const down = new Set(['c']);
    updateLine.mockImplementation(writeInto(months, down));
    const input = {
      target: 'forecast' as const,
      id: 'a',
      from,
      count: 3,
      name: 'Loyer 2027',
    };

    await expect(useCase.execute(input, user)).rejects.toThrow('db down');
    // The reference month, matched on by name, is still untouched.
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['b', 'c']);

    down.clear();
    updateLine.mockClear();
    const retried = await useCase.execute(input, user);

    // April was renamed by the failed attempt: said so, not called unmatched.
    expect(retried).toMatchObject({
      updated: periods(3, 5),
      unmatched: [],
      alreadyNamed: periods(4),
    });
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['c', 'a']);
  });

  it('keeps the user pick on a retry after a rename failed part way', async () => {
    const months = [
      month([line('a')]),
      month([line('b1'), line('b2')]),
      month([line('c')]),
    ];
    const { useCase, updateLine } = setup(months);
    const down = new Set(['c']);
    updateLine.mockImplementation(writeInto(months, down));
    const input = {
      target: 'forecast' as const,
      id: 'a',
      from,
      count: 3,
      name: 'Loyer 2027',
      chosenIds: ['b2'],
    };

    await expect(useCase.execute(input, user)).rejects.toThrow('db down');
    down.clear();
    updateLine.mockClear();
    const retried = await useCase.execute(input, user);

    expect(retried).toMatchObject({ updated: periods(3, 4, 5) });
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['b2', 'c', 'a']);
    expect(months[1].budgetLines.map((l) => l.name)).toEqual([
      'Loyer',
      'Loyer 2027',
    ]);
  });

  it('keeps the user pick among same-name movements on a retry', async () => {
    const months = [
      month(
        [line('fa', { templateLineId: TEMPLATE_LINE })],
        [movement('ma', { budgetLineId: 'fa' })],
      ),
      month(
        [line('fb', { templateLineId: TEMPLATE_LINE })],
        [
          movement('mb1', { budgetLineId: 'fb' }),
          movement('mb2', { budgetLineId: 'fb' }),
        ],
      ),
      month(
        [line('fc', { templateLineId: TEMPLATE_LINE })],
        [movement('mc', { budgetLineId: 'fc' })],
      ),
    ];
    const { useCase, updateMovement } = setup(months);
    const down = new Set(['mc']);
    updateMovement.mockImplementation(writeInto(months, down));
    const input = {
      target: 'movement' as const,
      id: 'ma',
      from,
      count: 3,
      name: 'Migros',
      chosenIds: ['mb2'],
    };

    await expect(useCase.execute(input, user)).rejects.toThrow('db down');
    down.clear();
    updateMovement.mockClear();
    await useCase.execute(input, user);

    expect(updateMovement.mock.calls.map((c) => c[0])).toEqual([
      'mb2',
      'mc',
      'ma',
    ]);
    expect(months[1].transactions.map((t) => t.name)).toEqual([
      'Courses',
      'Migros',
    ]);
  });

  it('writes the old-name item on a first call even when another one already carries the new name', async () => {
    const { useCase, updateLine } = setup([
      month([line('a')]),
      month([line('b'), line('x', { name: 'Loyer 2027', amount: 9 })]),
    ]);

    const result = await useCase.execute(
      {
        target: 'forecast',
        id: 'a',
        from,
        count: 2,
        name: 'Loyer 2027',
        amount: 1700,
      },
      user,
    );

    expect(result).toMatchObject({ status: 'done', updated: periods(3, 4) });
    expect(updateLine.mock.calls.map((c) => c[0])).toEqual(['b', 'a']);
  });

  it('rethrows an unexpected error', async () => {
    const { useCase, updateLine } = setup([month([line('a')])]);
    updateLine.mockImplementation(async () => {
      throw new Error('boom');
    });

    await expect(
      useCase.execute(
        {
          target: 'forecast',
          id: 'a',
          from,
          count: 1,
          amount: 5,
        },
        user,
      ),
    ).rejects.toThrow('boom');
  });
});
