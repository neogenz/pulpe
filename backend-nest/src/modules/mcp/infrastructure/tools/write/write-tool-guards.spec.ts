import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { z } from 'zod';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import type { CreateBudgetLineUseCase } from '@modules/budget-line/application/create-budget-line.use-case';
import type { SpreadBudgetLineFromLineUseCase } from '@modules/budget-line/application/spread-budget-line-from-line.use-case';
import type { UpdateBudgetLineUseCase } from '@modules/budget-line/application/update-budget-line.use-case';
import type { RemoveTransactionUseCase } from '@modules/transaction/application/remove-transaction.use-case';
import type { UpdateTransactionUseCase } from '@modules/transaction/application/update-transaction.use-case';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { ResolveCurrencyUseCase } from '../../../application/resolve-currency.use-case';
import { AddForecastTool } from './add-forecast.tool';
import { DeleteMovementTool } from './delete-movement.tool';
import { SpreadExpenseTool } from './spread-expense.tool';
import { UpdateForecastTool } from './update-forecast.tool';
import { UpdateMovementTool } from './update-movement.tool';

const ID = '11111111-1111-4111-8111-111111111111';
const user = createMockAuthenticatedUser();
const GOAL = '22222222-2222-4222-8222-222222222222';

const currency = {
  execute: async (amount: number) => ({ amount, targetCurrency: 'CHF' }),
} as unknown as ResolveCurrencyUseCase;

const forecast = { id: ID, name: 'Loyer', amount: 10 } as BudgetLine;
const movement = { id: ID, name: 'Café', amount: 10 } as Transaction;

const answering = <T>(value: T) => {
  const execute = mock(async (..._args: unknown[]) => value);
  return { execute, useCase: { execute } };
};

const asksUser = (result: { text: string; wrote?: false }) => {
  expect(result.text.startsWith('Information manquante')).toBe(true);
  expect(result.wrote).toBe(false);
};

describe('update_forecast guards', () => {
  it.each([
    ['a currency without an amount', { currency: 'EUR' as const }],
    ['nothing besides the id', {}],
  ])('asks instead of writing for %s', async (_, args) => {
    const { execute, useCase } = answering(forecast);
    const result = await new UpdateForecastTool(
      useCase as unknown as UpdateBudgetLineUseCase,
      currency,
    ).execute(
      {
        forecastId: ID,
        ...args,
      },
      user,
    );
    asksUser(result);
    expect(execute).not.toHaveBeenCalled();
  });

  it('writes when an amount comes with its currency', async () => {
    const { execute, useCase } = answering(forecast);
    const result = await new UpdateForecastTool(
      useCase as unknown as UpdateBudgetLineUseCase,
      currency,
    ).execute(
      {
        forecastId: ID,
        amount: 12,
        currency: 'EUR',
      },
      user,
    );
    expect(result.wrote).toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('marks a renamed forecast as manually adjusted', async () => {
    const { execute, useCase } = answering(forecast);
    await new UpdateForecastTool(
      useCase as unknown as UpdateBudgetLineUseCase,
      currency,
    ).execute(
      {
        forecastId: ID,
        name: 'Autre',
      },
      user,
    );
    expect(execute).toHaveBeenCalledWith(
      ID,
      { id: ID, name: 'Autre', isManuallyAdjusted: true },
      user,
    );
  });
});

describe('update_movement guards', () => {
  it.each([
    ['a currency without an amount', { currency: 'EUR' as const }],
    ['nothing besides the id', {}],
  ])('asks instead of writing for %s', async (_, args) => {
    const { execute, useCase } = answering(movement);
    const result = await new UpdateMovementTool(
      useCase as unknown as UpdateTransactionUseCase,
      currency,
    ).execute(
      {
        movementId: ID,
        ...args,
      },
      user,
    );
    asksUser(result);
    expect(execute).not.toHaveBeenCalled();
  });

  it('writes when an amount comes with its currency', async () => {
    const { execute, useCase } = answering(movement);
    const result = await new UpdateMovementTool(
      useCase as unknown as UpdateTransactionUseCase,
      currency,
    ).execute(
      {
        movementId: ID,
        amount: 12,
        currency: 'EUR',
      },
      user,
    );
    expect(result.wrote).toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

it('delete_movement refuses to report the deletion of an unknown movement', async () => {
  const { execute, useCase } = answering(undefined);
  await new DeleteMovementTool(
    useCase as unknown as RemoveTransactionUseCase,
  ).execute({ movementId: ID }, user);
  expect(execute).toHaveBeenCalledWith(ID, user, { mustExist: true });
});

describe('add_forecast savings goal guard', () => {
  const base = {
    budgetId: ID,
    name: 'Vacances',
    amount: 100,
    recurrence: 'fixed' as const,
    savingsGoalId: GOAL,
  };

  it('asks instead of silently dropping a goal on a non-saving forecast', async () => {
    const { execute, useCase } = answering(forecast);
    const result = await new AddForecastTool(
      useCase as unknown as CreateBudgetLineUseCase,
      currency,
    ).execute(
      {
        ...base,
        kind: 'expense',
      },
      user,
    );
    asksUser(result);
    expect(execute).not.toHaveBeenCalled();
  });

  it('creates the forecast when the goal rides on a saving', async () => {
    const { execute, useCase } = answering(forecast);
    await new AddForecastTool(
      useCase as unknown as CreateBudgetLineUseCase,
      currency,
    ).execute(
      {
        ...base,
        kind: 'saving',
      },
      user,
    );
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

describe('spread_expense months', () => {
  const schema = z.object(
    new SpreadExpenseTool({} as SpreadBudgetLineFromLineUseCase)
      .inputSchema as z.ZodRawShape,
  );
  const months = (...periods: [number, number][]) =>
    periods.map(([month, year]) => ({ month, year }));

  it('rejects the same month twice before any write', () => {
    expect(
      schema.safeParse({
        forecastId: ID,
        months: months([10, 2026], [10, 2026]),
      }).success,
    ).toBe(false);
  });

  it('accepts two distinct months', () => {
    expect(
      schema.safeParse({
        forecastId: ID,
        months: months([10, 2026], [11, 2026]),
      }).success,
    ).toBe(true);
  });
});
