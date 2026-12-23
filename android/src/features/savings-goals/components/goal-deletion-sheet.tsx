import { useCardSurface } from "@/core/ui/scheme-colors";
import type {
  SavingsGoal,
  SavingsGoalDeletionImpact,
  SavingsGoalDeletionMode,
  SupportedCurrency,
} from "pulpe-shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  Divider,
  Switch,
  Text,
  useTheme,
} from "react-native-paper";

import { hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Card } from "@/core/ui/card";
import { Amount } from "@/core/ui/amount";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { formatMonthLabel, formatMonthName } from "@/core/ui/date-format";
import { FormModal } from "@/core/ui/sheet";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetLabel,
} from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  LEGEND_LABEL,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
} from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";
import {
  availableOfTitle,
  ImpactBlock,
  impactBlockFor,
} from "@/features/budget-details/components/impact-confirm-sheet";
import { currentBudgetPeriod } from "@/features/current-month/current-month-queries";

import { useAvailableAfterDeletion } from "../goal-impact";
import {
  useDeleteSavingsGoal,
  useSavingsGoalDeletionImpact,
} from "../goals-queries";

interface GoalDeletionSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  goal: SavingsGoal;
  currency: SupportedCurrency;
  payDayOfMonth: number | null;
  onDeleted: () => void;
}

/**
 * What deleting a goal takes with it, shown before anything is written.
 *
 * A goal owns forecasts across months of budgets and the operations booked
 * against them, so the server is asked first and answers with the exact list —
 * plus a revision it then checks the deletion against. Sending that revision
 * back unchanged is what makes the confirmation binding: if anything moved in
 * between, the deletion is refused rather than applied to a different tree.
 */
export function GoalDeletionSheet({
  isVisible,
  onDismiss,
  goal,
  currency,
  payDayOfMonth,
  onDeleted,
}: GoalDeletionSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const impact = useSavingsGoalDeletionImpact(isVisible ? goal.id : null);
  const remove = useDeleteSavingsGoal();
  const [deletesForecasts, setDeletesForecasts] = useState(false);
  const [deletesTransactions, setDeletesTransactions] = useState(false);

  const mode: SavingsGoalDeletionMode = !deletesForecasts
    ? "goal_only"
    : deletesTransactions
      ? "goal_forecasts_and_transactions"
      : "goal_and_forecasts";
  const thisMonth = currentBudgetPeriod(payDayOfMonth);
  const available = useAvailableAfterDeletion(thisMonth, impact.data, mode);

  function dismiss() {
    setDeletesForecasts(false);
    setDeletesTransactions(false);
    remove.reset();
    onDismiss();
  }

  function submit() {
    if (impact.data === undefined) return;
    remove.mutate(
      { goalId: goal.id, command: { mode, revision: impact.data.revision } },
      {
        onSuccess: () => {
          hapticSuccess();
          onDeleted();
        },
      },
    );
  }

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={dismiss}
      isBusy={remove.isPending}
      title={t("goals.deletion.title")}
      // The impact list runs to a screenful on a goal with a year of forecasts,
      // and this is the one button in the app that must never be reached by
      // accident or missed by scrolling.
      footer={
        <>
          {remove.isError && (
            <FieldError visible>{t("goals.deletion.error")}</FieldError>
          )}

          {impact.data !== undefined && (
            <ActionButton
              variant="destructive"
              onPress={submit}
              disabled={remove.isPending}
              loading={remove.isPending}
            >
              {remove.isPending
                ? t("goals.deletion.pending")
                : t(`goals.deletion.confirm.${mode}`)}
            </ActionButton>
          )}

          <ActionButton
            variant="text"
            onPress={dismiss}
            disabled={remove.isPending}
          >
            {t("common.cancel")}
          </ActionButton>
        </>
      }
    >
      {impact.isPending && (
        <View style={styles.centered}>
          <ActivityIndicator
            accessibilityLabel={t("goals.deletion.impactLoadingAccessibility")}
          />
          <Text
            variant="bodyMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("goals.deletion.impactLoading")}
          </Text>
        </View>
      )}

      {impact.isError && (
        <>
          <Text variant="bodyMedium">{t("goals.deletion.impactError")}</Text>
          <ActionButton
            variant="secondary"
            size="small"
            onPress={() => void impact.refetch()}
          >
            {t("common.retry")}
          </ActionButton>
        </>
      )}

      {impact.data !== undefined && (
        <>
          <Text style={[styles.intro, { color: theme.colors.onSurface }]}>
            {t("goals.deletion.intro", { name: goal.name })}
          </Text>

          <ImpactSummary impact={impact.data} currency={currency} />

          <View style={styles.choices}>
            <SheetLabel>{t("goals.deletion.question")}</SheetLabel>
            <FormCard>
              <FormRow
                label={t("goals.deletion.forecasts", {
                  count: impact.data.summary.budgetLineCount,
                })}
                trailing={
                  <Switch
                    value={deletesForecasts}
                    onValueChange={(isOn) => {
                      setDeletesForecasts(isOn);
                      // Transactions cannot outlive the choice that carries them.
                      if (!isOn) setDeletesTransactions(false);
                    }}
                    accessibilityLabel={t("goals.deletion.forecasts", {
                      count: impact.data.summary.budgetLineCount,
                    })}
                  />
                }
              />
              {deletesForecasts && (
                <FormRow
                  label={t("goals.deletion.movements")}
                  trailing={
                    <Switch
                      value={deletesTransactions}
                      onValueChange={setDeletesTransactions}
                      accessibilityLabel={t("goals.deletion.movements")}
                    />
                  }
                />
              )}
            </FormCard>
            {!deletesForecasts && (
              <SheetCaption>{t("goals.deletion.goalOnlyHint")}</SheetCaption>
            )}
          </View>

          {available !== null && (
            <ImpactBlock
              {...impactBlockFor(
                available,
                availableOfTitle(
                  t,
                  formatMonthName(thisMonth.month, thisMonth.year, locale),
                ),
                deletesForecasts || impact.data.summary.budgetLineCount === 0
                  ? undefined
                  : t("goals.deletion.forecastsKept", {
                      count: impact.data.summary.budgetLineCount,
                    }),
              )}
              hasLabelTitle
              // A choice that frees nothing still says what the month keeps.
              after={available.after}
              afterCaption={t("goals.deletion.unchanged")}
              currency={currency}
            />
          )}

          <ImpactDetails impact={impact.data} currency={currency} />
        </>
      )}
    </FormModal>
  );
}

