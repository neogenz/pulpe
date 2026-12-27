import { parseIsoDateLocal } from 'pulpe-shared';

/** The day an exchange rate dates from, "22 avr.", or the text as received when it is no date. */
export function formatRateDate(
  isoDate: string | null | undefined,
  locale: string,
): string {
  if (!isoDate) return '';
  const date = parseIsoDateLocal(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
  }).format(date);
}
