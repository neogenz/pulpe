import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import {
  applyAmountValidators,
  CurrencyConverterService,
  createAmountSlice,
  type AmountFormSlice,
} from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import type { SupportedCurrency } from 'pulpe-shared';

import { AmountInput } from './amount-input';

interface SettingsMock {
  currency: ReturnType<typeof signal<SupportedCurrency>>;
  showCurrencySelector: ReturnType<typeof signal<boolean>>;
}
interface ConverterMock {
  convertWithMetadata: ReturnType<typeof vi.fn>;
  fetchRate: ReturnType<typeof vi.fn>;
  convert: ReturnType<typeof vi.fn>;
}

function configure({
  userCurrency,
  showCurrencyPref = true,
  initialAmount = null,
  initialCurrency,
}: {
  userCurrency: SupportedCurrency;
  showCurrencyPref?: boolean;
  initialAmount?: number | null;
  initialCurrency?: SupportedCurrency;
}) {
  const settings: SettingsMock = {
    currency: signal<SupportedCurrency>(userCurrency),
    showCurrencySelector: signal(showCurrencyPref),
  };
  const converter: ConverterMock = {
    convertWithMetadata: vi.fn().mockResolvedValue({
      convertedAmount: 0,
      metadata: null,
    }),
    fetchRate: vi.fn().mockResolvedValue({ rate: 1 }),
    convert: vi.fn((amount: number) => amount),
  };

  TestBed.configureTestingModule({
    imports: [AmountInput],
    providers: [
      { provide: UserSettingsStore, useValue: settings },
      { provide: CurrencyConverterService, useValue: converter },
    ],
  });

  const model = signal<AmountFormSlice>(
    createAmountSlice({
      initialCurrency: initialCurrency ?? userCurrency,
      initialAmount,
    }),
  );
  const testForm = TestBed.runInInjectionContext(() =>
    form(model, (path) => applyAmountValidators(path)),
  );

  const fixture = TestBed.createComponent(AmountInput);
  const component = fixture.componentInstance;
  fixture.componentRef.setInput('control', testForm);
  fixture.detectChanges();

  return { fixture, component, model, testForm, settings, converter };
}

describe('AmountInput', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('renders mat-label and amount input', () => {
    const { fixture } = configure({ userCurrency: 'CHF' });

    const input = fixture.nativeElement.querySelector(
      '[data-testid="amount-input-value"]',
    );
    expect(input).toBeTruthy();
    expect(input.getAttribute('type')).toBe('number');
  });

  it('shows the amount of the control it is bound to', () => {
    const { fixture } = configure({ userCurrency: 'CHF', initialAmount: 42 });

    expect(
      fixture.nativeElement.querySelector('[data-testid="amount-input-value"]')
        .value,
    ).toBe('42');
  });

  it('exposes required + min(0.01) errors via field state', () => {
    const { fixture, component, model, testForm } = configure({
      userCurrency: 'CHF',
    });

    expect(testForm.amount().value()).toBeNull();
    expect(testForm.amount().invalid()).toBe(true);
    expect(component['amountErrorKey']()).toBe('form.amountRequired');

    model.update((m) => ({ ...m, amount: 0 }));
    fixture.detectChanges();

    expect(testForm.amount().invalid()).toBe(true);
    expect(
      testForm
        .amount()
        .errors()
        .some((e) => e.kind === 'min'),
    ).toBe(true);
    expect(component['amountErrorKey']()).toBe('form.amountTooLow');
  });

  it.each([
    [true, 'when creating', { showCurrencyPref: true }, {}],
    [
      false,
      'when creating with the preference off',
      { showCurrencyPref: false },
      {},
    ],
    [
      true,
      'when editing an amount typed in another currency',
      {},
      { mode: 'edit', originalCurrency: 'EUR' },
    ],
    [
      false,
      'when editing an amount typed in the user currency',
      {},
      { mode: 'edit', originalCurrency: 'CHF' },
    ],
  ])('offers the currency picker: %s %s', (isOffered, _, setup, inputs) => {
    const { fixture, component } = configure({ userCurrency: 'CHF', ...setup });

    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }

    expect(component['showSelector']()).toBe(isOffered);
  });

  it('reports pickerDisabled=true in mode=edit', () => {
    const { fixture, component } = configure({ userCurrency: 'CHF' });
    expect(component['pickerDisabled']()).toBe(false);

    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('originalCurrency', 'EUR');

    expect(component['pickerDisabled']()).toBe(true);
  });

  it('writes inputCurrency to field when setInputCurrency is called', () => {
    const { fixture, component, model, testForm } = configure({
      userCurrency: 'CHF',
    });

    component['setInputCurrency']('EUR');
    fixture.detectChanges();

    expect(testForm.inputCurrency().value()).toBe('EUR');
    expect(model().inputCurrency).toBe('EUR');
  });
});