function ImpactSummary({
  impact,
  currency,
}: {
  impact: SavingsGoalDeletionImpact;
  currency: SupportedCurrency;
}) {
  const { t } = useTranslation();
  const { summary } = impact;

  return (
    <View
      style={styles.summary}
      accessible
      accessibilityLabel={t("goals.deletion.summaryAccessibility")}
    >
      <SummaryCard
        label={t("goals.deletion.template")}
        count={`${summary.templateLineCount}`}
        amount={summary.templateLineTotal}
        currency={currency}
      />
      <SummaryCard
        label={t("goals.deletion.budgetsLabel")}
        count={`${summary.budgetLineCount}`}
        amount={summary.budgetLineTotal}
        currency={currency}
      />
      <SummaryCard
        label={t("goals.deletion.movementsLabel")}
        count={`${summary.transactionCount}`}
        amount={summary.transactionTotal}
        currency={currency}
      />
    </View>
  );
}

function SummaryCard({
  label,
  count,
  amount,
  currency,
}: {
  label: string;
  count: string;
  amount: number;
  currency: SupportedCurrency;
}) {
  const theme = useTheme();
  const cardSurface = useCardSurface();
  const { t } = useTranslation();
  const muted = { color: theme.colors.onSurfaceVariant };

  return (
    <View style={[styles.summaryCard, cardSurface]}>
      <Text style={[LEGEND_LABEL, muted]}>{label}</Text>
      <Text style={[BRAND_TYPE.midFigure, TABULAR_DIGITS]}>{count}</Text>
      <Text style={[LEGEND_LABEL, muted]}>
        {amount === 0
          ? t("goals.deletion.none")
          : formatAmount(amount, currency)}
      </Text>
    </View>
  );
}

