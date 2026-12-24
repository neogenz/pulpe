import { describe, expect, it } from 'vitest';
import {
  exchangeRateWire,
  exchangeRateWirePositive,
  transactionSchema,
  transactionCreateSchema,
  transactionUpdateSchema,
  templateLineSchema,
  templateLineCreateSchema,
  templateLineCreateWithoutTemplateIdSchema,
  templateLineUpdateSchema,
  savingsGoalSchema,
  savingsGoalCreateSchema,
  budgetLineSchema,
  budgetLineCreateSchema,
} from '../schemas.js';

// PUL-114 CI canary: exchange_rate is NUMERIC(18,8) (PostgREST returns string).
// Hardened wire schema narrows to `number | string` + rejects non-finite values,
// because z.coerce.number() silently accepts booleans (true→1) and arrays ([1.2]→1.2).

const NON_COERCIBLE_INPUTS = [
  { label: 'boolean true', val: true },
  { label: 'boolean false', val: false },
  { label: 'array [1.2]', val: [1.2] },
  { label: 'string array ["1.2"]', val: ['1.2'] },
  { label: 'empty array', val: [] },
  { label: 'empty object', val: {} },
  { label: 'empty string ""', val: '' },
  { label: 'whitespace string "   "', val: '   ' },
  { label: 'Infinity (number)', val: Infinity },
  { label: '-Infinity (number)', val: -Infinity },
  { label: 'string "Infinity"', val: 'Infinity' },
  { label: 'string "-Infinity"', val: '-Infinity' },
] as const;

function innermost(field: unknown): unknown {
  const { unwrap } = field as { unwrap?: () => unknown };
  return unwrap
    ? innermost((field as { unwrap: () => unknown }).unwrap())
    : field;
}

describe('PUL-114 exchangeRate coercion regression', () => {
  describe.each([
    { name: 'exchangeRateWire', schema: exchangeRateWire },
    { name: 'exchangeRateWirePositive', schema: exchangeRateWirePositive },
  ])('$name', ({ schema }) => {
    it('should coerce string "1.08" to number 1.08', () => {
      expect(schema.parse('1.08')).toBe(1.08);
    });

    it('should pass through number 1.08 unchanged', () => {
      expect(schema.parse(1.08)).toBe(1.08);
    });

    it('should reject non-numeric string "abc"', () => {
      expect(schema.safeParse('abc').success).toBe(false);
    });

    it.each(NON_COERCIBLE_INPUTS)(
      'should reject $label (narrowing + finite-number guards)',
      ({ val }) => {
        expect(schema.safeParse(val).success).toBe(false);
      },
    );
  });

  it.each(['0', 0, '-1.5', -1.5])(
    'should refuse %j as a written rate (.positive())',
    (value) => {
      expect(exchangeRateWirePositive.safeParse(value).success).toBe(false);
    },
  );

  it.each([
    ['transactionSchema', transactionSchema],
    ['templateLineSchema', templateLineSchema],
    ['savingsGoalSchema', savingsGoalSchema],
    ['budgetLineSchema', budgetLineSchema],
  ])('%s reads a nullable, optional wire rate', (_name, schema) => {
    const field = schema.shape.exchangeRate;

    expect(innermost(field)).toBe(innermost(exchangeRateWire));
    expect(field.parse(null)).toBeNull();
    expect(field.parse(undefined)).toBeUndefined();
  });

  it.each([
    ['transactionCreateSchema', transactionCreateSchema],
    ['transactionUpdateSchema', transactionUpdateSchema],
    ['templateLineCreateSchema', templateLineCreateSchema],
    [
      'templateLineCreateWithoutTemplateIdSchema',
      templateLineCreateWithoutTemplateIdSchema,
    ],
    ['templateLineUpdateSchema', templateLineUpdateSchema],
    ['savingsGoalCreateSchema', savingsGoalCreateSchema],
    ['budgetLineCreateSchema', budgetLineCreateSchema],
  ])('%s writes an optional positive rate', (_name, schema) => {
    const field = schema.shape.exchangeRate;

    expect(innermost(field)).toBe(innermost(exchangeRateWirePositive));
    expect(field.parse(undefined)).toBeUndefined();
  });
});
