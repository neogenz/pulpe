import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Stack, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTranslation } from "@/core/i18n/locale-store";
import { captureOnboardingHandoffCompleted } from "@/core/observability/product-events";
import { ActionButton } from "@/core/ui/action-button";
import { HandTick } from "@/core/ui/hand-marks";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { HighlightedSentence } from "@/core/ui/text-highlight";
import { BRAND_TYPE, ICON_SIZE, RADIUS, SHEET, SPACING } from "@/core/ui/theme";
import { acknowledgeHandoff } from "@/features/onboarding/onboarding-store";

const DISC = 44;
/** The stroke fills 14 of the glyph's 24 units: about 21 dp wide, as on the board. */
const TICK = 36;

/**
 * Shown once, between the flow and the app. The budget that just got created is
 * a plan; what makes it worth anything is the habit of pointing lines as they
 * happen, and nothing else in the app ever gets to explain that from scratch.
 */
export default function PostOnboardingScreen() {
  const theme = useTheme();
  const v2 = useV2Colors();
  const router = useRouter();
  const { t } = useTranslation();

  function enterApp() {
    captureOnboardingHandoffCompleted();
    acknowledgeHandoff();
    router.replace("/home");
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
    >
      {/* A handoff, not a destination: it has one CTA and no way back. */}
      <Stack.Screen options={{ gestureEnabled: false }} />

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.intro}>
          <Text
            accessibilityRole="header"
            style={[BRAND_TYPE.handoffTitle, { color: theme.colors.onSurface }]}
          >
            {t("main.handoff.title")}
          </Text>
          <HighlightedSentence
            style={{ ...styles.subtitle, color: theme.colors.onSurfaceVariant }}
          >
            {t("main.handoff.subtitle")}
          </HighlightedSentence>
        </View>

        <View style={styles.steps}>
          <RitualStep
            hasDivider={false}
            title={t("main.handoff.add.title")}
            description={t("main.handoff.add.description")}
            mark={
              <View
                style={[styles.disc, { backgroundColor: theme.colors.primary }]}
              >
                <MaterialCommunityIcons
                  name="plus"
                  size={ICON_SIZE.lg}
                  color={theme.colors.onPrimary}
                />
              </View>
            }
          />
          <RitualStep
            title={t("main.handoff.point.title")}
            description={t("main.handoff.point.description")}
            mark={
              <View style={styles.disc}>
                <HandTick size={TICK} />
              </View>
            }
          />
          <RitualStep
            title={t("main.handoff.future.title")}
            description={t("main.handoff.future.description")}
            mark={
              <View style={[styles.disc, { backgroundColor: v2.sunk }]}>
                <MaterialCommunityIcons
                  name="calendar-month-outline"
                  size={ICON_SIZE.lg}
                  color={theme.colors.onSurfaceVariant}
                />
              </View>
            }
          />
        </View>
      </ScrollView>

      <View style={styles.actions}>
        <ActionButton onPress={enterApp}>
          {t("main.handoff.start")}
        </ActionButton>
      </View>
    </SafeAreaView>
  );
}

function RitualStep({
  title,
  description,
  mark,
  hasDivider = true,
}: {
  title: string;
  description: string;
  mark: ReactNode;
  hasDivider?: boolean;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();

  return (
    <View
      accessible
      style={[
        styles.step,
        hasDivider && { borderTopWidth: StyleSheet.hairlineWidth },
        { borderTopColor: v2.line },
      ]}
      accessibilityLabel={`${title}. ${description}`}
    >
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {mark}
      </View>
      <View style={styles.stepText}>
        <Text style={[styles.stepTitle, { color: theme.colors.onSurface }]}>
          {title}
        </Text>
        <Text
          style={[
            styles.stepDescription,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {description}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm },
  intro: { gap: SPACING.sm - 2 },
  subtitle: { fontSize: 16, lineHeight: 22 },
  steps: { marginTop: SPACING.lg - 2 },
  step: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.md,
    paddingVertical: SPACING.md + 2,
  },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: { flex: 1, gap: SPACING.xxs, paddingTop: SPACING.xs },
  stepTitle: { fontSize: 17, lineHeight: 23, fontWeight: "600" },
  stepDescription: { fontSize: 15, lineHeight: 21 },
  actions: { paddingHorizontal: SHEET.gutter, paddingBottom: SPACING.md },
});
