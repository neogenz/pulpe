/**
 * @fileoverview La période budgétaire d'une date et ses bornes, selon le jour
 * de paie et la règle « quinzaine » (voir `getBudgetPeriodForDate`).
 *
 * MIROIR SWIFT : `ios/Pulpe/Domain/Formulas/BudgetPeriodCalculator.swift`. Toute
 * modif ici se fait aussi là-bas, tests inclus, même commit — rien ne casse le
 * build quand les deux divergent (voir
 * `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
 */

import { PAY_DAY_MIN, PAY_DAY_MAX } from '../../schemas.js';

export interface BudgetPeriod {
  month: number; // 1-12
  year: number;
}

/**
 * La période budgétaire à laquelle appartient une date.
 *
 * RÈGLE QUINZAINE : le budget porte le nom du mois qui contient la MAJORITÉ de
 * ses jours.
 * - payDay <= 15 : le mois où la période COMMENCE. Avec 5, « Mars » couvre
 *   5 mars - 4 avril : le 4 mars est encore en février.
 * - payDay > 15 : le mois où elle FINIT. Avec 27, « Mars » couvre
 *   27 fév - 26 mars : le 27 mars est déjà en avril.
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

/** -1 si a < b, 0 si a === b, 1 si a > b. */
export function compareBudgetPeriods(a: BudgetPeriod, b: BudgetPeriod): number {
  return Math.sign(periodIndex(a) - periodIndex(b));
}

export interface BudgetPeriodDates {
  startDate: Date;
  endDate: Date;
}

function getLastDayOfMonth(year: number, month: number): number {
  // Le jour 0 du mois JS `month` (0-11) est le dernier jour de notre mois `month` (1-12).
  return new Date(year, month, 0).getDate();
}

/** Le premier et le dernier jour de la période, tous deux inclus. */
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

/** Ex. (3, 2026, 27) → "27 févr. - 26 mars". */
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
