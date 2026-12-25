import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { SupportedCurrency } from "pulpe-shared";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import {
  capitalizeFirst,
  formatMonthName,
  formatMonthShort,
} from "@/core/ui/date-format";
import { FieldError } from "@/core/ui/field-error";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { FormCard, FormRow, SheetCaption } from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  EMPHASIS,
  ICON_SIZE,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
} from "@/core/ui/theme";

import {
  MAX_SPREAD_MONTHS,
  type SpreadMode,
  type SpreadMonthCell,
  spreadCounterpart,
  spreadTranches,
  spreadWindowProblem,
} from "../spread-window";

const MODES: SpreadMode[] = ["total", "perMonth"];
const GRID_COLUMNS = 4;
/** The round − and + of the boards: 32 drawn, the target widened to 48. */
const STEP_BUTTON = 32;
const STEP_SLOP = (48 - STEP_BUTTON) / 2;

interface SpreadFormSectionProps {
  cells: SpreadMonthCell[];
  mode: SpreadMode;
  amount: number | null;
  currency: SupportedCurrency;
  minimumMonths: number;
  /** Absent when spreading an existing line: its total is known and its month stays in. */
  onChangeMode?: (mode: SpreadMode) => void;
  onChangeLength: (length: number) => void;
  onToggleMonth: (key: string) => void;
}

/** `nov. 26`: a month in the few letters of a grid cell. */
function cellLabel(cell: SpreadMonthCell, locale: string): string {
  const year = String(cell.year % 100).padStart(2, "0");
  return `${formatMonthShort(cell.month, cell.year, locale)} ${year}`;
}

function Stepper({
  value,
  lessLabel,
  moreLabel,
  canLess,
  canMore,
  onLess,
  onMore,
}: {
  value?: string;
  lessLabel: string;
  moreLabel: string;
  canLess: boolean;
  canMore: boolean;
  onLess: () => void;
  onMore: () => void;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const button = (
    icon: "minus" | "plus",
    label: string,
    isEnabled: boolean,
    onPress: () => void,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !isEnabled }}
      android_ripple={ripple}
      disabled={!isEnabled}
      onPress={onPress}
      hitSlop={STEP_SLOP}
      style={[
        styles.stepButton,
        { backgroundColor: v2.sunk },
        !isEnabled && styles.stepDisabled,
      ]}
    >
      <MaterialCommunityIcons
        name={icon}
        size={ICON_SIZE.md}
        color={theme.colors.onSurface}
      />
    </Pressable>
  );

  return (
    <View style={styles.stepper}>
      {button("minus", lessLabel, canLess, onLess)}
      {value !== undefined && (
        <Text
          style={[
            BRAND_TYPE.rowEntry,
            styles.stepValue,
            { color: theme.colors.onSurface },
          ]}
        >
          {value}
        </Text>
      )}
      {button("plus", moreLabel, canMore, onMore)}
    </View>
  );
}

/**
 * The window a spread covers, and what each of its months will carry.
 *
 * The amounts shown here are the amounts that get written: `total` runs through
 * the same splitter the server uses, so the preview cannot drift from the
 * result. Tapping a month out is what makes "January through June, but not
 * March" sayable.
 */
