import type { BalanceTrajectoryPoint as Point } from "pulpe-shared";

import type { TrendedTrajectory } from "./current-month-view-model";

/**
 * The first day draws its dot alone: one day elapsed gives two readings, the
 * opening and today, and the sliver between them reads as a drawing accident.
 */
export function chartHasStroke(trajectory: TrendedTrajectory): boolean {
  return trajectory.today > 1;
}

interface Size {
  width: number;
  height: number;
}

interface Spot {
  x: number;
  y: number;
}

/** In dp from the top left of the plot. */
interface Box extends Size {
  left: number;
  top: number;
}

/** Where a balance falls between the bottom (0) and the top (100) of the plot. */
export function balanceShare(
  balance: number,
  [low, high]: [number, number],
): number {
  return ((balance - low) / (high - low)) * 100;
}

/** The whole line in dp, the days lived then the dotted end. */
export function chartLine(trajectory: TrendedTrajectory, plot: Size): Spot[] {
  const domain = chartYDomain(trajectory);
  const landing = chartProjection(trajectory).slice(1);
  return [...trajectory.real, ...landing].map(({ day, balance }) => ({
    x: (day / Math.max(trajectory.totalDays, 1)) * plot.width,
    y: (1 - balanceShare(balance, domain) / 100) * plot.height,
  }));
}

/** The two dates sit this far inside the plot, and this far from its bottom. */
export const DATE_INSET = { side: 16, bottom: 8 } as const;
/** Between the end date and the line, over or under it. */
const DATE_GAP = 4;

export function startDateBox(size: Size, plot: Size): Box {
  return {
    ...size,
    left: DATE_INSET.side,
    top: plot.height - DATE_INSET.bottom - size.height,
  };
}

/**
 * The end date sits at the bottom right, or over the line where the line comes
 * down into it (board `Accueil-a-combler`). Mirror of `endDateLift` in
 * `HomeHeroCard+Chart.swift`.
 */
export function endDateBox(size: Size, plot: Size, line: Spot[]): Box {
  const left = plot.width - DATE_INSET.side - size.width;
  const resting = plot.height - DATE_INSET.bottom - size.height;
  const crossings = lineWithin(line, left, left + size.width);
  const isClear = Math.max(...crossings) + DATE_GAP <= resting;
  const raised = Math.min(...crossings) - DATE_GAP - size.height;
  return {
    ...size,
    left,
    top: crossings.length === 0 || isClear || raised < 0 ? resting : raised,
  };
}

/** The heights the line takes between two abscissas, one pair per segment met. */
function lineWithin(line: Spot[], left: number, right: number): number[] {
  return line.slice(1).flatMap((end, index) => {
    const start = line[index];
    if (end.x <= start.x || start.x >= right || end.x <= left) return [];
    const slope = (end.y - start.y) / (end.x - start.x);
    return [Math.max(start.x, left), Math.min(end.x, right)].map(
      (x) => start.y + slope * (x - start.x),
    );
  });
}

/** From the dot to the label, over it (board `Main`) or under it (board `Accueil-debut`). */
const LABEL_OVER = { x: 16, y: 6 } as const;
const LABEL_UNDER = { x: 10, y: 35 } as const;
/** How far each further try moves the label when both boards' places are taken. */
const LABEL_STEP = 4;

interface TodayLabelInput {
  dot: Spot;
  label: Size;
  plot: Size;
  line: Spot[];
  /** The start and end dates, which the label never covers. */
  dates: Box[];
}

/**
 * Where « aujourd'hui » sits: up and to the right of the dot, else under it, else
 * the nearest place over or under it that covers neither the line nor a date.
 */
