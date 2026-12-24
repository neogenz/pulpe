import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  LinkedDeletionChoiceDialog,
  type LinkedDeletionChoiceDialogData,
} from './linked-deletion-choice-dialog';

describe('LinkedDeletionChoiceDialog', () => {
  const setup = () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        ...provideTranslocoForTest(),
        { provide: MatDialogRef, useValue: { close } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            amount: '250 CHF',
            incomeMonth: 'mars',
            savingMonth: 'avril',
          } satisfies LinkedDeletionChoiceDialogData,
        },
      ],
    });
    const fixture = TestBed.createComponent(LinkedDeletionChoiceDialog);
    fixture.detectChanges();
    return { element: fixture.nativeElement as HTMLElement, close };
  };

  it('says what was taken and what is planned back, out of session replay', () => {
    const { element } = setup();

    expect(element.querySelector('p.ph-no-capture')?.textContent?.trim()).toBe(
      'En mars, tu as pris 250 CHF sur ton épargne.\nEn avril, tu as prévu de remettre la même somme.',
    );
  });

  it.each([
    ['linked-deletion-delete-repayment', ['repayment']],
    ['linked-deletion-delete-pair', ['pair']],
    ['linked-deletion-cancel', []],
  ])('%s closes with %j', (testId, answer) => {
    const { element, close } = setup();

    element
      .querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!
      .click();

    expect(close).toHaveBeenCalledExactlyOnceWith(...answer);
  });
});