export function SpreadFormSection({
  cells,
  mode,
  amount,
  currency,
  minimumMonths,
  onChangeMode,
  onChangeLength,
  onToggleMonth,
}: SpreadFormSectionProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const { locale, t } = useTranslation();
  const selectedCount = cells.filter((cell) => cell.isSelected).length;
  const problem = spreadWindowProblem(cells, minimumMonths);
  const counterpart =
    amount === null ? 0 : spreadCounterpart(mode, amount, selectedCount);
  const tranches =
    amount === null ? [] : spreadTranches(mode, amount, selectedCount);
  const first = cells[0];
  const last = cells[cells.length - 1];
  const isCreating = onChangeMode !== undefined;
  const monthName = (cell: SpreadMonthCell) =>
    formatMonthName(cell.month, cell.year, locale);
  const withYear = (cell: SpreadMonthCell) => `${monthName(cell)} ${cell.year}`;
  const stepper = (value?: string) => (
    <Stepper
      value={value}
      lessLabel={t("budgets.actions.spread.lessMonth")}
      moreLabel={t("budgets.actions.spread.moreMonth")}
      canLess={cells.length > minimumMonths}
      canMore={cells.length < MAX_SPREAD_MONTHS}
      onLess={() => onChangeLength(cells.length - 1)}
      onMore={() => onChangeLength(cells.length + 1)}
    />
  );
  let trancheIndex = 0;

  return (
    <View style={styles.section}>
      {isCreating && (
        <SegmentedPicker
          value={mode}
          onValueChange={onChangeMode}
          buttons={MODES.map((value) => ({
            value,
            label: t(`budgets.actions.spread.mode.${value}`),
          }))}
        />
      )}

      {isCreating ? (
        <FormCard>
          <FormRow
            label={t("budgets.actions.spread.monthsRow")}
            trailing={stepper(String(cells.length))}
          />
          <FormRow
            label={t(
              `budgets.actions.spread.counterpartRow.${mode === "total" ? "perMonth" : "total"}`,
            )}
            trailing={
              <Text
                style={[
                  BRAND_TYPE.rowEntry,
                  TABULAR_DIGITS,
                  { color: theme.colors.onSurface },
                ]}
              >
                {formatAmount(counterpart, currency)}
              </Text>
            }
          />
        </FormCard>
      ) : (
        <FormCard>
          <FormRow
            label={t("budgets.actions.spread.from")}
            value={first === undefined ? undefined : withYear(first)}
            trailing={
              <MaterialCommunityIcons
                name="lock-outline"
                size={ICON_SIZE.md}
                color={v2.ink3}
                importantForAccessibility="no"
              />
            }
          />
          <FormRow
            label={t("budgets.actions.spread.to")}
            value={last === undefined ? undefined : withYear(last)}
            valueColor={theme.colors.onSurface}
            trailing={stepper()}
          />
        </FormCard>
      )}

      {isCreating && first !== undefined && last !== undefined && (
        <SheetCaption>
          {t("budgets.actions.spread.rangeCaption", {
            from: monthName(first),
            to: monthName(last),
          })}
        </SheetCaption>
      )}

      <View style={styles.gridBlock}>
        {!isCreating && (
          <Text
            style={[styles.gridLabel, { color: theme.colors.onSurfaceVariant }]}
          >
            {t("budgets.actions.spread.gridLabel", {
              count: selectedCount,
              amount: formatAmount(counterpart, currency),
            })}
          </Text>
        )}
        <View style={styles.grid}>
          {cells.map((cell, index) => {
            const isLocked = !isCreating && index === 0;
            const share = cell.isSelected
              ? tranches[trancheIndex++]
              : undefined;
            return (
              <Pressable
                key={cell.key}
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: cell.isSelected,
                  disabled: isLocked,
                }}
                disabled={isLocked}
                // « nov. 26 » is heard as the 26th of November.
                accessibilityLabel={[
                  `${formatMonthName(cell.month, cell.year, locale)} ${cell.year}`,
                  ...(share === undefined
                    ? []
                    : [formatCurrency(share, currency)]),
                ].join(", ")}
                android_ripple={ripple}
                onPress={() => onToggleMonth(cell.key)}
                style={[
                  styles.cell,
                  cell.isSelected
                    ? {
                        backgroundColor: v2.accentWash,
                        borderColor: theme.colors.primary,
                        borderWidth: 1.5,
                      }
                    : {
                        backgroundColor: theme.colors.surface,
                        borderColor: v2.line2,
                        borderWidth: 1,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.cellMonth,
                    {
                      color: cell.isSelected
                        ? v2.accentInk
                        : theme.colors.onSurfaceVariant,
                    },
                  ]}
                >
                  {cellLabel(cell, locale)}
                </Text>
                {share !== undefined && (
                  <Text
                    // Shrinks rather than breaking the number, as in the grid of Budgets.
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[
                      BRAND_TYPE.gridFigure,
                      TABULAR_DIGITS,
                      styles.cellAmount,
                      { color: v2.accentInk },
                    ]}
                  >
                    {formatAmount(share, currency)}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
        {problem === null ? (
          <SheetCaption>
            {isCreating || first === undefined
              ? t("budgets.actions.spread.gridHint")
              : t("budgets.actions.spread.gridHintLocked", {
                  month: capitalizeFirst(monthName(first), locale),
                })}
          </SheetCaption>
        ) : (
          <FieldError visible>
            {t(`budgets.actions.spread.problem.${problem.kind}`, {
              count: problem.count,
            })}
          </FieldError>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm + SPACING.xs },
  stepper: { flexDirection: "row", alignItems: "center", gap: SPACING.sm + 2 },
  stepButton: {
    width: STEP_BUTTON,
    height: STEP_BUTTON,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDisabled: { opacity: EMPHASIS.disabled },
  stepValue: { minWidth: 18, textAlign: "center" },
  gridBlock: { gap: SPACING.sm },
  gridLabel: { fontSize: 13, fontWeight: "600", paddingLeft: SPACING.xs },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  // Four to a row, each as wide as the others once the gaps are taken out.
  cell: {
    width: `${100 / GRID_COLUMNS - 3}%`,
    flexGrow: 1,
    minHeight: 54,
    borderRadius: RADIUS.field,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    paddingHorizontal: SPACING.xxs,
    overflow: "hidden",
  },
  cellMonth: { fontSize: 13, fontWeight: "600", textAlign: "center" },
  cellAmount: { fontSize: 15, lineHeight: 20 },
});
