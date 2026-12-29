import { describe, expect, it } from 'vitest';
import {
  budgetLineCreateSchema,
  budgetLineSchema,
  savingsGoalCreateSchema,
  savingsGoalSchema,
  templateLineCreateSchema,
  templateLineSchema,
  templateLineUpdateSchema,
  transactionCreateSchema,
  transactionSchema,
  transactionUpdateSchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';

// z.coerce.number() would turn true into 1 and [1.2] into 1.2, both valid rates.
const NOT_A_RATE = [true, false, [1.2], ['1.2'], {}, '', '1.08', Infinity];

const read = {
  transactionSchema,
  templateLineSchema,
  savingsGoalSchema,
  budgetLineSchema,
};
const write = {
  transactionCreateSchema,
  transactionUpdateSchema,
  templateLineCreateSchema,
  templateLineUpdateSchema,
  savingsGoalCreateSchema,
  budgetLineCreateSchema,
};

describe('exchangeRate', () => {
  it.each(Object.entries({ ...read, ...write }))(
    '%s takes a number and never converts anything else into one',
    (_name, { shape: { exchangeRate } }) => {
      expect(exchangeRate.parse(1.08)).toBe(1.08);
      expect(exchangeRate.parse(undefined)).toBeUndefined();
      for (const value of NOT_A_RATE) {
        expect(refusals(exchangeRate, value)).toEqual(['invalid_type']);
      }
    },
  );

  it.each(Object.entries(read))('%s reads a null rate', (_name, schema) => {
    expect(schema.shape.exchangeRate.parse(null)).toBeNull();
  });

  it.each(Object.entries(write))(
    '%s refuses a rate of zero or below',
    (_name, { shape: { exchangeRate } }) => {
      expect(refusals(exchangeRate, 0)).toEqual(['too_small']);
      expect(refusals(exchangeRate, -1.5)).toEqual(['too_small']);
    },
  );
});
