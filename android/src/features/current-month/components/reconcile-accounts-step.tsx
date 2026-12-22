import type { SupportedCurrency } from "pulpe-shared";
import { parseAccountAmount } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  Button,
  Icon,
  Text,
  useTheme,
} from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { Amount } from "@/core/ui/amount";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  ICON_SIZE,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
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
  const muted = { color: theme.colors.onSurfaceVariant };

  return (
    <>
      <View style={styles.header}>
        <Text variant="labelMedium" style={muted}>
          {t("home.reconcile.accounts.stepLabel")}
        </Text>
        <Text
          variant="headlineSmall"
          accessibilityRole="header"
          textBreakStrategy="balanced"
        >
          {t("home.reconcile.accounts.heading")}
        </Text>
        <Text variant="bodyMedium" style={muted} textBreakStrategy="balanced">
          {t("home.reconcile.accounts.hint")}
        </Text>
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
      {rows?.map((row, index) => (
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
      ))}
      <Button
        mode="text"
        icon="plus"
        onPress={onAddAccount}
        style={styles.add}
        contentStyle={styles.addContent}
        disabled={rows === null}
      >
        {t("home.reconcile.accounts.addAccount")}
      </Button>
      {rows !== null && !summary.hasOwe && (
        <View style={styles.help}>
          <Text variant="bodyMedium" style={muted} textBreakStrategy="balanced">
            {t("home.reconcile.accounts.cardHelp")}
          </Text>
          <Button
            mode="text"
            onPress={onAddOwe}
            style={styles.add}
            contentStyle={styles.addContent}
          >
            {t("home.reconcile.accounts.addOwe")}
          </Button>
        </View>
      )}
      <View
        testID="reconcile-total"
        style={styles.total}
        accessibilityLiveRegion="polite"
      >
        <View style={styles.grow}>
          <Text variant="titleSmall">{t("home.reconcile.accounts.total")}</Text>
          {summary.totalCents !== null && summary.hasOwe && (
            <Text variant="bodySmall" style={[muted, TABULAR_DIGITS]}>
              {t("home.reconcile.accounts.breakdown", {
                own: figure(summary.haveCents, currency),
                owe: figure(summary.oweCents, currency),
              })}
            </Text>
          )}
        </View>
        <Amount size="row" numberOfLines={1}>
          {summary.totalCents === null
            ? "—"
            : figure(summary.totalCents, currency)}
        </Amount>
      </View>
      {rows !== null && chosenNames !== null && (
        <View style={styles.help}>
          <Text variant="bodyMedium" style={muted} textBreakStrategy="balanced">
            {t("home.reconcile.accounts.separatedQuestion", {
              accounts: joinDisjunctive(offeredNames, locale),
            })}
          </Text>
          {chosenNames.length > 0 && (
            <Text variant="bodyMedium" testID="reconcile-separated-chosen">
              {chosenNames.join(", ")}
            </Text>
          )}
          <Button
            mode="outlined"
            onPress={onChooseSeparated}
            style={styles.choose}
            testID="reconcile-separated-choose"
          >
            {t("home.reconcile.accounts.separatedChoose")}
          </Button>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.sm },
  // Paper insets a text button's icon or label by 12: pulled back by as much,
  // it starts on the sentence's edge.
  add: { alignSelf: "flex-start", marginLeft: -(SPACING.sm + SPACING.xs) },
  addContent: { minHeight: TOUCH_TARGET },
  choose: { alignSelf: "flex-start" },
  help: { gap: SPACING.xs },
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
  },
  grow: { flex: 1 },
});
