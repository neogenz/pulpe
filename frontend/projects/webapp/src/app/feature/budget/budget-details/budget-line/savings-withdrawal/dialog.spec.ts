import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CurrencyConverterService } from '@core/currency';
import { Logger } from '@core/logging/logger';
import { UserSettingsStore } from '@core/user-settings';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import type { SupportedCurrency, SupportedLocale } from 'pulpe-shared';
import { describe, expect, it, vi } from 'vitest';
import {
  SavingsWithdrawalDialog,
  type SavingsWithdrawalDialogData,
} from './dialog';

function createDialog(currency: SupportedCurrency, deficitAmount = 0.3) {
  TestBed.resetTestingModule();
  const close = vi.fn();
  const convertWithMetadata = vi
    .fn()
    .mockImplementation(async (amount: number) => ({
      convertedAmount: amount,
      metadata: null,
    }));

  TestBed.configureTestingModule({
    imports: [SavingsWithdrawalDialog],
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          budgetId: '00000000-0000-4000-8000-000000000123',
          budgetMonth: 8,
          budgetYear: 2026,
          deficitAmount,
        } satisfies SavingsWithdrawalDialogData,
      },
      { provide: MatDialogRef, useValue: { close } },
      {
        provide: UserSettingsStore,
        useValue: {
          currency: signal(currency),
          locale: signal<SupportedLocale>('fr'),
          showCurrencySelector: signal(false),
        },
      },
      {
        provide: CurrencyConverterService,
        useValue: { convertWithMetadata },
      },
      {
        provide: Logger,
        useValue: { error: vi.fn(), warn: vi.fn() },
      },
    ],
  });

  return {
    component: TestBed.createComponent(SavingsWithdrawalDialog)
      .componentInstance,
    close,
    convertWithMetadata,
  };
}

describe('SavingsWithdrawalDialog', () => {
  it.each([
    ['CHF', '0.30 CHF'],
    ['EUR', '0,30 €'],
  ] as const)(
    'keeps the displayed, prefilled and submitted deficit exact in %s',
    async (currency, display) => {
      const { component, close } = createDialog(currency);

      expect(component['deficitChipDisplay']()).toBe(display);

      component['applyDeficit']();
      expect(component['model']().money.amount).toBe(0.3);

      await component['confirm']();
      expect(close).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 0.3 }),
      );
    },
  );

  it('sends both names, one group id and the rate it was converted with', async () => {
    const { component, close, convertWithMetadata } = createDialog('CHF');
    convertWithMetadata.mockResolvedValue({
      convertedAmount: 95,
      metadata: {
        originalAmount: 100,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 0.95,
      },
    });
    component['model'].set({
      money: { amount: 100, inputCurrency: 'EUR' },
      source: '  Livret  ',
    });

    await component['confirm']();

    expect(close).toHaveBeenCalledWith({
      budgetId: '00000000-0000-4000-8000-000000000123',
      amount: 95,
      incomeName: 'Livret',
      savingName: expect.any(String),
      groupId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      originalAmount: 100,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 0.95,
    });
  });

  it.each([
    ['negative amount', { amount: -5, source: 'Livret' }],
    ['too long source', { amount: 100, source: 'a'.repeat(101) }],
  ])('does not close on a %s', async (_case, { amount, source }) => {
    const { component, close } = createDialog('CHF');
    component['model'].set({
      money: { amount, inputCurrency: 'CHF' },
      source,
    });

    await component['confirm']();

    expect(close).not.toHaveBeenCalled();
  });

  it('masks the amount alone in the deficit button', () => {
    createDialog('CHF');
    const fixture = TestBed.createComponent(SavingsWithdrawalDialog);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector(
      '[data-testid="withdrawal-deficit-chip"]',
    ) as HTMLElement;

    expect(button.textContent).toContain('Il te manque 0.30 CHF');
    expect(button.querySelector('.ph-no-capture')?.textContent).toBe(
      '0.30 CHF',
    );
  });
});
