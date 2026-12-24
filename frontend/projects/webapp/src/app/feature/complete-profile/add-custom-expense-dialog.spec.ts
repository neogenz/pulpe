import { provideZonelessChangeDetection } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { AddCustomExpenseDialog } from './add-custom-expense-dialog';

describe('AddCustomExpenseDialog', () => {
  let fixture: ComponentFixture<AddCustomExpenseDialog>;
  let close: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { currency: 'CHF' } },
      ],
    });
    fixture = TestBed.createComponent(AddCustomExpenseDialog);
    await settle();
  });

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const byTestId = <T extends HTMLElement>(testId: string): T =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const submitButton = () =>
    byTestId<HTMLButtonElement>('custom-expense-submit');
  const error = () =>
    fixture.nativeElement.querySelector('mat-error')?.textContent.trim();

  async function type(testId: string, value: string): Promise<void> {
    const input = byTestId<HTMLInputElement>(testId);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }

  it('closes with a fixed monthly line of the chosen kind and the trimmed name', async () => {
    await type('custom-expense-name', '  Crèche  ');
    await type('custom-expense-amount', '850.5');
    fixture.nativeElement
      .querySelector('mat-button-toggle[value="saving"] button')
      .click();
    await settle();

    submitButton().click();
    await settle();

    expect(close).toHaveBeenCalledExactlyOnceWith({
      name: 'Crèche',
      amount: 850.5,
      type: 'saving',
      expenseType: 'fixed',
      isRecurring: true,
    });
  });

  it('waits for a name that is not blank and an amount above zero', async () => {
    await type('custom-expense-name', '   ');
    await type('custom-expense-amount', '850');
    expect(submitButton().disabled).toBe(true);

    await type('custom-expense-name', 'Crèche');
    expect(submitButton().disabled).toBe(false);

    await type('custom-expense-amount', '0');
    expect(submitButton().disabled).toBe(true);
    expect(error()).toBeUndefined();
    byTestId('custom-expense-amount').dispatchEvent(new Event('blur'));
    await settle();
    expect(error()).toBe('Le montant doit être supérieur à 0');

    await type('custom-expense-amount', '');
    expect(error()).toBe('Saisis un montant');
    expect(close).not.toHaveBeenCalled();
  });
});
