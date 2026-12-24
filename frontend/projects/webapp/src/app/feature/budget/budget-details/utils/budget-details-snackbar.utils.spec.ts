import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Subject } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import type {
  BudgetLine,
  BudgetLineSpreadCreate,
  Transaction,
} from 'pulpe-shared';
import { ApiError } from '@core/api/api-error';
import type { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import type { Toasts } from '@core/toasts/toasts';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  computeEnvelopeSnackbarMessage,
  computeSpreadSnackbarMessage,
  computeTransactionSnackbarMessage,
  spreadCreateEcho,
  submitSpreadWithRetry,
} from './budget-details-snackbar.utils';

const NOW = new Date().toISOString();

function makeBudgetLine(overrides: Partial<BudgetLine> = {}): BudgetLine {
  return {
    id: 'bl-1',
    budgetId: 'budget-1',
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: 'Courses',
    amount: 408,
    kind: 'expense',
    recurrence: 'fixed',
    isManuallyAdjusted: false,
    checkedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    budgetId: 'budget-1',
    budgetLineId: 'bl-1',
    name: 'Migros',
    amount: 200,
    kind: 'expense',
    transactionDate: NOW,
    tagIds: [],
    createdAt: NOW,
    updatedAt: NOW,
    checkedAt: NOW,
    ...overrides,
  };
}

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

  it('AC2 — returns a message when checked, without transactions', () => {
    const budgetLine = makeBudgetLine({ amount: 408 });

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      [],
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 408 CHF');
  });

  it('AC2 — returns a message when checked, with transactions', () => {
    const budgetLine = makeBudgetLine({ amount: 408 });
    const tx = makeTransaction({ amount: 200, checkedAt: NOW });

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      [tx],
      'CHF',
      transloco,
    );

    expect(result).not.toBeNull();
  });

  it('AC3 — displays consumed when consumed > envelope (1574 > 408)', () => {
    const budgetLine = makeBudgetLine({ amount: 408 });
    const transactions = [
      makeTransaction({ id: 'tx-1', amount: 800, checkedAt: NOW }),
      makeTransaction({ id: 'tx-2', amount: 774, checkedAt: NOW }),
    ];

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      transactions,
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 1’574 CHF — 408 CHF prévus');
  });

  it('AC3 — counts an overrun of a few cents as over the envelope', () => {
    const budgetLine = makeBudgetLine({ amount: 408 });
    const transactions = [
      makeTransaction({ id: 'tx-1', amount: 200.1, checkedAt: NOW }),
      makeTransaction({ id: 'tx-2', amount: 208.2, checkedAt: NOW }),
    ];

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      transactions,
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 408.30 CHF — 408 CHF prévus');
  });

  it('AC3 — displays envelope amount when consumed < envelope (123 < 408)', () => {
    const budgetLine = makeBudgetLine({ amount: 408 });
    const tx = makeTransaction({ amount: 123, checkedAt: NOW });

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      [tx],
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 408 CHF');
  });

  it('AC3 — displays envelope amount when consumed = envelope (408 = 408)', () => {
    const budgetLine = makeBudgetLine({ amount: 408 });
    const transactions = [
      makeTransaction({ id: 'tx-1', amount: 200, checkedAt: NOW }),
      makeTransaction({ id: 'tx-2', amount: 208, checkedAt: NOW }),
    ];

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      transactions,
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 408 CHF');
  });

  it('AC3 — displays envelope when consumed = 0', () => {
    const budgetLine = makeBudgetLine({ amount: 408 });

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      [],
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 408 CHF');
  });

  it('CA3 — envelopeOver displays the EUR symbol, never the raw ISO code', () => {
    const budgetLine = makeBudgetLine({ amount: 100 });
    const tx = makeTransaction({ amount: 150, checkedAt: NOW });

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      [tx],
      'EUR',
      transloco,
    );

    expect(result).toBe('Pointé · 150 € — 100 € prévus');
    expect(result).not.toContain('EUR');
  });

  it('CA3 — envelopeWithin displays the EUR symbol, never the raw ISO code', () => {
    const budgetLine = makeBudgetLine({ amount: 234 });

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      [],
      'EUR',
      transloco,
    );

    expect(result).toBe('Pointé · 234 €');
    expect(result).not.toContain('EUR');
  });

  it('announces the received amount when an income exceeds its plan', () => {
    const budgetLine = makeBudgetLine({ amount: 6000, kind: 'income' });
    const tx = makeTransaction({
      amount: 6200,
      kind: 'income',
      checkedAt: NOW,
    });

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      [tx],
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 6’200 CHF — 6’000 CHF prévus');
  });

  it('AC4 — ignores income transactions in consumed calculation', () => {
    const budgetLine = makeBudgetLine({ amount: 408 });
    const transactions = [
      makeTransaction({
        id: 'tx-1',
        amount: 200,
        kind: 'expense',
        checkedAt: NOW,
      }),
      makeTransaction({
        id: 'tx-2',
        amount: 5000,
        kind: 'income',
        checkedAt: NOW,
      }),
    ];

    const result = computeEnvelopeSnackbarMessage(
      budgetLine.id,
      [budgetLine],
      transactions,
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 408 CHF');
  });
});

