import {
  LOCALE_ID,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AssetBudgetImpact, SupportedCurrency } from 'pulpe-shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { UserSettingsStore } from '@core/user-settings';
// eslint-disable-next-line boundaries/no-unknown -- JSON asset, not a layer import
import fr from '../../../../../public/i18n/fr.json';
// eslint-disable-next-line boundaries/no-unknown -- JSON asset, not a layer import
import en from '../../../../../public/i18n/en.json';
// eslint-disable-next-line boundaries/no-unknown -- JSON asset, not a layer import
import de from '../../../../../public/i18n/de.json';
// eslint-disable-next-line boundaries/no-unknown -- JSON asset, not a layer import
import itCatalog from '../../../../../public/i18n/it.json';
import { injectBudgetImpactMessage } from './budget-impact-message';

const nov = { month: 11, year: 2026 };
const base: AssetBudgetImpact = {
  movementCount: 3,
  firstMonth: { month: 10, year: 2026 },
  lastMonth: nov,
  currentMonth: nov,
  available: { before: 11000, after: 6000 },
};

describe('injectBudgetImpactMessage', () => {
  const currency = signal<SupportedCurrency>('CHF');
  let message: ReturnType<typeof injectBudgetImpactMessage>;

  beforeEach(() => {
    currency.set('CHF');
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: LOCALE_ID, useValue: 'fr-CH' },
        { provide: UserSettingsStore, useValue: { currency } },
      ],
    });
    message = TestBed.runInInjectionContext(injectBudgetImpactMessage);
  });

  const say = (
    impact: AssetBudgetImpact,
    leaving: boolean,
    defaultAccountName?: string,
  ) => message(impact, { leaving, defaultAccountName });

  it('case 1, CA1: leaving, several months, the figure moves', () => {
    expect(say(base, true)).toBe(
      "3 mouvements d'octobre à novembre quittent ton budget. Ton disponible de novembre passe de 11’000 à 6’000.",
    );
  });

  it('case 2, CA4 and CA10: returning', () => {
    expect(
      say({ ...base, available: { before: 6000, after: 11000 } }, false),
    ).toBe(
      "3 mouvements d'octobre à novembre reviennent dans ton budget. Ton disponible de novembre passe de 6’000 à 11’000.",
    );
  });

  it('case 3: one movement in one month', () => {
    const one = {
      ...base,
      movementCount: 1,
      firstMonth: nov,
      available: { before: 11000, after: 12000 },
    };
    expect(say(one, true)).toBe(
      '1 mouvement de novembre quitte ton budget. Ton disponible de novembre passe de 11’000 à 12’000.',
    );
    expect(say(one, false)).toContain(
      '1 mouvement de novembre revient dans ton budget.',
    );
  });

  it('case 4: names the year of a month outside the current year', () => {
    expect(
      say(
        {
          ...base,
          movementCount: 14,
          firstMonth: { month: 9, year: 2025 },
        },
        true,
      ),
    ).toContain(
      '14 mouvements de septembre 2025 à novembre quittent ton budget.',
    );
  });

  it('case 5: says so when the figure does not move', () => {
    expect(
      say({ ...base, available: { before: 11000, after: 11000 } }, true),
    ).toBe(
      "3 mouvements d'octobre à novembre quittent ton budget. Ton disponible de novembre ne change pas.",
    );
  });

  it('case 6: gives the count alone without a budget this month', () => {
    expect(say({ ...base, available: null }, true)).toBe(
      '3 mouvements quittent ton budget.',
    );
  });

  it('case 7, CA5: adds the default-account sentence', () => {
    expect(say(base, true, 'Compte courant')).toBe(
      "3 mouvements d'octobre à novembre quittent ton budget. Ton disponible de novembre passe de 11’000 à 6’000. Compte courant ne sera plus ton compte par défaut.",
    );
  });

  it('case 8: elides before the current month when it starts with a vowel', () => {
    const april = { month: 4, year: 2026 };
    expect(
      say(
        { ...base, firstMonth: april, lastMonth: april, currentMonth: april },
        true,
      ),
    ).toContain("Ton disponible d'avril passe de 11’000 à 6’000.");
  });

  it('writes the amounts for the currency chosen at the time of the sentence', () => {
    currency.set('EUR');
    expect(say(base, true)).toContain('passe de 11\u202f000 à 6\u202f000.');
  });

  it('keeps the same keys in the four catalogs', () => {
    const keys = (catalog: { netWorth: { impact: object } }) =>
      Object.keys(catalog.netWorth.impact).sort();
    for (const catalog of [en, de, itCatalog]) {
      expect(keys(catalog)).toEqual(keys(fr));
    }
  });
});
