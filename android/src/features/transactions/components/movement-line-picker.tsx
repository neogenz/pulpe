import type {
  BudgetLine,
  SupportedCurrency,
  TransactionKind,
} from "pulpe-shared";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Fragment, useState } from "react";
import {
  Pressable,
  StyleSheet,
  TextInput as NativeTextInput,
  View,
} from "react-native";
import { Divider, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import { useRipple } from "@/core/ui/ripple";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { SheetLabel } from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_BOX,
  TOUCH_TARGET,
} from "@/core/ui/theme";
import { recurrenceLabel } from "@/core/ui/vocabulary";

import { type LineSections, matchingSections } from "../movement-line-choices";

interface MovementLinePickerProps {
  sections: LineSections;
  kind: TransactionKind;
  currency: SupportedCurrency;
  selectedLineId: string | null;
  /** What leaving it unplanned does, under « Non, c'est un imprévu »; the sheet states it from the form. */
  unplannedHint?: string;
  /** Null is « Non, c'est un imprévu ». */
  onPick: (lineId: string | null) => void;
}

/**
 * « Dans quelle prévision ? »: the prévisions of the movement's kind in three
 * sections, under a search by name and the card that says what leaving it
 * unplanned costs. The step the sheet shows in place of its form, as the
 * pushed list does on iOS.
 */
