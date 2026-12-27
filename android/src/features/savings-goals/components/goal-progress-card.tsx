import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  CURRENCY_METADATA,
  type SavingsGoalProgress,
  type SavingsGoalStatus,
  type SupportedCurrency,
} from "pulpe-shared";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import { HeroAmount } from "@/core/ui/hero-amount";
import {
  ACCESSIBLE_FONT_SCALE,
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
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const presentation = goalHero(progress, status, { t, locale, currency });
  const hasNote = presentation.monthsLeft !== null;
  const symbol = CURRENCY_METADATA[currency].symbol;
  // Beside the link, a long caption in large text would break inside its figures.
  const stacks = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;

  return (
    <View style={[styles.hero, hasNote && styles.heroWithNote]}>
      <HeroAmount
        value={progress.confirmed}
        currency={currency}
        size={hasNote ? "month" : "balance"}
        isHighlighted
        note={
          presentation.monthsLeft === null
            ? undefined
            : t("goals.hero.monthsLeft", { count: presentation.monthsLeft })
        }
        accessibilityLabel={`${t("goals.progress.saved")} ${formatAmount(progress.confirmed, currency)} ${symbol}`}
      />

      <View style={[styles.captionRow, stacks && styles.stackedCaptionRow]}>
        <Text
          variant="bodyLarge"
          style={[styles.caption, { color: theme.colors.onSurfaceVariant }]}
        >
          {presentation.caption ?? ""}
        </Text>
        {onAdjustPlan !== undefined && (
          <Pressable
            onPress={onAdjustPlan}
            android_ripple={{ color: theme.colors.surfaceVariant }}
            style={[styles.link, stacks && styles.stackedLink]}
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
            fraction={presentation.bar.percent / 100}
            isMuted={presentation.bar.isMuted}
            height={BAR_HEIGHT}
          />
          <View style={styles.barLine}>
            <Text
              style={[
                hasNote ? BRAND_TYPE.legendFigure : styles.percent,
                TABULAR_DIGITS,
                {
                  color: hasNote
                    ? theme.colors.onSurface
                    : theme.colors.onSurfaceVariant,
                },
              ]}
            >
              {`${presentation.bar.percent} %`}
            </Text>
            {presentation.bar.paceLine !== null ? (
              <FigureSentence>{presentation.bar.paceLine}</FigureSentence>
            ) : (
              presentation.bar.trailing !== null && (
                <Text
                  style={[
                    styles.line,
                    TABULAR_DIGITS,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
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
  captionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    marginTop: -SPACING.xs,
  },
  stackedCaptionRow: { flexWrap: "wrap", rowGap: 0 },
  caption: { flexShrink: 1 },
  // A link owes the finger the same floor every other control keeps.
  link: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: TOUCH_TARGET,
    paddingLeft: SPACING.sm,
  },
  // Its words line up with the caption above; the ripple keeps its margin.
  stackedLink: { marginLeft: -SPACING.sm },
  bar: { gap: SPACING.xs },
  barLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: SPACING.sm,
  },
  percent: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  line: { fontSize: 13, lineHeight: 18 },
});
