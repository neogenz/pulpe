import { router, useLocalSearchParams } from "expo-router";
import { BudgetFormulas, type SupportedCurrency } from "pulpe-shared";
import { useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  FAB,
  IconButton,
  Text,
  useTheme,
} from "react-native-paper";

import { recurrenceLabel } from "@/core/ui/vocabulary";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { HeroAmount } from "@/core/ui/hero-amount";
import { IconDisc } from "@/core/ui/icon-disc";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { Menu } from "@/core/ui/menu";
import { NavTitle } from "@/core/ui/nav-title";
import { SectionHeader } from "@/core/ui/section-header";

import { useTags } from "@/features/tags/tag-queries";
import { tagSummary } from "@/features/tags/tag-selection";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { formatAmount } from "@/core/ui/amount-format";
import { formatMonthName } from "@/core/ui/date-format";
import { InlineQueryError } from "@/core/ui/inline-query-error";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import {
  useFinancialColors,
  useHeroColors,
  useV2Colors,
} from "@/core/ui/scheme-colors";
import { FAB_CLEARANCE, RADIUS, SPACING, TOUCH_SLOP } from "@/core/ui/theme";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import {
  useBudgetDetails,
  useBudgetPeriods,
} from "@/features/budgets/budget-queries";
import {
  usePendingCheck,
  useToggleCheck,
} from "@/features/budgets/toggle-check-mutation";
import { monthOf } from "@/features/budget-details/month-impact";
import { isOverrun } from "@/features/budget-details/budget-details-selectors";
import {
  hasBudgetForPeriod,
  isPostponeEligible,
  postponeTargetPeriod,
} from "@/features/budget-details/postpone-gate";
import { TransactionRow } from "@/features/budget-details/components/transaction-row";
import {
  BudgetLineDetailOverlays,
  type BudgetLineDetailOverlaysHandle,
} from "@/features/budget-details/components/budget-line-detail-overlays";

const FALLBACK_CURRENCY: SupportedCurrency = "CHF";
const PERCENT = 100;
const PROGRESS_HEIGHT = 8;
const BOLD = /<b>(.*?)<\/b>/;

/**
 * One envelope and everything booked against it. The list here is the answer to
 * the row's amount: it says *where* the money went, which the parent screen has
 * no room to.
 */
