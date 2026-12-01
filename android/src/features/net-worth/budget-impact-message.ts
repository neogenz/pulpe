import type { AssetBudgetImpact, SupportedCurrency } from "pulpe-shared";

import { formatAdaptiveAmount } from "@/core/ui/amount-format";
import { formatMonthName } from "@/core/ui/date-format";
import { availableOfTitle } from "@/features/budget-details/components/impact-confirm-sheet";
import { elidesMonth } from "@/features/budget-details/month-period";

type Translate = Parameters<typeof availableOfTitle>[0];

interface BudgetImpactMessageOptions {
  /** True when the movements leave the budget, false when they come back. */
  leaving: boolean;
  /** The account that stops being the default one, when it does. */
  defaultAccountName?: string;
  currency: SupportedCurrency;
  locale: string;
  t: Translate;
}

/**
 * The announcement before an account changes side or is deleted, one sentence
 * per line, from the figures of the server's dry run. Meant for
 * `movementCount > 0`: a count of 0 saves without announcing.
 */
export function budgetImpactMessage(
  impact: AssetBudgetImpact,
  {
    leaving,
    defaultAccountName,
    currency,
    locale,
    t,
  }: BudgetImpactMessageOptions,
): string {
  const { firstMonth, lastMonth, currentMonth, available } = impact;
  // A month of another year carries it, so « septembre 2025 » is not read as this year's.
  const named = (period: { month: number; year: number }) => {
    const name = formatMonthName(period.month, period.year, locale);
    return {
      name,
      label:
        period.year === currentMonth.year ? name : `${name} ${period.year}`,
    };
  };

  // Without a budget this month the server still sends the months, but the announcement gives the count alone.
  let where = "";
  if (available !== null && firstMonth !== null && lastMonth !== null) {
    const isSingleMonth =
      firstMonth.month === lastMonth.month &&
      firstMonth.year === lastMonth.year;
    const from = named(firstMonth);
    const phrase = (kind: "from" | "only") =>
      t(
        `netWorth.budgetImpact.${kind}${elidesMonth(from.name) ? "Elided" : ""}`,
        { month: from.label },
      );
    where = ` ${
      isSingleMonth
        ? phrase("only")
        : t("netWorth.budgetImpact.span", {
            from: phrase("from"),
            to: named(lastMonth).label,
          })
    }`;
  }

  const lines = [
    t(`netWorth.budgetImpact.${leaving ? "leaving" : "returning"}`, {
      count: impact.movementCount,
      where,
    }),
  ];

  if (available !== null) {
    const title = availableOfTitle(
      t,
      formatMonthName(currentMonth.month, currentMonth.year, locale),
    );
    lines.push(
      available.before === available.after
        ? t("netWorth.budgetImpact.unchanged", { title })
        : t("netWorth.budgetImpact.moves", {
            title,
            before: formatAdaptiveAmount(available.before, currency),
            after: formatAdaptiveAmount(available.after, currency),
          }),
    );
  }

  if (defaultAccountName !== undefined) {
    lines.push(
      `${t("netWorth.form.separatedDefaultWarning", { name: defaultAccountName })}.`,
    );
  }
  return lines.join("\n");
}
