import { CURRENCY_METADATA, type SupportedCurrency } from "pulpe-shared";
import { useRef } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { IconButton, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { FieldError } from "@/core/ui/field-error";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { useFieldAutoFocus } from "@/core/ui/keyboard-scroll";
import { useRevealInSheet } from "@/core/ui/sheet";
import { SheetTextField } from "@/core/ui/sheet-parts";
import {
  RADIUS,
  BRAND_TYPE,
  LEGEND_LABEL,
  SHEET,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
  TOUCH_BOX,
} from "@/core/ui/theme";

import {
  ACCOUNT_NAME_MAX_LENGTH,
  type AccountRow,
  type RowSide,
} from "../reconcile-account-links";

// A pasted « -800 » already says it: no second sign in front.
const LEADING_MINUS = /^\s*[-−]/;

interface ReconcileAccountRowProps {
  row: AccountRow;
  /** 1-based, names a row that has no name yet. */
  number: number;
  currency: SupportedCurrency;
  isUnreadable: boolean;
  /** Takes the keyboard when the row appears: the field the person types in next. */
  autoFocus: boolean;
  onFocus?: () => void;
  onChange: (changes: Partial<Omit<AccountRow, "id" | "account">>) => void;
  onLeaveAmount: () => void;
  onRemove: () => void;
}

/**
 * One account of the comparison, a row of the card that holds them all: its
 * name at the left, its balance typed bare at the right. An item of « Mon
 * patrimoine » shows its side as a fixed tag; a free row types its name in a
 * framed field and picks its side. Removing a row only takes it out of this
 * comparison.
 */
export function ReconcileAccountRow({
  row,
  number,
  currency,
  isUnreadable,
  autoFocus,
  onFocus,
  onChange,
  onLeaveAmount,
  onRemove,
}: ReconcileAccountRowProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const { t } = useTranslation();
  const muted = { color: theme.colors.onSurfaceVariant };
  const isLinked = row.account.kind === "asset";
  const isOwed = row.side === "owe";
  const amountFocus = useFieldAutoFocus<TextInput>(autoFocus && isLinked);
  // A focused field brings its whole row above the footer and the keyboard.
  const card = useRef<View>(null);
  const reveal = useRevealInSheet();
  function focus() {
    reveal(card.current);
    onFocus?.();
  }
  const symbol = CURRENCY_METADATA[currency].symbol;
  const name =
    row.label.trim() === ""
      ? t("home.reconcile.accounts.accountNumbered", { index: number })
      : row.label.trim();

  const amount = (
    <View style={styles.amount}>
      {isOwed && !LEADING_MINUS.test(row.amountText) && (
        <Text style={[BRAND_TYPE.rowEntry, muted]}>−</Text>
      )}
      <TextInput
        // « Solde » alone, read out, says not whose: the name goes with it.
        accessibilityLabel={t("home.reconcile.accounts.amountOf", { name })}
        value={row.amountText}
        onChangeText={(amountText) => onChange({ amountText })}
        onFocus={focus}
        onBlur={() => {
          reveal(null);
          onLeaveAmount();
        }}
        keyboardType="numeric"
        placeholder="0"
        placeholderTextColor={v2.ink3}
        cursorColor={theme.colors.primary}
        {...amountFocus}
        style={[
          BRAND_TYPE.rowEntry,
          TABULAR_DIGITS,
          styles.input,
          {
            color: isUnreadable ? financial.overBudget : theme.colors.onSurface,
          },
        ]}
      />
      <Text
        importantForAccessibility="no"
        style={[BRAND_TYPE.rowEntry, styles.symbol, muted]}
      >
        {symbol}
      </Text>
    </View>
  );

  return (
    <View ref={card} style={styles.row}>
      {isLinked ? (
        <View style={styles.line}>
          <View style={styles.grow}>
            <Text numberOfLines={1} style={styles.name}>
              {row.label}
            </Text>
            {/* A fixed side: a small tag, not a control. */}
            <View
              style={[
                styles.sideTag,
                { backgroundColor: isOwed ? v2.overWash : v2.accentWash },
              ]}
            >
              <Text
                style={[
                  LEGEND_LABEL,
                  { color: isOwed ? financial.overBudget : v2.accentInk },
                ]}
              >
                {t(`home.reconcile.accounts.${row.side}`)}
              </Text>
            </View>
          </View>
          {amount}
          <RemoveButton
            onRemove={onRemove}
            id={row.id}
            label={t("home.reconcile.accounts.remove", { name })}
          />
        </View>
      ) : (
        <>
          <View style={styles.line}>
            <View style={styles.grow}>
              <SheetTextField
                label={t("home.reconcile.accounts.accountName")}
                placeholder={t("home.reconcile.accounts.accountName")}
                value={row.label}
                onChangeText={(label) => onChange({ label })}
                maxLength={ACCOUNT_NAME_MAX_LENGTH}
                autoFocus={autoFocus}
                onFocus={focus}
                onBlur={() => reveal(null)}
              />
            </View>
            <RemoveButton
              onRemove={onRemove}
              id={row.id}
              label={t("home.reconcile.accounts.remove", { name })}
            />
          </View>
          <SegmentedPicker<RowSide>
            value={row.side}
            onValueChange={(side) => onChange({ side })}
            accessibilityLabel={t("home.reconcile.accounts.side", { name })}
            buttons={[
              { value: "own", label: t("home.reconcile.accounts.own") },
              { value: "owe", label: t("home.reconcile.accounts.owe") },
            ]}
          />
          <View style={styles.line}>
            <Text
              style={[styles.name, styles.grow]}
              importantForAccessibility="no"
            >
              {t("home.reconcile.accounts.amount")}
            </Text>
            {amount}
          </View>
        </>
      )}
      {isUnreadable && (
        <FieldError visible>
          {t("home.reconcile.accounts.invalidAmount")}
        </FieldError>
      )}
      {isLinked && isOwed && (
        <Text style={[LEGEND_LABEL, muted]} textBreakStrategy="balanced">
          {t("home.reconcile.accounts.cardCaption")}
        </Text>
      )}
    </View>
  );
}

function RemoveButton({
  onRemove,
  id,
  label,
}: {
  onRemove: () => void;
  id: number;
  label: string;
}) {
  return (
    <IconButton
      icon="close"
      size={18}
      onPress={onRemove}
      style={[styles.remove, TOUCH_BOX]}
      accessibilityLabel={label}
      testID={`reconcile-remove-${id}`}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    minHeight: SHEET.rowHeight,
    justifyContent: "center",
  },
  line: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  grow: { flex: 1, gap: SPACING.xxs },
  name: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  sideTag: {
    alignSelf: "flex-start",
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 1,
  },
  amount: { flexDirection: "row", alignItems: "center", gap: SPACING.xs },
  input: {
    minWidth: 96,
    textAlign: "right",
    padding: 0,
    minHeight: TOUCH_TARGET,
  },
  symbol: { minWidth: 30 },
  remove: { margin: 0 },
});
