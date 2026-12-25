import type { SupportedCurrency } from "pulpe-shared";
import { useMemo } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { formatMonthYearShort } from "@/core/ui/date-format";
import { HeroAmount } from "@/core/ui/hero-amount";
import { useCardSurface, useV2Colors } from "@/core/ui/scheme-colors";
import { StateChip } from "@/core/ui/state-chip";
import { BRAND_TYPE, RADIUS, SPACING } from "@/core/ui/theme";
import { GoalProgressTrack } from "@/features/savings-goals/components/goal-progress-track";

/** What the preview pretends the user already saved, in their own currency. */
const SAMPLE_TARGET = 6000;
const SAMPLE_SAVED = 2400;
const SAMPLE_MONTHLY = 400;
/** The sample's months run from this one: (6000 - 2400) / 400 = 9 of them. */
const SAMPLE_LAST_MONTH_OFFSET =
  (SAMPLE_TARGET - SAMPLE_SAVED) / SAMPLE_MONTHLY - 1;

interface GoalsIntroProps {
  currency: SupportedCurrency;
  /** `true` when the final button was tapped, `false` on any skip. */
  onComplete: (isCreating: boolean) => void;
}

/**
 * The one-time introduction to the Objectifs tab, mirroring
 * `SavingsGoalsIntroCover`: one page that *shows* a goal as it will look,
 * with what it asks each month and when it ends, rather than describing it.
 *
 * It occupies the tab instead of covering it. On iOS the equivalent is a
 * `fullScreenCover` because the list sits under a navigation stack; here the
 * tab is the whole screen already, and a modal over it would only add a
 * dismissal the user has no reason to want.
 */
export function GoalsIntro({ currency, onComplete }: GoalsIntroProps) {
  const theme = useTheme();
  const cardSurface = useCardSurface();
  const { locale, t } = useTranslation();
  // One date per mount: a re-render across a month boundary keeps its answer.
  const dueDate = useMemo(() => {
    const today = new Date();
    const end = new Date(
      today.getFullYear(),
      today.getMonth() + SAMPLE_LAST_MONTH_OFFSET,
      1,
    );
    return formatMonthYearShort(end.getMonth() + 1, end.getFullYear(), locale);
  }, [locale]);

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
    >
      <View style={styles.skipRow}>
        <ActionButton
          variant="text"
          onPress={() => onComplete(false)}
          accessibilityLabel={t("goals.intro.skipAccessibility")}
          testID="goals-intro-skip"
        >
          {t("goals.intro.later")}
        </ActionButton>
      </View>

      <ScrollView contentContainerStyle={styles.stage}>
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.preview, cardSurface]}
        >
          <View style={styles.previewHead}>
            <Text
              variant="titleMedium"
              style={{ color: theme.colors.onSurface }}
            >
              {t("goals.intro.sampleName")}
            </Text>
            <StateChip tint={theme.colors.onSurfaceVariant}>
              {t("goals.intro.sampleTag")}
            </StateChip>
          </View>
          <HeroAmount
            value={SAMPLE_SAVED}
            currency={currency}
            size="balance"
            isHighlighted
          />
          <Text
            variant="bodyMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("goals.list.ofTarget", {
              amount: formatAmount(SAMPLE_TARGET, currency),
            })}
          </Text>
          <GoalProgressTrack fraction={SAMPLE_SAVED / SAMPLE_TARGET} />
          <View style={styles.facts}>
            <Fact
              label={t("goals.intro.perMonth")}
              value={formatAmount(SAMPLE_MONTHLY, currency)}
            />
            <Fact label={t("goals.intro.dueDate")} value={dueDate} />
          </View>
        </View>

        <View style={styles.copy}>
          <Text
            accessibilityRole="header"
            style={[BRAND_TYPE.introTitle, { color: theme.colors.onSurface }]}
          >
            {t("goals.intro.goalTitle")}
          </Text>
          <Text
            variant="bodyLarge"
            style={[styles.body, { color: theme.colors.onSurfaceVariant }]}
          >
            {t("goals.intro.goalBody")}
          </Text>
        </View>
      </ScrollView>

      <View style={styles.actions}>
        <ActionButton variant="primary" onPress={() => onComplete(true)}>
          {t("goals.intro.create")}
        </ActionButton>
      </View>
    </SafeAreaView>
  );
}

/** A recessed block of the preview: a caption and the figure under it. */
function Fact({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  const v2 = useV2Colors();

  return (
    <View style={[styles.fact, { backgroundColor: v2.sunk }]}>
      <Text
        variant="bodyMedium"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {label}
      </Text>
      <Text style={[BRAND_TYPE.midFigure, { color: theme.colors.onSurface }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  skipRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: SPACING.md,
  },
  stage: {
    flexGrow: 1,
    justifyContent: "center",
    gap: SPACING.xl,
    paddingHorizontal: SPACING.lg,
  },
  preview: {
    borderRadius: RADIUS.card,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  previewHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  facts: { flexDirection: "row", gap: SPACING.md, marginTop: SPACING.xs },
  fact: {
    flex: 1,
    borderRadius: RADIUS.tile,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  copy: { gap: SPACING.md },
  body: { lineHeight: 25 },
  actions: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.md },
});
