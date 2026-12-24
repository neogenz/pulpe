import { describe, expect, it } from 'vitest';
import {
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
  type Transaction,
  type TransactionCreate,
  type TemplateLine,
  type TemplateLineCreateWithoutTemplateId,
  type SavingsGoal,
  type SavingsGoalCreate,
  type BudgetLine,
  type BudgetLineCreate,
} from '../schemas.js';

// PUL-114 CI canary: exchange_rate is NUMERIC(18,8) (PostgREST returns string).
// Hardened wire schema narrows to `number | string` + rejects non-finite values,
// because z.coerce.number() silently accepts booleans (true→1) and arrays ([1.2]→1.2).

const TRANSACTION_ID = '550e8400-e29b-41d4-a716-446655440000';
const BUDGET_ID = '550e8400-e29b-41d4-a716-446655440001';
const TEMPLATE_ID = '550e8400-e29b-41d4-a716-446655440002';
const USER_ID = '550e8400-e29b-41d4-a716-446655440003';
const ISO_DATETIME = '2026-01-01T00:00:00+00:00';
const VALID_FUTURE_TARGET_DATE = new Date(
  Date.UTC(new Date().getUTCFullYear() + 1, new Date().getUTCMonth(), 1),
)
  .toISOString()
  .slice(0, 10);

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
const baseTransaction: Transaction = {
  id: TRANSACTION_ID,
  budgetId: BUDGET_ID,
  budgetLineId: null,
  name: 'Loyer',
  amount: 1200,
  kind: 'expense',
  transactionDate: ISO_DATETIME,
  createdAt: ISO_DATETIME,
  updatedAt: ISO_DATETIME,
  checkedAt: null,
};
const baseTemplateLine: TemplateLine = {
  id: TRANSACTION_ID,
  templateId: TEMPLATE_ID,
  savingsGoalId: null,
  assetId: null,
  name: 'Loyer',
  amount: 1200,
  kind: 'expense',
  recurrence: 'fixed',
  description: 'Loyer',
  createdAt: ISO_DATETIME,
  updatedAt: ISO_DATETIME,
};
const baseTransactionCreate: TransactionCreate = {
  budgetId: BUDGET_ID,
  name: 'Loyer',
  amount: 1200,
  kind: 'expense',
};
const baseTemplateLineCreate: TemplateLineCreateWithoutTemplateId & {
  templateId: string;
} = {
  templateId: TEMPLATE_ID,
  name: 'Loyer',
  amount: 1200,
  kind: 'expense',
  recurrence: 'fixed',
  description: 'Loyer',
};
const baseTemplateLineCreateWithoutTemplateId: TemplateLineCreateWithoutTemplateId =
  {
    name: 'Loyer',
    amount: 1200,
    kind: 'expense',
    recurrence: 'fixed',
    description: 'Loyer',
  };
