import type { SupportedCurrency, Transaction } from "pulpe-shared";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";

import { movementPlace } from "../home-presentation";
import { PointRow } from "./point-row";

interface MovementRowProps {
  transaction: Transaction;
  lineName: string | undefined;
  currency: SupportedCurrency;
  isSyncing: boolean;
  hasChevron?: boolean;
  onToggle: () => void;
  onOpen: () => void;
}

/** A movement on the home and on the Mouvements page: the same row, the same words. */
export function MovementRow({
  transaction,
  lineName,
  currency,
  isSyncing,
  hasChevron,
  onToggle,
  onOpen,
}: MovementRowProps) {
  const { t } = useTranslation();
  // A free expense or income says so in a pill; a saving names itself. The tick
  // already says « pointé », so the subtitle never repeats it.
  const isUnplanned = lineName === undefined && transaction.kind !== "saving";

  return (
    <PointRow
      title={transaction.name}
      subtitle={
        isUnplanned ? undefined : movementPlace(t, transaction.kind, lineName)
      }
      badge={isUnplanned ? t("budgets.detail.row.unplanned") : undefined}
      amount={formatAmount(transaction.amount, currency)}
      amountLabel={formatCurrency(transaction.amount, currency)}
      isIncome={transaction.kind === "income"}
      isPointed={transaction.checkedAt !== null}
      isSyncing={isSyncing}
      hasChevron={hasChevron}
      onToggle={onToggle}
      onOpen={onOpen}
    />
  );
}
