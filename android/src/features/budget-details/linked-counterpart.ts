import type { Asset, BudgetLine } from "pulpe-shared";

export interface LinkedCounterpart {
  labelKey:
    | "netWorth.link.drawnFrom"
    | "netWorth.link.oweLabel"
    | "netWorth.link.ownLabel";
  name: string;
}

/** « Versée sur · Pilier 3a »: the Mon patrimoine account a forecast moves money to or from. */
export function linkedCounterpart(
  line: Pick<BudgetLine, "kind" | "assetId">,
  assets: readonly Pick<Asset, "id" | "name" | "direction">[],
): LinkedCounterpart | null {
  const asset = assets.find((candidate) => candidate.id === line.assetId);
  if (asset === undefined) return null;
  if (line.kind === "income") {
    return { labelKey: "netWorth.link.drawnFrom", name: asset.name };
  }
  return {
    labelKey:
      asset.direction === "owe"
        ? "netWorth.link.oweLabel"
        : "netWorth.link.ownLabel",
    name: asset.name,
  };
}
