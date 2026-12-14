import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Every displayed amount shows its cents only when it has some (see
// .claude/rules/03-frameworks-and-libraries/webapp-currency-formatting.md).
// The precision is chosen in two places only, and no API lets a caller pass
// another one. Anywhere else, a fixed '1.2-2' would force a noisy ".00" and a
// fixed '1.0-0' would hide real cents, so the literal itself is refused unless
// listed here with the reason and the count of uses in that file.
const PRECISION_OWNERS = [
  'ui/amount/amount.ts',
  'core/currency/app-currency.pipe.ts',
];

const AMOUNT_PRECISION_EXCEPTIONS: Record<
  string,
  { count: number; reason: string }
> = {
  'feature/budget/budget-details/allocated-transactions/details-dialog/dialog.ts':
    { count: 1, reason: 'consumption percentage, not an amount' },
  'feature/budget/budget-details/allocated-transactions/details-dialog/bottom-sheet.ts':
    { count: 1, reason: 'consumption percentage, not an amount' },
  'feature/net-worth/components/net-worth-section.ts': {
    count: 1,
    reason: 'owned share percentage, not an amount',
  },
};

// `ng test` runs from the frontend project root.
const APP_ROOT = resolve(process.cwd(), 'projects/webapp/src/app');
const FIXED_PRECISION = /["'](1\.2-2|1\.0-0)["']/g;

function fixedPrecisionCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  const files = readdirSync(APP_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.(ts|html)$/.test(path))
    .filter((path) => !path.endsWith('.spec.ts'))
    .filter((path) => !PRECISION_OWNERS.includes(path));
  for (const path of files) {
    const source = readFileSync(`${APP_ROOT}/${path}`, 'utf8');
    const count = [...source.matchAll(FIXED_PRECISION)].length;
    if (count > 0) counts.set(path, count);
  }
  return counts;
}

describe('amount precision policy', () => {
  it('should only fix a precision where an exception says why', () => {
    const unexpected = [...fixedPrecisionCounts()]
      .filter(
        ([path, count]) =>
          count > (AMOUNT_PRECISION_EXCEPTIONS[path]?.count ?? 0),
      )
      .map(([path, count]) => `${path}: ${count}`);

    expect(unexpected).toEqual([]);
  });

  it('should not keep an exception that no longer matches the code', () => {
    const counts = fixedPrecisionCounts();
    const stale = Object.entries(AMOUNT_PRECISION_EXCEPTIONS)
      .filter(([path, { count }]) => (counts.get(path) ?? 0) !== count)
      .map(([path]) => path);

    expect(stale).toEqual([]);
  });
});
