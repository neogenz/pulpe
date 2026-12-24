import { describe, it, expect, beforeEach, vi } from 'vitest';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MAT_BOTTOM_SHEET_DATA,
  MatBottomSheetRef,
} from '@angular/material/bottom-sheet';
import {
  MatDialogRef,
  MAT_DIALOG_DATA,
  MatDialogModule,
} from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { CurrencyConverterService } from '@core/currency';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { TagStore } from '@core/tag';
import { createMockTagStore } from '@app/testing/tag-store.mock';
import {
  API_ERROR_CODES,
  type BudgetLine,
  type TransactionCreate,
} from 'pulpe-shared';
import { ApiError } from '@core/api/api-error';
import { of } from 'rxjs';
import { CreateAllocatedTransactionBottomSheet } from './bottom-sheet';
import { CreateAllocatedTransactionDialog } from './dialog';
import {
  CreateAllocatedTransactionForm,
  type CreateAllocatedTransactionData,
} from './form';

const TRANSACTION = {
  budgetId: '22222222-2222-4222-8222-222222222222',
  budgetLineId: '11111111-1111-4111-8111-111111111111',
  name: 'Apport cuisine',
  amount: 500,
  kind: 'income',
} as TransactionCreate;

function setup(
  container:
    | typeof CreateAllocatedTransactionDialog
    | typeof CreateAllocatedTransactionBottomSheet,
  submit: CreateAllocatedTransactionData['submit'],
  withdrawalRealization: CreateAllocatedTransactionData['withdrawalRealization'] = null,
) {
  const close = vi.fn();
  const data: CreateAllocatedTransactionData = {
    budgetLine: {
      id: TRANSACTION.budgetLineId,
      budgetId: TRANSACTION.budgetId,
      name: 'Apport cuisine',
      amount: 500,
      kind: 'income',
    } as BudgetLine,
    budgetMonth: 8,
    budgetYear: 2026,
    payDayOfMonth: null,
    submit,
    withdrawalRealization,
  };

  TestBed.configureTestingModule({
    imports: [container, MatDialogModule],
    providers: [
      provideZonelessChangeDetection(),
      provideAnimationsAsync(),
      provideNativeDateAdapter(),
      ...provideTranslocoForTest(),
      {
        provide: CurrencyConverterService,
        useValue: { convertWithMetadata: vi.fn() },
      },
      { provide: TagStore, useValue: createMockTagStore() },
      {
        provide: SavingsGoalApi,
        useValue: {
          getProgress$: vi
            .fn()
            .mockReturnValue(of({ success: true, data: { confirmed: 3_600 } })),
        },
      },
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatBottomSheetRef, useValue: { dismiss: close } },
      { provide: MAT_BOTTOM_SHEET_DATA, useValue: data },
    ],
  });

  const fixture = TestBed.createComponent<
    CreateAllocatedTransactionDialog | CreateAllocatedTransactionBottomSheet
  >(container);
  fixture.detectChanges();
  const form = fixture.debugElement.query(
    By.directive(CreateAllocatedTransactionForm),
  ).componentInstance as CreateAllocatedTransactionForm;
  const cancel = () =>
    Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((button) => button.textContent?.trim() === 'Annuler')!;
  const refusalText = () =>
    fixture.nativeElement
      .querySelector('[role="alert"][data-testid="transaction-submit-error"]')
      ?.textContent.trim();
  return { fixture, form, close, cancel, refusalText };
}

describe('CreateAllocatedTransactionDialog — the prefilled amount', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const focusAmountTwice = (
    realization: CreateAllocatedTransactionData['withdrawalRealization'],
  ) => {
    const { fixture } = setup(
      CreateAllocatedTransactionDialog,
      vi.fn(),
      realization,
    );
    const amount: HTMLInputElement = fixture.nativeElement.querySelector(
      '[data-testid="amount-input-value"]',
    );
    const select = vi.spyOn(amount, 'select');

    amount.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    amount.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    return select;
  };

  it('should select it on the first focus only when realizing a withdrawal', () => {
    const select = focusAmountTwice({
      goalId: '44444444-4444-4444-8444-444444444444',
      goalName: "Fonds d'urgence",
      remainingAmount: 500,
    });

    expect(select).toHaveBeenCalledTimes(1);
  });

  it('should leave it alone on an ordinary allocated entry', () => {
    expect(focusAmountTwice(null)).not.toHaveBeenCalled();
  });
});

// PUL-329 v2 — realizing an announced withdrawal debits the goal, so the server
// can refuse it. Closing on refusal would throw away everything the user typed.
describe.each([
  ['dialog', CreateAllocatedTransactionDialog],
  ['bottom sheet', CreateAllocatedTransactionBottomSheet],
] as const)('new allocated transaction, %s', (_, container) => {
  const refusal = new ApiError(
    'refused',
    API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
    422,
    undefined,
  );
  beforeEach(() => TestBed.resetTestingModule());

  it('stays open and shows the refusal reason', async () => {
    const submit = vi
      .fn<CreateAllocatedTransactionData['submit']>()
      .mockRejectedValue(refusal);
    const { fixture, form, close, cancel, refusalText } = setup(
      container,
      submit,
    );

    await form.request.submit(TRANSACTION);
    fixture.detectChanges();

    expect(submit).toHaveBeenCalledWith(TRANSACTION);
    expect(close).not.toHaveBeenCalled();
    expect(refusalText()).toBe(
      "Cet objectif n'a pas assez d'argent pour ce montant — vérifie le disponible affiché",
    );
    expect(cancel().disabled).toBe(false);
  });

  it('closes with the transaction once the server accepts it', async () => {
    const { fixture, form, close, refusalText } = setup(
      container,
      vi.fn().mockResolvedValue(undefined),
    );

    await form.request.submit(TRANSACTION);
    fixture.detectChanges();

    expect(close).toHaveBeenCalledExactlyOnceWith(TRANSACTION);
    expect(refusalText()).toBeUndefined();
  });

  it('drops a second submit and locks « Annuler » while one is in flight', async () => {
    let accept!: () => void;
    const submit = vi.fn(
      () => new Promise<void>((resolve) => (accept = resolve)),
    );
    const { fixture, form, cancel } = setup(container, submit);
    form['model'].update((model) => ({
      ...model,
      name: 'Apport cuisine',
      money: { ...model.money, amount: 500 },
      transactionDate: new Date(2026, 7, 15),
    }));
    expect(form.canSubmit()).toBe(true);

    const first = form.request.submit(TRANSACTION);
    fixture.detectChanges();
    expect(cancel().disabled).toBe(true);
    expect(form.canSubmit()).toBe(false);

    await form.request.submit(TRANSACTION);
    expect(submit).toHaveBeenCalledTimes(1);

    accept();
    await first;
  });

  it('ends quietly when it was closed by hand before the answer', async () => {
    let accept!: () => void;
    const { fixture, form, close } = setup(
      container,
      () => new Promise<void>((resolve) => (accept = resolve)),
    );

    const sent = form.request.submit(TRANSACTION);
    fixture.destroy();
    accept();
    await sent;

    expect(close).not.toHaveBeenCalled();
    expect(form.request.refusal()).toBeNull();
  });
});
