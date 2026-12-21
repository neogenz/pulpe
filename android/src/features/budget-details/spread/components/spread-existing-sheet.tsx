import type { BudgetLine, SupportedCurrency } from "pulpe-shared";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { FieldError } from "@/core/ui/field-error";
import { HeroAmount } from "@/core/ui/hero-amount";
import { FormModal } from "@/core/ui/sheet";
import { SheetCaption } from "@/core/ui/sheet-parts";
import { SPACING } from "@/core/ui/theme";
import { refetchStaleNetWorth } from "@/features/net-worth/net-worth-queries";
import { useEffectContext } from "@/features/net-worth/use-effect-context";

import {
  effectBlockFor,
  ImpactBlock,
} from "../../components/impact-confirm-sheet";
import { effectOf, lineItem, type MonthLedger } from "../../month-impact";

import { useSpreadExistingLine } from "../spread-queries";
import {
  DEFAULT_SPREAD_LENGTH,
  selectedPeriods,
  type SpreadPeriod,
  spreadTranches,
  spreadWindow,
  spreadWindowProblem,
} from "../spread-window";

import { SpreadFormSection } from "./spread-form-section";

/** Spreading over one month would be a no-op, so the endpoint refuses it. */
const MINIMUM_MONTHS = 2;

interface SpreadExistingSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  line: BudgetLine;
  anchor: SpreadPeriod;
  currency: SupportedCurrency;
  /** The whole month, to say what the share left in it does to the disponible. */
  month: MonthLedger;
  onSpread: () => void;
}

/**
 * Spreading a forecast that already exists redistributes its own total: the
 * months chosen here each take a share, and the original disappears into them.
 * There is no amount to type — the server reads it, and only it can guarantee
 * the shares add back up to what was there.
 */
export function SpreadExistingSheet({
  isVisible,
  onDismiss,
  line,
  anchor,
  currency,
  month,
  onSpread,
}: SpreadExistingSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const spread = useSpreadExistingLine();
  const [length, setLength] = useState(DEFAULT_SPREAD_LENGTH);
  const [deselected, setDeselected] = useState<string[]>([]);
  const cells = spreadWindow(anchor, length, deselected);
  const problem = spreadWindowProblem(cells, MINIMUM_MONTHS);
  const effectContext = useEffectContext();
  // A pointing only marks the accounts stale and this sheet stays mounted: reread when it opens.
  useEffect(() => {
    if (isVisible) void refetchStaleNetWorth();
  }, [isVisible]);
  // This month keeps its share of the total, or nothing if it is left out.
  const periods = selectedPeriods(cells);
  const tranches = spreadTranches("total", line.amount, periods.length);
  const share = periods.findIndex(
    ({ year, month: m }) => year === anchor.year && m === anchor.month,
  );
  const effect =
    problem === null
      ? effectOf(
          month,
          effectContext,
          lineItem(line),
          share < 0
            ? null
            : { ...lineItem(line), amount: tranches[share] ?? 0 },
        )
      : null;

  // « … chacun » only holds when they are equal: the leftover cents go to the
  // first shares, and the grid above already prints each one.
  const following = tranches.filter((_, index) => index !== share);
  const note =
    following.length > 0 && following.every((part) => part === following[0])
      ? t("budgets.actions.spread.followingNote", {
          count: following.length,
          amount: formatAmount(following[0], currency),
        })
      : undefined;

  function submit() {
    if (problem !== null) return;
    spread.mutate(
      { budgetLineId: line.id, periods: selectedPeriods(cells) },
      {
        onSuccess: () => {
          hapticSuccess();
          onSpread();
        },
      },
    );
  }

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      isBusy={spread.isPending}
      title={t(
        line.kind === "saving"
          ? "budgets.actions.spread.existingTitleSaving"
          : "budgets.actions.spread.existingTitle",
      )}
      // The month grid is a dozen rows on a long spread, and the button that
      // dissolves this forecast into them sits below it.
      footer={
        <>
          {spread.isError && (
            <FieldError visible>{t("budgets.actions.spread.error")}</FieldError>
          )}

          <ActionButton
            onPress={submit}
            disabled={problem !== null || spread.isPending}
            loading={spread.isPending}
          >
            {t("budgets.actions.spread.submitExisting", {
              count: periods.length,
            })}
          </ActionButton>
        </>
      }
    >
      <View style={styles.hero}>
        <Text
          variant="labelLarge"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {`${line.name} · ${t("vocabulary.recurrence.one_off").toLocaleLowerCase(locale)}`}
        </Text>
        <HeroAmount value={line.amount} currency={currency} size="entry" />
        <SheetCaption style={styles.caption}>
          {t("budgets.actions.spread.existingCaption")}
        </SheetCaption>
      </View>

      <SpreadFormSection
        cells={cells}
        mode="total"
        amount={line.amount}
        currency={currency}
        minimumMonths={MINIMUM_MONTHS}
        onChangeLength={setLength}
        onToggleMonth={(key) =>
          setDeselected((current) =>
            current.includes(key)
              ? current.filter((other) => other !== key)
              : [...current, key],
          )
        }
      />

      {effect !== null && (
        <ImpactBlock
          {...effectBlockFor(t, effect, currency, line.kind, note)}
          currency={currency}
        />
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  hero: { gap: SPACING.xs, alignItems: "center" },
  caption: { textAlign: "center" },
});
