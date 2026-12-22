import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import type { SupportedCurrency } from "pulpe-shared";
import { StyleSheet, Text, View } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { BRAND_TYPE, ENTRY_COLORS } from "@/core/ui/theme";

import { ringGeometry } from "../budget-ring-segments";

const RING_SIZE = 232;
const STROKE = 18;
const SEGMENT_GAP = 6;
const FULL_TURN = 360;
const TOP = -90;
/** Half of what separates two segments, as a fraction of the ring: the round caps reach half a stroke past each end. */
const CAP_INSET = (STROKE + SEGMENT_GAP) / 2 / (Math.PI * RING_SIZE);

function arcPath(from: number, to: number) {
  if (to <= from) return null;
  const centre = RING_SIZE / 2;
  const radius = (RING_SIZE - STROKE) / 2;
  const path = Skia.Path.Make();
  path.addArc(
    {
      x: centre - radius,
      y: centre - radius,
      width: radius * 2,
      height: radius * 2,
    },
    TOP + from * FULL_TURN,
    (to - from) * FULL_TURN,
  );
  return path;
}

/**
 * The welcome's sample month on the forest: what is left of the income once
 * the charges and the savings are taken, in the white arc, over a pale track.
 * `OnboardingBudgetRing.swift` draws the same ring.
 */
export function OnboardingBudgetRing({
  income,
  charges,
  savings,
  currency,
  subtitle,
}: {
  income: number;
  charges: number;
  savings: number;
  currency: SupportedCurrency;
  subtitle: string;
}) {
  const { t } = useTranslation();

  const geometry = ringGeometry(income, charges, savings);
  const available = income - charges - savings;
  const inset =
    [geometry.charges, geometry.savings, geometry.rest].filter(
      (segment) => segment.end - segment.start > 2 * CAP_INSET,
    ).length > 1
      ? CAP_INSET
      : 0;

  const segments = [
    { arc: geometry.charges, color: ENTRY_COLORS.arcCharges },
    { arc: geometry.savings, color: ENTRY_COLORS.glow },
    { arc: geometry.rest, color: ENTRY_COLORS.ink },
  ];
  const label = t("onboarding.ring.available");
  const track = arcPath(0, 1);

  return (
    <View
      style={styles.ring}
      accessible
      accessibilityLabel={`${label}, ${formatCurrency(available, currency)}`}
    >
      <Canvas style={StyleSheet.absoluteFill}>
        {track !== null && (
          <Path
            path={track}
            style="stroke"
            strokeWidth={STROKE}
            color={ENTRY_COLORS.track}
          />
        )}
        {segments.map(({ arc: span, color }, index) => {
          const path = arcPath(span.start + inset, span.end - inset);
          return path === null ? null : (
            <Path
              key={index}
              path={path}
              style="stroke"
              strokeWidth={STROKE}
              strokeCap="round"
              color={color}
            />
          );
        })}
      </Canvas>
      <View
        style={[StyleSheet.absoluteFill, styles.centre]}
        pointerEvents="none"
      >
        {/* Drawn inside a ring of a fixed size, which larger text would overflow. */}
        <Text style={styles.label} allowFontScaling={false}>
          {label}
        </Text>
        <Text style={styles.figure} numberOfLines={1} allowFontScaling={false}>
          {formatAmount(available, currency)}
        </Text>
        <Text style={styles.subtitle} allowFontScaling={false}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { width: RING_SIZE, height: RING_SIZE },
  centre: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: STROKE * 2,
    gap: 2,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    color: ENTRY_COLORS.soft,
  },
  figure: { ...BRAND_TYPE.ringFigure, color: ENTRY_COLORS.ink },
  subtitle: { fontSize: 13, lineHeight: 18, color: ENTRY_COLORS.soft },
});
