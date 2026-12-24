import { describe, it, expect, beforeEach, vi } from 'vitest';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MatDialogRef,
  MAT_DIALOG_DATA,
  MatDialogModule,
} from '@angular/material/dialog';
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
import {
  CreateAllocatedTransactionDialog,
  type CreateAllocatedTransactionDialogData,
} from './dialog';

const TRANSACTION = {
  budgetId: '22222222-2222-4222-8222-222222222222',
  budgetLineId: '11111111-1111-4111-8111-111111111111',
  name: 'Apport cuisine',
  amount: 500,
  kind: 'income',
} as TransactionCreate;

function configureDialog(
  submit: CreateAllocatedTransactionDialogData['submit'],
  withdrawalRealization: CreateAllocatedTransactionDialogData['withdrawalRealization'] = null,
) {
  const dialogRef = { close: vi.fn() };

  TestBed.configureTestingModule({
    imports: [CreateAllocatedTransactionDialog, MatDialogModule],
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
      { provide: MatDialogRef, useValue: dialogRef },
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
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
        } satisfies CreateAllocatedTransactionDialogData,
      },
    ],
  });

  // No fixture.detectChanges(): onCreated — the method under test — never reads
  // the child form, so its inputs need not be bound.
  const fixture = TestBed.createComponent(CreateAllocatedTransactionDialog);
  return { fixture, component: fixture.componentInstance, dialogRef };
}

describe('CreateAllocatedTransactionDialog — the prefilled amount', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const focusAmountTwice = (
    realization: CreateAllocatedTransactionDialogData['withdrawalRealization'],
  ) => {
    const { fixture } = configureDialog(vi.fn(), realization);
    fixture.detectChanges();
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
describe('CreateAllocatedTransactionDialog — a server refusal keeps the form open', () => {
  const refusal = new ApiError(
    'refused',
    API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
    422,
    undefined,
  );
  beforeEach(() => TestBed.resetTestingModule());

  it('stays open and shows the refusal reason', async () => {
    const submit = vi
      .fn<CreateAllocatedTransactionDialogData['submit']>()
      .mockRejectedValue(refusal);
    const { component, dialogRef } = configureDialog(submit);

    await component.onCreated(TRANSACTION);

    expect(submit).toHaveBeenCalledWith(TRANSACTION);
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(component['submitError']()).toBe(
      "Cet objectif n'a pas assez d'argent pour ce montant — vérifie le disponible affiché",
    );
    expect(component['isSubmitting']()).toBe(false);
  });

  it('closes with the transaction once the server accepts it', async () => {
    const submit = vi
      .fn<CreateAllocatedTransactionDialogData['submit']>()
      .mockResolvedValue();
    const { component, dialogRef } = configureDialog(submit);

    await component.onCreated(TRANSACTION);

    expect(dialogRef.close).toHaveBeenCalledWith(TRANSACTION);
    expect(component['submitError']()).toBeNull();
  });

  it('drops a second submit arriving while one is already in flight', async () => {
    let resolveSubmit!: () => void;
    const submit = vi.fn<CreateAllocatedTransactionDialogData['submit']>(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        }),
    );
    const { component } = configureDialog(submit);

    const first = component.onCreated(TRANSACTION);
    expect(component['isSubmitting']()).toBe(true);

    await component.onCreated(TRANSACTION);
    expect(submit).toHaveBeenCalledTimes(1);

    resolveSubmit();
    await first;
  });
});
