import type { AccountChoices, Asset, TransactionKind } from "pulpe-shared";

import type { DefaultAccountMode } from "./components/default-account-dialog";

const ACCOUNT_LABEL_KEYS = {
  expense: "netWorth.account.labelExpense",
  saving: "netWorth.account.labelSaving",
  income: "netWorth.account.labelIncome",
} as const;

/** Directional label key for a movement's primary account (PUL-396). */
export function accountLabelKey(kind: TransactionKind) {
  return ACCOUNT_LABEL_KEYS[kind];
}

export function isAccountFieldShown(
  isFlagOn: boolean,
  choices: AccountChoices<Asset>,
): boolean {
  return (
    isFlagOn &&
    choices.own.length + choices.owe.length + choices.separated.length > 0
  );
}

/** The default account as a start value: still offered in the list it is read from. */
export function startAccount(
  defaultId: string | null,
  choices: AccountChoices<Asset>,
): string | null {
  const isActive = [...choices.own, ...choices.owe].some(
    (asset) => asset.id === defaultId,
  );
  return isActive ? defaultId : null;
}

/**
 * What a PATCH sends: nothing while the field is untouched, so an edit keeps
 * the account (CA26); `null` is « Aucun ».
 */
export function accountChange(
  initial: string | null,
  current: string | null,
): { accountId?: string | null } {
  return current === initial ? {} : { accountId: current };
}

/**
 * What a PATCH sends of the counterpart: the new one when it moved or the
 * nature changed (the server clears it otherwise), never for a Revenu that
 * stays one, whose origin is frozen.
 */
export function assetChange(
  initial: { kind: TransactionKind; assetId: string | null },
  current: { kind: TransactionKind; assetId: string | null },
): { assetId?: string | null } {
  if (current.kind === "income" && initial.kind === "income") return {};
  return current.kind !== initial.kind || current.assetId !== initial.assetId
    ? { assetId: current.assetId }
    : {};
}

/** An archived element is never the default: archiving clears the setting (CA35). */
export function isDefaultAccount(asset: Asset, defaultId: string | null) {
  return asset.archivedAt === null && asset.id === defaultId;
}

/**
 * The setting the dialog writes, from the mode it opened in (CA47): a settings reload meanwhile
 * must not turn « Utiliser par défaut » into its opposite.
 */
export function defaultAfterConfirm(
  asset: Asset,
  mode: DefaultAccountMode,
): string | null {
  return mode === "set" ? asset.id : null;
}