function ImpactDetails({
  impact,
  currency,
}: {
  impact: SavingsGoalDeletionImpact;
  currency: SupportedCurrency;
}) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const hasNothing =
    impact.templateLines.length === 0 && impact.budgets.length === 0;

  if (hasNothing && impact.withdrawals.length === 0) {
    return (
      <Text
        variant="bodyMedium"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t("goals.deletion.empty")}
      </Text>
    );
  }

  const withdrawnTotal = impact.withdrawals.reduce(
    (total, withdrawal) => total + withdrawal.amount,
    0,
  );

  return (
    <>
      {impact.templateLines.length > 0 && (
        <View style={styles.group}>
          <Text variant="titleSmall">{t("goals.deletion.templateLines")}</Text>
          <Card mode="contained">
            <Card.Content style={styles.groupCard}>
              {impact.templateLines.map((line, index) => (
                <View key={line.lineId}>
                  {index > 0 && <Divider />}
                  <ImpactRow
                    title={line.name}
                    subtitle={line.templateName}
                    amount={line.amount}
                    currency={currency}
                  />
                </View>
              ))}
            </Card.Content>
          </Card>
        </View>
      )}

      {impact.budgets.map((budget) => (
        <View key={budget.budgetId} style={styles.group}>
          <Text variant="titleSmall">
            {formatMonthLabel(budget.month, budget.year, locale)}
          </Text>
          <Card mode="contained">
            <Card.Content style={styles.groupCard}>
              {budget.lines.map((line, index) => (
                <View key={line.lineId}>
                  {index > 0 && <Divider />}
                  <ImpactRow
                    title={line.name}
                    amount={line.amount}
                    currency={currency}
                  />
                  {line.transactions.map((transaction) => (
                    <ImpactRow
                      key={transaction.id}
                      title={transaction.name}
                      subtitle={t("goals.deletion.actual")}
                      amount={transaction.amount}
                      currency={currency}
                      isNested
                    />
                  ))}
                </View>
              ))}
            </Card.Content>
          </Card>
        </View>
      ))}

      {impact.withdrawals.length > 0 && (
        <View style={styles.group}>
          <Text variant="titleSmall">{t("goals.deletion.withdrawals")}</Text>
          <Text
            variant="labelMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("goals.deletion.withdrawalsHint")}
          </Text>
          <Card mode="contained">
            <Card.Content style={styles.groupCard}>
              {impact.withdrawals.map((withdrawal, index) => (
                <View key={withdrawal.transactionId}>
                  {index > 0 && <Divider />}
                  <ImpactRow
                    title={withdrawal.name}
                    amount={withdrawal.amount}
                    currency={currency}
                  />
                </View>
              ))}
              <Divider />
              <ImpactRow
                title={t("goals.deletion.withdrawnTotal")}
                amount={withdrawnTotal}
                currency={currency}
              />
            </Card.Content>
          </Card>
        </View>
      )}
    </>
  );
}

function ImpactRow({
  title,
  subtitle,
  amount,
  currency,
  isNested = false,
}: {
  title: string;
  subtitle?: string;
  amount: number;
  currency: SupportedCurrency;
  isNested?: boolean;
}) {
  const theme = useTheme();

  return (
    <View style={[styles.row, isNested && styles.nested]}>
      <View style={styles.rowLabels}>
        <Text variant={isNested ? "bodyMedium" : "bodyLarge"}>{title}</Text>
        {subtitle !== undefined && (
          <Text
            variant="labelSmall"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {subtitle}
          </Text>
        )}
      </View>
      <Amount size="meta">{formatCurrency(amount, currency)}</Amount>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { alignItems: "center", gap: SPACING.sm, padding: SPACING.lg },
  summary: { flexDirection: "row", gap: SPACING.sm },
  summaryCard: {
    flex: 1,
    gap: SPACING.xs,
    padding: SPACING.sm + SPACING.xs,
    borderRadius: RADIUS.card,
  },
  intro: { fontSize: 16, lineHeight: 24 },
  choices: { gap: SPACING.xs },
  group: { gap: SPACING.sm },
  groupCard: { paddingVertical: SPACING.xs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  nested: { paddingLeft: SPACING.lg },
  rowLabels: { flex: 1, gap: SPACING.xxs },
});
