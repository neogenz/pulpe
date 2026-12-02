import {
  type AssetTransfer,
  type AssetTransferCreate,
  type AssetTransferUpdate,
  keptTransferTo,
  type SideAccount,
  type TransferItem,
} from "pulpe-shared";

export interface TransferDraft {
  amount: number | null;
  day: Date;
  fromId: string | null;
  toId: string | null;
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
    }),
  };
}

export function storedTransferDraft(transfer: AssetTransfer): TransferDraft {
  return {
    amount: transfer.amount,
    day: new Date(transfer.transferredAt),
    fromId: transfer.fromAssetId,
    toId: transfer.toAssetId,
  };
}

/** « Vers » follows « De »: kept, swapped, or the only account left (CA4, CA7). */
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
    }),
  };
}

export function canSubmitTransfer(
  draft: TransferDraft,
  areAccountsFixed = false,
): boolean {
  return (
    (areAccountsFixed || (draft.fromId !== null && draft.toId !== null)) &&
    draft.amount !== null &&
    draft.amount > 0
  );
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

/** Only what changed; a creation line only ever changes its amount (CA14). */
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
