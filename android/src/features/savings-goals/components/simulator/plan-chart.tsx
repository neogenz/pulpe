import {
  Canvas,
  Circle,
  DashPathEffect,
  Line as SkiaLine,
  Path,
  Skia,
  vec,
} from "@shopify/react-native-skia";
import type { BudgetPeriod, SupportedCurrency } from "pulpe-shared";
import { useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import { formatMonthShort } from "@/core/ui/date-format";
import { useSheetColors, useV2Colors } from "@/core/ui/scheme-colors";
import { LEGEND_LABEL, SPACING } from "@/core/ui/theme";

import { planChartGeometry } from "./plan-chart-geometry";

const HEIGHT = 120;
const LINE_WIDTH = 3;
const START_RADIUS = 4.5;
const ATTAINED_RADIUS = 5.5;
const RULE_DASH = [4, 4];

interface PlanChartProps {
  months: (BudgetPeriod & { balance: number })[];
  target: number | null;
  attained: BudgetPeriod | null;
  currency: SupportedCurrency;
}

/**
 * The plan being tried, from this month on: where it starts, where it reaches
 * the target, where it ends. The sentence under it says the same in words, so a
 * screen reader skips the drawing.
 */
export function PlanChart({
  months,
  target,
  attained,
  currency,
}: PlanChartProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const sheet = useSheetColors();
  const { locale, t } = useTranslation();
  const fontScale = useWindowDimensions().fontScale;
  const [width, setWidth] = useState(0);
  const attainedIndex = months.findIndex(
    ({ month, year }) => month === attained?.month && year === attained.year,
  );
  const geometry = planChartGeometry({
    balances: months.map(({ balance }) => balance),
    target,
    attainedIndex: attainedIndex === -1 ? null : attainedIndex,
    width,
    height: HEIGHT,
    fontScale,
  });
  const { points, targetY } = geometry;
  const first = points[0];
  const last = points[points.length - 1];
  const reached = points[attainedIndex];

  const line = Skia.Path.Make();
  line.moveTo(first.x, first.y);
  points.slice(1).forEach((point) => line.lineTo(point.x, point.y));
  const area = line.copy();
  area.lineTo(last.x, HEIGHT);
  area.lineTo(first.x, HEIGHT);
  area.close();

  return (
    <View
      style={styles.chart}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <View
        style={{ height: HEIGHT }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0 && (
          <Canvas style={StyleSheet.absoluteFill}>
            <Path path={area} color={v2.accentWash} />
            {targetY !== null && (
              <SkiaLine
                p1={vec(0, targetY)}
                p2={vec(width, targetY)}
                color={v2.ink3}
                strokeWidth={1}
              >
                <DashPathEffect intervals={RULE_DASH} />
              </SkiaLine>
            )}
            <SkiaLine
              p1={vec(0, HEIGHT)}
              p2={vec(width, HEIGHT)}
              color={v2.line2}
              strokeWidth={1}
            />
            <Path
              path={line}
              style="stroke"
              strokeWidth={LINE_WIDTH}
              strokeJoin="round"
              strokeCap="round"
              color={theme.colors.primary}
            />
            <Circle
              cx={first.x}
              cy={first.y}
              r={START_RADIUS}
              color={theme.colors.primary}
            />
            {reached !== undefined && (
              <>
                <Circle
                  cx={reached.x}
                  cy={reached.y}
                  r={ATTAINED_RADIUS}
                  color={sheet.background}
                />
                <Circle
                  cx={reached.x}
                  cy={reached.y}
                  r={ATTAINED_RADIUS}
                  color={theme.colors.primary}
                  style="stroke"
                  strokeWidth={LINE_WIDTH}
                />
              </>
            )}
          </Canvas>
        )}
        {target !== null && targetY !== null && (
          <Text
            style={[
              LEGEND_LABEL,
              styles.target,
              {
                bottom: HEIGHT - targetY + SPACING.xxs,
                color: theme.colors.onSurfaceVariant,
              },
            ]}
          >
            {t("goals.progress.target", {
              amount: formatAmount(target, currency),
            })}
          </Text>
        )}
      </View>
      <View style={{ height: LEGEND_LABEL.lineHeight * fontScale }}>
        {width > 0 &&
          geometry.months.map(({ index, left, align, isAttained }) => (
            <Text
              key={index}
              numberOfLines={1}
              style={[
                LEGEND_LABEL,
                styles.month,
                { left, width: geometry.labelWidth, textAlign: align },
                isAttained
                  ? [styles.attained, { color: theme.colors.onSurface }]
                  : { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {formatMonthShort(
                months[index].month,
                months[index].year,
                locale,
              )}
            </Text>
          ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: SPACING.xs },
  target: { position: "absolute", left: 0, fontWeight: "600" },
  month: { position: "absolute" },
  attained: { fontWeight: "700" },
});
