import { expect, it } from 'bun:test';
import type { ReadBudgetMonthUseCase } from '@modules/budget/application/read-budget-month.use-case';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
  doubleOf,
} from '@/test/test-mocks';
import { ReconciliationController } from './reconciliation.controller';

it('logs a completion, never a starting amount alone', () => {
  const logger = createMockPinoLogger();
  const user = createMockAuthenticatedUser();
  const controller = new ReconciliationController(
    doubleOf<ReadBudgetMonthUseCase>({}),
    logger,
  );

  controller.updateState({ startingAmount: 3100 }, user);
  expect(logger.info).not.toHaveBeenCalled();

  controller.updateState({ completed: true, startingAmount: 3100 }, user);
  expect(logger.info.mock.calls).toEqual([
    [
      { userId: user.id, operation: 'reconciliation.updateState' },
      'Reconciliation completed',
    ],
  ]);
});
