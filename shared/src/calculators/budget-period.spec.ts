/**
 * BUDGET PERIOD TESTS - Tests comportementaux pour le calcul de période budgétaire
 *
 * Valide que le système affiche le bon mois budgétaire en fonction du jour de paie
 * et de la règle "quinzaine".
 *
 * RÈGLE QUINZAINE:
 * - payDay <= 15 (1ère quinzaine): budget nommé d'après le mois de DÉBUT
 *   → Budget "Mars" couvre: 5 mars - 4 avril
 * - payDay > 15 (2ème quinzaine): budget nommé d'après le mois de FIN
 *   → Budget "Mars" couvre: 27 fév - 26 mars
 */

import { describe, it, expect } from 'vitest';
import {
  type BudgetPeriod,
  addMonths,
  compareBudgetPeriods,
  formatBudgetPeriod,
  formatMonth,
  getBudgetPeriodDates,
  getBudgetPeriodForDate,
  periodFromIndex,
  periodIndex,
} from './budget-period.js';

describe('getBudgetPeriodForDate', () => {
  it.each<[string, number | null | undefined, number, number, string]>([
    // Sans jour de paie personnalisé : le mois calendaire
    ['2025-01-30', undefined, 1, 2025, 'payDayOfMonth undefined'],
    ['2025-01-30', null, 1, 2025, 'payDayOfMonth null'],
    ['2025-01-30', 1, 1, 2025, 'payDayOfMonth 1'],
    ['2025-01-15', 0, 1, 2025, '0 vaut « pas de jour de paie »'],
    // 1ère quinzaine (payDay <= 15) : nommé d'après le mois de début
    ['2025-03-06', 5, 3, 2025, 'lendemain de la paie : 5 mars - 4 avril'],
    ['2025-03-05', 5, 3, 2025, 'le jour exact de la paie'],
    ['2025-03-04', 5, 2, 2025, 'la veille de la paie : 5 fév - 4 mars'],
    ['2025-03-01', 15, 2, 2025, 'avant la paie du 15 : 15 fév - 14 mars'],
    ['2025-03-20', 15, 3, 2025, 'après la paie du 15 : 15 mars - 14 avril'],
    ['2025-01-06', 3, 1, 2025, 'après la paie du 3 : 3 jan - 2 fév'],
    ['2025-01-02', 3, 12, 2024, "l'année d'avant : 3 déc - 2 jan"],
    ['2024-12-06', 5, 12, 2024, 'reste en décembre : 5 déc - 4 jan'],
    ['2024-12-04', 5, 11, 2024, 'avant la paie de décembre : 5 nov - 4 déc'],
    [
      '2025-01-04',
      5,
      12,
      2024,
      "avant la paie, l'année d'avant : 5 déc - 4 jan",
    ],
    // 2ème quinzaine (payDay > 15) : nommé d'après le mois de fin
    ['2025-01-28', 27, 2, 2025, 'lendemain de la paie : 27 jan - 26 fév'],
    ['2025-01-27', 27, 2, 2025, 'le jour exact de la paie'],
    ['2025-01-26', 27, 1, 2025, 'la veille de la paie : 27 déc - 26 jan'],
    ['2025-03-01', 27, 3, 2025, 'début de mois : 27 fév - 26 mars'],
    ['2025-03-26', 27, 3, 2025, 'dernier jour de la période de mars'],
    ['2025-03-27', 27, 4, 2025, "premier jour de la période d'avril"],
    ['2025-03-19', 20, 3, 2025, 'paie au 20, la veille : 20 fév - 19 mars'],
    [
      '2025-03-20',
      20,
      4,
      2025,
      'paie au 20, le jour même : 20 mars - 19 avril',
    ],
    ['2024-12-28', 27, 1, 2025, "passe à l'année suivante"],
    ['2024-12-26', 27, 12, 2024, 'reste en décembre'],
    ['2025-01-05', 27, 1, 2025, 'janvier, payé fin décembre'],
    // Valeurs limites
    ['2025-01-30', 50, 1, 2025, 'un jour > 31 est ramené à 31 : 30 < 31'],
    ['2025-01-15', 14.7, 1, 2025, 'les décimales sont coupées : 15 >= 14'],
  ])(
    'le %s avec la paie au %s : période %i/%i (%s)',
    (date, payDay, month, year) => {
      expect(getBudgetPeriodForDate(new Date(date), payDay)).toEqual({
        month,
        year,
      });
    },
  );
});

