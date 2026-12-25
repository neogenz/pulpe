/**
 * @fileoverview BUDGET PERIOD - Utilitaires pour calculer la période budgétaire
 *
 * Permet de déterminer à quel mois budgétaire une date appartient,
 * en tenant compte d'un jour de paie personnalisé et de la règle "quinzaine".
 *
 * MIROIR SWIFT : `ios/Pulpe/Domain/Formulas/BudgetPeriodCalculator.swift`. Toute
 * modif ici se fait aussi là-bas, tests inclus, même commit — rien ne casse le
 * build quand les deux divergent (voir
 * `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
 *
 * RÈGLE QUINZAINE (détermine comment nommer le budget):
 * - payDay <= 15 (1ère quinzaine): Le budget est nommé d'après le mois où COMMENCE la période
 *   → Budget "Mars" couvre: 5 mars - 4 avril (majorité en mars)
 * - payDay > 15 (2ème quinzaine): Le budget est nommé d'après le mois où FINIT la période
 *   → Budget "Mars" couvre: 27 fév - 26 mars (majorité en mars)
 *
 * Le nom du budget correspond au mois contenant la MAJORITÉ des jours de la période.
 *
 * Exemple avec payDayOfMonth = 5 (1ère quinzaine):
 * - 4 mars 2025 → février 2025 (période fév: 5 fév - 4 mars)
 * - 5 mars 2025 → mars 2025 (période mars: 5 mars - 4 avril)
 *
 * Exemple avec payDayOfMonth = 27 (2ème quinzaine):
 * - 26 janvier 2025 → janvier 2025 (période jan: 27 déc - 26 jan)
 * - 27 janvier 2025 → février 2025 (période fév: 27 jan - 26 fév)
 */

import { PAY_DAY_MIN, PAY_DAY_MAX } from '../../schemas.js';

/**
 * Représente une période budgétaire (mois/année)
 */
export interface BudgetPeriod {
  month: number; // 1-12
  year: number;
}

/**
 * Détermine la période budgétaire pour une date donnée.
 *
 * Applique la règle "quinzaine" pour déterminer le nom du budget:
 * - payDay <= 15: le budget est nommé d'après le mois de début de période
 * - payDay > 15: le budget est nommé d'après le mois de fin de période
 *
 * @param date - La date pour laquelle calculer la période
 * @param payDayOfMonth - Le jour du mois où arrive la paie (1-31).
 *                        Si undefined, null ou 1, utilise le comportement calendaire standard.
 * @returns La période budgétaire { month, year }
 *
 * @example
 * // Comportement standard (calendaire)
 * getBudgetPeriodForDate(new Date('2025-01-28')) // → { month: 1, year: 2025 }
 *
 * @example
 * // Avec jour de paie au 5 (1ère quinzaine)
 * getBudgetPeriodForDate(new Date('2025-01-06'), 5) // → { month: 1, year: 2025 } (période jan: 5 jan - 4 fév)
 * getBudgetPeriodForDate(new Date('2025-01-04'), 5) // → { month: 12, year: 2024 } (période déc: 5 déc - 4 jan)
 *
 * @example
 * // Avec jour de paie au 27 (2ème quinzaine)
 * getBudgetPeriodForDate(new Date('2025-01-28'), 27) // → { month: 2, year: 2025 } (période fév: 27 jan - 26 fév)
 * getBudgetPeriodForDate(new Date('2025-01-26'), 27) // → { month: 1, year: 2025 } (période jan: 27 déc - 26 jan)
 */
export function getBudgetPeriodForDate(
  date: Date,
  payDayOfMonth?: number | null,
): BudgetPeriod {
  const payDay = normalizePayDay(payDayOfMonth);
  const calendarIndex = periodIndex({
    month: date.getMonth() + 1,
    year: date.getFullYear(),
  });
  // Avant le jour de paie, on est encore dans la période ouverte le mois
  // précédent ; en 2ème quinzaine, le budget porte le nom du mois de FIN.
  const offset = (date.getDate() < payDay ? -1 : 0) + (payDay > 15 ? 1 : 0);
  return periodFromIndex(calendarIndex + offset);
}

/** Jour de paie entier entre 1 et 31 ; absent ou nul vaut 1 (calendaire). */
function normalizePayDay(payDayOfMonth?: number | null): number {
  return payDayOfMonth
    ? Math.max(PAY_DAY_MIN, Math.min(PAY_DAY_MAX, Math.floor(payDayOfMonth)))
    : 1;
}

/**
 * Index de période comparable : `year * 12 + month` (month 1-12).
 * Deux périodes consécutives diffèrent de 1 — permet l'arithmétique d'horizon.
 */
export function periodIndex(period: BudgetPeriod): number {
  return period.year * 12 + period.month;
}

/**
 * Inverse de `periodIndex` : reconstruit `{ month, year }` depuis un index.
 * Ex. index 24318 → { month: 6, year: 2026 }.
 */
export function periodFromIndex(index: number): BudgetPeriod {
  const year = Math.floor((index - 1) / 12);
  const month = index - year * 12;
  return { month, year };
}