const baseSavingsGoal: SavingsGoal = {
  id: TRANSACTION_ID,
  userId: USER_ID,
  name: 'New car',
  startDate: null,
  targetAmount: 5000,
  targetDate: '2099-01-01',
  status: 'ACTIVE',
  createdAt: ISO_DATETIME,
  updatedAt: ISO_DATETIME,
};
const baseSavingsGoalCreate: SavingsGoalCreate = {
  name: 'New car',
  targetAmount: 5000,
  targetDate: VALID_FUTURE_TARGET_DATE,
  status: 'ACTIVE',
};
const baseBudgetLine: BudgetLine = {
  id: TRANSACTION_ID,
  budgetId: BUDGET_ID,
  templateLineId: null,
  savingsGoalId: null,
  assetId: null,
  name: 'Loyer',
  amount: 1200,
  kind: 'expense',
  recurrence: 'fixed',
  isManuallyAdjusted: false,
  checkedAt: null,
  createdAt: ISO_DATETIME,
  updatedAt: ISO_DATETIME,
};
const baseBudgetLineCreate: BudgetLineCreate = {
  budgetId: BUDGET_ID,
  name: 'Loyer',
  amount: 1200,
  kind: 'expense',
  recurrence: 'fixed',
  isManuallyAdjusted: false,
};
const readSchemas = [
  {
    name: 'transactionSchema',
    schema: transactionSchema,
    base: baseTransaction,
  },
  {
    name: 'templateLineSchema',
    schema: templateLineSchema,
    base: baseTemplateLine,
  },
  {
    name: 'savingsGoalSchema',
    schema: savingsGoalSchema,
    base: baseSavingsGoal,
  },
  {
    name: 'budgetLineSchema',
    schema: budgetLineSchema,
    base: baseBudgetLine,
  },
] as const;
const writeSchemas = [
  {
    name: 'transactionCreateSchema',
    schema: transactionCreateSchema,
    base: baseTransactionCreate,
  },
  {
    name: 'transactionUpdateSchema',
    schema: transactionUpdateSchema,
    base: {},
  },
  {
    name: 'templateLineCreateSchema',
    schema: templateLineCreateSchema,
    base: baseTemplateLineCreate,
  },
  {
    name: 'templateLineCreateWithoutTemplateIdSchema',
    schema: templateLineCreateWithoutTemplateIdSchema,
    base: baseTemplateLineCreateWithoutTemplateId,
  },
  {
    name: 'templateLineUpdateSchema',
    schema: templateLineUpdateSchema,
    base: {},
  },
  {
    name: 'savingsGoalCreateSchema',
    schema: savingsGoalCreateSchema,
    base: baseSavingsGoalCreate,
  },
  {
    name: 'budgetLineCreateSchema',
    schema: budgetLineCreateSchema,
    base: baseBudgetLineCreate,
  },
] as const;
describe('PUL-114 exchangeRate coercion regression', () => {
  describe.each(readSchemas)(
    '$name (read: nullable + optional coerce)',
    ({ schema, base }) => {
      it('should coerce string "1.08" to number 1.08', () => {
        const result = schema.parse({ ...base, exchangeRate: '1.08' });

        expect(result.exchangeRate).toBe(1.08);
        expect(typeof result.exchangeRate).toBe('number');
      });

      it('should pass through number 1.08 unchanged', () => {
        const result = schema.parse({ ...base, exchangeRate: 1.08 });

        expect(result.exchangeRate).toBe(1.08);
        expect(typeof result.exchangeRate).toBe('number');
      });

      it('should accept null for mono-currency rows', () => {
        const result = schema.parse({ ...base, exchangeRate: null });

        expect(result.exchangeRate).toBeNull();
      });

      it('should accept missing exchangeRate (optional)', () => {
        const result = schema.parse(base);

        expect(result.exchangeRate).toBeUndefined();
      });

      it('should reject non-numeric string "abc"', () => {
        const result = schema.safeParse({ ...base, exchangeRate: 'abc' });

        expect(result.success).toBe(false);
      });

      it.each(NON_COERCIBLE_INPUTS)(
        'should reject $label (narrowing + finite-number guards)',
        ({ val }) => {
          const result = schema.safeParse({ ...base, exchangeRate: val });

          expect(result.success).toBe(false);
        },
      );
    },
  );

  describe.each(writeSchemas)(
    '$name (write: positive + optional coerce)',
    ({ schema, base }) => {
      it('should coerce string "1.08" to number 1.08', () => {
        const result = schema.parse({ ...base, exchangeRate: '1.08' });

        expect(result.exchangeRate).toBe(1.08);
        expect(typeof result.exchangeRate).toBe('number');
      });

      it('should pass through number 1.08 unchanged', () => {
        const result = schema.parse({ ...base, exchangeRate: 1.08 });

        expect(result.exchangeRate).toBe(1.08);
        expect(typeof result.exchangeRate).toBe('number');
      });

      it('should reject string "0" (coerced to zero, fails .positive())', () => {
        const result = schema.safeParse({ ...base, exchangeRate: '0' });

        expect(result.success).toBe(false);
      });

      it('should reject literal number 0 (native path, fails .positive())', () => {
        const result = schema.safeParse({ ...base, exchangeRate: 0 });

        expect(result.success).toBe(false);
      });

      it('should reject negative string "-1.5"', () => {
        const result = schema.safeParse({ ...base, exchangeRate: '-1.5' });

        expect(result.success).toBe(false);
      });

      it('should accept missing exchangeRate (optional)', () => {
        const result = schema.parse(base);

        expect(result.exchangeRate).toBeUndefined();
      });

      it('should reject non-numeric string "abc"', () => {
        const result = schema.safeParse({ ...base, exchangeRate: 'abc' });

        expect(result.success).toBe(false);
      });

      it.each(NON_COERCIBLE_INPUTS)(
        'should reject $label (narrowing + finite-number guards)',
        ({ val }) => {
          const result = schema.safeParse({ ...base, exchangeRate: val });

          expect(result.success).toBe(false);
        },
      );
    },
  );
});
