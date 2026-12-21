import type { BalanceTrajectoryPoint as Point } from "pulpe-shared";

import type { TrendedTrajectory } from "./current-month-view-model";

/**
 * The first day draws its dot alone: one day elapsed gives two readings, the
 * opening and today, and the sliver between them reads as a drawing accident.
 */
export function chartHasStroke(trajectory: TrendedTrajectory): boolean {
  return trajectory.today > 1;
}

interface TodayLabelInput {
  /** Of the plot, in dp. */
  plotWidth: number;
  plotHeight: number;
  domain: [number, number];
  totalDays: number;
  dot: Point;
  label: { width: number; height: number };
}

/** How far right of the dot the label starts, and how far above it ends. */
const LABEL_OFFSET = { x: 16, y: 6 } as const;

/**
 * Where « aujourd'hui » sits: up and to the right of the dot, as the boards
 * write it, pulled back inside the plot when the dot is near an edge.
 */
export function todayLabelPosition({
  plotWidth,
  plotHeight,
  domain,
  totalDays,
  dot,
  label,
}: TodayLabelInput): { left: number; top: number } {
  const [low, high] = domain;
  const x = totalDays > 0 ? (dot.day / totalDays) * plotWidth : 0;
  const y = ((high - dot.balance) / (high - low)) * plotHeight;
  return {
    left: Math.max(0, Math.min(x + LABEL_OFFSET.x, plotWidth - label.width)),
    top: Math.max(0, y - label.height - LABEL_OFFSET.y),
  };
}

/**
 * The plotted range never shrinks below this share of what the period planned
 * to spend. Without it, a month held to a couple of hundred francs of its plan
 * fills the frame edge to edge and reads as an accident.
 */
const LANDING_SCALE_FLOOR_RATIO = 0.05;
const DOMAIN_PADDING_RATIO = 0.12;
const MINIMUM_DOMAIN_PADDING = 1;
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
 * How much vertical room the drawing claims. The floor is spent as slack around
 * the readings rather than added below them, so a quiet month is not pinned to
 * the top of its frame. Three quarters of it go under the line: empty sky above
 * a flat line reads as a missing plot. Port of `chartYDomain` in
 * `HomeHeroCard+Chart.swift`.
 */
export function chartYDomain(trajectory: TrendedTrajectory): [number, number] {
  const values = plotted(trajectory);
  const lower = Math.min(...values);
  const upper = Math.max(...values);
  const span = chartSpan(trajectory);
  const slack = Math.max(span - (upper - lower), 0);
  const padding = Math.max(span * DOMAIN_PADDING_RATIO, MINIMUM_DOMAIN_PADDING);

  return [lower - slack * 0.75 - padding, upper + slack * 0.25 + padding];
}

function chartSpan(trajectory: TrendedTrajectory): number {
  const values = plotted(trajectory);
  const amplitude = Math.max(...values) - Math.min(...values);
  return Math.max(
    amplitude,
    trajectory.plannedOutflows * LANDING_SCALE_FLOOR_RATIO,
  );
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

/**
 * Every value the frame makes room for: both plan ends, which have no stroke but
 * keep the scale honest, the real stroke and the projection. The trend counts
 * only while it is drawn, so the last day's undrawn landing
 * cannot flatten the month.
 */
function plotted(trajectory: TrendedTrajectory): number[] {
  return [
    ...chartPlan(trajectory),
    ...trajectory.real,
    ...chartProjection(trajectory),
  ].map((point) => point.balance);
}
