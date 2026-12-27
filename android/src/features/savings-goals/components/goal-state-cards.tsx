import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  getBudgetPeriodForDate,
  parseIsoDateLocal,
  type SavingsGoalProgress,
  type SavingsGoalStatus,
  type SupportedCurrency,
} from "pulpe-shared";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { formatMonthName } from "@/core/ui/date-format";
import { useCardSurface, useV2Colors } from "@/core/ui/scheme-colors";
import { BRAND_TYPE, ICON_SIZE, RADIUS, SPACING } from "@/core/ui/theme";

import { roundUpToCentime } from "../round-up-to-centime";
import { FigureSentence } from "./figure-sentence";

interface GoalStateCardsProps {
  progress: SavingsGoalProgress;
  status: SavingsGoalStatus;
  currency: SupportedCurrency;
  payDayOfMonth: number | null;
  futureLineCount: number;
  isMutating: boolean;
  onEdit: () => void;
  onComplete: () => void;
  onReopen: () => void;
  onResume: () => void;
  onManageFutureLines: () => void;
}

/**
 * The states a goal can drift into, and the one action each one calls for.
 *
 * The server owns every flag here; this only renders them and forwards what the
 * user chooses. Nothing flips on its own — a goal is marked achieved because
 * someone said so, never because a number crossed a line.
 */
export function GoalStateCards({
  progress,
  status,
  currency,
  payDayOfMonth,
  futureLineCount,
  isMutating,
  onEdit,
  onComplete,
  onReopen,
  onResume,
  onManageFutureLines,
}: GoalStateCardsProps) {
  const { locale, t } = useTranslation();
  const isActive = status === "ACTIVE";
  const completion = progress.estimatedCompletion;
  const required = progress.required;
  const period = getBudgetPeriodForDate(new Date(), payDayOfMonth);
  const resumeMonth = formatMonthName(period.month, period.year, locale);
  const targetDate =
    progress.targetDate === null
      ? null
      : parseIsoDateLocal(progress.targetDate);

  return (
    <View style={styles.cards}>
      {isActive &&
        progress.isOverdue &&
        progress.suggestCompletion !== true && (
          <StateCard
            icon="calendar-blank-outline"
            title={t("goals.states.overdueTitle")}
            message={t("goals.states.overdueBody")}
            aside={
              completion !== null && progress.confirmedPace > 0 ? (
                <View style={styles.finish}>
                  <Text variant="bodyLarge" style={styles.finishLead}>
                    {t("goals.states.overdueFinish", {
                      amount: formatAmount(progress.confirmedPace, currency),
                    })}
                  </Text>
                  <FigureValue>
                    {t("goals.states.finishMonth", {
                      month: formatMonthName(
                        completion.month,
                        completion.year,
                        locale,
                      ),
                    })}
                  </FigureValue>
                </View>
              ) : null
            }
            actionLabel={t("goals.states.postpone")}
            onPress={onEdit}
          />
        )}

      {isActive && progress.suggestCompletion === true && (
        <StateCard
          icon="check-circle-outline"
          title={t("goals.states.reachedTitle")}
          message={t("goals.states.reachedPrompt")}
          aside={
            <Text variant="bodyLarge" style={styles.plain}>
              {t("goals.states.reachedKeep", {
                amount: formatAmount(progress.confirmed, currency),
              })}
            </Text>
          }
          isAsidePlain
          actionLabel={t("goals.states.complete")}
          onPress={onComplete}
          isPrimary
          isDisabled={isMutating}
          secondary={{
            label: t("goals.states.increaseTarget"),
            onPress: onEdit,
          }}
        />
      )}

      {status === "PAUSED" && (
        <StateCard
          icon="pause"
          title={t("goals.states.pausedTitle")}
          message={t("goals.states.pausedBody", {
            amount: formatAmount(progress.confirmed, currency),
          })}
          aside={
            required !== null && required > 0 && targetDate !== null ? (
              <View style={styles.stack}>
                <Text variant="bodySmall" style={styles.plain}>
                  {t("goals.states.resumeIn", { month: resumeMonth })}
                </Text>
                <FigureSentence size="body">
                  {t("goals.states.resumePace", {
                    amount: formatAmount(roundUpToCentime(required), currency),
                    date: formatMonthName(
                      targetDate.getMonth() + 1,
                      targetDate.getFullYear(),
                      locale,
                    ),
                    year: targetDate.getFullYear(),
                  })}
                </FigureSentence>
              </View>
            ) : null
          }
          actionLabel={t("goals.states.resume")}
          onPress={onResume}
          isDisabled={isMutating}
        />
      )}

      {status === "COMPLETED" && (
        <StateCard
          icon="flag-checkered"
          title={t("goals.states.reachedTitle")}
          message={t("goals.states.reopenBody")}
          actionLabel={t("goals.states.reopen")}
          onPress={onReopen}
          isDisabled={isMutating}
        />
      )}

      {!isActive && futureLineCount > 0 && (
        <StateCard
          icon="calendar-clock"
          title={t("goals.states.futureTitle")}
          message={t("goals.states.futureBody", { count: futureLineCount })}
          actionLabel={t("goals.states.manage")}
          onPress={onManageFutureLines}
        />
      )}
    </View>
  );
}

