import { describe, it, expect } from 'bun:test';
import {
  buildSpreadTranchesFromSource,
  type SpreadSource,
} from './spread-from-existing.formulas';

const source = (overrides: Partial<SpreadSource> = {}): SpreadSource => ({
  month: 3,
  year: 2026,
  amount: 300,
  ...overrides,
});

describe('buildSpreadTranchesFromSource', () => {
  it('splits both totals across the window, source month first, with the remainder cent', () => {
    const tranches = buildSpreadTranchesFromSource(
      source({ amount: 100, originalAmount: 200 }),
      [
        { year: 2026, month: 5 },
        { year: 2026, month: 3 },
        { year: 2026, month: 4 },
        { year: 2026, month: 4 },
      ],
    );

    expect(tranches).toEqual([
      { year: 2026, month: 3, amount: 33.34, originalAmount: 66.67 },
      { year: 2026, month: 4, amount: 33.33, originalAmount: 66.67 },
      { year: 2026, month: 5, amount: 33.33, originalAmount: 66.66 },
    ]);
  });

  it('rejects a window that omits the source month', () => {
    expect(() =>
      buildSpreadTranchesFromSource(source({ month: 3, year: 2026 }), [
        { year: 2026, month: 4 },
        { year: 2026, month: 5 },
      ]),
    ).toThrow(/must include the source month/);
  });

  it('reports the past-month error (not the missing-source one) when only past months are selected', () => {
    // [Jan, Feb] with M0 = Mar: the window both omits M0 AND contains past
    // months. The past-month guard must win so the message names the real
    // mistake — this asserts the validation order.
    let thrown: Error | undefined;
    try {
      buildSpreadTranchesFromSource(source({ month: 3, year: 2026 }), [
        { year: 2026, month: 1 },
        { year: 2026, month: 2 },
      ]);
    } catch (error) {
      thrown = error as Error;
    }

    expect(thrown?.message).toMatch(/before the source month/);
    expect(thrown?.message).not.toMatch(/must include the source month/);
  });
});
