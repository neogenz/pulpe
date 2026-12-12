import {
  type AssetTransfer,
  type AssetTransferCreate,
  type AssetTransferUpdate,
  type EffectItem,
  isCrossSideTransfer,
  keptTransferTo,
  nameStartsWithVowel,
  type SideAccount,
  type TransactionCreate,
  type TransactionKind,
  type TransferItem,
} from "pulpe-shared";

import {
  type MovementConversion,
  withConversion,
} from "@/features/transactions/movement-conversion";

export interface TransferDraft {
  amount: number | null;
  day: Date;
  fromId: string | null;
  toId: string | null;
  /** Nature chosen for `Budget → Séparé` (« Épargne » by default, switchable to « Dépense »). */
  crossSideKind: "saving" | "expense";
  /** Custom description typed by the user; `null` follows the prefilled account label. */
  customDescription: string | null;
}

export function newTransferDraft(
  accounts: readonly SideAccount[],
  fromId: string,
  now: Date,
): TransferDraft {
  return {
    amount: null,
    day: now,
    fromId,
    toId: keptTransferTo(accounts, {
      fromId,
      toId: null,
      previousFromId: null,
      allowCrossSide: true,
    }),
    crossSideKind: "saving",
    customDescription: null,
  };
}

export function storedTransferDraft(transfer: AssetTransfer): TransferDraft {
  return {
    amount: transfer.amount,
    day: new Date(transfer.transferredAt),
    fromId: transfer.fromAssetId,
    toId: transfer.toAssetId,
    crossSideKind: "saving",
    customDescription: null,
  };
}

export function changeTransferFrom(
  draft: TransferDraft,
  accounts: readonly SideAccount[],
  fromId: string,
  stored?: AssetTransfer,
): TransferDraft {
  return {
    ...draft,
    fromId,
    toId: keptTransferTo(accounts, {
      fromId,
      toId: draft.toId,
      previousFromId: draft.fromId,
      stored: stored && {
        fromId: stored.fromAssetId,
        toId: stored.toAssetId,
      },
      allowCrossSide: stored === undefined,
    }),
    customDescription: keptDescription(draft),
  };
}

export function changeTransferTo(
  draft: TransferDraft,
  toId: string | null,
): TransferDraft {
  return {
    ...draft,
    toId,
    customDescription: keptDescription(draft),
  };
}

/** A typed description stays across account changes; an emptied one gives the prefilled text back. */
function keptDescription(draft: TransferDraft): string | null {
  return draft.customDescription?.trim() ? draft.customDescription : null;
}

export function isCrossSideDraft(
  accounts: readonly SideAccount[],
  draft: TransferDraft,
  isEditing: boolean,
): boolean {
  return !isEditing && isCrossSideTransfer(accounts, draft.fromId, draft.toId);
}

export function isBudgetToSeparatedDraft(
  accounts: readonly SideAccount[],
  draft: TransferDraft,
  isEditing: boolean,
): boolean {
  if (!isCrossSideDraft(accounts, draft, isEditing)) return false;
  const from = accounts.find((account) => account.id === draft.fromId);
  return from !== undefined && !from.separatedFromBudget;
}

