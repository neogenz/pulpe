import {
  BudgetFormulas,
  type BudgetLine,
  type Transaction,
} from "pulpe-shared";
import { useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { router } from "expo-router";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { Amount } from "@/core/ui/amount";
import { HeroAmount } from "@/core/ui/hero-amount";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { areAmountsHidden } from "@/core/ui/amount-visibility";
import { LedgerCard } from "@/core/ui/ledger";
import { Notice } from "@/core/ui/notice";
import { useFabOnScroll } from "@/core/ui/fab-on-scroll";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import { useRipple } from "@/core/ui/ripple";
import { SectionHeader } from "@/core/ui/section-header";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { ICON_SIZE, RADIUS, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

import { SeparatedAccountHeader } from "@/features/budget-details/components/separated-account-section";

import { sortNewestFirst } from "../activity-window";
import { isPointableLine, orderForChecking } from "../current-month-view-model";
import {
  isPointedNow,
  lineFact,
  toPointMovementFact,
} from "../home-presentation";
import { useMovementEditor } from "../use-movement-editor";
import { usePointingNotice } from "../use-pointing-notice";
import { MONTH_FAB_CLEARANCE, MonthAddFab } from "./month-add-fab";
import { type LoadedMonth, MonthPage } from "./month-page";
import { PointRow } from "./point-row";
import { ReconcileAccountsSheet } from "./reconcile-accounts-sheet";

/**
 * What is left to point: the pointed balance that moves with each circle, then
 * the movements and the forecasts waiting for it. A row that was just pointed
 * stays where it is, saying so, until the page is left. `ToPointPage` on iOS.
 */
export function ToPointPage() {
  const { t } = useTranslation();

  return (
    <MonthPage title={t("home.toPoint.title")}>
      {(month) => <ToPoint month={month} />}
    </MonthPage>
  );
}

function ToPoint({ month }: { month: LoadedMonth }) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const { locale, t } = useTranslation();
  const fab = useFabOnScroll();
  const pull = usePullToRefresh(() => month.refresh());
  const pointing = usePointingNotice(month.budgetId);
  const editor = useMovementEditor(
    month.budgetId,
    month.currency,
    month.period,
  );
  const { currency, viewModel } = month;
  const { transactions, budgetLines, budget, checkingDays, separatedAccounts } =
    month.details;
  const balance = viewModel.realized.realizedBalance;
  // The pointed balance when the page opened: struck through once pointing moved it.
  const [openingBalance] = useState(balance);
  // Ids pointed from this page; their rows stay until it is left.
  const [pointedHere, setPointedHere] = useState<ReadonlySet<string>>(
    new Set(),
  );
  // The month the comparison opened on: the page may roll over to the next one
  // under it, and a gap is only ever written to the budget it was typed against.
  const [reconcileBudgetId, setReconcileBudgetId] = useState<string | null>(
    null,
  );
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);

  const lineNames = new Map(
    [
      ...budgetLines,
      ...separatedAccounts.flatMap((section) => section.budgetLines),
    ].map((line) => [line.id, line.name]),
  );
  const toPointIn = (
    sectionTransactions: Transaction[],
    sectionLines: BudgetLine[],
  ) => ({
    transactions: sectionTransactions,
    movements: sortNewestFirst(
      sectionTransactions.filter(
        (transaction) =>
          transaction.checkedAt === null || pointedHere.has(transaction.id),
      ),
    ),
    lines: orderForChecking(
      sectionLines.filter(
        (line) =>
          isPointableLine(line) &&
          (line.checkedAt === null || pointedHere.has(line.id)),
      ),
      checkingDays,
      viewModel.periodProgress.day,
    ),
  });
  const own = toPointIn(transactions, budgetLines);
  const { movements, lines } = own;
  const groups = separatedAccounts
    .map((section) => ({
      ...section,
      ...toPointIn(section.transactions, section.budgetLines),
    }))
    .filter((group) => group.movements.length + group.lines.length > 0);
  const remaining = [movements, ...groups.map((group) => group.movements)]
    .flat()
    .filter((item) => item.checkedAt === null).length;
  const now = new Date();

  function toggle(
    item: {
      source: "transaction" | "budgetLine";
      sourceId: string;
      name: string;
    },
    wasPointed: boolean,
  ) {
    if (wasPointed) {
      setPointedHere((current) => {
        const next = new Set(current);
        next.delete(item.sourceId);
        return next;
      });
      void pointing.point(item, true);
      return;
    }
    // Kept before the row flips, or it leaves the page and comes back.
    setPointedHere((current) => new Set(current).add(item.sourceId));
    void pointing.point(item).then((isKept) => {
      if (isKept) return;
      setPointedHere((current) => {
        const next = new Set(current);
        next.delete(item.sourceId);
        return next;
      });
    });
  }

  function movementRow(transaction: Transaction) {
    const isChecked = transaction.checkedAt !== null;
    return (
      <PointRow
        key={transaction.id}
        title={transaction.name}
        subtitle={toPointMovementFact(
          t,
          locale,
          transaction,
          transaction.budgetLineId === null
            ? undefined
            : lineNames.get(transaction.budgetLineId),
          isPointedNow(pointedHere, transaction.id, isChecked),
          now,
        )}
        amount={formatAmount(transaction.amount, currency)}
        amountLabel={formatCurrency(transaction.amount, currency)}
        isIncome={transaction.kind === "income"}
        isPointed={isChecked}
        isSyncing={pointing.isPending({
          source: "transaction",
          sourceId: transaction.id,
        })}
        hasChevron
        onToggle={() =>
          toggle(
            {
              source: "transaction",
              sourceId: transaction.id,
              name: transaction.name,
            },
            isChecked,
          )
        }
        onOpen={() => editor.edit(transaction)}
      />
    );
  }

  function lineRow(line: BudgetLine, pool: Transaction[]) {
    const fact = lineFact(
      t,
      line,
      BudgetFormulas.calculateConsumption(line, pool),
      currency,
    );
    const isChecked = line.checkedAt !== null;
    return (
      <PointRow
        key={line.id}
        title={line.name}
        subtitle={fact.hasAmount && areAmountsHidden() ? undefined : fact.text}
        isOverrun={fact.isOverrun}
        amount={formatAmount(line.amount, currency)}
        amountLabel={formatCurrency(line.amount, currency)}
        isIncome={line.kind === "income"}
        isPointed={isChecked}
        isSyncing={pointing.isPending({
          source: "budgetLine",
          sourceId: line.id,
        })}
        hasChevron
        onToggle={() =>
          toggle(
            {
              source: "budgetLine",
              sourceId: line.id,
              name: line.name,
            },
            isChecked,
          )
        }
        onOpen={() => router.push(`/budget/${budget.id}`)}
      />
    );
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        {...fab.scrollProps}
        refreshControl={<RefreshControl {...pull} />}
      >
        <View testID="to-point-balance-card" style={styles.balance}>
          <View style={styles.balanceHeader}>
            <Text
              variant="labelLarge"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {t("home.toPoint.balance")}
            </Text>
            {/* Not Paper's Button: its label is one line, and this one is long in German. */}
            <Pressable
              accessibilityRole="button"
              testID="to-point-compare"
              android_ripple={ripple}
              onPress={() => setReconcileBudgetId(budget.id)}
              accessibilityLabel={t("home.reconcile.title")}
              style={styles.compare}
            >
              <Text
                variant="labelLarge"
                style={{ color: theme.colors.primary, fontWeight: "600" }}
                textBreakStrategy="balanced"
              >
                {t("home.toPoint.compare")}
              </Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={ICON_SIZE.md}
                color={theme.colors.primary}
              />
            </Pressable>
          </View>
          <View style={styles.balanceFigure}>
            <HeroAmount
              value={balance}
              currency={currency}
              size="balance"
              isHighlighted
            />
            {openingBalance !== balance && !areAmountsHidden() && (
              <Amount size="row" tone="muted" style={styles.struck}>
                {formatAmount(openingBalance, currency)}
              </Amount>
            )}
          </View>
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("home.toPoint.balanceHint")}
          </Text>
        </View>

        {(movements.length > 0 || remaining > 0) && (
          <View style={styles.section}>
            <SectionHeader
              title={t("home.movements.title")}
              caption={t("home.toPoint.remaining", { count: remaining })}
            />
            {movements.length > 0 && (
              <LedgerCard dividerInset={SPACING.md}>
                {movements.map((transaction) => movementRow(transaction))}
              </LedgerCard>
            )}
          </View>
        )}

        {lines.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              title={t("home.toPoint.forecasts")}
              caption={String(lines.length)}
            />
            <LedgerCard dividerInset={SPACING.md}>
              {lines.map((line) => lineRow(line, transactions))}
            </LedgerCard>
          </View>
        )}

        {groups.map((group) => (
          <View key={group.accountId} style={styles.section}>
            <SeparatedAccountHeader
              accountName={group.accountName}
              income={BudgetFormulas.calculateTotalIncome(
                group.budgetLines,
                group.transactions,
              )}
              expenses={BudgetFormulas.calculateTotalExpenses(
                group.budgetLines,
                group.transactions,
              )}
              currency={currency}
            />
            <LedgerCard dividerInset={SPACING.md}>
              {group.movements.map((transaction) => movementRow(transaction))}
              {group.lines.map((line) => lineRow(line, group.transactions))}
            </LedgerCard>
          </View>
        ))}

        {movements.length === 0 &&
          lines.length === 0 &&
          groups.length === 0 && (
            <View style={[styles.done, { backgroundColor: v2.sunk }]}>
              <Text
                variant="bodyLarge"
                style={[
                  styles.doneText,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {t("home.toPoint.done")}
              </Text>
            </View>
          )}
      </ScrollView>

      <ReconcileAccountsSheet
        isVisible={reconcileBudgetId !== null}
        onDismiss={() => setReconcileBudgetId(null)}
        onRecorded={() => {
          setReconcileBudgetId(null);
          setReconcileNotice("home.reconcile.recorded");
        }}
        onRecordFailed={() =>
          setReconcileNotice("budgets.mutations.activity.error")
        }
        onViewItemsToCheck={() => setReconcileBudgetId(null)}
        budgetId={reconcileBudgetId ?? ""}
        month={
          reconcileBudgetId === budget.id
            ? {
                realized: viewModel.realized,
                available: viewModel.metrics.remaining,
                budgetLines,
                transactions,
                separatedAccounts,
                period: { month: budget.month, year: budget.year },
              }
            : null
        }
        currency={currency}
      />
      <Notice
        clearsFab
        visible={reconcileNotice !== null}
        onDismiss={() => setReconcileNotice(null)}
      >
        {reconcileNotice === null ? "" : t(reconcileNotice)}
      </Notice>
      <MonthAddFab
        month={month}
        isVisible={fab.isFabVisible}
        isCovered={editor.isOpen}
      />
      {pointing.element}
      {editor.element}
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: SPACING.md,
    gap: SPACING.lg,
    paddingBottom: MONTH_FAB_CLEARANCE,
  },
  balance: { gap: SPACING.sm, paddingHorizontal: SPACING.xs },
  balanceHeader: {
    flexDirection: "row",
    // A long label (German, large font) drops the button under it.
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
  },
  // Its padding hangs outside on both sides: beside the label its text ends
  // on the content's edge, and dropped under it, it starts on the label's.
  compare: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: TOUCH_TARGET,
    paddingHorizontal: SPACING.sm,
    marginHorizontal: -SPACING.sm,
    maxWidth: "100%",
  },
  balanceFigure: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: SPACING.sm,
  },
  struck: { textDecorationLine: "line-through" },
  section: { gap: SPACING.sm + SPACING.xs },
  done: { borderRadius: RADIUS.card, padding: SPACING.xl },
  doneText: { textAlign: "center" },
});
