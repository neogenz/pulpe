import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  CURRENCY_METADATA,
  type SavingsGoalProgress,
  type SavingsGoalStatus,
  type SupportedCurrency,
} from "pulpe-shared";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import { HandNote } from "@/core/ui/hand-marks";
import { HeroAmount } from "@/core/ui/hero-amount";
import { useHeroColors } from "@/core/ui/scheme-colors";
import {
  BRAND_TYPE,
  ICON_SIZE,
  SCREEN_PADDING,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
} from "@/core/ui/theme";

import { goalHero } from "../goal-presentation";
import { FigureSentence } from "./figure-sentence";
import { GoalProgressTrack } from "./goal-progress-track";

interface GoalProgressCardProps {
  progress: SavingsGoalProgress;
  status: SavingsGoalStatus;
  currency: SupportedCurrency;
  /** « Ajuster mon plan »: present where the plan can be adjusted. */
  onAdjustPlan?: () => void;
}

/**
 * Where a goal stands, flat on the paper like the month's hero: what is saved,
 * highlighted, with a note in the margin for the months still to run, what it is
 * saved against, the bar and the pace under it. A goal that is late, paused or
 * reached draws its figure at the smaller size, as the boards do, and says
 * what to do in the card below instead of in a note.
 */
export function GoalProgressCard({
  progress,
  status,
  currency,
  onAdjustPlan,
}: GoalProgressCardProps) {
  const hero = useHeroColors();
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const presentation = goalHero(progress, status, { t, locale, currency });
  const hasNote = presentation.monthsLeft !== null;
  const symbol = CURRENCY_METADATA[currency].symbol;

  return (
    <View style={[styles.hero, hasNote && styles.heroWithNote]}>
      {presentation.monthsLeft !== null && (
        <View style={styles.note}>
          <HandNote hasArrow>
            {t("goals.hero.monthsLeft", { count: presentation.monthsLeft })}
          </HandNote>
        </View>
      )}

      <HeroAmount
        value={progress.confirmed}
        currency={currency}
        size={hasNote ? "month" : "balance"}
        isHighlighted
        accessibilityLabel={`${t("goals.progress.saved")} ${formatAmount(progress.confirmed, currency)} ${symbol}`}
      />

      <View style={styles.captionRow}>
        <Text
          variant="bodyLarge"
          style={[styles.caption, { color: hero.support }]}
        >
          {presentation.caption ?? ""}
        </Text>
        {onAdjustPlan !== undefined && (
          <Pressable
            onPress={onAdjustPlan}
            android_ripple={{ color: hero.tile }}
            style={styles.link}
            accessibilityRole="link"
            testID="goal-adjust-plan"
          >
            <Text
              variant="labelLarge"
              style={{ color: theme.colors.primary, fontWeight: "600" }}
            >
              {t("goals.detail.plan.adjust")}
            </Text>
            <MaterialCommunityIcons
              name="chevron-right"
              size={ICON_SIZE.md}
              color={theme.colors.primary}
            />
          </Pressable>
        )}
      </View>

      {presentation.bar !== null && (
        <View
          style={styles.bar}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={[
            t("goals.hero.barAccessibility", {
              percent: `${presentation.bar.percent} %`,
            }),
            presentation.bar.trailing,
          ]
            .filter(Boolean)
            .join(", ")}
          accessibilityValue={{
            min: 0,
            max: 100,
            now: presentation.bar.percent,
          }}
        >
          <GoalProgressTrack
            fraction={presentation.bar.fraction}
            isMuted={presentation.bar.isMuted}
            height={BAR_HEIGHT}
          />
          <View style={styles.barLine}>
            <Text
              style={[
                hasNote ? BRAND_TYPE.legendFigure : styles.percent,
                TABULAR_DIGITS,
                { color: hasNote ? hero.ink : hero.support },
              ]}
            >
              {`${presentation.bar.percent} %`}
            </Text>
            {presentation.bar.paceLine !== null ? (
              <FigureSentence>{presentation.bar.paceLine}</FigureSentence>
            ) : (
              presentation.bar.trailing !== null && (
                <Text
                  style={[styles.line, TABULAR_DIGITS, { color: hero.support }]}
                >
                  {presentation.bar.trailing}
                </Text>
              )
            )}
          </View>
        </View>
      )}
    </View>
  );
}

/** The detail page draws its bar 10dp tall. */
const BAR_HEIGHT = 10;

const styles = StyleSheet.create({
  hero: {
    gap: SPACING.sm,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.md,
  },
  // Room above the figure for the note, which leans out of the hero.
  heroWithNote: { paddingTop: SPACING.xl + SPACING.md },
  note: { position: "absolute", top: SPACING.sm, right: SCREEN_PADDING + 18 },
  captionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    marginTop: -SPACING.xs,
  },
  caption: { flexShrink: 1 },
  // A link owes the finger the same floor every other control keeps.
  link: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: TOUCH_TARGET,
    paddingLeft: SPACING.sm,
  },
  bar: { gap: SPACING.xs },
  barLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  percent: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  line: { fontSize: 13, lineHeight: 18 },
});
