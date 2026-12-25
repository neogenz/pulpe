import {
  accountChoices,
  type AccountChoices,
  type Asset,
  assetCreateBody,
  type AssetCreate,
  type AssetDirection,
  type AssetFormDraft,
  creationSourceRequest,
  holdingAccountRequest,
  type SideAccount,
  type SupportedCurrency,
} from "pulpe-shared";

export {
  type AssetCategoryChoice,
  asksBudgetFunding,
  assetDraftFrom,
  assetEdit,
  budgetShare,
  choiceForName,
  defaultChoice,
  emptyAssetDraft,
  heldBy,
  isAssetDraftValid,
  needsBudgetFundingAnswer,
  signedValue,
  typeOptions,
  withCountsInBudget,
  withFundingSource,
} from "pulpe-shared";

/** Keys under `netWorth.starter.*`, translated where they are shown. */
export const STARTER_KEYS: Record<AssetDirection, readonly string[]> = {
  own: ["accounts", "savings", "investments", "cash", "valuables", "property"],
  owe: ["loan", "mortgage", "leasing", "creditCard"],
};

export function fundingChoices(
  accounts: readonly Asset[],
  draft: AssetFormDraft,
): AccountChoices<Asset> {
  return accountChoices(accounts, creationSourceRequest(draft));
}

export function holdingChoices(
  accounts: readonly Asset[],
  draft: AssetFormDraft,
  original?: Asset,
): AccountChoices<Asset> {
  return accountChoices(accounts, holdingAccountRequest(draft, original));
}

export function assetCreatePayload(
  draft: AssetFormDraft,
  categoryId: string,
  accounts: readonly SideAccount[],
  baseCurrency: SupportedCurrency,
): AssetCreate {
  return {
    ...assetCreateBody(accounts, draft, baseCurrency),
    categoryId,
    inPulpe: false,
  };
}
