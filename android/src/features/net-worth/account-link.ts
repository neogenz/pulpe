import type { AccountChoices, Asset, TransactionKind } from "pulpe-shared";

/** Absent with the flag off or with no account to choose from (CA2, CA4, CA28). */
export function isAccountFieldShown(
  isFlagOn: boolean,
  choices: AccountChoices<Asset>,
): boolean {
  return (
    isFlagOn &&
    choices.own.length + choices.owe.length + choices.separated.length > 0
  );
}

/**
 * The default account as a start value: still active, and never the element the
 * movement already feeds, repays or draws from (CA45).
 */
export function startAccount(
  defaultId: string | null,
  choices: AccountChoices<Asset>,
  link: string | null = null,
): string | null {
  const isActive = [...choices.own, ...choices.owe].some(
    (asset) => asset.id === defaultId,
  );
  return isActive && defaultId !== link ? defaultId : null;
}

/** The same element cannot be both (CA25): the API refuses it too. */
export function accountConflicts(
  account: string | null,
  link: string | null,
): boolean {
  return account !== null && account === link;
}

/**
 * A counterpart that lands on the prefilled default account puts « Compte »
 * back on « Aucun » (CA45); one chosen on purpose stays, with the CA25 message.
 */
export function accountAfterLinkChange(
  account: string | null,
  link: string | null,
  defaultId: string | null,
): string | null {
  return accountConflicts(account, link) && account === defaultId
    ? null
    : account;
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

/** The setting after the menu entry: the default one unsets it, any other takes it (CA47). */
export function defaultAfterToggle(
  asset: Asset,
  current: string | null,
): string | null {
  return current === asset.id ? null : asset.id;
}
