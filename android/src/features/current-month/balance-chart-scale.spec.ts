import {
  chartPlan,
  chartProjection,
  chartLine,
  chartYDomain,
  endDateBox,
  showsTrendLabel,
  startDateBox,
  todayLabelPosition,
} from "./balance-chart-scale";
import type { TrendedTrajectory } from "./current-month-view-model";

function trajectory(
  overrides: Partial<TrendedTrajectory> = {},
): TrendedTrajectory {
  return {
    landing: [
      { day: 0, balance: 2500 },
      { day: 2, balance: 2200 },
    ],
    plannedAvailable: 5000,
    real: [
      { day: 0, balance: 5000 },
      { day: 1, balance: 4800 },
      { day: 2, balance: 4700 },
    ],
    driftDate: new Date(2026, 6, 2),
    plannedOutflows: 2500,
    today: 2,
    totalDays: 31,
    plannedBalance: 2500,
    estimatedBalance: 2200,
    drift: -300,
    trend: 2000,
    ...overrides,
  };
}

describe("chartPlan", () => {
  it("falls straight from the opening amount to the planned balance", () => {
    expect(chartPlan(trajectory())).toEqual([
      { day: 0, balance: 5000 },
      { day: 31, balance: 2500 },
    ]);
  });
});

describe("chartProjection", () => {
  it("runs from the last real reading to the trend at the period's end", () => {
    expect(chartProjection(trajectory())).toEqual([
      { day: 2, balance: 4700 },
      { day: 31, balance: 2000 },
    ]);
  });

  it("has nothing left to project on the last day of the period", () => {
    expect(chartProjection(trajectory({ today: 31 }))).toEqual([]);
  });

  it("has nothing to start from without a real reading", () => {
    expect(chartProjection(trajectory({ real: [] }))).toEqual([]);
  });
});

describe("chartYDomain", () => {
  it("runs from zero to the opening amount, with the board's sky above", () => {
    expect(chartYDomain(trajectory())).toEqual([0, 5000 + 5000 / 14]);
  });

  it("goes down to the landing of a month that ends short", () => {
    expect(chartYDomain(trajectory({ trend: -200 }))[0]).toBe(-200);
  });

  it("ignores the trend on the last day, where it is not drawn", () => {
    expect(chartYDomain(trajectory({ today: 31, trend: -4000 }))[0]).toBe(0);
  });

  it("still leaves room around a month at zero", () => {
    const [lower, upper] = chartYDomain(
      trajectory({ real: [{ day: 0, balance: 0 }], trend: 0 }),
    );

    expect(upper).toBeGreaterThan(lower);
  });
});

