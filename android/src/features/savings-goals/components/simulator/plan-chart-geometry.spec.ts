import { planChartGeometry } from "./plan-chart-geometry";

const chart = (attainedIndex: number | null) =>
  planChartGeometry({
    balances: [3200, 3700, 4200, 4700, 5200, 5700, 6200, 6700],
    target: 6000,
    attainedIndex,
    width: 360,
    height: 120,
    fontScale: 1,
  });

const shown = (attainedIndex: number | null) =>
  chart(attainedIndex).months.map((month) => month.index);

it("names the first month, the one that reaches the target and the last", () => {
  expect(shown(4)).toEqual([0, 4, 7]);
  expect(shown(null)).toEqual([0, 7]);
  expect(chart(4).months[1].isAttained).toBe(true);
});

it("leaves out a neighbour the month that reaches the target would touch", () => {
  expect(shown(1)).toEqual([1, 7]);
  expect(shown(6)).toEqual([0, 6]);
  expect(shown(0)).toEqual([0, 7]);
  expect(shown(7)).toEqual([0, 7]);
});

it("keeps the target's label over its rule, even when the plan stays under it", () => {
  const under = planChartGeometry({
    balances: [0, 100, 200],
    target: 6000,
    attainedIndex: null,
    width: 360,
    height: 120,
    fontScale: 1,
  });

  expect(under.targetY).toBeGreaterThanOrEqual(20);
  expect(chart(6).points[7].y).toBeLessThan(chart(6).targetY ?? 0);
});
