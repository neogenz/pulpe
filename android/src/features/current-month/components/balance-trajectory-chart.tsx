import {
  Circle,
  DashPathEffect,
  Line as SkiaLine,
  vec,
} from "@shopify/react-native-skia";
import type { BudgetPeriodDates } from "pulpe-shared";
import { useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { Text } from "react-native-paper";
import { Area, CartesianChart, Line } from "victory-native";

import { formatDayMonthShort } from "@/core/ui/date-format";
import { HandNote } from "@/core/ui/hand-marks";
import { useHeroColors, useV2Colors } from "@/core/ui/scheme-colors";
import { SCREEN_PADDING, SPACING } from "@/core/ui/theme";
import { useTranslation } from "@/core/i18n/locale-store";

import { scrubDayAt, scrubFigure, type ScrubReading } from "../balance-scrub";
import {
  chartHasStroke,
  chartProjection,
  chartYDomain,
  todayLabelPosition,
} from "../balance-chart-scale";
import type { TrendedTrajectory } from "../current-month-view-model";

const CHART_HEIGHT = 150;
const LINE_WIDTH = 4;
const RULE_WIDTH = 1;
const DOT_RADIUS = 4.5;
const TREND_WIDTH = 2.5;
/** Round dots: a dash one unit long drawn with round caps. */
const TREND_DASH = 1;
const TREND_GAP = 9;
// A bare drag would take the page's vertical scroll with it; a short hold first keeps the two apart.
const SCRUB_HOLD_MS = 150;

interface BalanceTrajectoryChartProps {
  trajectory: TrendedTrajectory;
  /** The dates the captions print at either end of the plot. */
  period: BudgetPeriodDates;
  /** A month that is short draws its area in grey: the month is not « all good ». */
  isShort?: boolean;
  /** What the finger reads while scrubbing, null at rest. */
  reading: ScrubReading | null;
  /** What a screen reader says about the whole trajectory. */
  accessibilityLabel: string;
  onScrub?: (day: number | null) => void;
}

/**
 * The month as it flows, edge to edge with no frame: the real stroke falls by
 * every outflow pointed so far over an area of the highlight green, and from
 * today a dotted line carries it to where the month lands if it keeps its pace.
 * The plan has no stroke of its own. Port of `balanceChart` in
 * `HomeHeroCard+Chart.swift`.
 *
 * Unlike the iOS twin the words are not drawn on the Skia canvas — printing
 * text there means shipping and loading a font file. The « today » word is a hand
 * note placed over the plot, and the period's two dates sit at its bottom
 * corners.
 */
export function BalanceTrajectoryChart({
  trajectory,
  period,
  isShort = false,
  reading,
  accessibilityLabel,
  onScrub,
}: BalanceTrajectoryChartProps) {
  const hero = useHeroColors();
  const v2 = useV2Colors();
  const { locale, t } = useTranslation();
  const data = trajectory.real.map(({ day, balance }) => ({
    day,
    real: balance,
  }));
  const projection = chartProjection(trajectory);
  const domain = chartYDomain(trajectory);
  const lastReal = trajectory.real[trajectory.real.length - 1];
  const hasStroke = chartHasStroke(trajectory);
  // The dot sits on the stroke the finger reads, else on today's reading.
  const dot =
    reading === null
      ? lastReal
      : { day: reading.day, balance: scrubFigure(reading) };
  const [plotWidth, setPlotWidth] = useState(0);
  const [label, setLabel] = useState({ width: 0, height: 0 });
  const read = (event: { x: number }) =>
    onScrub?.(scrubDayAt(event.x, plotWidth, trajectory.totalDays));
  // `onStart` too: a hold that activates on its timer sends no update until the
  // finger moves, and iOS shows the reading as soon as the hold lands.
  const scrub = Gesture.Pan()
    .activateAfterLongPress(SCRUB_HOLD_MS)
    .runOnJS(true)
    .withTestId("balance-scrub")
    .onStart(read)
    .onUpdate(read)
    .onFinalize(() => onScrub?.(null));
  const areaColor = isShort ? v2.sunk : v2.chartArea;
  // The dark board draws the curve in plain ink once the month is short.
  const lineColor = isShort ? hero.ink : v2.handMark;
  const measureLabel = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setLabel((current) =>
      current.width === width && current.height === height
        ? current
        : { width, height },
    );
  };

  return (
    <GestureDetector gesture={scrub}>
      <View
        style={{ height: CHART_HEIGHT }}
        onLayout={(event) => setPlotWidth(event.nativeEvent.layout.width)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
      >
        <CartesianChart
          data={data}
          xKey="day"
          yKeys={["real"]}
          domain={{ x: [0, trajectory.totalDays], y: domain }}
          // No axes and no grid: the area and the stroke are the whole drawing.
          xAxis={{ lineWidth: 0 }}
          yAxis={[{ lineWidth: 0 }]}
        >
          {({ points, chartBounds, xScale, yScale }) => {
            const [from, to] = projection;
            return (
              <>
                {hasStroke && (
                  <>
                    <Area
                      points={points.real}
                      y0={chartBounds.bottom}
                      color={areaColor}
                      curveType="monotoneX"
                    />
                    <Line
                      points={points.real}
                      color={lineColor}
                      strokeWidth={LINE_WIDTH}
                      curveType="monotoneX"
                    />
                  </>
                )}

                {from !== undefined && to !== undefined && (
                  <SkiaLine
                    p1={vec(xScale(from.day), yScale(from.balance))}
                    p2={vec(xScale(to.day), yScale(to.balance))}
                    color={v2.ink3}
                    strokeWidth={TREND_WIDTH}
                    strokeCap="round"
                  >
                    <DashPathEffect intervals={[TREND_DASH, TREND_GAP]} />
                  </SkiaLine>
                )}

                {reading !== null && (
                  <SkiaLine
                    p1={vec(xScale(reading.day), chartBounds.top)}
                    p2={vec(xScale(reading.day), chartBounds.bottom)}
                    color={hero.muted}
                    strokeWidth={RULE_WIDTH}
                  />
                )}

                {dot !== undefined && (
                  <Circle
                    cx={xScale(dot.day)}
                    cy={yScale(dot.balance)}
                    r={DOT_RADIUS}
                    color={lineColor}
                  />
                )}
              </>
            );
          }}
        </CartesianChart>

        {reading === null && dot !== undefined && plotWidth > 0 && (
          <View
            testID="chart-caption-today"
            pointerEvents="none"
            onLayout={measureLabel}
            style={[
              styles.today,
              todayLabelPosition({
                plotWidth,
                plotHeight: CHART_HEIGHT,
                domain,
                totalDays: trajectory.totalDays,
                dot,
                label,
              }),
              // Parked off-screen until measured: the first frame would
              // otherwise paint it at the left edge and then jump it into place.
              label.width === 0 && { left: -plotWidth },
            ]}
          >
            <HandNote>{t("home.hero.chart.today")}</HandNote>
          </View>
        )}

        <Text
          variant="bodyMedium"
          style={[
            styles.date,
            styles.start,
            { color: hasStroke && !isShort ? v2.accentInk : hero.support },
          ]}
        >
          {formatDayMonthShort(period.startDate, locale)}
        </Text>
        <Text
          variant="bodyMedium"
          style={[styles.date, styles.end, { color: hero.support }]}
        >
          {formatDayMonthShort(period.endDate, locale)}
        </Text>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  today: { position: "absolute" },
  date: { position: "absolute", bottom: SPACING.sm + SPACING.xs },
  start: { left: SCREEN_PADDING },
  end: { right: SCREEN_PADDING },
});