export function MovementLinePicker({
  sections,
  kind,
  currency,
  selectedLineId,
  unplannedHint,
  onPick,
}: MovementLinePickerProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const financial = useFinancialColors();
  const [query, setQuery] = useState("");
  const shown = matchingSections(sections, query);
  const hasMatch =
    shown.margin.length +
      shown.over.length +
      shown.others.length +
      shown.separated.length >
    0;

  // A blank of the icon's size when not picked, so a row never shifts on
  // selection. Not a "transparent" glyph: Android still draws one.
  function check(isSelected: boolean, testID: string) {
    if (!isSelected) return <View style={styles.checkSlot} />;
    return (
      <MaterialCommunityIcons
        testID={testID}
        name="check"
        size={ICON_SIZE.md}
        color={v2.accentInk}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    );
  }

  function row(line: BudgetLine, section: "margin" | "over" | "others") {
    const isSelected = line.id === selectedLineId;
    const isOver = section === "over";
    const isPlanned = section === "others";
    const available = sections.available.get(line.id) ?? 0;
    const subtitle = isPlanned
      ? line.checkedAt === null
        ? recurrenceLabel(t, line.recurrence)
        : t("budgets.mutations.activity.picker.pointedRecurrence", {
            recurrence: recurrenceLabel(t, line.recurrence),
          })
      : t("budgets.mutations.activity.picker.planned", {
          amount: formatAmount(line.amount, currency),
        });
    const caption = isOver
      ? t("budgets.mutations.activity.picker.over")
      : t(
          `budgets.mutations.activity.picker.${isPlanned ? "plannedCaption" : "left"}`,
        );

    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: isSelected }}
        android_ripple={ripple}
        onPress={() => onPick(line.id)}
        style={styles.row}
      >
        <View style={styles.grow}>
          <Text
            numberOfLines={1}
            style={[
              styles.rowTitle,
              { color: isSelected ? v2.accentInk : theme.colors.onSurface },
            ]}
          >
            {line.name}
          </Text>
          <Text
            numberOfLines={1}
            style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
          >
            {subtitle}
          </Text>
        </View>
        <View style={styles.trailing}>
          <Text
            style={[
              BRAND_TYPE.rowAmount,
              TABULAR_DIGITS,
              {
                color: isOver ? financial.overBudget : theme.colors.onSurface,
              },
            ]}
          >
            {formatAmount(
              isPlanned ? line.amount : Math.abs(available),
              currency,
            )}
          </Text>
          <Text
            style={[
              LEGEND_LABEL,
              {
                color: isOver
                  ? financial.overBudget
                  : theme.colors.onSurfaceVariant,
              },
            ]}
          >
            {caption}
          </Text>
        </View>
        {check(isSelected, `movement-picker-check-${line.id}`)}
      </Pressable>
    );
  }

  // A separated prévision keeps the look its own standing gives it.
  function standing(line: BudgetLine): "margin" | "over" | "others" {
    const left = sections.available.get(line.id) ?? 0;
    if (left < 0) return "over";
    return line.checkedAt === null && left > 0 ? "margin" : "others";
  }

  function section(
    key: string,
    title: string,
    lines: BudgetLine[],
    kindOfRow?: "margin" | "over" | "others",
  ) {
    if (lines.length === 0) return null;
    return (
      <View key={key} style={styles.section}>
        <SheetLabel>{title}</SheetLabel>
        <View style={[styles.card, { backgroundColor: theme.colors.surface }]}>
          {lines.map((line, index) => (
            <Fragment key={line.id}>
              {index > 0 && <Divider style={styles.divider} />}
              {row(line, kindOfRow ?? standing(line))}
            </Fragment>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <View
        style={[
          styles.search,
          { backgroundColor: theme.colors.surface, borderColor: v2.line2 },
        ]}
      >
        <MaterialCommunityIcons
          name="magnify"
          size={ICON_SIZE.md}
          color={v2.ink3}
          importantForAccessibility="no"
        />
        <NativeTextInput
          testID="movement-picker-search"
          value={query}
          onChangeText={setQuery}
          placeholder={t("budgets.mutations.activity.picker.search")}
          placeholderTextColor={v2.ink3}
          cursorColor={theme.colors.primary}
          accessibilityLabel={t("budgets.mutations.activity.picker.search")}
          returnKeyType="search"
          style={[styles.searchText, { color: theme.colors.onSurface }]}
        />
        {query !== "" && (
          <Pressable
            android_ripple={ripple}
            onPress={() => setQuery("")}
            accessibilityRole="button"
            accessibilityLabel={t("common.clearText")}
            style={[TOUCH_BOX, styles.clear]}
          >
            <MaterialCommunityIcons
              name="close-circle"
              size={ICON_SIZE.md}
              color={v2.ink3}
            />
          </Pressable>
        )}
      </View>
      <Pressable
        testID="movement-picker-unplanned"
        accessibilityRole="radio"
        accessibilityState={{ checked: selectedLineId === null }}
        android_ripple={ripple}
        onPress={() => onPick(null)}
        style={[
          styles.card,
          styles.row,
          { backgroundColor: theme.colors.surface },
        ]}
      >
        <View style={styles.grow}>
          <Text
            style={[
              styles.rowTitle,
              {
                color:
                  selectedLineId === null
                    ? v2.accentInk
                    : theme.colors.onSurface,
              },
            ]}
          >
            {t("budgets.mutations.activity.unplanned")}
          </Text>
          <Text
            style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
          >
            {unplannedHint ??
              t("budgets.mutations.activity.picker.unplannedHint")}
          </Text>
        </View>
        {selectedLineId === null ? (
          check(true, "movement-picker-check-unplanned")
        ) : (
          <MaterialCommunityIcons
            name="chevron-right"
            size={ICON_SIZE.md}
            color={v2.ink3}
            importantForAccessibility="no"
          />
        )}
      </Pressable>
      {section(
        "margin",
        t("budgets.mutations.activity.picker.margin"),
        shown.margin,
        "margin",
      )}
      {section(
        "over",
        t("budgets.mutations.activity.picker.overSection"),
        shown.over,
        "over",
      )}
      {section(
        "others",
        t(
          `budgets.mutations.activity.picker.${kind === "income" ? "otherIncome" : "otherExpense"}`,
        ),
        shown.others,
        "others",
      )}
      {shown.separated.map((account) =>
        section(
          `separated-${account.accountId}`,
          t("budgets.mutations.activity.picker.separatedSection", {
            name: account.accountName,
          }),
          account.lines,
        ),
      )}
      {!hasMatch && query.trim() !== "" && (
        <Text
          variant="bodyLarge"
          style={[styles.noMatch, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("budgets.mutations.activity.picker.noMatch")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  checkSlot: { width: ICON_SIZE.md, height: ICON_SIZE.md },
  page: { gap: SPACING.md },
  section: { gap: SPACING.sm },
  card: { borderRadius: RADIUS.card, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    minHeight: TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  grow: { flex: 1 },
  rowTitle: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    minHeight: TOUCH_TARGET,
    paddingHorizontal: SPACING.md - 2,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  searchText: { flex: 1, fontSize: 16, minHeight: TOUCH_TARGET, padding: 0 },
  clear: { alignItems: "center", justifyContent: "center" },
  trailing: { alignItems: "flex-end" },
  divider: { marginHorizontal: SPACING.md },
  noMatch: { textAlign: "center", paddingVertical: SPACING.lg },
});
