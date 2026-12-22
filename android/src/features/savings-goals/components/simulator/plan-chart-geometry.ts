/** Room for a dot at either end of the line. */
const INSET = 8;
/** Room above the highest point for the target's label, which sits on its rule. */
const TOP = 24;
/** Half of what « sept. » takes: closer than two of these, two months would touch. */
const HALF_LABEL = 24;

interface PlanChartInput {
  /** What is put aside at the end of each month, from the first one drawn. */
  balances: number[];
  target: number | null;
  /** The month that reaches the target, when it is one of those drawn. */
  attainedIndex: number | null;
  width: number;
  height: number;
  fontScale: number;
}

export interface PlanChartMonth {
  index: number;
  left: number;
  align: "left" | "center" | "right";
  isAttained: boolean;
}

/**
 * Where everything of the simulator's chart goes, as its board draws it: the
 * plan's line, the target's rule, and under them the first month, the one that
 * reaches the target and the last. That one keeps its place: a neighbour it
 * would touch is left out.
 */
export function planChartGeometry({
  balances,
  target,
  attainedIndex,
  width,
  height,
  fontScale,
}: PlanChartInput) {
  const lastIndex = balances.length - 1;
  const highest = Math.max(...balances, target ?? 0, 1);
  const x = (index: number) =>
    INSET + (index / lastIndex) * (width - 2 * INSET);
  const y = (value: number) => height - (value / highest) * (height - TOP);

  const half = HALF_LABEL * fontScale;
  const attainedX = attainedIndex === null ? null : x(attainedIndex);
  const months: PlanChartMonth[] = [];
  if (attainedIndex !== 0 && (attainedX === null || attainedX > 3 * half)) {
    months.push({ index: 0, left: 0, align: "left", isAttained: false });
  }
  if (attainedIndex !== null && attainedX !== null) {
    months.push({
      index: attainedIndex,
      left: Math.min(Math.max(attainedX - half, 0), width - 2 * half),
      align:
        attainedX < half
          ? "left"
          : attainedX > width - half
            ? "right"
            : "center",
      isAttained: true,
    });
  }
  if (
    attainedIndex !== lastIndex &&
    (attainedX === null || attainedX < width - 3 * half)
  ) {
    months.push({
      index: lastIndex,
      left: width - 2 * half,
      align: "right",
      isAttained: false,
    });
  }

  return {
    points: balances.map((balance, index) => ({ x: x(index), y: y(balance) })),
    targetY: target === null ? null : y(target),
    months,
    labelWidth: 2 * half,
  };
}
