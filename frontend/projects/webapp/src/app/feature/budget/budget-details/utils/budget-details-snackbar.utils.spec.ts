import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import type {
  BudgetLine,
  BudgetLineSpreadCreate,
  Transaction,
} from 'pulpe-shared';
import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import {
  computeEnvelopeSnackbarMessage,
  computeSpreadSnackbarMessage,
  computeTransactionSnackbarMessage,
  spreadCreateEcho,
} from './budget-details-snackbar.utils';

const NOW = new Date().toISOString();

const makeBudgetLine = (overrides: Partial<BudgetLine> = {}) =>
  createMockBudgetLine({ amount: 408, checkedAt: NOW, ...overrides });

const makeTransaction = (overrides: Partial<Transaction> = {}) =>
  createMockTransaction({
    budgetLineId: 'budget-line-1',
    amount: 200,
    checkedAt: NOW,
    ...overrides,
  });

function createMockTransloco(): TranslocoService {
  return {
    translate: vi.fn((key: string, params?: Record<string, unknown>) => {
      switch (key) {
        case 'budget.snackbar.envelopeOver':
          return `Pointé · ${params?.['consumed']} — ${params?.['envelope']} prévus`;
        case 'budget.snackbar.envelopeWithin':
          return `Pointé · ${params?.['envelope']}`;
        case 'budget.snackbar.transactionChecked':
          return `Pointé · ${params?.['amount']}`;
        default:
          return key;
      }
    }),
  } as unknown as TranslocoService;
}

describe('computeEnvelopeSnackbarMessage', () => {
  const transloco = createMockTransloco();

  it('AC1 — returns null when checkedAt is null (unchecked)', () => {
    const budgetLine = makeBudgetLine({ checkedAt: null });

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      [],
      'CHF',
      transloco,
    );

    expect(result).toBeNull();
  });

  it.each([
    ['AC2, AC3: nothing spent yet', [], 'Pointé · 408 CHF'],
    ['AC2, AC3: 123 of 408 spent', [{ amount: 123 }], 'Pointé · 408 CHF'],
    [
      'AC3: exactly the envelope spent',
      [{ amount: 200 }, { amount: 208 }],
      'Pointé · 408 CHF',
    ],
    [
      'AC3: 1574 of 408 spent',
      [{ amount: 800 }, { amount: 774 }],
      'Pointé · 1’574 CHF — 408 CHF prévus',
    ],
    [
      'AC3: a few cents over the envelope',
      [{ amount: 200.1 }, { amount: 208.2 }],
      'Pointé · 408.30 CHF — 408 CHF prévus',
    ],
    [
      'AC4: an income is not spending',
      [{ amount: 200 }, { amount: 5000, kind: 'income' as const }],
      'Pointé · 408 CHF',
    ],
  ])('says what was pointed — %s', (_, movements, message) => {
    const budgetLine = makeBudgetLine({ amount: 408 });
    const transactions = movements.map((movement, index) =>
      makeTransaction({ id: `tx-${index}`, ...movement }),
    );

    expect(
      computeEnvelopeSnackbarMessage(
        budgetLine.id,
        [budgetLine],
        transactions,
        'CHF',
        transloco,
      ),
    ).toBe(message);
  });

  // The symbol, never the raw ISO code.
  it.each([
    ['over the envelope', 100, [150], 'Pointé · 150 € — 100 € prévus'],
    ['within the envelope', 234, [], 'Pointé · 234 €'],
  ])('CA3: writes euros with their symbol, %s', (_, amount, spent, message) => {
    const budgetLine = makeBudgetLine({ amount });

    expect(
      computeEnvelopeSnackbarMessage(
        budgetLine.id,
        [budgetLine],
        spent.map((amount) => makeTransaction({ amount })),
        'EUR',
        transloco,
      ),
    ).toBe(message);
  });

  it('announces the received amount when an income exceeds its plan', () => {
    const budgetLine = makeBudgetLine({ amount: 6000, kind: 'income' });

    expect(
      computeEnvelopeSnackbarMessage(
        budgetLine.id,
        [budgetLine],
        [makeTransaction({ amount: 6200, kind: 'income' })],
        'CHF',
        transloco,
      ),
    ).toBe('Pointé · 6’200 CHF — 6’000 CHF prévus');
  });
});

