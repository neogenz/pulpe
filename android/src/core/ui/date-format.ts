/**
 * Dates follow the interface language independently from the account currency.
 * French remains the default for callers that have not migrated yet.
 */
const DATE_LOCALE = "fr-FR";
const MILLISECONDS_PER_DAY = 86_400_000;
const RELATIVE_DAY_LABELS: Record<string, readonly [string, string]> = {
  de: ["heute", "gestern"],
  en: ["today", "yesterday"],
  fr: ["aujourd'hui", "hier"],
  it: ["oggi", "ieri"],
};

const monthFormatter = new Intl.DateTimeFormat(DATE_LOCALE, { month: "long" });
const dayMonthFormatter = new Intl.DateTimeFormat(DATE_LOCALE, {
  day: "numeric",
  month: "long",
});
const fullDateFormatter = new Intl.DateTimeFormat(DATE_LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const monthYearShortFormatter = new Intl.DateTimeFormat(DATE_LOCALE, {
  month: "short",
  year: "numeric",
});

/** `juillet` — the month a budget covers, named from its 1-12 index. */
export function formatMonthName(
  month: number,
  year: number,
  locale: string = DATE_LOCALE,
): string {
  const formatter =
    locale === DATE_LOCALE
      ? monthFormatter
      : new Intl.DateTimeFormat(locale, { month: "long" });
  return formatter.format(new Date(year, month - 1, 1));
}

/** `janv.`, `mars`: the month in the few letters a grid cell has room for. */
export function formatMonthShort(
  month: number,
  year: number,
  locale: string = DATE_LOCALE,
): string {
  return new Intl.DateTimeFormat(locale, { month: "short" }).format(
    new Date(year, month - 1, 1),
  );
}

/**
 * `Août 2026` — the month where it opens a line, year included. `Intl` hands
 * the name back lowercase, which reads as a typo at the start of a label.
 */
export function formatMonthLabel(
  month: number,
  year: number,
  locale: string = DATE_LOCALE,
): string {
  const name = formatMonthName(month, year, locale);
  return `${name.slice(0, 1).toLocaleUpperCase(locale)}${name.slice(1)} ${year}`;
}

/**
 * `de janvier`, but `d'octobre` — French elides the article before a vowel, and
 * three of the twelve months start with one. Written out because a label that
 * says "Report de octobre" reads as machine output, which is the one thing the
 * copy is not allowed to read as.
 */
export function ofMonth(monthName: string): string {
  return /^[aeiouâàéèêîôû]/i.test(monthName)
    ? `d'${monthName}`
    : `de ${monthName}`;
}

/** French elides « de » before a vowel; the other catalogs share both keys. */
export function elidedKey(key: string, monthName: string): string {
  return ofMonth(monthName).startsWith("d'") ? `${key}Elided` : key;
}

/**
 * A localized short month and year for chart axes, where the full name would
 * not fit.
 */
export function formatMonthYearShort(
  month: number,
  year: number,
  locale: string = DATE_LOCALE,
): string {
  const formatter =
    locale === DATE_LOCALE
      ? monthYearShortFormatter
      : new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" });
  return formatter.format(new Date(year, month - 1, 1));
}

/**
 * `5 juillet`, and `1er juillet` / `1º luglio` on the one day French and
 * Italian do not say "1": grammar, not locale data (`dayMonthLabel` on iOS).
 */
export function formatDayMonth(
  date: Date,
  locale: string = DATE_LOCALE,
): string {
  const formatter =
    locale === DATE_LOCALE
      ? dayMonthFormatter
      : new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" });
  const ordinal = FIRST_DAY_ORDINALS[locale.slice(0, 2).toLowerCase()];
  if (date.getDate() !== 1 || ordinal === undefined) {
    return formatter.format(date);
  }
  const month =
    locale === DATE_LOCALE
      ? monthFormatter.format(date)
      : new Intl.DateTimeFormat(locale, { month: "long" }).format(date);
  return `${ordinal} ${month}`;
}

/** `25 oct.`, with the same ordinal as `formatDayMonth` on the first. */
export function formatDayMonthShort(
  date: Date,
  locale: string = DATE_LOCALE,
): string {
  const language = locale.slice(0, 2).toLowerCase();
  const ordinal = FIRST_DAY_ORDINALS[language];
  const short = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
  }).format(date);
  // The first reads « 1er » in French and « 1º » in Italian.
  return date.getDate() === 1 && ordinal !== undefined
    ? short.replace(/^1(?=\D)/, ordinal)
    : short;
}