/** A figure of a card, in the brand face: « fin décembre ». */
function FigureValue({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text style={[BRAND_TYPE.stateFigure, { color: theme.colors.onSurface }]}>
      {children}
    </Text>
  );
}

interface StateCardProps {
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
  title: string;
  message: string;
  /** What the state would mean in numbers, on a recessed block. */
  aside?: ReactNode;
  /** The block is plain text, not a figure to set apart. */
  isAsidePlain?: boolean;
  actionLabel: string;
  onPress: () => void;
  isPrimary?: boolean;
  isDisabled?: boolean;
  /** A quieter way out under the main button. */
  secondary?: { label: string; onPress: () => void };
}

function StateCard({
  icon,
  title,
  message,
  aside = null,
  isAsidePlain = false,
  actionLabel,
  onPress,
  isPrimary = false,
  isDisabled = false,
  secondary,
}: StateCardProps) {
  const cardSurface = useCardSurface();
  const theme = useTheme();
  const v2 = useV2Colors();

  return (
    <View style={[styles.card, cardSurface]}>
      <View style={styles.header}>
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.disc, { backgroundColor: v2.accentWash }]}
        >
          <MaterialCommunityIcons
            name={icon}
            size={ICON_SIZE.md}
            color={v2.accentInk}
          />
        </View>
        <View style={styles.labels}>
          <Text
            accessibilityRole="header"
            variant="titleMedium"
            style={[styles.title, { color: theme.colors.onSurface }]}
          >
            {title}
          </Text>
          <Text
            variant="bodyLarge"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {message}
          </Text>
        </View>
      </View>
      {aside !== null &&
        (isAsidePlain ? (
          <View style={styles.plainAside}>{aside}</View>
        ) : (
          <View style={[styles.aside, { backgroundColor: v2.sunk }]}>
            {aside}
          </View>
        ))}
      <ActionButton
        variant={isPrimary ? "primary" : "secondary"}
        onPress={onPress}
        disabled={isDisabled}
      >
        {actionLabel}
      </ActionButton>
      {secondary !== undefined && (
        <ActionButton variant="text" onPress={secondary.onPress}>
          {secondary.label}
        </ActionButton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { gap: SPACING.md },
  card: {
    borderRadius: RADIUS.card,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  header: { flexDirection: "row", gap: SPACING.md },
  disc: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  labels: { flex: 1, gap: SPACING.xs },
  title: { fontWeight: "700" },
  aside: {
    borderRadius: RADIUS.tile,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + SPACING.xs,
  },
  plainAside: { paddingHorizontal: SPACING.xs },
  plain: { fontSize: 15, lineHeight: 22 },
  stack: { gap: SPACING.xs },
  finish: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  finishLead: { flexShrink: 1, fontSize: 15 },
});
