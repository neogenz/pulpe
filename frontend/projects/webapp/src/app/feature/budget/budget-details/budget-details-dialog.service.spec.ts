import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import { calculateBudgetLineConsumption } from '@core/budget';
import { of } from 'rxjs';
import type { TransactionUpdate } from 'pulpe-shared';
import { describe, expect, it, vi } from 'vitest';
import { BudgetDetailsDialogService } from './budget-details-dialog.service';
import { EditTransactionDialog } from './components/edit-transaction-form';
import { SavingsWithdrawalDialog } from './budget-line/savings-withdrawal/dialog';
import { EditBudgetLineDialog } from './budget-line/edit/dialog';
import { CreateAllocatedTransactionDialog } from './allocated-transactions/create-dialog/dialog';

describe('BudgetDetailsDialogService', () => {
  it('locks the allocated transaction kind but keeps tags editable', async () => {
    const transaction = createMockTransaction({
      id: '11111111-1111-4111-8111-111111111111',
      tagIds: ['22222222-2222-4222-8222-222222222222'],
    });
    const update: TransactionUpdate = {
      name: transaction.name,
      amount: transaction.amount,
      kind: transaction.kind,
      transactionDate: transaction.transactionDate,
      tagIds: ['33333333-3333-4333-8333-333333333333'],
    };
    const open = vi.fn().mockReturnValue({ afterClosed: () => of(update) });
    const submit = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        ...provideTranslocoForTest(),
        BudgetDetailsDialogService,
        { provide: MatDialog, useValue: { open } },
        { provide: MatBottomSheet, useValue: { open: vi.fn() } },
      ],
    });

    const result = await TestBed.inject(
      BudgetDetailsDialogService,
    ).openEditAllocatedTransactionDialog(
      transaction,
      {
        budgetMonth: 7,
        budgetYear: 2026,
        payDayOfMonth: 1,
      },
      submit,
    );

    expect(open).toHaveBeenCalledWith(
      EditTransactionDialog,
      expect.objectContaining({
        data: expect.objectContaining({
          transaction,
          minDate: new Date(2026, 6, 1),
          maxDate: new Date(2026, 6, 31, 23, 59, 59, 999),
          submit,
        }),
      }),
    );
    expect(result).toEqual(update);
  });

  it('passes the exact cent-level deficit to the withdrawal dialog', async () => {
    const open = vi.fn().mockReturnValue({ afterClosed: () => of(undefined) });
    TestBed.configureTestingModule({
      providers: [
        ...provideTranslocoForTest(),
        BudgetDetailsDialogService,
        { provide: MatDialog, useValue: { open } },
        { provide: MatBottomSheet, useValue: { open: vi.fn() } },
      ],
    });
    const data = {
      budgetId: '00000000-0000-4000-8000-000000000123',
      budgetMonth: 8,
      budgetYear: 2026,
      deficitAmount: 0.3,
    };

    await TestBed.inject(
      BudgetDetailsDialogService,
    ).openSavingsWithdrawalDialog(data);

    expect(open).toHaveBeenCalledWith(
      SavingsWithdrawalDialog,
      expect.objectContaining({ data }),
    );
  });

  it.each([
    {
      realization: {
        goalId: '44444444-4444-4444-8444-444444444444',
        goalName: "Fonds d'urgence",
        remainingAmount: 500,
      },
      autoFocus: '[inputmode="decimal"]',
    },
    { realization: null, autoFocus: 'first-tabbable' },
  ])(
    'should focus $autoFocus when opening the create dialog on desktop',
    async ({ realization, autoFocus }) => {
      const open = vi
        .fn()
        .mockReturnValue({ afterClosed: () => of(undefined) });
      TestBed.configureTestingModule({
        providers: [
          ...provideTranslocoForTest(),
          BudgetDetailsDialogService,
          { provide: MatDialog, useValue: { open } },
          { provide: MatBottomSheet, useValue: { open: vi.fn() } },
        ],
      });

      await TestBed.inject(
        BudgetDetailsDialogService,
      ).openCreateAllocatedTransactionDialog(
        createMockBudgetLine(),
        { budgetMonth: 10, budgetYear: 2026, payDayOfMonth: 1 },
        vi.fn(),
        realization,
      );

      expect(open).toHaveBeenCalledWith(
        CreateAllocatedTransactionDialog,
        expect.objectContaining({ autoFocus }),
      );
    },
  );

  it.each([
    {
      handset: true,
      expected: { panelClass: 'full-screen-dialog', width: '100dvw' },
    },
    { handset: false, expected: { width: '600px' } },
  ])(
    'opens the add and edit line forms with the same frame (handset: $handset)',
    async ({ handset, expected }) => {
      const open = vi
        .fn()
        .mockReturnValue({ afterClosed: () => of(undefined) });
      TestBed.configureTestingModule({
        providers: [
          ...provideTranslocoForTest(),
          BudgetDetailsDialogService,
          { provide: MatDialog, useValue: { open } },
          { provide: MatBottomSheet, useValue: { open: vi.fn() } },
          {
            provide: BreakpointObserver,
            useValue: { isMatched: () => handset },
          },
        ],
      });
      const service = TestBed.inject(BudgetDetailsDialogService);

      await service.openAddBudgetLineDialog({ id: 'b1', month: 1, year: 2026 });
      await service.openEditBudgetLineDialog(createMockBudgetLine(), {
        month: 1,
        year: 2026,
      });

      const [addConfig, editConfig] = open.mock.calls.map(
        ([, config]) => config,
      );
      expect(addConfig).toEqual(expect.objectContaining(expected));
      expect(editConfig).toEqual(expect.objectContaining(expected));
      expect(open.mock.calls[1][0]).toBe(EditBudgetLineDialog);
    },
  );

  it.each([true, false])(
    'opens the details, the entry and the months of a spread in a sheet only on a phone (handset: %s)',
    async (handset) => {
      const dialog = vi.fn(() => ({ afterClosed: () => of(undefined) }));
      const sheet = vi.fn(() => ({ afterDismissed: () => of(undefined) }));
      TestBed.configureTestingModule({
        providers: [
          ...provideTranslocoForTest(),
          BudgetDetailsDialogService,
          { provide: MatDialog, useValue: { open: dialog } },
          { provide: MatBottomSheet, useValue: { open: sheet } },
          {
            provide: BreakpointObserver,
            useValue: { isMatched: () => handset },
          },
        ],
      });
      const service = TestBed.inject(BudgetDetailsDialogService);
      const budgetLine = createMockBudgetLine();

      await service.openAllocatedTransactionsDialog({
        budgetLine,
        consumption: calculateBudgetLineConsumption(budgetLine, []),
      });
      await service.openCreateAllocatedTransactionDialog(
        budgetLine,
        { budgetMonth: 10, budgetYear: 2026, payDayOfMonth: 1 },
        vi.fn(),
      );
      service.openSpreadOccurrences();

      expect(sheet).toHaveBeenCalledTimes(handset ? 3 : 0);
      expect(dialog).toHaveBeenCalledTimes(handset ? 0 : 3);
    },
  );
});