/** The day as a sentence writes it: `25`, but `1er` and `1º`. */
export function formatDayNumber(day: number, locale: string): string {
  const ordinal = FIRST_DAY_ORDINALS[locale.slice(0, 2).toLowerCase()];
  return day === 1 && ordinal !== undefined ? ordinal : `${day}`;
}

const FIRST_DAY_ORDINALS: Partial<Record<string, string>> = {
  fr: "1er",
  it: "1º",
};

/**
 * `aujourd'hui` and `hier` where they apply, the date otherwise. Reference day
 * is a parameter so a caller that already has "now" does not create a second
 * one — and so the behaviour can be asserted on a fixed day.
 */
export function formatRelativeDay(
  date: Date,
  now: Date,
  locale: string = DATE_LOCALE,
  format: "long" | "short" = "long",
): string {
  const days = countDaysBetween(startOfDay(date), startOfDay(now));
  if (days === 0 || days === 1) {
    const language = locale.toLowerCase().split("-")[0];
    return (RELATIVE_DAY_LABELS[language] ?? RELATIVE_DAY_LABELS.fr)[days];
  }
  return format === "short"
    ? formatDayMonthShort(date, locale)
    : formatDayMonth(date, locale);
}

/** `Aujourd'hui, 3 nov.` on a day that has a name, the short date on any other. */
export function formatNamedDayShort(
  date: Date,
  now: Date,
  locale: string = DATE_LOCALE,
): string {
  const short = formatDayMonthShort(date, locale);
  const days = countDaysBetween(startOfDay(date), startOfDay(now));
  if (days !== 0 && days !== 1) return short;
  return `${capitalizeFirst(formatRelativeDay(date, now, locale), locale)}, ${short}`;
}

export function capitalizeFirst(text: string, locale: string): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/**
 * The heading of a day's group: `Aujourd'hui · 3 nov.`, `Hier · 2 nov.`, then
 * the weekday, `Samedi 1er nov.`.
 */
export function formatDayHeading(
  date: Date,
  now: Date,
  locale: string = DATE_LOCALE,
): string {
  const short = formatDayMonthShort(date, locale);
  const days = countDaysBetween(startOfDay(date), startOfDay(now));
  if (days === 0 || days === 1) {
    return `${capitalizeFirst(formatRelativeDay(date, now, locale), locale)} · ${short}`;
  }
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(
    date,
  );
  return `${capitalizeFirst(weekday, locale)} ${short}`;
}

/**
 * A localized date from a bare `YYYY-MM-DD`. Parsed field by field on purpose:
 * `new Date("2026-11-30")` is UTC midnight, which prints as the 29th anywhere
 * west of Greenwich.
 */
export function formatIsoDate(
  iso: string,
  locale: string = DATE_LOCALE,
): string {
  const formatter =
    locale === DATE_LOCALE
      ? fullDateFormatter
      : new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
  const date = parseIsoDate(iso);
  if (date.getDate() !== 1 || !locale.toLowerCase().startsWith("fr")) {
    return formatter.format(date);
  }
  // French writes the first of the month as an ordinal, like `formatDayMonth`.
  return formatter
    .formatToParts(date)
    .map((part) => (part.type === "day" ? "1er" : part.value))
    .join("");
}

/**
 * The day a stored instant fell on here, formatted like `formatIsoDate`. Its
 * first ten characters are the UTC day instead: an operation entered at
 * 00:30 in Zurich showed under the day before.
 */
export function formatInstantDay(
  instant: string,
  locale: string = DATE_LOCALE,
): string {
  return formatIsoDate(toIsoDate(new Date(instant)), locale);
}

/** The same day without its year while that year is the current one. */
export function formatInstantDayShort(
  instant: string,
  now: Date,
  locale: string = DATE_LOCALE,
): string {
  const date = new Date(instant);
  return date.getFullYear() === now.getFullYear()
    ? formatDayMonthShort(date, locale)
    : formatInstantDay(instant, locale);
}

export function parseIsoDate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** The inverse, for a date the user picked with a calendar. */
export function toIsoDate(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function countDaysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / MILLISECONDS_PER_DAY);
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
