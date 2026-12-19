import { router } from "expo-router";
import {
  type BudgetPeriodDates,
  getBudgetPeriodDates,
  type SupportedCurrency,
} from "pulpe-shared";
import { type ReactNode, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { ActivityIndicator, Appbar, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { NavTitle } from "@/core/ui/nav-title";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";
import type { BudgetDetails } from "@/features/budgets/budget-api";

import { useCurrentMonth } from "../current-month-queries";
import type { CurrentMonthViewModel } from "../current-month-view-model";
import { TOUCH_SLOP } from "@/core/ui/theme";

export interface LoadedMonth {
  budgetId: string;
  details: BudgetDetails;
  viewModel: CurrentMonthViewModel;
  currency: SupportedCurrency;
  period: BudgetPeriodDates;
  refresh: () => Promise<void>;
}

interface MonthPageProps {
  title: string;
  /**
   * The board's « grand titre » instead of the centred bar title, with the line
   * the loaded month writes under it.
   */
  largeTitle?: { caption: (month: LoadedMonth) => string };
  children: (month: LoadedMonth) => ReactNode;
}

/**
 * The frame of the pages pushed from the home: an app bar with its way back,
 * and the current month once it has loaded — the same cached queries the home
 * reads, so opening a page costs nothing extra.
 */
export function MonthPage({ title, largeTitle, children }: MonthPageProps) {
  // Repaints the page when amounts are hidden or shown.
  useAmountMasking();
  const theme = useTheme();
  const { t } = useTranslation();
  const month = useCurrentMonth();
  const { budgetId, details, viewModel } = month;
  const isEmpty = month.status === "empty";

  // The period rolled to a month without a budget: nothing left to show here.
  useEffect(() => {
    if (isEmpty) router.back();
  }, [isEmpty]);

  const goBack = () => router.back();
  const bar = (caption?: string) =>
    largeTitle === undefined ? (
      <NavTitle title={title} onBack={goBack} />
    ) : (
      <ScreenAppBar largeTitle={title} caption={caption}>
        <Appbar.BackAction
          hitSlop={TOUCH_SLOP}
          onPress={goBack}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>
    );

  if (
    month.status !== "ready" ||
    budgetId === null ||
    details === null ||
    viewModel === null
  ) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {bar()}
        {month.status === "failed" ? (
          <PlaceholderScreen
            icon="cloud-off-outline"
            title={t("home.states.loadErrorTitle")}
            hint={t("home.states.loadErrorHint")}
            action={{
              label: t("common.retry"),
              onPress: () => void month.refresh(),
            }}
          />
        ) : (
          <ActivityIndicator
            style={styles.loading}
            accessibilityLabel={t("common.loading")}
          />
        )}
      </View>
    );
  }

  const loaded: LoadedMonth = {
    budgetId,
    details,
    viewModel,
    currency: month.currency,
    period: getBudgetPeriodDates(
      details.budget.month,
      details.budget.year,
      month.payDayOfMonth,
    ),
    refresh: month.refresh,
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      {bar(largeTitle?.caption(loaded))}
      {children(loaded)}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: { flex: 1 },
});
