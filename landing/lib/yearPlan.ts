import type { Locale } from "@/lib/i18n";

// The trail and the social preview show the same year.
export const INCOME = 3500;
export const RECURRING = 1600;
export const SAVING = 500;
export const FULL_MONTH = INCOME - RECURRING - SAVING;

export type OneOffKind = "tax" | "holidays" | "christmas";

// Keyed by month index, January = 0.
export const ONE_OFFS: Partial<
  Record<number, { kind: OneOffKind; amount: number }>
> = {
  6: { kind: "tax", amount: 900 },
  7: { kind: "holidays", amount: 700 },
  11: { kind: "christmas", amount: 1200 },
};

export const MONTH_AVAILABLE = Array.from(
  { length: 12 },
  (_, month) => FULL_MONTH - (ONE_OFFS[month]?.amount ?? 0),
);

// The social preview opens on the July tax bill.
export const FEATURED_MONTH = 6;

// Month names come from Intl rather than the catalogue: twelve words times four
// languages that the platform already knows. The formatter is pinned to UTC so
// the prerendered HTML, the browser and the social card name the same month.
const INTL_LOCALE: Record<Locale, string> = {
  fr: "fr-CH",
  en: "en-GB",
  de: "de-CH",
  it: "it-CH",
};

export function monthNames(
  locale: Locale,
  width: "long" | "short" = "long",
): string[] {
  const format = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    month: width,
    timeZone: "UTC",
  });
  return Array.from({ length: 12 }, (_, month) => {
    const name = format.format(new Date(Date.UTC(2027, month, 15)));
    return name.charAt(0).toUpperCase() + name.slice(1);
  });
}
