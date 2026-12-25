import type { SupportedCurrency } from "pulpe-shared";
import { parseAccountAmount } from "pulpe-shared";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet, View } from "react-native";
import { ActivityIndicator, Icon, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Amount } from "@/core/ui/amount";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { FormCard, SheetCaption } from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SHEET,
  SPACING,
  TABULAR_DIGITS,
} from "@/core/ui/theme";

import type { AccountRow, RowsSummary } from "../reconcile-account-links";
import { joinDisjunctive } from "../reconciliation";
import { money } from "./reconcile-compare-step";
import { ReconcileAccountRow } from "./reconcile-linked-account-row";

const CENTS_PER_UNIT = 100;

function figure(cents: number, currency: SupportedCurrency): string {
  return money(cents / CENTS_PER_UNIT, currency);
}

interface ReconcileAccountsStepProps {
  /** `null` while the accounts of Mon patrimoine are still loading. */
  rows: AccountRow[] | null;
  summary: RowsSummary;
  currency: SupportedCurrency;
  leftRowIds: ReadonlySet<number>;
  focusRowId: number | null;
  /** The new row's field has taken the keyboard: no later mount takes it again. */
  onFocusTaken: () => void;
  onChange: (
    id: number,
    changes: Partial<Omit<AccountRow, "id" | "account">>,
  ) => void;
  onLeaveAmount: (id: number) => void;
  onRemove: (id: number) => void;
  onAddAccount: () => void;
  onAddOwe: () => void;
  /** Names of the separated accounts chosen; `null` hides the question: nothing to choose from. */
  chosenNames: string[] | null;
  /** Names of every separated account « Choisir » offers: the question names them. */
  offeredNames: string[];
  onChooseSeparated: () => void;
}

/**
 * Step 1, « Combien as-tu aujourd'hui ? »: one row per account, what I have
 * minus what I owe, and the help for a card debt. `ReconcileAccountsStepView`
 * on iOS. The « Comparer » button is the sheet's footer.
 */
export function ReconcileAccountsStep({
  rows,
  summary,
  currency,
  leftRowIds,
  focusRowId,
  onFocusTaken,
  onChange,
  onLeaveAmount,
  onRemove,
  onAddAccount,
  onAddOwe,
  chosenNames,
  offeredNames,
  onChooseSeparated,
}: ReconcileAccountsStepProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const muted = { color: theme.colors.onSurfaceVariant };

  return (
    <>
      <View style={styles.header}>
        <SheetCaption>{t("home.reconcile.accounts.hint")}</SheetCaption>
        <View
          style={[styles.tip, { backgroundColor: v2.sunk }]}
          testID="reconcile-timing-tip"
        >
          <Icon
            source="calendar-outline"
            size={ICON_SIZE.md}
            color={theme.colors.primary}
          />
          <Text variant="bodyMedium" style={styles.grow}>
            {t("home.reconcile.accounts.timingTip")}
          </Text>
        </View>
      </View>
      {rows === null && <ActivityIndicator />}
      <FormCard>
        {[
          ...(rows ?? []).map((row, index) => (
            <ReconcileAccountRow
              key={row.id}
              row={row}
              number={index + 1}
              currency={currency}
              // Flagged once the field is left, never mid-keystroke: "12." is on
              // its way to "12.50". It never counts in the total either way.
              isUnreadable={
                leftRowIds.has(row.id) &&
                parseAccountAmount(row.amountText).status === "invalid"
              }
              autoFocus={row.id === focusRowId}
              onFocus={row.id === focusRowId ? onFocusTaken : undefined}
              onChange={(changes) => onChange(row.id, changes)}
              onLeaveAmount={() => onLeaveAmount(row.id)}
              onRemove={() => onRemove(row.id)}
            />
          )),
          <Pressable
            key="add"
            accessibilityRole="button"
            accessibilityLabel={t("home.reconcile.accounts.addAccount")}
            accessibilityState={{ disabled: rows === null }}
            android_ripple={ripple}
            disabled={rows === null}
            onPress={onAddAccount}
            style={styles.addRow}
          >
            <MaterialCommunityIcons
              name="plus"
              size={ICON_SIZE.md}
              color={theme.colors.primary}
            />
            <Text style={[styles.addLabel, { color: theme.colors.primary }]}>
              {t("home.reconcile.accounts.addAccount")}
            </Text>
          </Pressable>,
        ]}
      </FormCard>
      <View
        testID="reconcile-total"
        style={styles.total}
        accessibilityLiveRegion="polite"
      >
        <View style={styles.grow}>
          <Text style={styles.totalLabel}>
            {t("home.reconcile.accounts.total")}
          </Text>
          {summary.totalCents !== null && summary.hasOwe && (
            <Text style={[LEGEND_LABEL, muted, TABULAR_DIGITS]}>
              {t("home.reconcile.accounts.breakdown", {
                own: figure(summary.haveCents, currency),
                owe: figure(summary.oweCents, currency),
              })}
            </Text>
          )}
        </View>
        <Amount size="row" numberOfLines={1} style={BRAND_TYPE.totalFigure}>
          {summary.totalCents === null
            ? "—"
            : figure(summary.totalCents, currency)}
        </Amount>
      </View>
      {rows !== null && !summary.hasOwe && (
        <View style={styles.help}>
          <SheetCaption>{t("home.reconcile.accounts.cardHelp")}</SheetCaption>
          <ActionButton
            variant="text"
            size="small"
            onPress={onAddOwe}
            style={styles.link}
          >
            {t("home.reconcile.accounts.addOwe")}
          </ActionButton>
        </View>
      )}
      {rows !== null && chosenNames !== null && (
        <View style={styles.help}>
          <SheetCaption>
            {t("home.reconcile.accounts.separatedQuestion", {
              accounts: joinDisjunctive(offeredNames, locale),
            })}
          </SheetCaption>
          {chosenNames.length > 0 && (
            <Text variant="bodyMedium" testID="reconcile-separated-chosen">
              {chosenNames.join(", ")}
            </Text>
          )}
          <ActionButton
            variant="secondary"
            size="small"
            onPress={onChooseSeparated}
            style={styles.link}
            testID="reconcile-separated-choose"
          >
            {t("home.reconcile.accounts.separatedChoose")}
          </ActionButton>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.sm },
  help: { gap: SPACING.xs },
  link: { alignSelf: "flex-start" },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    minHeight: SHEET.rowHeight,
  },
  addLabel: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  tip: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm,
    borderRadius: RADIUS.card,
    padding: SPACING.md,
  },
  total: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    minHeight: SHEET.rowHeight,
    paddingHorizontal: SPACING.md - 2,
    paddingVertical: SPACING.sm,
  },
  totalLabel: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  grow: { flex: 1 },
});
