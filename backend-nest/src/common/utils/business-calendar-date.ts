import { format } from 'date-fns';
import { tz } from '@date-fns/tz';
import {
  getBudgetPeriodForDate,
  parseIsoDateLocal,
  type BudgetPeriod,
} from 'pulpe-shared';

/** Fuseau IANA des dates « métier » Pulpe (CH, aligné Frankfurter / ECB). */
export const DEFAULT_BUSINESS_TIMEZONE = 'Europe/Zurich' as const;

/**
 * Jour civil au format `YYYY-MM-DD` à Zurich.
 *
 * - **À utiliser pour** : date de cours, date comptable sans heure, libellés « jour » (pas un instant précis).
 * - **Ne pas utiliser pour** : horodatages API (`createdAt`, etc.) → préférer ISO 8601 UTC (`toISOString()` ou `formatISO` avec contexte UTC).
 *
 * Implémentation : `date-fns` v4 + `@date-fns/tz` (recommandation officielle pour les fuseaux).
 */
export function formatBusinessCalendarDate(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd', { in: tz(DEFAULT_BUSINESS_TIMEZONE) });
}

/** The budget month that contains today in Zurich, whatever the time zone of the server. */
export function currentBudgetPeriod(
  payDayOfMonth: number | null | undefined,
): BudgetPeriod {
  return getBudgetPeriodForDate(
    parseIsoDateLocal(formatBusinessCalendarDate()),
    payDayOfMonth,
  );
}
