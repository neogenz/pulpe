import { describe, expect, it } from 'vitest';
import {
  budgetLineSavingsWithdrawalCreateSchema,
  budgetLineSavingsWithdrawalDeleteQuerySchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';

const BUDGET_ID = '123e4567-e89b-12d3-a456-426614174000';
const GROUP_ID = '223e4567-e89b-12d3-a456-426614174000';

const FX_REFUSED = expect.stringContaining(
  'custom Métadonnées de change incohérentes',
);

const buildPayload = (overrides: Record<string, unknown> = {}) => ({
  budgetId: BUDGET_ID,
  amount: 280,
  incomeName: 'Mon épargne',
  savingName: 'Remettre sur ton épargne',
  ...overrides,
});

describe('budgetLineSavingsWithdrawalCreateSchema', () => {
  it('should accept a minimal payload without FX or group id', () => {
    const result =
      budgetLineSavingsWithdrawalCreateSchema.safeParse(buildPayload());

    expect(result.success).toBe(true);
  });

  it('should accept a client idempotency key', () => {
    const result = budgetLineSavingsWithdrawalCreateSchema.safeParse(
      buildPayload({ groupId: GROUP_ID }),
    );

    expect(result.success).toBe(true);
  });

  it('should accept the full frozen FX quad with distinct currencies', () => {
    const result = budgetLineSavingsWithdrawalCreateSchema.safeParse(
      buildPayload({
        originalAmount: 300,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 0.94,
      }),
    );

    expect(result.success).toBe(true);
  });

  it('should accept target-only FX metadata', () => {
    const result = budgetLineSavingsWithdrawalCreateSchema.safeParse(
      buildPayload({ targetCurrency: 'CHF' }),
    );

    expect(result.success).toBe(true);
  });

  it('should reject an incoherent FX triad (rate without currencies)', () => {
    expect(
      refusals(
        budgetLineSavingsWithdrawalCreateSchema,
        buildPayload({ exchangeRate: 0.94 }),
      ),
    ).toEqual([FX_REFUSED]);
  });

  it('should reject a full FX quad with identical currencies', () => {
    expect(
      refusals(
        budgetLineSavingsWithdrawalCreateSchema,
        buildPayload({
          originalAmount: 300,
          originalCurrency: 'CHF',
          targetCurrency: 'CHF',
          exchangeRate: 1,
        }),
      ),
    ).toEqual([FX_REFUSED]);
  });

  it('should reject a non-positive amount', () => {
    expect(
      refusals(
        budgetLineSavingsWithdrawalCreateSchema,
        buildPayload({ amount: 0 }),
      ),
    ).toEqual(['amount too_small']);
  });

  it('should reject unknown fields (strict contract)', () => {
    expect(
      refusals(
        budgetLineSavingsWithdrawalCreateSchema,
        buildPayload({ months: [{ year: 2026, month: 8 }] }),
      ),
    ).toEqual(['unrecognized_keys months']);
  });

  it('should reject a missing repayment name', () => {
    expect(
      refusals(
        budgetLineSavingsWithdrawalCreateSchema,
        buildPayload({ savingName: '' }),
      ),
    ).toEqual(['savingName too_small']);
  });
});

describe('budgetLineSavingsWithdrawalDeleteQuerySchema', () => {
  it.each(['pair', 'repayment'] as const)('should accept scope %s', (scope) => {
    const result = budgetLineSavingsWithdrawalDeleteQuerySchema.safeParse({
      scope,
    });

    expect(result.success).toBe(true);
  });

  it('should reject an unknown scope', () => {
    expect(
      refusals(budgetLineSavingsWithdrawalDeleteQuerySchema, {
        scope: 'income',
      }),
    ).toEqual(['scope invalid_value']);
  });
});