/** La période située `months` mois après `period`, ou avant si négatif. */
export function addMonths(period: BudgetPeriod, months: number): BudgetPeriod {
  return periodFromIndex(periodIndex(period) + months);
}

/**
 * Parse une date ISO nue `YYYY-MM-DD` en Date LOCALE — `new Date('YYYY-MM-DD')`
 * serait minuit UTC et pourrait glisser d'un jour (donc d'un cycle payDay).
 */
export function parseIsoDateLocal(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Compare deux périodes budgétaires.
 *
 * @param a - Première période
 * @param b - Deuxième période
 * @returns -1 si a < b, 0 si a === b, 1 si a > b
 */
export function compareBudgetPeriods(a: BudgetPeriod, b: BudgetPeriod): number {
  if (a.year !== b.year) {
    return a.year < b.year ? -1 : 1;
  }
  if (a.month !== b.month) {
    return a.month < b.month ? -1 : 1;
  }
  return 0;
}

/**
 * Représente les dates de début et fin d'une période budgétaire
 */
export interface BudgetPeriodDates {
  startDate: Date;
  endDate: Date;
}

/**
 * Retourne le dernier jour du mois pour une date donnée
 */
function getLastDayOfMonth(year: number, month: number): number {
  // Mois en JS: 0-11, donc month=1 (janvier) devient 0
  // new Date(year, month, 0) retourne le dernier jour du mois précédent
  // Donc new Date(year, month, 0) avec month=2 retourne le dernier jour de janvier
  return new Date(year, month, 0).getDate();
}

/**
 * Calcule les dates de début et fin d'une période budgétaire.
 *
 * @param month - Le mois du budget (1-12)
 * @param year - L'année du budget
 * @param payDayOfMonth - Le jour du mois où arrive la paie (1-31).
 *                        Si undefined, null ou 1, utilise le comportement calendaire standard.
 * @returns Les dates de début et fin { startDate, endDate }
 *
 * @example
 * // Comportement calendaire (payDay = 1)
 * getBudgetPeriodDates(3, 2026, 1)
 * // → { startDate: 1 mars 2026, endDate: 31 mars 2026 }
 *
 * @example
 * // 1ère quinzaine (payDay = 5)
 * getBudgetPeriodDates(3, 2026, 5)
 * // → { startDate: 5 mars 2026, endDate: 4 avril 2026 }
 *
 * @example
 * // 2ème quinzaine (payDay = 27)
 * getBudgetPeriodDates(3, 2026, 27)
 * // → { startDate: 27 fév 2026, endDate: 26 mars 2026 }
 */
export function getBudgetPeriodDates(
  month: number,
  year: number,
  payDayOfMonth?: number | null,
): BudgetPeriodDates {
  const payDay = normalizePayDay(payDayOfMonth);
  const startIndex = periodIndex({ month, year }) - (payDay > 15 ? 1 : 0);
  const start = periodFromIndex(startIndex);
  const next = periodFromIndex(startIndex + 1);

  const startDate = new Date(
    start.year,
    start.month - 1,
    Math.min(payDay, getLastDayOfMonth(start.year, start.month)),
  );
  // Fin = veille du jour de paie suivant ; avec payDay = 1, le jour 0 désigne
  // le dernier jour du mois de départ.
  const endDate = new Date(
    next.year,
    next.month - 1,
    Math.min(payDay - 1, getLastDayOfMonth(next.year, next.month)),
  );

  return { startDate, endDate };
}

/**
 * Formate une période budgétaire en chaîne lisible.
 *
 * @param month - Le mois du budget (1-12)
 * @param year - L'année du budget
 * @param payDayOfMonth - Le jour du mois où arrive la paie (1-31)
 * @param locale - La locale pour le formatage (par défaut 'fr-CH')
 * @returns Une chaîne formatée comme "27 fév - 26 mars"
 *
 * @example
 * formatBudgetPeriod(3, 2026, 27) // → "27 fév - 26 mars"
 * formatBudgetPeriod(3, 2026, 5)  // → "5 mars - 4 avr"
 * formatBudgetPeriod(3, 2026, 1)  // → "1 mars - 31 mars"
 */
export function formatBudgetPeriod(
  month: number,
  year: number,
  payDayOfMonth?: number | null,
  locale: string = 'fr-CH',
): string {
  const { startDate, endDate } = getBudgetPeriodDates(
    month,
    year,
    payDayOfMonth,
  );

  const formatter = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  });

  const startStr = formatter.format(startDate);
  const endStr = formatter.format(endDate);

  return `${startStr} - ${endStr}`;
}

const monthFormatters = new Map<string, Intl.DateTimeFormat>();

/** Le nom d'un mois, « mars 2026 » ou « mars », dans la langue de `locale`. */
export function formatMonth(
  period: BudgetPeriod,
  locale: string,
  style: 'long-year' | 'long' = 'long-year',
): string {
  const key = `${locale}_${style}`;
  let formatter = monthFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: style === 'long-year' ? 'numeric' : undefined,
    });
    monthFormatters.set(key, formatter);
  }
  return formatter.format(new Date(period.year, period.month - 1, 1));
}