export default function BudgetLineDetailScreen() {
  // Repaints this screen when amounts are hidden or shown; the masking
  // itself lives in the formatters.
  useAmountMasking();
  const { id, lineId } = useLocalSearchParams<{ id: string; lineId: string }>();
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const financial = useFinancialColors();
  const hero = useHeroColors();
  const v2 = useV2Colors();
  const settings = useUserSettings();
  const details = useBudgetDetails(id);
  const targetPeriods = useBudgetPeriods(
    details.data === undefined
      ? null
      : postponeTargetPeriod(details.data.budget).year,
  );
  const tags = useTags();
  const toggle = useToggleCheck(id);
  const isPendingCheck = usePendingCheck(id);
  const pull = usePullToRefresh(() => details.refetch());
  const overlays = useRef<BudgetLineDetailOverlaysHandle>(null);
  const [isMenuOpen, setMenuOpen] = useState(false);

  const currency = settings.data?.currency ?? FALLBACK_CURRENCY;
  const payDayOfMonth = settings.data?.payDayOfMonth ?? null;

  if (details.isPending || settings.isPending) {
    return (
      <View
        style={[styles.centered, { backgroundColor: theme.colors.background }]}
      >
        <ActivityIndicator accessibilityLabel={t("common.loading")} />
      </View>
    );
  }

  if (
    (details.isError && details.data === undefined) ||
    (settings.isError && settings.data === undefined)
  ) {
    return (
      <View
        style={[styles.centered, { backgroundColor: theme.colors.background }]}
      >
        <InlineQueryError
          message={t("budgets.actions.line.loadError")}
          onRetry={() =>
            void Promise.all([details.refetch(), settings.refetch()])
          }
        />
      </View>
    );
  }

  const budget = details.data?.budget;
  const month = details.data === undefined ? null : monthOf(details.data);
  const line = month?.lines.find((row) => row.id === lineId);
  // The prévision of a separated account: its overrun leaves that account, not the disponible.
  const separatedName = details.data?.separatedAccounts.find((section) =>
    section.budgetLines.some((row) => row.id === lineId),
  )?.accountName;

  if (line === undefined || budget === undefined || month === null) {
    return (
      <PlaceholderScreen
        icon="receipt-text-remove-outline"
        title={t("budgets.actions.line.missingTitle")}
        hint={t("budgets.actions.line.missingHint")}
        action={{ label: t("common.back"), onPress: () => router.back() }}
      />
    );
  }

  const transactions = month.transactions.filter(
    (transaction) => transaction.budgetLineId === lineId,
  );
  const consumption = BudgetFormulas.calculateConsumption(line, transactions);
  const postponeTarget = postponeTargetPeriod({
    year: budget.year,
    month: budget.month,
  });
  // Only claim the month is missing once the period lookup has answered:
  // pending, the entry stays live and a real failure still speaks for itself.
  const isPostponeTargetMissing =
    targetPeriods.isSuccess &&
    !hasBudgetForPeriod(targetPeriods.data, postponeTarget);
  const isOverrunLine = line.kind === "expense" && consumption.available < 0;
  const barColor = isOverrunLine ? financial.overBudget : hero.ink;
  // The board's caption says what the figure counts: spent, for an expense.
  const caption =
    line.kind === "expense"
      ? t("budgets.actions.line.spentOf", {
          amount: formatAmount(line.amount, currency),
        })
      : t("budgets.actions.line.notedOf", {
          noted: formatAmount(consumption.allocated, currency),
          planned: formatAmount(line.amount, currency),
        });
  const canCatchUp =
    separatedName === undefined && isOverrun(line, transactions);
  const menuItems = [
    line.spreadGroupId != null,
    line.spreadGroupId == null &&
      line.recurrence === "one_off" &&
      line.kind !== "income",
    isPostponeEligible(line, transactions.length),
  ].some(Boolean);

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <NavTitle
        title={line.name}
        caption={`${t(`vocabulary.kind.${line.kind}`)} · ${recurrenceLabel(t, line.recurrence).toLocaleLowerCase(locale)}`}
        onBack={() => router.back()}
      >
        {menuItems && (
          <Menu
            visible={isMenuOpen}
            onDismiss={() => setMenuOpen(false)}
            anchor={
              <IconButton
                hitSlop={TOUCH_SLOP}
                icon="dots-vertical"
                onPress={() => setMenuOpen(true)}
                accessibilityLabel={t("budgets.actions.line.actions")}
              />
            }
          >
            {line.spreadGroupId != null && (
              <Menu.Item
                leadingIcon="calendar-multiple"
                title={t("budgets.actions.line.viewSpread")}
                onPress={() => {
                  setMenuOpen(false);
                  overlays.current?.showOccurrences();
                }}
              />
            )}
            {/* Spreading redistributes a one-off's own total forward. A recurring
              forecast already spans months, and a revenue has no shape to
              spread — both are out by the endpoint's own rules. */}
            {line.spreadGroupId == null &&
              line.recurrence === "one_off" &&
              line.kind !== "income" && (
                <Menu.Item
                  leadingIcon="calendar-multiple"
                  title={t("budgets.mutations.forecast.spreadTitle")}
                  onPress={() => {
                    setMenuOpen(false);
                    overlays.current?.showSpread();
                  }}
                />
              )}
            {/* The endpoint refuses six shapes of line outright, and no amount of
              retrying changes any of them — so the entry is simply not there.
              The seventh refusal, a next month that was never created, is the
              user's to lift: it stays on screen and says how. */}
            {isPostponeEligible(line, transactions.length) && (
              <Menu.Item
                leadingIcon={
                  isPostponeTargetMissing
                    ? "calendar-alert"
                    : "calendar-arrow-right"
                }
                title={
                  isPostponeTargetMissing
                    ? t("budgets.actions.line.createTargetBudget", {
                        month: formatMonthName(
                          postponeTarget.month,
                          postponeTarget.year,
                          locale,
                        ),
                      })
                    : t("budgets.actions.line.postpone")
                }
                disabled={isPostponeTargetMissing}
                onPress={() => {
                  setMenuOpen(false);
                  overlays.current?.postpone();
                }}
              />
            )}
          </Menu>
        )}
      </NavTitle>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...pull} />}
      >
        {/* What the envelope has taken, flat on the paper: an envelope has no
            verdict of its own, so the figure is not highlighted. */}
        <View style={styles.summary}>
          <HeroAmount
            value={consumption.allocated}
            currency={currency}
            size="balance"
          />
          <Text variant="bodyMedium" style={{ color: hero.support }}>
            {caption}
          </Text>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${Math.round(consumption.percentage)} %`}
            accessibilityValue={{
              min: 0,
              max: 100,
              now: Math.round(Math.min(consumption.percentage, PERCENT)),
            }}
            style={[styles.track, { backgroundColor: v2.sunk }]}
          >
            <View
              style={[
                styles.fill,
                {
                  backgroundColor: barColor,
                  width: `${Math.min(Math.max(consumption.percentage, 0), PERCENT)}%`,
                },
              ]}
            />
          </View>
          {isOverrunLine && (
            <Text
              variant="bodyLarge"
              style={[styles.overrun, { color: hero.ink }]}
            >
              {separatedName !== undefined
                ? t("budgets.actions.line.overrunSeparated", {
                    amount: formatAmount(
                      Math.abs(consumption.available),
                      currency,
                    ),
                    account: separatedName,
                  })
                : t("budgets.actions.line.overrunBody", {
                    amount: formatAmount(
                      Math.abs(consumption.available),
                      currency,
                    ),
                  })
                    .split(BOLD)
                    .map((part, index) =>
                      index % 2 === 1 ? (
                        <Text
                          key={index}
                          style={[
                            styles.overrunFigure,
                            { color: financial.overBudget },
                          ]}
                        >
                          {part}
                        </Text>
                      ) : (
                        part
                      ),
                    )}
            </Text>
          )}
          {canCatchUp && isOverrunLine && (
            <ActionButton
              variant="secondary"
              size="small"
              onPress={() => overlays.current?.catchUp()}
              testID="line-catch-up"
            >
              {t("budgets.catchUp.fromForecast")}
            </ActionButton>
          )}
        </View>

        <SectionHeader
          title={t("budgets.actions.line.movements")}
          link={{
            label: t("budgets.actions.line.add"),
            onPress: () => overlays.current?.addTransaction(),
          }}
        />

        {transactions.length === 0 ? (
          <LedgerCard>
            <LedgerRow
              leading={
                <IconDisc
                  name="inbox-outline"
                  tint={theme.colors.onSurfaceVariant}
                />
              }
              title={t("budgets.actions.line.emptyTitle")}
              subtitle={t("budgets.actions.line.empty")}
            />
          </LedgerCard>
        ) : (
          <LedgerCard>
            {transactions.map((transaction) => (
              <TransactionRow
                key={transaction.id}
                transaction={transaction}
                isInEnvelope
                currency={currency}
                isSyncing={isPendingCheck({
                  source: "transaction",
                  sourceId: transaction.id,
                })}
                tagSummary={tagSummary(
                  transaction.tagIds ?? [],
                  tags.data ?? [],
                )}
                onPress={() => overlays.current?.editTransaction(transaction)}
                onToggle={() =>
                  void toggle
                    .mutateAsync({
                      source: "transaction",
                      sourceId: transaction.id,
                    })
                    // Per call: `mutate`'s callbacks belong to the latest call alone,
                    // so a failure on a row pointed just before another went unsaid.
                    .catch(() => overlays.current?.showToggleFailure())
                }
              />
            ))}
          </LedgerCard>
        )}

        <SectionHeader title={t("budgets.actions.line.forecast")} />
        <LedgerCard>
          <LedgerRow
            title={t("budgets.mutations.edit")}
            subtitle={t("budgets.actions.line.editHint")}
            hasChevron
            onPress={() => overlays.current?.editLine()}
          />
          <LedgerRow
            title={t("budgets.actions.line.deleteForecast")}
            subtitle={t("budgets.actions.line.deleteHint")}
            isDestructive
            hasChevron
            onPress={() => overlays.current?.confirmDelete()}
          />
        </LedgerCard>
      </ScrollView>

      {/* Allocating happens here and only here: the envelope being filled is
          on screen, so nothing has to be picked from a list of them. */}
      <FAB
        icon="plus"
        testID="line-add-activity"
        accessibilityLabel={t("budgets.actions.line.note")}
        color={theme.colors.onPrimary}
        style={[styles.fab, { backgroundColor: theme.colors.primary }]}
        onPress={() => overlays.current?.addTransaction()}
      />

      <BudgetLineDetailOverlays
        ref={overlays}
        budgetId={id}
        period={{ year: budget.year, month: budget.month }}
        currency={currency}
        payDayOfMonth={payDayOfMonth}
        line={line}
        transactions={transactions}
        ledger={month}
        onLeave={() => router.back()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: FAB_CLEARANCE,
  },
  summary: { gap: SPACING.sm, paddingHorizontal: SPACING.xs },
  overrun: { fontSize: 15, lineHeight: 22 },
  overrunFigure: { fontWeight: "700" },
  track: {
    height: PROGRESS_HEIGHT,
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: RADIUS.full },
  fab: { position: "absolute", right: SPACING.md, bottom: SPACING.md },
});
