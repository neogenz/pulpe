import { describe, it, expect } from 'vitest';

import type { SpreadOccurrence } from '../../schemas.js';
import {
  spreadOccurrenceItems,
  spreadRealizedAmount,
  spreadTracker,
} from './spread-progress.js';

const VIEWED = { year: 2026, month: 8 };
const LIVE = { year: 2026, month: 8 };

function occurrence(
  overrides: Partial<SpreadOccurrence> & { month: number },
): SpreadOccurrence {
  return {
    budgetLineId: `line-${overrides.month}`,
    budgetId: `budget-${overrides.month}`,
    year: 2026,
    name: 'Impôts',
    amount: 300,
    kind: 'expense',
    checkedAt: null,
    consumed: 0,
    transactionCount: 0,
    ...overrides,
  };
}

const track = (
  occurrences: SpreadOccurrence[],
  viewedMonth: number,
  liveMonth: number,
) =>
  spreadTracker(
    spreadOccurrenceItems(
      occurrences,
      { year: 2026, month: viewedMonth },
      { year: 2026, month: liveMonth },
    ),
  );

describe('spreadOccurrenceItems', () => {
  it('orders the months and marks where the reader stands', () => {
    const items = spreadOccurrenceItems(
      [
        occurrence({ month: 9 }),
        occurrence({ month: 7 }),
        occurrence({ month: 8 }),
      ],
      VIEWED,
      LIVE,
    );

    expect(items.map((item) => item.occurrence.month)).toEqual([7, 8, 9]);
    expect(items.map((item) => item.isPast)).toEqual([true, false, false]);
    expect(items.map((item) => item.isViewed)).toEqual([false, true, false]);
  });

  it('orders by year before month', () => {
    const items = spreadOccurrenceItems(
      [
        occurrence({ month: 7 }),
        occurrence({ month: 12, year: 2025 }),
        occurrence({ month: 3 }),
      ],
      VIEWED,
      LIVE,
    );

    expect(
      items.map(({ occurrence: { year, month } }) => `${year}-${month}`),
    ).toEqual(['2025-12', '2026-3', '2026-7']);
  });

  // The viewed month and the month being lived in are different axes: reading
  // last month's budget must not turn its own occurrence into a future one.
  it('keeps past against the live month, not the viewed one', () => {
    const items = spreadOccurrenceItems(
      [occurrence({ month: 7 })],
      { year: 2026, month: 6 },
      LIVE,
    );

    expect(items[0].isPast).toBe(true);
    expect(items[0].isBeforeViewed).toBe(false);
  });
});

describe('spreadRealizedAmount', () => {
  it('prefers what was really spent', () => {
    const [item] = spreadOccurrenceItems(
      [occurrence({ month: 7, consumed: 280, transactionCount: 2 })],
      VIEWED,
      LIVE,
    );

    expect(spreadRealizedAmount(item)).toBe(280);
  });

  it('falls back to the tranche when nothing was booked', () => {
    const [item] = spreadOccurrenceItems(
      [occurrence({ month: 7 })],
      VIEWED,
      LIVE,
    );

    expect(spreadRealizedAmount(item)).toBe(300);
  });
});

