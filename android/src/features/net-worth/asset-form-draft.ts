import {
  accountChoices,
  type AccountChoices,
  type Asset,
  type AssetCategory,
  type AssetCreate,
  type AssetDirection,
  accountsHeldOn,
  bankBalance,
  bankBreakdown,
  isAccountOffered,
  offersBudgetFunding,
  type SideAccount,
  type SupportedCurrency,
  toCents,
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
  /** « Cet argent compte-t-il déjà dans ton budget ? »: `null` until answered, never preset. */
  fundedFromBudget: boolean | null;
  /** « Son argent est sur »: the budget account this separated account's money is on, `null` for « Aucun ». */
  holdingAccountId: string | null;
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
    fundedFromBudget: null,
    holdingAccountId: null,
  };
}

/**
 * An account that holds separated money opens on what the bank shows (its
 * value plus theirs), so the figure typed is the one on the bank's screen.
 */
export function assetDraftFrom(
  asset: Asset,
  held: readonly Asset[] = [],
): AssetFormDraft {
  const value = bankBalance(asset, held);
  return {
    name: asset.name,
    direction: asset.direction,
    currency: asset.currency,
    category: { kind: "existing", id: asset.categoryId },
    amount: Math.abs(value),
    isOverdraft: asset.direction === "own" && value < 0,
    countsInBudget: !asset.separatedFromBudget,
    fundedFromAssetId: null,
    fundedFromBudget: null,
    holdingAccountId: asset.holdingAccountId ?? null,
  };
}

/**
 * « Compter dans mon budget du mois » on an account that holds separated money:
 * a field still on its untouched prefill follows the setting, the bank figure
 * while it counts, the account's own last value once it leaves. A typed value stays.
 */
export function withCountsInBudget(
  draft: AssetFormDraft,
  countsInBudget: boolean,
  original: Asset,
  held: readonly Asset[],
): AssetFormDraft {
  const prefill = (counts: boolean) =>
    counts ? bankBalance(original, held) : original.latestValue;
  if (
    held.length === 0 ||
    signedValue(draft) !== prefill(draft.countsInBudget)
  ) {
    return { ...draft, countsInBudget };
  }
  const value = prefill(countsInBudget);
  return {
    ...draft,
    countsInBudget,
    amount: Math.abs(value),
    isOverdraft: original.direction === "own" && value < 0,
  };
}

/** The separated accounts whose money is on this one: what its « Modifier » takes off the bank balance. */
export function heldBy(accounts: readonly Asset[], asset: Asset): Asset[] {
  return accountsHeldOn(accounts, [asset.id]);
}

