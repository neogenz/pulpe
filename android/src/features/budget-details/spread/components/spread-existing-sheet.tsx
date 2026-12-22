import type { BudgetLine, SupportedCurrency } from "pulpe-shared";
import { useEffect, useState } from "react";
import { Button, Text, useTheme } from "react-native-paper";

import { hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { formatCurrency } from "@/core/ui/amount-format";
import { FormModal } from "@/core/ui/sheet";
import { FieldError } from "@/core/ui/field-error";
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
  const { t } = useTranslation();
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
      title={t("budgets.actions.spread.existingTitle", { name: line.name })}
      // The month grid is a dozen rows on a long spread, and the button that
      // dissolves this forecast into them sits below it.
      footer={
        <>
          {spread.isError && (
            <FieldError visible>{t("budgets.actions.spread.error")}</FieldError>
          )}

          <Button
            mode="contained"
            onPress={submit}
            disabled={problem !== null || spread.isPending}
            loading={spread.isPending}
          >
            {t("budgets.mutations.spread")}
          </Button>
        </>
      }
    >
      <Text
        variant="bodyMedium"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t("budgets.actions.spread.existingDescription", {
          amount: formatCurrency(line.amount, currency),
        })}
      </Text>

      {effect !== null && (
        <ImpactBlock
          {...effectBlockFor(t, effect, currency, line.kind)}
          currency={currency}
        />
      )}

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
    </FormModal>
  );
}
