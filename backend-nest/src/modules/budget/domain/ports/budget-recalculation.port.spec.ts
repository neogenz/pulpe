import { describe, expect, it, jest } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { BusinessException } from '@common/exceptions/business.exception';
import { recalculateAfterCommit } from './budget-recalculation.port';

describe('recalculateAfterCommit', () => {
  const run = (recalculate: (id: string) => Promise<void>, ids: string[]) =>
    recalculateAfterCommit(
      { recalculate },
      ids,
      ERROR_DEFINITIONS.TEMPLATE_UPDATE_FAILED,
      { operation: 'template.update.recalc', affectedBudgetIds: ids },
      { id: 'template-1' },
    );

  it('recalculates each month once, and nothing without a month', async () => {
    const recalculate = jest.fn().mockResolvedValue(undefined);

    await run(recalculate, []);
    await run(recalculate, ['oct', 'nov']);

    expect(recalculate.mock.calls).toEqual([['oct'], ['nov']]);
  });

  it('reports a failure as a critical partial failure, with what the caller knows', async () => {
    const cause = new Error('down');

    const error = (await run(async () => Promise.reject(cause), ['oct']).catch(
      (caught: unknown) => caught,
    )) as BusinessException;

    expect(error.code).toBe('ERR_TEMPLATE_UPDATE_FAILED');
    expect(error.details).toEqual({ id: 'template-1' });
    expect(error.loggingContext).toEqual({
      operation: 'template.update.recalc',
      affectedBudgetIds: ['oct'],
      severity: 'critical',
      partialFailure: true,
    });
    expect(error.cause).toBe(cause);
  });
});