describe('spreadTracker', () => {
  it('counts a past month as provisioned and shares the rest over the open ones', () => {
    const items = spreadOccurrenceItems(
      [
        occurrence({ month: 7 }),
        occurrence({ month: 8 }),
        occurrence({ month: 9 }),
      ],
      VIEWED,
      LIVE,
    );
    const tracker = spreadTracker(items);

    expect(tracker?.totalAmount).toBe(900);
    expect(tracker?.cumulatedAmount).toBe(300);
    expect(tracker?.currentIndex).toBe(2);
    expect(tracker?.remainingToProvision).toBe(600);
    expect(tracker?.perRemainingMonth).toBe(300);
  });

  // A pointed month is done: counting it in the total AND as a slot still to
  // fill would ask the user to provision it twice.
  it('never counts a pointed month as still open', () => {
    const items = spreadOccurrenceItems(
      [
        occurrence({ month: 8, checkedAt: '2026-08-05T00:00:00.000Z' }),
        occurrence({ month: 9 }),
      ],
      VIEWED,
      LIVE,
    );
    const tracker = spreadTracker(items);

    expect(tracker?.cumulatedAmount).toBe(300);
    expect(tracker?.perRemainingMonth).toBe(300);
  });

  it('says nothing is left when everything is behind', () => {
    const items = spreadOccurrenceItems(
      [occurrence({ month: 6 }), occurrence({ month: 7 })],
      VIEWED,
      LIVE,
    );
    const tracker = spreadTracker(items);

    expect(tracker?.remainingToProvision).toBe(0);
    expect(tracker?.perRemainingMonth).toBeNull();
    expect(tracker?.progressPercent).toBe(100);
  });

  it('counts what a past or pointed month really cost, and its tranche otherwise', () => {
    const tracker = track(
      [
        occurrence({ month: 6, consumed: 280, transactionCount: 2 }),
        occurrence({ month: 7 }),
        occurrence({ month: 8, consumed: 90, transactionCount: 1 }),
        occurrence({
          month: 9,
          consumed: 310,
          transactionCount: 1,
          checkedAt: '2026-08-05T00:00:00.000Z',
        }),
      ],
      8,
      8,
    );

    expect(tracker?.cumulatedAmount).toBe(280 + 300 + 310);
  });

  it('spreads what a past month left short over the months still open', () => {
    const tracker = track(
      [
        occurrence({ month: 5, amount: 100 }),
        occurrence({
          month: 6,
          amount: 100,
          consumed: 50,
          transactionCount: 2,
        }),
        occurrence({ month: 7, amount: 100 }),
      ],
      6,
      7,
    );

    expect(tracker).toMatchObject({
      remainingToProvision: 150,
      perRemainingMonth: 150,
    });
  });

  it('leaves a gap with no monthly amount when no month is open', () => {
    const tracker = track(
      [
        occurrence({
          month: 5,
          amount: 100,
          consumed: 60,
          transactionCount: 1,
        }),
        occurrence({ month: 6, amount: 100 }),
      ],
      6,
      12,
    );

    expect(tracker).toMatchObject({
      remainingToProvision: 40,
      perRemainingMonth: null,
    });
  });

  it('stops at 100 % and asks for nothing more once more than planned was spent', () => {
    const tracker = track(
      [
        occurrence({ month: 7, consumed: 700, transactionCount: 1 }),
        occurrence({ month: 9 }),
      ],
      8,
      8,
    );

    expect(tracker).toMatchObject({
      cumulatedAmount: 700,
      totalAmount: 600,
      progressPercent: 100,
      remainingToProvision: 0,
      perRemainingMonth: null,
    });
  });

  // 100 over three months is 33.34 then 33.33 twice: the first tranche carries
  // the cent the division leaves over.
  it('sums the real tranches, not a tranche times the months', () => {
    const occurrences = [
      occurrence({ month: 5, amount: 33.34 }),
      occurrence({ month: 6, amount: 33.33 }),
      occurrence({ month: 7, amount: 33.33 }),
    ];

    expect(track(occurrences, 6, 7)?.cumulatedAmount).toBeCloseTo(66.67, 5);
    expect(track(occurrences, 5, 5)?.perMonthAmount).toBe(33.34);
    expect(track(occurrences, 6, 5)?.perMonthAmount).toBe(33.33);
  });

  it('gives the last tranche as the monthly amount when the viewed month has none', () => {
    const occurrences = [
      occurrence({ month: 5, amount: 100 }),
      occurrence({ month: 6, amount: 333 }),
    ];

    expect(track(occurrences, 2, 2)?.perMonthAmount).toBe(333);
  });

  it('ranks the viewed month whatever is already realized', () => {
    const occurrences = [5, 6, 7].map((month) => occurrence({ month }));

    expect(track(occurrences, 6, 1)).toMatchObject({
      currentIndex: 2,
      cumulatedAmount: 0,
    });
    expect(track(occurrences, 5, 12)?.currentIndex).toBe(1);
    expect(track(occurrences, 4, 4)?.currentIndex).toBe(0);
  });

  it('has nothing to track without occurrences', () => {
    expect(spreadTracker([])).toBeNull();
  });
});