export function todayLabelPosition({
  dot,
  label,
  plot,
  line,
  dates,
}: TodayLabelInput): { left: number; top: number } {
  // In the last days the label stops at the edge of the plot.
  const right = Math.min(dot.x + LABEL_OVER.x, plot.width - label.width);
  const underRight = dot.x + LABEL_UNDER.x;
  const underLeft = underRight - 2 * LABEL_UNDER.x - label.width;
  const over = dot.y - label.height - LABEL_OVER.y;
  const steps = Array.from(
    { length: Math.ceil(plot.height / LABEL_STEP) },
    (_, index) => index * LABEL_STEP,
  );
  const places = [
    { left: right, top: over },
    { left: underLeft, top: dot.y + LABEL_UNDER.y },
    { left: underRight, top: dot.y + LABEL_UNDER.y },
    ...steps.flatMap((step) =>
      [right, underLeft, underRight].flatMap((left) => [
        { left, top: over - step },
        { left, top: dot.y + LABEL_OVER.y + step },
      ]),
    ),
  ];
  const isFree = ({ left, top }: { left: number; top: number }) =>
    left >= 0 &&
    top >= 0 &&
    left + label.width <= plot.width &&
    top + label.height <= plot.height &&
    !dates.some((date) => overlaps(date, { ...label, left, top })) &&
    !crosses(line, { ...label, left, top });
  return places.find(isFree) ?? { left: Math.max(0, underLeft), top: 0 };
}

function overlaps(a: Box, b: Box): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

function crosses(line: Spot[], box: Box): boolean {
  const heights = lineWithin(line, box.left, box.left + box.width);
  // Two heights per segment: it misses the box only when both lie on one side of it.
  return heights.some((_, index) => {
    if (index % 2 === 1) return false;
    const pair = [heights[index], heights[index + 1]];
    return (
      Math.max(...pair) > box.top && Math.min(...pair) < box.top + box.height
    );
  });
}

/** Empty share above the opening amount: 10 of the board's 150, over the 140 it draws on. */
const TOP_SLACK_RATIO = 10 / 140;
const MINIMUM_DOMAIN_SPAN = 1;
/** Keeps a gap of a few francs quiet in a month that barely moves. */
const SPAN_FLOOR_RATIO = 0.05;
/** Mirror of `DesignTokens.Chart.gapLabelMinimumRatio` on iOS. */
const GAP_LABEL_MINIMUM_RATIO = 0.08;

/** The plan's straight fall, opening amount to planned remaining. */
export function chartPlan(trajectory: TrendedTrajectory): Point[] {
  return [
    { day: 0, balance: trajectory.plannedAvailable },
    { day: trajectory.totalDays, balance: trajectory.plannedBalance },
  ];
}

/**
 * The days not yet lived, from what is left today to the trend's landing. Empty
 * on the last day, where there is nothing left to project.
 */
export function chartProjection(trajectory: TrendedTrajectory): Point[] {
  const current = trajectory.real[trajectory.real.length - 1];
  if (trajectory.today >= trajectory.totalDays || current === undefined)
    return [];
  return [current, { day: trajectory.totalDays, balance: trajectory.trend }];
}

/**
 * From zero, or the lowest reading of a month that goes below it, to the opening
 * amount: the area under the line then reads as what is left of the month, and a
 * small expense draws a small step. Mirror of `chartYDomain` in
 * `HomeHeroCard+Chart.swift`.
 */
export function chartYDomain(trajectory: TrendedTrajectory): [number, number] {
  const values = [...trajectory.real, ...chartProjection(trajectory)].map(
    (point) => point.balance,
  );
  const lower = Math.min(0, ...values);
  const upper = Math.max(lower + MINIMUM_DOMAIN_SPAN, ...values);
  return [lower, upper + (upper - lower) * TOP_SLACK_RATIO];
}

function chartSpan(trajectory: TrendedTrajectory): number {
  const values = plotted(trajectory);
  const amplitude = Math.max(...values) - Math.min(...values);
  return Math.max(amplitude, trajectory.plannedOutflows * SPAN_FLOOR_RATIO);
}

/**
 * The trend is spoken only once it is visibly apart from the plan's end; closer
 * than that the two strokes land on one point.
 */
export function showsTrendLabel(trajectory: TrendedTrajectory): boolean {
  if (chartProjection(trajectory).length === 0) return false;
  const gap = Math.abs(trajectory.trend - trajectory.plannedBalance);
  return gap > 0 && gap >= chartSpan(trajectory) * GAP_LABEL_MINIMUM_RATIO;
}

/** Every value the month reaches, the plan's two ends included. */
function plotted(trajectory: TrendedTrajectory): number[] {
  return [
    ...chartPlan(trajectory),
    ...trajectory.real,
    ...chartProjection(trajectory),
  ].map((point) => point.balance);
}