/** « Pour ton budget » of an account that holds separated money, from the bank figure typed. */
export function budgetShare(
  draft: AssetFormDraft,
  held: readonly Asset[],
): number | null {
  const typed = signedValue(draft);
  return typed === null
    ? null
    : bankBreakdown({
        totalCents: toCents(typed),
        realizedBalance: 0,
        chosen: held,
      }).forBudget;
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

export function fundingChoices(
  accounts: readonly Asset[],
  draft: AssetFormDraft,
): AccountChoices<Asset> {
  return accountChoices(accounts, fundingRequest(draft));
}

/** « Son argent est sur »: the budget accounts a separated account's money can be on. */
export function holdingChoices(
  accounts: readonly Asset[],
  draft: AssetFormDraft,
  original?: Asset,
): AccountChoices<Asset> {
  return accountChoices(accounts, {
    list: "holdingAccount",
    currency: draft.currency,
    ...(original && {
      accountId: original.id,
      selectedId: original.holdingAccountId,
    }),
  });
}

/**
 * The account the money comes from, when the list still offers it: a choice
 * made before the value, the side or the currency changed is dropped, never sent.
 */
function offeredSource(
  accounts: readonly SideAccount[],
  draft: AssetFormDraft,
): string | null {
  return draft.fundedFromAssetId !== null &&
    isAccountOffered(accounts, fundingRequest(draft), draft.fundedFromAssetId)
    ? draft.fundedFromAssetId
    : null;
}

/** Choosing the source also names it as the account holding the money; the answer to the question is asked again. */
export function withFundingSource(
  draft: AssetFormDraft,
  fundedFromAssetId: string | null,
): AssetFormDraft {
  return {
    ...draft,
    fundedFromAssetId,
    fundedFromBudget: null,
    holdingAccountId: fundedFromAssetId ?? draft.holdingAccountId,
  };
}

export function asksBudgetFunding(
  accounts: readonly SideAccount[],
  draft: AssetFormDraft,
  baseCurrency: SupportedCurrency,
): boolean {
  return offersBudgetFunding({
    fundedFromAssetId: offeredSource(accounts, draft),
    currency: draft.currency,
    baseCurrency,
  });
}

/** « Ajouter » waits for the answer: a silent default would count the money twice. */
export function needsBudgetFundingAnswer(
  accounts: readonly SideAccount[],
  draft: AssetFormDraft,
  baseCurrency: SupportedCurrency,
): boolean {
  return (
    asksBudgetFunding(accounts, draft, baseCurrency) &&
    draft.fundedFromBudget === null
  );
}

export function assetCreatePayload(
  draft: AssetFormDraft,
  categoryId: string,
  accounts: readonly SideAccount[],
  baseCurrency: SupportedCurrency,
): AssetCreate {
  const source = offeredSource(accounts, draft);
  const holding =
    draft.holdingAccountId !== null &&
    draft.direction === "own" &&
    !draft.countsInBudget &&
    isAccountOffered(
      accounts,
      { list: "holdingAccount", currency: draft.currency },
      draft.holdingAccountId,
    )
      ? draft.holdingAccountId
      : null;
  return {
    name: draft.name.trim(),
    categoryId,
    currency: draft.currency,
    direction: draft.direction,
    inPulpe: false,
    separatedFromBudget: !draft.countsInBudget,
    value: signedValue(draft) ?? 0,
    ...(source !== null && { fundedFromAssetId: source }),
    ...(asksBudgetFunding(accounts, draft, baseCurrency) &&
      draft.fundedFromBudget !== null && {
        fundedFromBudget: draft.fundedFromBudget,
      }),
    ...(holding !== null && { holdingAccountId: holding }),
  };
}

export interface AssetEdit {
  name?: string;
  category?: AssetCategoryChoice;
  value?: number;
  separatedFromBudget?: boolean;
  holdingAccountId?: string | null;
}

/**
 * What saving an edit changes. Empty means close: the backend rejects an empty
 * PATCH, and a value left as it was is not a new snapshot.
 */
export function assetEdit(
  draft: AssetFormDraft,
  original: Asset,
  held: readonly Asset[] = [],
): AssetEdit {
  const edit: AssetEdit = {};
  const name = draft.name.trim();
  if (name !== original.name) edit.name = name;
  const unchanged =
    draft.category?.kind === "existing" &&
    draft.category.id === original.categoryId;
  if (draft.category !== null && !unchanged) edit.category = draft.category;
  // The value typed is the bank's: what the separated accounts hold is not this account's, unless it leaves the budget in this very edit.
  // The bank's total records nothing: untouched in the budget it changes nothing, and typed back on leaving the budget it would count what they hold twice.
  const isPrefill =
    held.length > 0 && signedValue(draft) === bankBalance(original, held);
  const value = isPrefill
    ? null
    : held.length > 0 && draft.countsInBudget
      ? budgetShare(draft, held)
      : signedValue(draft);
  if (value !== null && value !== original.latestValue) edit.value = value;
  if (draft.countsInBudget === original.separatedFromBudget) {
    edit.separatedFromBudget = !draft.countsInBudget;
  }
  if (
    !draft.countsInBudget &&
    draft.holdingAccountId !== (original.holdingAccountId ?? null)
  ) {
    edit.holdingAccountId = draft.holdingAccountId;
  }
  return edit;
}
