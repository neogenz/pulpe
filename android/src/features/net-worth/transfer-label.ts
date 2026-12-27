import { type AssetHistoryTransfer, transferLabelKey } from "pulpe-shared";

import type { Translate } from "@/core/i18n/i18n";

/** « Virement vers Revolut », « Création d'Épargne ». */
export function transferLabelText(
  t: Translate,
  label: AssetHistoryTransfer["label"],
): string {
  return t(transferLabelKey(label), { name: label.name ?? "" });
}