describe('computeTransactionSnackbarMessage', () => {
  const transloco = createMockTransloco();

  it.each([
    ['AC5: nothing when unpointed', { checkedAt: null }, 'CHF', null],
    [
      'AC5: the amount when pointed',
      { amount: 150 },
      'CHF',
      'Pointé · 150 CHF',
    ],
    [
      'AC6: the absolute amount, with its cents',
      { amount: -42.5 },
      'CHF',
      'Pointé · 42.50 CHF',
    ],
    ['CA3: euros with their symbol', { amount: 234 }, 'EUR', 'Pointé · 234 €'],
  ] as const)('says %s', (_, movement, currency, message) => {
    const transaction = makeTransaction(movement);

    expect(
      computeTransactionSnackbarMessage(
        transaction.id,
        [transaction],
        currency,
        transloco,
      ),
    ).toBe(message);
  });
});

describe('computeSpreadSnackbarMessage', () => {
  // Uses the REAL fr.json via provideTranslocoForTest (not a mock that echoes the
  // key) so a missing translation surfaces as the raw key and fails the test.
  // Guards PUL-17: the spread success toast i18n keys must exist and interpolate.
  let transloco: TranslocoService;

  beforeEach(() => {
    transloco = TestBed.inject(TranslocoService);
  });

  it('renders the translated base message, never the raw i18n key', () => {
    const message = computeSpreadSnackbarMessage(
      {
        lines: [{}, {}, {}],
        createdBudgets: [],
        skippedMonths: [],
      } as unknown as Parameters<typeof computeSpreadSnackbarMessage>[0],
      transloco,
    );

    expect(message).not.toContain('budget.spreadSuccess');
    expect(message).toContain('3');
    expect(message).toContain('Dépense lissée');
  });

  it('appends the translated created-budgets suffix, never the raw key', () => {
    const message = computeSpreadSnackbarMessage(
      {
        lines: [{}, {}],
        createdBudgets: [{}],
        skippedMonths: [],
      } as unknown as Parameters<typeof computeSpreadSnackbarMessage>[0],
      transloco,
    );

    expect(message).not.toContain('budget.spreadCreatedBudgetsSuffix');
    expect(message).toContain('budget');
  });

  it('appends the translated skipped-months suffix, never the raw key', () => {
    const message = computeSpreadSnackbarMessage(
      {
        lines: [{}, {}],
        createdBudgets: [],
        skippedMonths: [{}],
      } as unknown as Parameters<typeof computeSpreadSnackbarMessage>[0],
      transloco,
    );

    expect(message).not.toContain('budget.spreadSkippedMonthsSuffix');
    expect(message).toContain('ignoré');
  });
});

describe('spreadCreateEcho', () => {
  const months = [
    { year: 2026, month: 1 },
    { year: 2026, month: 2 },
    { year: 2026, month: 3 },
  ];

  it('returns the typed total over the month count in total mode', () => {
    const value: BudgetLineSpreadCreate = {
      name: 'Prime assurance',
      kind: 'expense',
      mode: 'total',
      totalAmount: 600,
      months,
      spreadGroupId: '11111111-1111-4111-8111-111111111111',
    };

    expect(spreadCreateEcho(value)).toEqual({ amount: 600, monthCount: 3 });
  });

  it('returns the per-month amount times the month count in perMonth mode', () => {
    const value: BudgetLineSpreadCreate = {
      name: 'Prime assurance',
      kind: 'expense',
      mode: 'perMonth',
      perMonthAmount: 50,
      months,
      spreadGroupId: '11111111-1111-4111-8111-111111111111',
    };

    expect(spreadCreateEcho(value)).toEqual({ amount: 150, monthCount: 3 });
  });
});
