import { describe, expect, it } from 'bun:test';
import { z } from 'zod';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { parseRpcPayload } from './rpc-payload';

const parse = (payload: unknown) =>
  parseRpcPayload(
    z.array(z.object({ amount: z.string().min(1) }).strict()),
    payload,
    ERROR_DEFINITIONS.BUDGET_CREATE_FAILED,
    { operation: 'createBudget' },
    { reason: 'Invalid payload' },
  );

describe('parseRpcPayload', () => {
  it('returns a payload that matches the contract', () => {
    expect(parse([{ amount: 'cipher' }])).toEqual([{ amount: 'cipher' }]);
  });

  it('keeps what does not match for the logs only', () => {
    let refusal: unknown;
    try {
      parse([{ amount: '', name: 'Loyer' }]);
    } catch (error) {
      refusal = error;
    }

    expect(refusal).toMatchObject({
      code: 'ERR_BUDGET_CREATE_FAILED',
      status: 500,
      details: { reason: 'Invalid payload' },
      loggingContext: {
        operation: 'createBudget',
        validationErrors: [{ path: [0, 'amount'] }, { path: [0] }],
      },
      cause: expect.any(z.ZodError),
    });
  });
});
