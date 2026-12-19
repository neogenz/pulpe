import { StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { RADIUS, SPACING } from "@/core/ui/theme";

const SEGMENT_HEIGHT = 5;

/**
 * Where the user is, without a number attached: one ink segment for each step
 * reached, a pale one for each still to come. The count is stable for a whole
 * run — a step the user will never see is left out from the start rather than
 * disappearing under them halfway through.
 */
export function ProgressDots({
  total,
  currentIndex,
}: {
  total: number;
  currentIndex: number;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();

  return (
    <View
      style={styles.row}
      accessibilityRole="progressbar"
      accessibilityLabel={t("onboarding.progress", {
        current: currentIndex + 1,
        total,
      })}
    >
      {Array.from({ length: total }, (_unused, index) => (
        <View
          key={index}
          style={[
            styles.segment,
            {
              backgroundColor:
                index <= currentIndex ? theme.colors.onSurface : v2.goalTrack,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm - 2,
  },
  segment: { flex: 1, height: SEGMENT_HEIGHT, borderRadius: RADIUS.full },
});
