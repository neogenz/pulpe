import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Every displayed amount shows its cents only when it has some (see
// .claude/rules/03-frameworks-and-libraries/webapp-currency-formatting.md).
// `formatAmountNumber` in pulpe-shared chooses the precision and lets no caller
// pass another one. In the app, a fixed '1.2-2' would force a noisy ".00", a
// fixed '1.0-0' would hide real cents, and a formatter of its own could do
// either, so all three are refused unless listed here with the reason and the
// count of uses in that file.
const AMOUNT_PRECISION_EXCEPTIONS: Record<
  string,
  { count: number; reason: string }
> = {
  'core/chart/chart-theme.ts': {
    count: 1,
    reason: 'axis label, cut to thousands',
  },
  'core/currency/conversion/format-conversion.ts': {
    count: 1,
    reason: 'exchange rate, not an amount',
  },
  'ui/conversion-preview-line/conversion-preview-line.ts': {
    count: 1,
    reason: 'exchange rate, not an amount',
  },
  'feature/budget/budget-details/allocated-transactions/details-dialog/dialog.ts':
    { count: 1, reason: 'consumption percentage, not an amount' },
  'feature/budget/budget-details/allocated-transactions/details-dialog/bottom-sheet.ts':
    { count: 1, reason: 'consumption percentage, not an amount' },
  'feature/net-worth/components/net-worth-section.ts': {
    count: 1,
    reason: 'owned share percentage, not an amount',
  },
  'feature/savings-goals/detail/components/goal-month-timeline.ts': {
    count: 2,
    reason:
      'adaptive too, but written in the format of the language, not of the currency',
  },
};

// `ng test` runs from the frontend project root.
const APP_ROOT = resolve(process.cwd(), 'projects/webapp/src/app');
const OWN_PRECISION = /["'](1\.2-2|1\.0-0)["']|new Intl\.NumberFormat/g;

function ownPrecisionCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  const files = readdirSync(APP_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.(ts|html)$/.test(path))
    .filter((path) => !path.endsWith('.spec.ts'));
  for (const path of files) {
    const source = readFileSync(`${APP_ROOT}/${path}`, 'utf8');
    const count = [...source.matchAll(OWN_PRECISION)].length;
    if (count > 0) counts.set(path, count);
  }
  return counts;
}

describe('amount precision policy', () => {
  it('should only choose a precision where an exception says why', () => {
    const unexpected = [...ownPrecisionCounts()]
      .filter(
        ([path, count]) =>
          count > (AMOUNT_PRECISION_EXCEPTIONS[path]?.count ?? 0),
      )
      .map(([path, count]) => `${path}: ${count}`);

    expect(unexpected).toEqual([]);
  });

  it('should not keep an exception that no longer matches the code', () => {
    const counts = ownPrecisionCounts();
    const stale = Object.entries(AMOUNT_PRECISION_EXCEPTIONS)
      .filter(([path, { count }]) => (counts.get(path) ?? 0) !== count)
      .map(([path]) => path);

    expect(stale).toEqual([]);
  });
});
