import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Searchbar, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import {
  capitalizeFirst,
  formatDayHeading,
  formatMonthName,
} from "@/core/ui/date-format";
import { FilterChip } from "@/core/ui/filter-chip";
import { LedgerCard } from "@/core/ui/ledger";
import { useFabOnScroll } from "@/core/ui/fab-on-scroll";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { LEGEND_LABEL, RADIUS, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

import { groupByDay } from "../activity-window";
import {
  countMovements,
  filterMovements,
  MOVEMENTS_FILTERS,
  type MovementsFilter,
} from "../home-presentation";
import { useMovementEditor } from "../use-movement-editor";
import { usePointingNotice } from "../use-pointing-notice";
import { MONTH_FAB_CLEARANCE, MonthAddFab } from "./month-add-fab";
import { type LoadedMonth, MonthPage } from "./month-page";
import { MovementRow } from "./movement-row";

/**
 * Every movement of the month, grouped by day: pushed from « Tout voir »,
 * searchable, filtered by chips. The circle points, a tap opens the movement.
 */
export function MovementsPage() {
  const { locale, t } = useTranslation();

  return (
    <MonthPage
      title={t("home.movements.title")}
      largeTitle={{
        caption: ({ details }) => {
          const { budget, transactions } = details;
          const name = formatMonthName(budget.month, budget.year, locale);
          return t("home.movements.subtitle", {
            month: capitalizeFirst(name, locale),
            count: transactions.length,
          });
        },
      }}
    >
      {(month) => <Movements month={month} />}
    </MonthPage>
  );
}

function Movements({ month }: { month: LoadedMonth }) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { locale, t } = useTranslation();
  const fab = useFabOnScroll();
  const pull = usePullToRefresh(() => month.refresh());
  const [filter, setFilter] = useState<MovementsFilter>("all");
  const [query, setQuery] = useState("");
  const pointing = usePointingNotice(month.budgetId);
  const editor = useMovementEditor(
    month.budgetId,
    month.currency,
    month.period,
  );

  const { transactions, budgetLines } = month.details;
  const lineNames = new Map(budgetLines.map((line) => [line.id, line.name]));
  const days = groupByDay(
    filterMovements(filter, query, transactions, lineNames),
  );
  const now = new Date();

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        {...fab.scrollProps}
        refreshControl={<RefreshControl {...pull} />}
      >
        <Searchbar
          value={query}
          onChangeText={setQuery}
          placeholder={t("home.movements.search")}
          placeholderTextColor={v2.ink3}
          searchAccessibilityLabel={t("home.movements.search")}
          clearAccessibilityLabel={t("common.clearText")}
          style={[
            styles.search,
            { backgroundColor: theme.colors.surface, borderColor: v2.line2 },
          ]}
          inputStyle={styles.searchInput}
        />

        <View style={styles.chips}>
          {MOVEMENTS_FILTERS.map((option) => (
            <FilterChip
              key={option}
              selected={filter === option}
              hasCheck
              count={
                option === "all"
                  ? undefined
                  : countMovements(option, transactions)
              }
              onPress={() => setFilter(option)}
            >
              {t(`home.movements.filter.${option}`)}
            </FilterChip>
          ))}
        </View>

        {days.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: v2.sunk }]}>
            <Text
              variant="bodyLarge"
              style={[
                styles.emptyText,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t(
                query === ""
                  ? "home.movements.nothing"
                  : "home.movements.noMatch",
              )}
            </Text>
          </View>
        ) : (
          days.map((day) => (
            <View key={day.date.toISOString()} style={styles.day}>
              <Text
                accessibilityRole="header"
                style={[
                  LEGEND_LABEL,
                  styles.dayLabel,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {formatDayHeading(day.date, now, locale)}
              </Text>
              <LedgerCard dividerInset={SPACING.md}>
                {day.transactions.map((transaction) => (
                  <MovementRow
                    key={transaction.id}
                    transaction={transaction}
                    lineName={
                      transaction.budgetLineId === null
                        ? undefined
                        : lineNames.get(transaction.budgetLineId)
                    }
                    currency={month.currency}
                    hasChevron
                    isSyncing={pointing.isPending({
                      source: "transaction",
                      sourceId: transaction.id,
                    })}
                    onToggle={() =>
                      void pointing.point(
                        {
                          source: "transaction",
                          sourceId: transaction.id,
                          name: transaction.name,
                        },
                        transaction.checkedAt !== null,
                      )
                    }
                    onOpen={() => editor.edit(transaction)}
                  />
                ))}
              </LedgerCard>
            </View>
          ))
        )}
      </ScrollView>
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
    gap: SPACING.md,
    paddingBottom: MONTH_FAB_CLEARANCE,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  day: { gap: SPACING.sm },
  dayLabel: { fontWeight: "600", paddingHorizontal: SPACING.xs },
  search: {
    borderWidth: 1,
    borderRadius: RADIUS.full,
    elevation: 0,
    minHeight: TOUCH_TARGET,
  },
  searchInput: { minHeight: TOUCH_TARGET },
  empty: { borderRadius: RADIUS.card, padding: SPACING.xl },
  emptyText: { textAlign: "center" },
});