describe('getBudgetPeriodDates', () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00`);

  it.each([
    // Paie au 1er : le mois calendaire
    [3, 2026, 1, '2026-03-01', '2026-03-31', 'mois complet'],
    [2, 2026, 1, '2026-02-01', '2026-02-28', 'février'],
    [2, 2024, 1, '2024-02-01', '2024-02-29', 'février bissextile'],
    // 1ère quinzaine
    [3, 2026, 5, '2026-03-05', '2026-04-04', 'mars commence le 5 mars'],
    [3, 2026, 15, '2026-03-15', '2026-04-14', 'mars commence le 15 mars'],
    [1, 2026, 5, '2026-01-05', '2026-02-04', 'janvier commence le 5 janvier'],
    [
      12,
      2025,
      5,
      '2025-12-05',
      '2026-01-04',
      "décembre finit l'année suivante",
    ],
    // 2ème quinzaine
    [3, 2026, 27, '2026-02-27', '2026-03-26', 'mars finit le 26 mars'],
    [3, 2026, 20, '2026-02-20', '2026-03-19', 'mars finit le 19 mars'],
    [
      1,
      2026,
      27,
      '2025-12-27',
      '2026-01-26',
      "janvier commence l'année d'avant",
    ],
    [
      3,
      2026,
      30,
      '2026-02-28',
      '2026-03-29',
      'février trop court : ramené au 28',
    ],
  ])(
    'budget %i/%i avec la paie au %i : %s - %s (%s)',
    (month, year, payDay, startDate, endDate) => {
      expect(getBudgetPeriodDates(month, year, payDay)).toEqual({
        startDate: day(startDate),
        endDate: day(endDate),
      });
    },
  );
});

describe('formatBudgetPeriod', () => {
  it('formate une période calendaire', () => {
    const result = formatBudgetPeriod(3, 2026, 1, 'fr-CH');

    // Format attendu: "1 mars - 31 mars" (dépend de l'implémentation Intl)
    expect(result).toMatch(/1.*mars.*31.*mars/i);
  });

  it('formate une période 1ère quinzaine', () => {
    const result = formatBudgetPeriod(3, 2026, 5, 'fr-CH');

    // Format attendu: "5 mars - 4 avr"
    expect(result).toMatch(/5.*mars.*4.*avr/i);
  });

  it('formate une période 2ème quinzaine', () => {
    const result = formatBudgetPeriod(3, 2026, 27, 'fr-CH');

    // Format attendu: "27 fév - 26 mars"
    expect(result).toMatch(/27.*f[eé]v.*26.*mars/i);
  });

  it('inclut le séparateur -', () => {
    const result = formatBudgetPeriod(3, 2026, 5, 'fr-CH');

    expect(result).toContain(' - ');
  });
});

describe('compareBudgetPeriods', () => {
  it.each([
    [{ month: 3, year: 2025 }, 0, { month: 3, year: 2025 }],
    [{ month: 1, year: 2025 }, -1, { month: 3, year: 2025 }],
    [{ month: 6, year: 2025 }, 1, { month: 3, year: 2025 }],
    [{ month: 12, year: 2024 }, -1, { month: 1, year: 2025 }],
    [{ month: 1, year: 2026 }, 1, { month: 12, year: 2025 }],
  ])('compare %o : %i face à %o', (a, order, b) => {
    expect(compareBudgetPeriods(a, b)).toBe(order);
  });
});

describe('period index conversions', () => {
  it.each([
    { month: 1, year: 2025 },
    { month: 12, year: 2025 },
    { month: 1, year: 2026 },
    { month: 6, year: 2031 },
  ] satisfies BudgetPeriod[])('round-trips $month/$year', (period) => {
    expect(periodFromIndex(periodIndex(period))).toEqual(period);
  });

  it('computes an inclusive count across year boundaries', () => {
    const start = periodIndex({ month: 12, year: 2025 });
    const end = periodIndex({ month: 11, year: 2026 });

    expect(periodFromIndex(start + 1)).toEqual({ month: 1, year: 2026 });
    expect(end - start + 1).toBe(12);
  });
});

describe('addMonths', () => {
  it.each([
    [{ month: 12, year: 2025 }, 1, { month: 1, year: 2026 }],
    [{ month: 1, year: 2026 }, -1, { month: 12, year: 2025 }],
    [{ month: 6, year: 2026 }, 18, { month: 12, year: 2027 }],
    [{ month: 6, year: 2026 }, 0, { month: 6, year: 2026 }],
  ])('moves %o by %d months to %o', (period, months, expected) => {
    expect(addMonths(period, months)).toEqual(expected);
  });
});

describe('formatMonth', () => {
  it.each([
    ['fr-CH', 'août 2026', 'août'],
    ['en-CH', 'August 2026', 'August'],
    ['de-CH', 'August 2026', 'August'],
    ['it-CH', 'agosto 2026', 'agosto'],
  ])('names a month in %s', (locale, withYear, alone) => {
    const period = { month: 8, year: 2026 };

    expect(formatMonth(period, locale)).toBe(withYear);
    expect(formatMonth(period, locale, 'long')).toBe(alone);
  });
});
