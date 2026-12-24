import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, required } from '@angular/forms/signals';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { SupportedCurrency } from 'pulpe-shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { Logger } from '@core/logging/logger';
import { UserSettingsStore } from '@core/user-settings';
import { CurrencyConverterService } from '../conversion/currency-converter.service';
import { AmountFormSubmitter } from './amount-form-submitter';
import type { AmountFormSlice } from './amount-form.types';

const FX = {
  originalAmount: 100,
  originalCurrency: 'EUR',
  targetCurrency: 'CHF',
  exchangeRate: 0.95,
} as const;

describe('AmountFormSubmitter', () => {
  const convertWithMetadata = vi.fn();
  const logger = { warn: vi.fn(), error: vi.fn() };
  const openSnackBar = vi.fn();
  const onSuccess = vi.fn();
  const conversionError = signal(false);

  function submit({
    money = { amount: 100, inputCurrency: 'EUR' },
    name = 'Loyer',
    build = (amount: number, fx: object | null) => ({ amount, ...fx }),
  }: {
    money?: AmountFormSlice;
    name?: string;
    build?: (amount: number, fx: object | null) => object;
  } = {}) {
    const nameForm = TestBed.runInInjectionContext(() =>
      form(signal({ name }), (path) => required(path.name)),
    );
    const send = () =>
      TestBed.inject(AmountFormSubmitter).submit({
        form: nameForm,
        money,
        conversionError,
        build,
        onSuccess,
      });
    return { nameForm, send };
  }

  beforeEach(() => {
    vi.resetAllMocks();
    conversionError.set(false);
    convertWithMetadata.mockResolvedValue({
      convertedAmount: 95,
      metadata: FX,
    });
    TestBed.configureTestingModule({
      providers: [
        ...provideTranslocoForTest(),
        { provide: MatSnackBar, useValue: { open: openSnackBar } },
        { provide: Logger, useValue: logger },
        {
          provide: CurrencyConverterService,
          useValue: { convertWithMetadata },
        },
        {
          provide: UserSettingsStore,
          useValue: { currency: signal<SupportedCurrency>('CHF') },
        },
      ],
    });
  });

  it('should hand over what was built from the converted amount', async () => {
    conversionError.set(true);

    await submit().send();

    expect(convertWithMetadata).toHaveBeenCalledWith(100, 'EUR', 'CHF');
    expect(onSuccess).toHaveBeenCalledExactlyOnceWith({ amount: 95, ...FX });
    expect(conversionError()).toBe(false);
    expect(openSnackBar).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('should give the date of the rate when only an old one was left', async () => {
    convertWithMetadata.mockResolvedValue({
      convertedAmount: 95,
      metadata: FX,
      fromFallback: true,
      cachedDate: '2026-04-13',
    });

    await submit().send();

    expect(onSuccess).toHaveBeenCalledOnce();
    expect(openSnackBar.mock.calls[0][0]).toContain('2026-04-13');
    expect(logger.warn).toHaveBeenCalledWith(
      'Currency conversion used stale fallback rate',
      { cachedDate: '2026-04-13', inputCurrency: 'EUR', targetCurrency: 'CHF' },
    );
  });

  it('should stay silent about the rate when it is fresh', async () => {
    convertWithMetadata.mockResolvedValue({
      convertedAmount: 95,
      metadata: FX,
      fromFallback: false,
      cachedDate: '2026-04-13',
    });

    await submit().send();

    expect(openSnackBar).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('should report a conversion that failed and send nothing', async () => {
    const error = new Error('rate API down');
    convertWithMetadata.mockRejectedValue(error);
    const build = vi.fn();

    await submit({ build }).send();

    expect(build).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(conversionError()).toBe(true);
    expect(logger.error).toHaveBeenCalledWith(
      'Currency conversion failed',
      error,
    );
  });

  it('should report a request that could not be built and send nothing', async () => {
    const error = new Error('bad request');

    await submit({
      build: () => {
        throw error;
      },
    }).send();

    expect(onSuccess).not.toHaveBeenCalled();
    expect(conversionError()).toBe(true);
    expect(logger.error).toHaveBeenCalledWith(
      'Form submit build failed after successful conversion',
      error,
    );
  });

  it('should ignore an amount that was not typed', async () => {
    await submit({ money: { amount: null, inputCurrency: 'EUR' } }).send();

    expect(convertWithMetadata).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(conversionError()).toBe(false);
  });

  it('should show the errors of an invalid form instead of sending it', async () => {
    const { nameForm, send } = submit({ name: '' });

    await send();

    expect(nameForm.name().touched()).toBe(true);
    expect(convertWithMetadata).not.toHaveBeenCalled();
  });

  it('should send once when the button is clicked twice', async () => {
    const { nameForm, send } = submit();

    const sends = [send(), send()];
    expect(nameForm().submitting()).toBe(true);
    await Promise.all(sends);

    expect(onSuccess).toHaveBeenCalledOnce();
    expect(nameForm().submitting()).toBe(false);
  });
});
