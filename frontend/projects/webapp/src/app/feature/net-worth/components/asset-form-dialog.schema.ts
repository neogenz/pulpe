import {
  assetCreateSchema,
  bankBalance,
  bankBreakdown,
  toCents,
  assetUpdateSchema,
  isAccountOffered,
  offersBudgetFunding,
  type AccountListRequest,
  type Asset,
  type AssetCategory,
  type AssetDirection,
  type SideAccount,
  type SupportedCurrency,
} from 'pulpe-shared';
import type { CategoryChoice } from '@core/asset/asset-category';
import type {
  AssetCreateRequest,
  AssetEditRequest,
} from '../services/net-worth-store';

export interface AssetFormValue {
  name: string;
  direction: AssetDirection;
  /** An existing Type id, `NEW_CATEGORY_PREFIX` + a suggestion, or `OTHER_TYPE_KEY`. */
  categoryKey: string;
  /** The name typed after picking « Autre type… ». */
  typeName: string;
  currency: SupportedCurrency;
  /** Always a magnitude; `isOverdraft` carries the sign of an account. */
  value: number | null;
  isOverdraft: boolean;
  /** « Compter dans mon budget du mois »: off sets the account apart from the budget. */
  countedInBudget: boolean;
  /** « Cet argent est sur un de tes comptes ? »: the budget account the money comes from, `null` for « Non ». */
  fundedFromAssetId: string | null;
  /** « Son argent est sur »: the budget account that holds a separated account's money, `null` for « Aucun ». */
  holdingAccountId: string | null;
  /** « Cet argent compte-t-il déjà dans ton budget ? »: `null` until the person answers, no default. */
  fundedFromBudget: boolean | null;
}

export const NEW_CATEGORY_PREFIX = 'new:';
export const OTHER_TYPE_KEY = 'other';
export const MAX_TYPE_NAME_LENGTH = 30;

/** Translation keys under `netWorth.starter` / `netWorth.starterDebt`. */
export const STARTER_TYPE_KEYS: Record<AssetDirection, readonly string[]> = {
  own: [
    'netWorth.starter.accounts',
    'netWorth.starter.savings',
    'netWorth.starter.investments',
    'netWorth.starter.cash',
    'netWorth.starter.valuables',
    'netWorth.starter.property',
  ],
  owe: [
    'netWorth.starterDebt.loan',
    'netWorth.starterDebt.mortgage',
    'netWorth.starterDebt.leasing',
    'netWorth.starterDebt.card',
  ],
};

export interface TypeOptions {
  /** Types an element of this direction already uses, most used first. */
  used: AssetCategory[];
  /** Suggested names for this direction that no listed Type carries. */
  suggestions: string[];
}

/** A Type has no direction of its own: it shows where its elements are. */
export function typeOptionsFor(
  direction: AssetDirection,
  categories: readonly AssetCategory[],
  assets: readonly Asset[],
  starterNames: readonly string[],
): TypeOptions {
  const uses = new Map<string, number>();
  for (const asset of assets) {
    if (asset.direction !== direction) continue;
    uses.set(asset.categoryId, (uses.get(asset.categoryId) ?? 0) + 1);
  }
  const used = categories
    .filter((category) => uses.has(category.id))
    .sort((a, b) => uses.get(b.id)! - uses.get(a.id)!);
  const taken = new Set(used.map((category) => category.name.toLowerCase()));
  return {
    used,
    suggestions: starterNames.filter((name) => !taken.has(name.toLowerCase())),
  };
}

/** The most used Type of the direction, or its first suggestion. */
export function defaultCategoryKey({ used, suggestions }: TypeOptions): string {
  return used[0]?.id ?? NEW_CATEGORY_PREFIX + suggestions[0];
}

const assetCreateWithoutCategorySchema = assetCreateSchema.omit({
  categoryId: true,
});

function toCategoryChoice(value: AssetFormValue): CategoryChoice {
  if (value.categoryKey === OTHER_TYPE_KEY) return { name: value.typeName };
  return value.categoryKey.startsWith(NEW_CATEGORY_PREFIX)
    ? { name: value.categoryKey.slice(NEW_CATEGORY_PREFIX.length) }
    : { id: value.categoryKey };
}

// Only an account I own can be overdrawn; a debt is never negative.
export function signedValue(value: AssetFormValue): number {
  const magnitude = value.value ?? 0;
  return value.direction === 'own' && value.isOverdraft && magnitude !== 0
    ? -magnitude
    : magnitude;
}

/** The list of accounts the new account's money can come from (CA11, CA13). */
export function creationSourceRequest(
  value: AssetFormValue,
): AccountListRequest {
  return {
    list: 'creationSource',
    currency: value.currency,
    direction: value.direction,
    separatedFromBudget: !value.countedInBudget,
    value: signedValue(value),
  };
}