describe('submitSpreadWithRetry', () => {
  const localizer = {
    localizeApiError: (error: Error) => error.message,
  } as unknown as ApiErrorLocalizer;
  const spreadValue: BudgetLineSpreadCreate = {
    name: 'Prime assurance',
    kind: 'expense',
    mode: 'total',
    totalAmount: 600,
    months: [{ year: 2026, month: 1 }],
    spreadGroupId: '11111111-1111-4111-8111-111111111111',
  };

  it('submits once and shows the occurrences toast on success', async () => {
    const transloco = createMockTransloco();
    const show = vi
      .fn()
      .mockReturnValue({ onAction: () => new Subject<void>() });
    const toasts = { show } as unknown as Toasts;
    const create = vi.fn().mockResolvedValue({
      lines: [{}],
      createdBudgets: [],
      skippedMonths: [],
    });

    await submitSpreadWithRetry(
      spreadValue,
      create,
      toasts,
      transloco,
      localizer,
    );

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(spreadValue);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('offers a retry that re-submits the SAME DTO (same spreadGroupId) on failure', async () => {
    const transloco = createMockTransloco();
    const action$ = new Subject<void>();
    const show = vi.fn().mockReturnValue({ onAction: () => action$ });
    const toasts = { show } as unknown as Toasts;
    const create = vi.fn().mockRejectedValue(new Error('Connexion perdue'));

    await submitSpreadWithRetry(
      spreadValue,
      create,
      toasts,
      transloco,
      localizer,
    );

    expect(create).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenLastCalledWith('Connexion perdue', {
      action: 'common.retry',
      duration: 8000,
    });

    // User taps "Réessayer" → the SAME value (hence the same spreadGroupId) is
    // resubmitted, so the server replays instead of creating a duplicate.
    action$.next();

    expect(create).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenNthCalledWith(2, spreadValue);
  });

  // A horizon refusal is a verdict on this exact body: replaying it earns the
  // same 422, so the action must not invite the user into that loop.
  it('carries the server motive and closes instead of retrying a refusal', async () => {
    const transloco = createMockTransloco();
    const action$ = new Subject<void>();
    const show = vi.fn().mockReturnValue({ onAction: () => action$ });
    const toasts = { show } as unknown as Toasts;
    const create = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          "Cette épargne dépasse l'horizon de ton objectif",
          undefined,
          422,
          undefined,
        ),
      );

    await submitSpreadWithRetry(
      spreadValue,
      create,
      toasts,
      transloco,
      localizer,
    );

    expect(show).toHaveBeenLastCalledWith(
      "Cette épargne dépasse l'horizon de ton objectif",
      { action: 'common.close', duration: 8000 },
    );

    action$.next();
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('computeTransactionSnackbarMessage', () => {
  const transloco = createMockTransloco();

  it('AC5 — returns null when checkedAt is null (unchecked)', () => {
    const tx = makeTransaction({ checkedAt: null });

    const result = computeTransactionSnackbarMessage(
      tx.id,
      [tx],
      'CHF',
      transloco,
    );

    expect(result).toBeNull();
  });

  it('AC5 — returns a message when checked', () => {
    const tx = makeTransaction({ amount: 150, checkedAt: NOW });

    const result = computeTransactionSnackbarMessage(
      tx.id,
      [tx],
      'CHF',
      transloco,
    );

    expect(result).not.toBeNull();
  });

  it('AC6 — keeps the cents of the absolute amount of the transaction', () => {
    const tx = makeTransaction({ amount: -42.5, checkedAt: NOW });

    const result = computeTransactionSnackbarMessage(
      tx.id,
      [tx],
      'CHF',
      transloco,
    );

    expect(result).toBe('Pointé · 42.50 CHF');
  });

  it('CA3 — displays the EUR symbol, never the raw ISO code', () => {
    const tx = makeTransaction({ amount: 234, checkedAt: NOW });

    const result = computeTransactionSnackbarMessage(
      tx.id,
      [tx],
      'EUR',
      transloco,
    );

    expect(result).toBe('Pointé · 234 €');
    expect(result).not.toContain('EUR');
  });
});

describe('computeSpreadSnackbarMessage', () => {
  // Uses the REAL fr.json via provideTranslocoForTest (not a mock that echoes the
  // key) so a missing translation surfaces as the raw key and fails the test.
  // Guards PUL-17: the spread success toast i18n keys must exist and interpolate.
  let transloco: TranslocoService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...provideTranslocoForTest()],
    });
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