export function effectiveCrossSideKind(
  accounts: readonly SideAccount[],
  draft: TransferDraft,
  isEditing: boolean,
): TransactionKind {
  return isBudgetToSeparatedDraft(accounts, draft, isEditing)
    ? draft.crossSideKind
    : "income";
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The longest movement name the server takes (`transactionCreateSchema`). */
export const CROSS_SIDE_DESCRIPTION_MAX_LENGTH = 100;

export function crossSideDescription(
  t: Translate,
  accounts: readonly (SideAccount & { name: string })[],
  draft: TransferDraft,
  isEditing: boolean,
): string {
  if (draft.customDescription !== null) return draft.customDescription;
  // An account name may take the whole 100 characters, so the sentence
  // around it is cut: `maxLength` does not shorten a value it is handed.
  return prefilledDescription(t, accounts, draft, isEditing).slice(
    0,
    CROSS_SIDE_DESCRIPTION_MAX_LENGTH,
  );
}

function prefilledDescription(
  t: Translate,
  accounts: readonly (SideAccount & { name: string })[],
  draft: TransferDraft,
  isEditing: boolean,
): string {
  if (isBudgetToSeparatedDraft(accounts, draft, isEditing)) {
    const toName = accounts.find((account) => account.id === draft.toId)?.name;
    return toName ? t("netWorth.transfer.label.to", { name: toName }) : "";
  }
  const fromName = accounts.find(
    (account) => account.id === draft.fromId,
  )?.name;
  if (!fromName) return "";
  return t(
    nameStartsWithVowel(fromName)
      ? "netWorth.transfer.label.fromElided"
      : "netWorth.transfer.label.from",
    { name: fromName },
  );
}

export function canSubmitTransfer(
  draft: TransferDraft,
  areAccountsFixed = false,
  crossSide?: {
    hasTargetBudget: boolean;
    description: string;
    isFxReady: boolean;
  },
): boolean {
  const baseValid =
    (areAccountsFixed || (draft.fromId !== null && draft.toId !== null)) &&
    draft.amount !== null &&
    draft.amount > 0;
  if (!baseValid) return false;
  if (crossSide !== undefined) {
    const description = crossSide.description.trim();
    return (
      crossSide.hasTargetBudget &&
      description.length > 0 &&
      description.length <= CROSS_SIDE_DESCRIPTION_MAX_LENGTH &&
      crossSide.isFxReady
    );
  }
  return true;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Nothing for today (the server writes its own now); the start of a past day in the device's zone. */
export function transferInstant(day: Date, now: Date): string | null {
  return isSameDay(day, now)
    ? null
    : new Date(day.getFullYear(), day.getMonth(), day.getDate()).toISOString();
}

export function transferCreateBody(
  draft: TransferDraft,
  now: Date,
): AssetTransferCreate {
  const transferredAt = transferInstant(draft.day, now);
  return {
    fromAssetId: draft.fromId ?? "",
    toAssetId: draft.toId ?? "",
    amount: draft.amount ?? 0,
    ...(transferredAt !== null && { transferredAt }),
  };
}

/** Checked free movement that records a `Budget ↔ Séparé` transfer (PUL-396). */
export function crossSideTransactionCreate(input: {
  accounts: readonly SideAccount[];
  draft: TransferDraft;
  budgetId: string;
  name: string;
  now: Date;
  conversion: MovementConversion | null;
}): TransactionCreate {
  const { accounts, draft, budgetId, name, now, conversion } = input;
  const instant = transferInstant(draft.day, now) ?? now.toISOString();
  const isOutflow = isBudgetToSeparatedDraft(accounts, draft, false);
  const budgetAccountId = isOutflow ? draft.fromId : draft.toId;
  const separatedAccountId = isOutflow ? draft.toId : draft.fromId;
  return withConversion(
    {
      budgetId,
      name: name.trim(),
      amount: draft.amount ?? 0,
      kind: effectiveCrossSideKind(accounts, draft, false),
      accountId: budgetAccountId,
      assetId: separatedAccountId,
      transactionDate: instant,
      checkedAt: instant,
    },
    conversion,
  );
}

/** Draft cross-side transfer as an `EffectItem` for `effectOf` preview. */
export function crossSideEffectItem(input: {
  accounts: readonly SideAccount[];
  draft: TransferDraft;
  baseAmount: number;
  now: Date;
}): EffectItem {
  const { accounts, draft, baseAmount, now } = input;
  const instant = transferInstant(draft.day, now) ?? now.toISOString();
  const isOutflow = isBudgetToSeparatedDraft(accounts, draft, false);
  return {
    type: "transaction",
    kind: effectiveCrossSideKind(accounts, draft, false),
    amount: baseAmount,
    accountId: isOutflow ? draft.fromId : draft.toId,
    assetId: isOutflow ? draft.toId : draft.fromId,
    checkedAt: instant,
  };
}

/** Only what changed; a creation line sends its amount alone. */
export function transferUpdateBody(
  draft: TransferDraft,
  stored: AssetTransfer,
  now: Date,
): AssetTransferUpdate {
  const body: AssetTransferUpdate = {};
  if (draft.amount !== null && draft.amount !== stored.amount) {
    body.amount = draft.amount;
  }
  if (stored.isCreation) return body;
  if (draft.fromId !== null && draft.fromId !== stored.fromAssetId) {
    body.fromAssetId = draft.fromId;
  }
  if (draft.toId !== null && draft.toId !== stored.toAssetId) {
    body.toAssetId = draft.toId;
  }
  if (!isSameDay(draft.day, new Date(stored.transferredAt))) {
    body.transferredAt = transferInstant(draft.day, now);
  }
  return body;
}

/** The stored transfer and the draft as the effect calculator reads them. */
export function transferItems(
  draft: TransferDraft,
  stored: AssetTransfer | null,
  now: Date,
): { before: TransferItem | null; after: TransferItem } {
  const keepsInstant =
    stored !== null && isSameDay(draft.day, new Date(stored.transferredAt));
  return {
    before: stored,
    after: {
      id: stored?.id,
      amount: draft.amount ?? 0,
      fromAssetId: stored?.isCreation ? stored.fromAssetId : draft.fromId,
      toAssetId: stored?.isCreation ? stored.toAssetId : draft.toId,
      transferredAt: keepsInstant
        ? stored.transferredAt
        : (transferInstant(draft.day, now) ?? now.toISOString()),
      isCreation: stored?.isCreation ?? false,
    },
  };
}
