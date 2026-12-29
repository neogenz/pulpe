import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { UserSettingsStore } from '@core/user-settings';
import { suggestedMonthlyContribution, toIsoDate } from 'pulpe-shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SavingsGoalFormDialog } from './savings-goal-form-dialog';

function futureDate(months: number): string {
  const now = new Date();
  return toIsoDate(new Date(now.getFullYear(), now.getMonth() + months, 15));
}

describe('SavingsGoalFormDialog', () => {
  const close = vi.fn();
  let fixture: ComponentFixture<SavingsGoalFormDialog>;

  const input = (testId: string) =>
    fixture.nativeElement.querySelector(
      `[data-testid="${testId}"]`,
    ) as HTMLInputElement;
  const change = (testId: string, value: string) => {
    const element = input(testId);
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };
  const changeDate = (testId: string, value: string) => {
    change(testId, value);
    input(testId).dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  };

  beforeEach(() => {
    close.mockClear();
    TestBed.configureTestingModule({
      imports: [SavingsGoalFormDialog],
      providers: [
        provideNativeDateAdapter(),
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: {} },
        {
          provide: UserSettingsStore,
          useValue: {
            currency: signal('CHF' as const),
            payDayOfMonth: signal(null),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(SavingsGoalFormDialog);
    fixture.detectChanges();
  });

  it('anchors the suggested contribution on a future start date', () => {
    const startDate = futureDate(3);
    const targetDate = futureDate(5);

    change('savings-goal-name', 'Projet futur');
    change('savings-goal-target-amount', '1200');
    changeDate('savings-goal-target-date', targetDate);
    changeDate('savings-goal-start-date', startDate);

    const renderedContribution = input('savings-goal-monthly-contribution');
    expect(Number(renderedContribution.value)).toBe(
      suggestedMonthlyContribution({
        targetAmount: 1200,
        startDate,
        targetDate,
        payDayOfMonth: null,
      }),
    );

    change('savings-goal-initial-amount', '1199.999');
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="savings-goal-decompose-toggle"]',
      ),
    ).toBeNull();

    change('savings-goal-initial-amount', '1199.99');
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="savings-goal-decompose-toggle"]',
      ),
    ).not.toBeNull();
  });

  it('refuses a start date after the deadline', () => {
    change('savings-goal-name', 'Projet futur');
    changeDate('savings-goal-target-date', futureDate(3));
    changeDate('savings-goal-start-date', futureDate(5));

    fixture.componentInstance.handleSubmit();
    expect(close).not.toHaveBeenCalled();

    changeDate('savings-goal-start-date', futureDate(2));

    fixture.componentInstance.handleSubmit();
    expect(close).toHaveBeenCalledOnce();
  });
});
