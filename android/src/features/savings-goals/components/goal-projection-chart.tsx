import {
  DashPathEffect,
  Line as SkiaLine,
  vec,
} from "@shopify/react-native-skia";
import type { SupportedCurrency } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import { Area, CartesianChart, Line } from "victory-native";

import { Amount } from "@/core/ui/amount";
import { useTranslation } from "@/core/i18n/locale-store";
import { formatCurrency } from "@/core/ui/amount-format";
import { areAmountsHidden } from "@/core/ui/amount-visibility";
import { formatMonthYearShort } from "@/core/ui/date-format";
import { useHeroColors, useV2Colors } from "@/core/ui/scheme-colors";
import { SPACING } from "@/core/ui/theme";

import { projectionYDomain, type ProjectionSeries } from "../projection-series";

const CHART_HEIGHT = 180;
/** The simulator's chart sits under a banner and above the controls: shorter. */
const SIMULATION_CHART_HEIGHT = 110;
const LINE_WIDTH = 4;
const RULE_WIDTH = 1;
/** Round dots: a dash one unit long drawn with round caps, as on the home chart. */
const PROJECTION_WIDTH = 2.5;
const PROJECTION_DASH = 1;
const PROJECTION_GAP = 9;
/** 62 % of the highlight, as hex alpha: the board lets the paper show through. */
const AREA_ALPHA = "9E";

interface GoalProjectionChartProps {
  series: ProjectionSeries;
  currency: SupportedCurrency;
  /**
   * `simulation` is the plan being tried: one green line, and the legend names
   * only the target rule. `trajectory` is the goal's own: saved and projected.
   */
  variant?: "trajectory" | "simulation";
}

/**
 * "Ta trajectoire": what has actually been put aside, where the plan lands, and
 * the target as a flat rule across both.
 *
 * Like the balance trajectory on the dashboard, the labels live beside the plot
 * rather than inside it — printing text on a Skia canvas means shipping a font
 * file for three captions the card can print itself.
 */
export function GoalProjectionChart({
  series,
  currency,
  variant = "trajectory",
}: GoalProjectionChartProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const hero = useHeroColors();
  const v2 = useV2Colors();

  if (series.points.length === 0) return null;

  const domain = projectionYDomain(series);
  const lastIndex = series.points.length - 1;
  const last = series.points[lastIndex];
  // Read aloud, the plot is two figures; while amounts are hidden it speaks
  // none (the formatters would read their mask out as a string of dots).
  const summary = areAmountsHidden()
    ? t("goals.chart.accessibilityHidden")
    : t("goals.chart.accessibility", {
        saved: formatCurrency(
          series.points.findLast((point) => point.confirmed !== null)
            ?.confirmed ?? 0,
          currency,
        ),
        projection: formatCurrency(last.projection ?? 0, currency),
      });

  return (
    <View style={styles.chart} accessible accessibilityLabel={summary}>
      <View
        style={{
          height:
            variant === "simulation" ? SIMULATION_CHART_HEIGHT : CHART_HEIGHT,
        }}
      >
        <CartesianChart
          data={series.points}
          xKey="index"
          yKeys={["confirmed", "projection"]}
          domain={{ x: [0, Math.max(lastIndex, 1)], y: domain }}
          xAxis={{ lineWidth: 0 }}
          yAxis={[{ lineWidth: 0 }]}
        >
          {({ points, chartBounds, yScale }) => (
            <>
              {series.target !== null && (
                <SkiaLine
                  p1={vec(chartBounds.left, yScale(series.target))}
                  p2={vec(chartBounds.right, yScale(series.target))}
                  color={v2.line2}
                  strokeWidth={RULE_WIDTH}
                />
              )}

              <Area
                points={points.confirmed}
                y0={chartBounds.bottom}
                color={`${v2.highlight}${AREA_ALPHA}`}
                curveType="monotoneX"
                connectMissingData={false}
              />

              <Line
                points={points.confirmed}
                color={
                  variant === "simulation" ? theme.colors.primary : hero.ink
                }
                strokeWidth={LINE_WIDTH}
                curveType="monotoneX"
                connectMissingData={false}
              />

              <Line
                points={points.projection}
                color={v2.ink3}
                strokeWidth={PROJECTION_WIDTH}
                strokeCap="round"
                curveType="monotoneX"
                connectMissingData={false}
              >
                <DashPathEffect intervals={[PROJECTION_DASH, PROJECTION_GAP]} />
              </Line>
            </>
          )}
        </CartesianChart>
      </View>

      <View style={styles.ticks}>
        {series.ticks.map((tick) => (
          <Text
            key={tick.index}
            variant="labelSmall"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {formatMonthYearShort(tick.month, tick.year, locale)}
          </Text>
        ))}
      </View>

      <View style={styles.legend}>
        {variant === "trajectory" && (
          <>
            <LegendEntry color={hero.ink} label={t("goals.progress.saved")} />
            <LegendEntry
              color={v2.ink3}
              label={t("goals.progress.projection")}
            />
          </>
        )}
        {series.target !== null && (
          <LegendEntry
            color={v2.line2}
            label={t("goals.progress.target", {
              amount: formatCurrency(series.target, currency),
            })}
          />
        )}
      </View>
    </View>
  );
}

function LegendEntry({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendEntry}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <Amount size="meta" tone="muted">
        {label}
      </Amount>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: SPACING.sm },
  ticks: { flexDirection: "row", justifyContent: "space-between" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.md },
  legendEntry: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
  },
  swatch: { width: SPACING.sm, height: SPACING.xs, borderRadius: SPACING.xxs },
});
