import type { Asset, SupportedCurrency } from "pulpe-shared";

import { useTranslation } from "@/core/i18n/locale-store";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import { ImpactConfirmSheet } from "@/features/budget-details/components/impact-confirm-sheet";

import { budgetImpactMessage } from "../budget-impact-message";
import { useAssetBudgetImpact } from "../net-worth-queries";

/**
 * Asks before an element and its whole history of values are deleted. A
 * separated account with movements first announces their return to the budget,
 * and offers to archive instead (an archived one has nothing to archive).
 */
export function DeleteAssetDialog({
  asset,
  baseCurrency,
  onDismiss,
  onConfirm,
  onArchive,
}: {
  asset: Asset | null;
  baseCurrency: SupportedCurrency;
  onDismiss: () => void;
  onConfirm: (asset: Asset) => void;
  onArchive: (asset: Asset) => void;
}) {
  const { locale, t } = useTranslation();
  // Once deleted, the movements are on the budget side, as when the setting goes back to yes.
  const impact = useAssetBudgetImpact(
    asset?.separatedFromBudget === true ? asset.id : null,
    false,
  );
  const announces =
    asset !== null &&
    asset.separatedFromBudget &&
    (impact.isError || (impact.isSuccess && impact.data.movementCount > 0));
  const checkingMovements =
    asset?.separatedFromBudget === true && impact.isPending;

  if (announces) {
    return (
      <ImpactConfirmSheet
        isVisible
        onDismiss={onDismiss}
        title={t("netWorth.deleteTitle", { name: asset.name })}
        message={
          impact.isSuccess
            ? `${budgetImpactMessage(impact.data, {
                leaving: false,
                currency: baseCurrency,
                locale,
                t,
              })}\n${t("netWorth.deleteMessage")}`
            : undefined
        }
        currency={baseCurrency}
        isDestructive
        confirmLabel={t("common.delete")}
        onConfirm={() => {
          onConfirm(asset);
          onDismiss();
        }}
        confirmDisabled={!impact.isSuccess}
        error={impact.isError ? t("netWorth.form.impactError") : null}
        secondaryLabel={
          asset.archivedAt === null ? t("netWorth.archiveInstead") : undefined
        }
        onSecondary={() => {
          onArchive(asset);
          onDismiss();
        }}
      />
    );
  }

  return (
    <ConfirmAlert
      isVisible={asset !== null}
      onDismiss={onDismiss}
      title={t("netWorth.deleteTitle", { name: asset?.name ?? "" })}
      message={t("netWorth.deleteMessage")}
      confirmLabel={t("common.delete")}
      isDestructive
      confirmDisabled={checkingMovements}
      onConfirm={() => {
        if (asset !== null) onConfirm(asset);
        onDismiss();
      }}
    />
  );
}
