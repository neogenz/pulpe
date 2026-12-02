import {
  accountChoices,
  type AccountChoices,
  type Asset,
  type AssetCategory,
  type AssetCreate,
  type AssetDirection,
  isAccountOffered,
  type SideAccount,
  type SupportedCurrency,
} from "pulpe-shared";

/** A Type already on the server, or a name still to create. */
export type AssetCategoryChoice =
  | { kind: "existing"; id: string }
  | { kind: "starter"; name: string };

export interface AssetFormDraft {
  name: string;
  direction: AssetDirection;
  currency: SupportedCurrency;
  category: AssetCategoryChoice | null;
  /** Always a magnitude; `isOverdraft` carries the sign of an account. */
  amount: number | null;
  isOverdraft: boolean;
  /** « Compter dans mon budget du mois »: off sets the account apart from the budget. */
  countsInBudget: boolean;
  /** « Cet argent est sur un de tes comptes ? »: the budget account it comes from, `null` for « Non ». */
  fundedFromAssetId: string | null;
}

/** Keys under `netWorth.starter.*`, translated where they are shown. */
export const STARTER_KEYS: Record<AssetDirection, readonly string[]> = {
  own: ["accounts", "savings", "investments", "cash", "valuables", "property"],
  owe: ["loan", "mortgage", "leasing", "creditCard"],
};

export function emptyAssetDraft(currency: SupportedCurrency): AssetFormDraft {
  return {
    name: "",
    direction: "own",
    currency,
    category: null,
    amount: null,
    isOverdraft: false,
    countsInBudget: true,
    fundedFromAssetId: null,
  };
}

export function assetDraftFrom(asset: Asset): AssetFormDraft {
  return {
    name: asset.name,
    direction: asset.direction,
    currency: asset.currency,
    category: { kind: "existing", id: asset.categoryId },
    amount: Math.abs(asset.latestValue),
    isOverdraft: asset.direction === "own" && asset.latestValue < 0,
    countsInBudget: !asset.separatedFromBudget,
    fundedFromAssetId: null,
  };
}

export interface TypeOptions {
  /** Types an asset of this direction already uses, most used first. */
  used: AssetCategory[];
  /** Starter names that no listed Type carries. */
  suggestions: string[];
}

/** A Type has no direction of its own: it is offered where its assets are. */
export function typeOptions(
  direction: AssetDirection,
  categories: AssetCategory[],
  assets: Asset[],
  starters: string[],
): TypeOptions {
  const uses = new Map<string, number>();
  for (const asset of assets) {
    if (asset.direction === direction) {
      uses.set(asset.categoryId, (uses.get(asset.categoryId) ?? 0) + 1);
    }
  }
  const used = categories
    .map((category, order) => ({ category, order }))
    .filter(({ category }) => uses.has(category.id))
    .sort(
      (a, b) =>
        (uses.get(b.category.id) ?? 0) - (uses.get(a.category.id) ?? 0) ||
        a.order - b.order,
    )
    .map(({ category }) => category);
  const taken = new Set(used.map((category) => category.name.toLowerCase()));
  return {
    used,
    suggestions: starters.filter((name) => !taken.has(name.toLowerCase())),
  };
}

/** The most used Type of the direction, or its first suggestion. */
export function defaultChoice(
  options: TypeOptions,
): AssetCategoryChoice | null {
  const first = options.used[0];
  if (first !== undefined) return { kind: "existing", id: first.id };
  const starter = options.suggestions[0];
  return starter === undefined ? null : { kind: "starter", name: starter };
}

/**
 * A typed name resolves to the matching Type when there is one, hidden ones
 * included, so the server never sees a duplicate; a blank name is no choice.
 */
export function choiceForName(
  name: string,
  existing: AssetCategory[],
): AssetCategoryChoice | null {
  const trimmed = name.trim();
  if (trimmed === "") return null;
  const match = existing.find(
    (category) => category.name.toLowerCase() === trimmed.toLowerCase(),
  );
  return match === undefined
    ? { kind: "starter", name: trimmed }
    : { kind: "existing", id: match.id };
}

export function isAssetDraftValid(draft: AssetFormDraft): boolean {
  return (
    draft.name.trim() !== "" && draft.category !== null && draft.amount !== null
  );
}

/** A debt is what remains due, never negative; an account goes negative as an overdraft. */
export function signedValue(draft: AssetFormDraft): number | null {
  if (draft.amount === null) return null;
  return draft.direction === "own" && draft.isOverdraft
    ? -draft.amount
    : draft.amount;
}

function fundingRequest(draft: AssetFormDraft) {
  return {
    list: "creationSource" as const,
    currency: draft.currency,
    direction: draft.direction,
    separatedFromBudget: !draft.countsInBudget,
    value: signedValue(draft) ?? 0,
  };
}

/** The accounts the new account's money may come from (CA11, CA13). */
export function fundingChoices(
  accounts: readonly Asset[],
  draft: AssetFormDraft,
): AccountChoices<Asset> {
  return accountChoices(accounts, fundingRequest(draft));
}

export function assetCreatePayload(
  draft: AssetFormDraft,
  categoryId: string,
  accounts: readonly SideAccount[] = [],
): AssetCreate {
  // A choice made before the value, the side or the currency changed is dropped, never sent.
  const funded =
    draft.fundedFromAssetId !== null &&
    isAccountOffered(accounts, fundingRequest(draft), draft.fundedFromAssetId)
      ? { fundedFromAssetId: draft.fundedFromAssetId }
      : {};
  return {
    name: draft.name.trim(),
    categoryId,
    currency: draft.currency,
    direction: draft.direction,
    inPulpe: false,
    separatedFromBudget: !draft.countsInBudget,
    value: signedValue(draft) ?? 0,
    ...funded,
  };
}

export interface AssetEdit {
  name?: string;
  category?: AssetCategoryChoice;
  value?: number;
  separatedFromBudget?: boolean;
}

/**
 * What saving an edit changes. Empty means close: the backend rejects an empty
 * PATCH, and a value left as it was is not a new snapshot.
 */
export function assetEdit(draft: AssetFormDraft, original: Asset): AssetEdit {
  const edit: AssetEdit = {};
  const name = draft.name.trim();
  if (name !== original.name) edit.name = name;
  const unchanged =
    draft.category?.kind === "existing" &&
    draft.category.id === original.categoryId;
  if (draft.category !== null && !unchanged) edit.category = draft.category;
  const value = signedValue(draft);
  if (value !== null && value !== original.latestValue) edit.value = value;
  if (draft.countsInBudget === original.separatedFromBudget) {
    edit.separatedFromBudget = !draft.countsInBudget;
  }
  return edit;
}
