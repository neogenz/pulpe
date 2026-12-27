/**
 * Swiss grouping uses an apostrophe (`10’000`) that no test should have to
 * spell; the separator is a formatting concern, the digits are the assertion.
 */
export function normalizeAmount(text: string): string {
  return text
    .replace(/[\u2019\u0027\u2018\u202F\u00A0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