/** The budget accounts a separated account's money can be on (PUL-388). */
export function holdingAccountRequest(
  value: AssetFormValue,
  original: Asset | null,
): AccountListRequest {
  return original
    ? {
        list: 'holdingAccount',
        accountId: original.id,
        currency: value.currency,
        selectedId: original.holdingAccountId,
      }
    : { list: 'holdingAccount', currency: value.currency };
}

/** The source the money comes from, while the list still offers it (see `buildAssetCreate`). */
export function offeredFundedFromId(
  value: AssetFormValue,
  accounts: readonly SideAccount[],
): string | undefined {
  return value.fundedFromAssetId !== null &&
    isAccountOffered(
      accounts,
      creationSourceRequest(value),
      value.fundedFromAssetId,
    )
    ? value.fundedFromAssetId
    : undefined;
}

/** « Cet argent compte-t-il déjà dans ton budget ? » is shown for this form. */
export function asksBudgetFunding(
  value: AssetFormValue,
  accounts: readonly SideAccount[],
  baseCurrency: SupportedCurrency,
): boolean {
  return offersBudgetFunding({
    fundedFromAssetId: offeredFundedFromId(value, accounts),
    currency: value.currency,
    baseCurrency,
  });
}

/** The question is shown and still has no answer: « Ajouter » waits. */
export function needsBudgetFundingAnswer(
  value: AssetFormValue,
  accounts: readonly SideAccount[],
  baseCurrency: SupportedCurrency,
): boolean {
  return (
    value.fundedFromBudget === null &&
    asksBudgetFunding(value, accounts, baseCurrency)
  );
}

/**
 * `fundedFromAssetId` only goes out while the source is still offered: a value
 * passed to 0, a debt, an account put back in the budget or another currency
 * since the choice send nothing, so the server never refuses a stale choice.
 */
export function buildAssetCreate(
  value: AssetFormValue,
  accounts: readonly SideAccount[] = [],
  baseCurrency: SupportedCurrency = value.currency,
): AssetCreateRequest {
  const fundedFromAssetId = offeredFundedFromId(value, accounts);
  const holdingAccountId =
    value.holdingAccountId !== null &&
    value.direction === 'own' &&
    !value.countedInBudget &&
    isAccountOffered(
      accounts,
      holdingAccountRequest(value, null),
      value.holdingAccountId,
    )
      ? value.holdingAccountId
      : undefined;
  const fundedFromBudget = asksBudgetFunding(value, accounts, baseCurrency)
    ? (value.fundedFromBudget ?? undefined)
    : undefined;
  return {
    asset: assetCreateWithoutCategorySchema.parse({
      name: value.name,
      currency: value.currency,
      direction: value.direction,
      value: signedValue(value),
      separatedFromBudget: !value.countedInBudget,
      ...(fundedFromAssetId && { fundedFromAssetId }),
      ...(holdingAccountId && { holdingAccountId }),
      ...(fundedFromBudget !== undefined && { fundedFromBudget }),
    }),
    category: toCategoryChoice(value),
  };
}

/**
 * Only what changed: the name and the Type go in a patch, the value in a new
 * snapshot. Direction and currency are fixed at creation.
 */
export function buildAssetEdit(
  value: AssetFormValue,
  original: Asset,
  held: readonly Asset[] = [],
): AssetEditRequest {
  const edit: AssetEditRequest = {};
  const name = value.name.trim();
  const separatedFromBudget = !value.countedInBudget;
  const updates = {
    ...(name !== original.name && { name }),
    ...(separatedFromBudget !== original.separatedFromBudget && {
      separatedFromBudget,
    }),
    // Back in the budget, the database clears the link by itself.
    ...(separatedFromBudget &&
      value.holdingAccountId !== (original.holdingAccountId ?? null) && {
        holdingAccountId: value.holdingAccountId,
      }),
  };
  if (Object.keys(updates).length > 0) {
    edit.updates = assetUpdateSchema.parse(updates);
  }
  if (value.categoryKey !== original.categoryId) {
    edit.category = toCategoryChoice(value);
  }
  const signed = signedValue(value);
  // Switching apart turns the field to the account's own value; the bank's total
  // typed back would count the held accounts twice, so no value is recorded.
  if (separatedFromBudget && signed === bankBalance(original, held)) {
    return edit;
  }
  // The typed value is the bank's: what the separated accounts hold is not the
  // budget's. Switched apart in this edit, the account holds nothing anymore.
  const recorded =
    held.length > 0 && !separatedFromBudget
      ? bankBreakdown({
          totalCents: toCents(signed),
          realizedBalance: 0,
          chosen: held,
        }).forBudget
      : signed;
  if (recorded !== original.latestValue) edit.value = recorded;
  return edit;
}
