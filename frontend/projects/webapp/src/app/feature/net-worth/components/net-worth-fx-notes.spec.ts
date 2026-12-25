import { LOCALE_ID, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Asset, NetWorth, SupportedCurrency } from 'pulpe-shared';
import { describe, expect, it } from 'vitest';
import { COMPTE_COURANT } from '@app/testing/net-worth-fixtures';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { NetWorthFxNotes } from './net-worth-fx-notes';

const account = (
  name: string,
  currency: SupportedCurrency,
  convertedValue: number | null = 100,
): Asset => ({ ...COMPTE_COURANT, name, currency, convertedValue });

async function notes(
  assets: Asset[],
  rates: NetWorth['rates'],
  baseCurrency: SupportedCurrency = 'CHF',
) {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: LOCALE_ID, useValue: 'fr-CH' },
    ],
  });
  const fixture = TestBed.createComponent(NetWorthFxNotes);
  fixture.componentRef.setInput('assets', assets);
  fixture.componentRef.setInput('rates', rates);
  fixture.componentRef.setInput('baseCurrency', baseCurrency);
  await fixture.whenStable();
  const lines: HTMLElement[] = [
    ...fixture.nativeElement.querySelectorAll(
      '[data-testid="net-worth-fx-note"]',
    ),
  ];
  expect(lines.every((line) => line.matches('.ph-no-capture'))).toBe(true);
  return lines.map((line) =>
    line.textContent
      ?.replace('currency_exchange', '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

describe('NetWorthFxNotes', () => {
  it('should give the rate behind the converted amounts, once for all the accounts of a currency', async () => {
    expect(
      await notes(
        [
          account('Livret', 'EUR'),
          account('Compte courant', 'CHF'),
          account('N26', 'EUR'),
        ],
        { EUR: 0.93912 },
      ),
    ).toEqual(['Taux du jour pour Livret et N26 : 1 EUR = 0.9391 CHF']);
  });

  it('should write the rate as the base currency does', async () => {
    expect(
      await notes([account('UBS', 'CHF')], { CHF: 1.09103 }, 'EUR'),
    ).toEqual(['Taux du jour pour UBS : 1 CHF = 1,0910 EUR']);
  });

  it('should say nothing without a rate or a converted account', async () => {
    expect(await notes([account('Livret', 'EUR')], {})).toEqual([]);
    TestBed.resetTestingModule();
    expect(
      await notes([account('Livret', 'EUR', null)], { EUR: 0.93912 }),
    ).toEqual([]);
  });
});
