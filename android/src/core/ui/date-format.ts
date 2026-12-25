import { daysBetween, parseIsoDateLocal } from "pulpe-shared";

// Dates follow the interface language, never the account currency.
const RELATIVE_DAY_LABELS: Record<string, readonly [string, string]> = {
  de: ["heute", "gestern"],
  en: ["today", "yesterday"],
  fr: ["aujourd'hui", "hier"],
  it: ["oggi", "ieri"],
};
const FIRST_DAY_ORDINALS: Partial<Record<string, string>> = {
  fr: "1er",
  it: "1º",
};

/** `fr` from `fr`, `fr-CH` or `FR`. */
function languageOf(locale: string): string {
  return locale.slice(0, 2).toLowerCase();
}

/** `juillet` — the month a budget covers, named from its 1-12 index. */
export function formatMonthName(
  month: number,
  year: number,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, { month: "long" }).format(
    new Date(year, month - 1, 1),
  );
}

/** `janv.`, `mars`: the month in the few letters a grid cell has room for. */
export function formatMonthShort(
  month: number,
  year: number,
  locale: string,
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
  locale: string,
): string {
  return `${capitalizeFirst(formatMonthName(month, year, locale), locale)} ${year}`;
}

/**
 * The key of a text that names a month: French writes « d'octobre », not « de
 * octobre », so the three months that start with a vowel have a text of their
 * own. The other catalogs share both keys.
 */
export function elidedKey(key: string, monthName: string): string {
  return /^[aeiouâàéèêîôû]/i.test(monthName) ? `${key}Elided` : key;
}

/**
 * A localized short month and year for chart axes, where the full name would
 * not fit.
 */
export function formatMonthYearShort(
  month: number,
  year: number,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, 1));
}

/**
 * `5 juillet`, and `1er juillet` / `1º luglio` on the one day French and
 * Italian do not say "1": grammar, not locale data (`dayMonthLabel` on iOS).
 */
export function formatDayMonth(date: Date, locale: string): string {
  const ordinal = FIRST_DAY_ORDINALS[languageOf(locale)];
  if (date.getDate() !== 1 || ordinal === undefined) {
    return new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "long",
    }).format(date);
  }
  return `${ordinal} ${formatMonthName(date.getMonth() + 1, date.getFullYear(), locale)}`;
}

/** `25 oct.`, with the same ordinal as `formatDayMonth` on the first. */
export function formatDayMonthShort(date: Date, locale: string): string {
  const ordinal = FIRST_DAY_ORDINALS[languageOf(locale)];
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
  const ordinal = FIRST_DAY_ORDINALS[languageOf(locale)];
  return day === 1 && ordinal !== undefined ? ordinal : `${day}`;
}

/**
 * `aujourd'hui` and `hier` where they apply, the date otherwise. Reference day
 * is a parameter so a caller that already has "now" does not create a second
 * one — and so the behaviour can be asserted on a fixed day.
 */
export function formatRelativeDay(
  date: Date,
  now: Date,
  locale: string,
  format: "long" | "short" = "long",
): string {
  const days = daysBetween(date, now);
  if (days === 0 || days === 1) {
    return (RELATIVE_DAY_LABELS[languageOf(locale)] ?? RELATIVE_DAY_LABELS.fr)[
      days
    ];
  }
  return format === "short"
    ? formatDayMonthShort(date, locale)
    : formatDayMonth(date, locale);
}

/** `Aujourd'hui, 3 nov.` on a day that has a name, the short date on any other. */
export function formatNamedDayShort(
  date: Date,
  now: Date,
  locale: string,
): string {
  const short = formatDayMonthShort(date, locale);
  const days = daysBetween(date, now);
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
  locale: string,
): string {
  const short = formatDayMonthShort(date, locale);
  const days = daysBetween(date, now);
  if (days === 0 || days === 1) {
    return `${capitalizeFirst(formatRelativeDay(date, now, locale), locale)} · ${short}`;
  }
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(
    date,
  );
  return `${capitalizeFirst(weekday, locale)} ${short}`;
}

/** A localized date from a bare `YYYY-MM-DD`. */
export function formatIsoDate(iso: string, locale: string): string {
  const formatter = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const date = parseIsoDateLocal(iso);
  if (date.getDate() !== 1 || languageOf(locale) !== "fr") {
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
export function formatInstantDay(instant: string, locale: string): string {
  return formatIsoDate(toIsoDate(new Date(instant)), locale);
}

/** The same day without its year while that year is the current one. */
export function formatInstantDayShort(
  instant: string,
  now: Date,
  locale: string,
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

/** `2026-11-30`, the inverse of `parseIsoDateLocal`, for a day the user picked. */
export function toIsoDate(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