describe("the words around the line", () => {
  const plot = { width: 390, height: 150 };
  const date = { width: 52, height: 20 };
  const label = { width: 86, height: 22 };

  /** The month of the boards: 6 540 on pay day, read on `today`, landing on `trend`. */
  function place({
    today,
    left,
    trend,
    opening = 6540,
    width = plot.width,
  }: {
    today: number;
    left: number;
    trend: number;
    opening?: number;
    width?: number;
  }) {
    const size = { ...plot, width };
    const line = chartLine(
      trajectory({
        real: [
          { day: 0, balance: opening },
          { day: today, balance: left },
        ],
        today,
        trend,
        totalDays: 30,
      }),
      size,
    );
    const start = startDateBox(date, size);
    const end = endDateBox(date, size, line);
    const word = todayLabelPosition({
      dot: line[1],
      label,
      plot: size,
      line,
      dates: [start, end],
    });
    return { line, start, end, word: { ...label, ...word } };
  }

  it("draws the boards' own heights", () => {
    // Board `Main`: the dot at 45.7 and the landing at 120.9, on a plot of 390 by 150.
    const { line } = place({ today: 9, left: 4873, trend: 1357.2 });

    expect(line.map(({ y }) => Math.round(y * 10) / 10)).toEqual([
      10, 45.7, 120.9,
    ]);
  });

  it("writes today up and to the right of the dot, over a date at the bottom", () => {
    const { word, end } = place({ today: 9, left: 4873, trend: 1357.2 });

    expect(word.left).toBe(133);
    expect(word.top).toBeCloseTo(17.7, 1);
    expect(end.top).toBe(122);
  });

  it("writes today under a dot that has no room above it", () => {
    expect(place({ today: 1, left: 6540, trend: 1017 }).word.top).toBeCloseTo(
      45,
    );
    const flat = place({ today: 20, left: 6540, trend: 6540 }).word;
    expect(flat.left).toBeCloseTo(164);
    expect(flat.top).toBeCloseTo(45);
  });

  it("lifts the end date over a line that comes down into it", () => {
    const { end, line } = place({ today: 9, left: 3433, trend: -71.5 });

    // The line is still higher at the date's left edge than where it lands.
    const slope = (line[2].y - line[1].y) / (line[2].x - line[1].x);
    const edge = line[1].y + slope * (end.left - line[1].x);
    expect(end.top + end.height).toBeCloseTo(edge - 4);
  });

  it("never prints one word over another, nor a word over the line", () => {
    const covers = (
      a: typeof label & { left: number; top: number },
      b: typeof a,
    ) =>
      a.left < b.left + b.width &&
      b.left < a.left + a.width &&
      a.top < b.top + b.height &&
      b.top < a.top + a.height;
    const faults: string[] = [];

    for (const width of [320, 360, 390, 412]) {
      for (const today of [1, 2, 3, 6, 9, 14, 18, 19, 21, 23, 25, 28, 29, 30]) {
        for (const left of [6540, 5000, 4000, 2500, 1500, 500, 0, -600]) {
          for (const trend of [6540, 4000, 1300, 800, 300, 0, -900]) {
            const { line, start, end, word } = place({
              today,
              left,
              trend,
              width,
            });
            const isOnLine = (word: typeof start) =>
              line.slice(1).some((spot, index) => {
                const from = line[index];
                return Array.from({ length: 101 }, (_, step) => ({
                  x: from.x + ((spot.x - from.x) * step) / 100,
                  y: from.y + ((spot.y - from.y) * step) / 100,
                })).some(
                  ({ x, y }) =>
                    x > word.left + 0.01 &&
                    x < word.left + word.width - 0.01 &&
                    y > word.top + 0.01 &&
                    y < word.top + word.height - 0.01,
                );
              });
            // A line that falls from the very top beside the date leaves it no room above.
            const hasNoRoom = today >= 25 && line[1].y < 24;
            if (
              covers(word, start) ||
              covers(word, end) ||
              isOnLine(word) ||
              (!hasNoRoom && isOnLine(end))
            ) {
              faults.push(`${width} dp, day ${today}, ${left} to ${trend}`);
            }
          }
        }
      }
    }

    expect(faults).toEqual([]);
  });

  it("stays beside a low dot when the end date takes the place over it", () => {
    // The month seen on the phone: a steep fall on day 22, the dot low on the plot.
    const line = [
      { x: 0, y: 11 },
      { x: 278, y: 25 },
      { x: 291, y: 108 },
      { x: 411, y: 134 },
    ];
    const size = { width: 411, height: 150 };
    const word = todayLabelPosition({
      dot: line[2],
      label,
      plot: size,
      line,
      dates: [startDateBox(date, size), endDateBox(date, size, line)],
    });

    expect(word.left + label.width).toBeGreaterThan(line[2].x - 16);
    expect(word.top).toBeLessThan(line[2].y);
    expect(word.top + label.height).toBeGreaterThan(line[2].y);
  });

  it("clears the start date in a month that opens at zero", () => {
    const { word, start } = place({ today: 1, left: 0, trend: 0, opening: 0 });

    expect(word.left).toBeGreaterThanOrEqual(16);
    expect(word.top + word.height).toBeLessThanOrEqual(start.top);
  });
});

describe("showsTrendLabel", () => {
  it("speaks a trend visibly apart from the plan", () => {
    expect(showsTrendLabel(trajectory())).toBe(true);
  });

  it("stays quiet when the trend lands on the plan or beside it", () => {
    expect(showsTrendLabel(trajectory({ trend: 2500 }))).toBe(false);
    expect(showsTrendLabel(trajectory({ trend: 2501 }))).toBe(false);
  });

  it("stays quiet on the last day", () => {
    expect(showsTrendLabel(trajectory({ today: 31 }))).toBe(false);
  });
});
