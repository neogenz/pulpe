import type {
  Asset,
  AssetCategory,
  AssetCreate,
  AssetDirection,
  SupportedCurrency,
} from '../../schemas.js';
import { toCents } from '../money.js';
import { bankBalance, bankBreakdown } from './account-reconciliation.js';
import {
  type AccountListRequest,
  accountsHeldOn,
  isAccountOffered,
  offersBudgetFunding,
  type SideAccount,
} from './account-sides.js';

/** A Type already on the server, or a name still to create. */
export type AssetCategoryChoice =
  | { kind: 'existing'; id: string }
  | { kind: 'starter'; name: string };

export interface AssetFormFields {
  name: string;
  direction: AssetDirection;
  currency: SupportedCurrency;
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

export interface AssetFormDraft extends AssetFormFields {
  category: AssetCategoryChoice | null;
}

export function emptyAssetDraft(currency: SupportedCurrency): AssetFormDraft {
  return {
    name: '',
    direction: 'own',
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
  return {
    name: asset.name,
    direction: asset.direction,
    currency: asset.currency,
    category: { kind: 'existing', id: asset.categoryId },
    ...splitSign(asset.direction, bankBalance(asset, held)),
    countsInBudget: !asset.separatedFromBudget,
    fundedFromAssetId: null,
    fundedFromBudget: null,
    holdingAccountId: asset.holdingAccountId ?? null,
  };
}

function splitSign(direction: AssetDirection, value: number) {
  return {
    amount: Math.abs(value),
    isOverdraft: direction === 'own' && value < 0,
  };
}

/** A debt is what remains due, never negative; an account goes negative as an overdraft. */
export function signedValue(form: AssetFormFields): number | null {
  // Without the zero test an overdraft of 0 would give -0.
  return form.direction === 'own' && form.isOverdraft && form.amount
    ? -form.amount
    : form.amount;
}

/**
 * « Compter dans mon budget du mois » on an account that holds separated money:
 * a field still on its untouched prefill follows the setting, the bank figure
 * while it counts, the account's own last value once it leaves. A typed value stays.
 */
export function withCountsInBudget<F extends AssetFormFields>(
  form: F,
  countsInBudget: boolean,
  original: Asset,
  held: readonly Asset[],
): F {
  const prefill = (counts: boolean) =>
    counts ? bankBalance(original, held) : original.latestValue;
  const isPrefill =
    held.length > 0 && signedValue(form) === prefill(form.countsInBudget);
  return {
    ...form,
    countsInBudget,
    ...(isPrefill && splitSign(original.direction, prefill(countsInBudget))),
  };
}

/** The separated accounts whose money is on this one: what its « Modifier » takes off the bank balance. */
export function heldBy(accounts: readonly Asset[], asset: Asset): Asset[] {
  return accountsHeldOn(accounts, [asset.id]);
}

/** « Pour ton budget » of an account that holds separated money, from the bank figure typed. */
export function budgetShare(
  form: AssetFormFields,
  held: readonly Asset[],
): number | null {
  const typed = signedValue(form);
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
  categories: readonly AssetCategory[],
  assets: readonly Asset[],
  starters: readonly string[],
): TypeOptions {
  const uses = new Map<string, number>();
  for (const asset of assets) {
    if (asset.direction !== direction) continue;
    uses.set(asset.categoryId, (uses.get(asset.categoryId) ?? 0) + 1);
  }
  const used = categories
    .filter((category) => uses.has(category.id))
    .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
  const taken = new Set(used.map((category) => category.name.toLowerCase()));
  return {
    used,
    suggestions: starters.filter((name) => !taken.has(name.toLowerCase())),
  };
}

/** The most used Type of the direction, or its first suggestion. */
export function defaultChoice({
  used,
  suggestions,
}: TypeOptions): AssetCategoryChoice | null {
  if (used[0]) return { kind: 'existing', id: used[0].id };
  return suggestions[0] === undefined
    ? null
    : { kind: 'starter', name: suggestions[0] };
}

/**
 * A typed name resolves to the matching Type when there is one, hidden ones
 * included, so the server never sees a duplicate; a blank name is no choice.
 */
export function choiceForName(
  name: string,
  existing: readonly AssetCategory[],
): AssetCategoryChoice | null {
  const trimmed = name.trim();
  if (trimmed === '') return null;
  const match = existing.find(
    (category) => category.name.toLowerCase() === trimmed.toLowerCase(),
  );
  return match === undefined
    ? { kind: 'starter', name: trimmed }
    : { kind: 'existing', id: match.id };
}

export function isAssetDraftValid(draft: AssetFormDraft): boolean {
  return (
    draft.name.trim() !== '' && draft.category !== null && draft.amount !== null
  );
}

export function creationSourceRequest(form: AssetFormFields) {
  return {
    list: 'creationSource',
    currency: form.currency,
    direction: form.direction,
    separatedFromBudget: !form.countsInBudget,
    value: signedValue(form) ?? 0,
  } satisfies AccountListRequest;
}

/** « Son argent est sur »: the budget accounts a separated account's money can be on. */
export function holdingAccountRequest(
  form: AssetFormFields,
  original?: Asset | null,
) {
  return {
    list: 'holdingAccount',
    currency: form.currency,
    ...(original && {
      accountId: original.id,
      selectedId: original.holdingAccountId,
    }),
  } satisfies AccountListRequest;
}

/**
 * The account the money comes from, when the list still offers it: a choice
 * made before the value, the side or the currency changed is dropped, never sent.
 */
function offeredSource(
  accounts: readonly SideAccount[],
  form: AssetFormFields,
): string | null {
  return form.fundedFromAssetId !== null &&
    isAccountOffered(
      accounts,
      creationSourceRequest(form),
      form.fundedFromAssetId,
    )
    ? form.fundedFromAssetId
    : null;
}

/** Choosing the source also names it as the account holding the money; the answer to the question is asked again. */
export function withFundingSource<F extends AssetFormFields>(
  form: F,
  fundedFromAssetId: string | null,
): F {
  return {
    ...form,
    fundedFromAssetId,
    fundedFromBudget: null,
    holdingAccountId: fundedFromAssetId ?? form.holdingAccountId,
  };
}

export function asksBudgetFunding(
  accounts: readonly SideAccount[],
  form: AssetFormFields,
  baseCurrency: SupportedCurrency,
): boolean {
  return offersBudgetFunding({
    fundedFromAssetId: offeredSource(accounts, form),
    currency: form.currency,
    baseCurrency,
  });
}

/** « Ajouter » waits for the answer: a silent default would count the money twice. */
export function needsBudgetFundingAnswer(
  accounts: readonly SideAccount[],
  form: AssetFormFields,
  baseCurrency: SupportedCurrency,
): boolean {
  return (
    form.fundedFromBudget === null &&
    asksBudgetFunding(accounts, form, baseCurrency)
  );
}

/** What adding the account sends, its Type aside: that one may still have to be created. */
export function assetCreateBody(
  accounts: readonly SideAccount[],
  form: AssetFormFields,
  baseCurrency: SupportedCurrency,
): Omit<AssetCreate, 'categoryId' | 'inPulpe'> {
  const source = offeredSource(accounts, form);
  const holding =
    form.holdingAccountId !== null &&
    form.direction === 'own' &&
    !form.countsInBudget &&
    isAccountOffered(
      accounts,
      holdingAccountRequest(form),
      form.holdingAccountId,
    )
      ? form.holdingAccountId
      : null;
  return {
    name: form.name.trim(),
    currency: form.currency,
    direction: form.direction,
    separatedFromBudget: !form.countsInBudget,
    value: signedValue(form) ?? 0,
    ...(source !== null && { fundedFromAssetId: source }),
    ...(asksBudgetFunding(accounts, form, baseCurrency) &&
      form.fundedFromBudget !== null && {
        fundedFromBudget: form.fundedFromBudget,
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
    draft.category?.kind === 'existing' &&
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
