import type { SupportedCurrency } from "pulpe-shared";
import { View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { Amount } from "@/core/ui/amount";
import { formatAmount } from "@/core/ui/amount-format";
import { InlineQueryError } from "@/core/ui/inline-query-error";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { SectionHeader } from "@/core/ui/section-header";
import { StateChip } from "@/core/ui/state-chip";
import { SPACING } from "@/core/ui/theme";

import type { UpcomingItem } from "../goal-presentation";
import { GoalWithdrawalRow } from "./goal-withdrawal-row";

interface GoalUpcomingProps {
  /** « À venir » by default; « Historique » for the closed months. */
  title: string;
  items: UpcomingItem[];
  /** The figure beside the title: what the rows add up to. */
  total: number | null;
  testID: string;
  currency: SupportedCurrency;
  /** The withdrawals could not load: the list may be missing some. */
  hasWithdrawalsFailed: boolean;
  onRetry: () => void;
  /** A run that holds an amount opens the page that edits it. */
  onOpenRun?: () => void;
}

/**
 * « À venir » and « Historique » — `GoalUpcomingSection.swift`: runs of months
 * and the withdrawals still to come, on one line of time.
 */
export function GoalUpcoming({
  title,
  total,
  testID,
  items,
  currency,
  hasWithdrawalsFailed,
  onRetry,
  onOpenRun,
}: GoalUpcomingProps) {
  const theme = useTheme();
  const { t } = useTranslation();

  if (items.length === 0 && !hasWithdrawalsFailed) return null;

  return (
    <View style={{ gap: SPACING.sm }} testID={testID}>
      <SectionHeader
        title={title}
        total={total === null ? undefined : formatAmount(total, currency)}
      />
      {items.length > 0 && (
        <LedgerCard dividerInset={SPACING.md}>
          {items.map((item) =>
            item.kind === "months" ? (
              <LedgerRow
                key={item.id}
                title={item.run.title}
                subtitle={item.run.subtitle}
                hasChevron={onOpenRun !== undefined && item.run.amount !== null}
                onPress={item.run.amount === null ? undefined : onOpenRun}
                trailing={
                  item.run.amount === null ? (
                    <StateChip tint={theme.colors.onSurfaceVariant}>
                      {t("goals.detail.nothingPlanned")}
                    </StateChip>
                  ) : (
                    <Amount size="row">
                      {formatAmount(item.run.amount, currency)}
                    </Amount>
                  )
                }
              />
            ) : (
              <GoalWithdrawalRow
                key={item.id}
                name={item.name}
                subtitle={item.subtitle}
                amount={item.amount}
                currency={currency}
                budgetId={item.budgetId}
              />
            ),
          )}
        </LedgerCard>
      )}
      {hasWithdrawalsFailed && (
        <InlineQueryError
          message={t("goals.withdrawals.loadError")}
          onRetry={onRetry}
        />
      )}
    </View>
  );
}
