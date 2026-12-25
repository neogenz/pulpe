import {
  type AccountLinkPlan,
  type AccountRow,
  type Asset,
  type BudgetLine,
  NAME_MAX_LENGTH,
  parseAccountAmount,
  planAccountLinks as linkPlan,
} from "pulpe-shared";

import type { LinkedAccounts } from "./reconcile-linked-accounts";
import type { FreeAccount } from "./reconcile-free-accounts";

export {
  type AccountLinkPlan,
  type AccountRow,
  isEmptyPlan,
  NAME_MAX_LENGTH as ACCOUNT_NAME_MAX_LENGTH,
  type RowsSummary,
  summarizeRows,
} from "pulpe-shared";

export type RowSide = FreeAccount["side"];

export function freeRow(id: number, side: RowSide, label = ""): AccountRow {
  return { id, label, amountText: "", side, account: { kind: "free" } };
}

export function assetRow(id: number, asset: Asset): AccountRow {
  return {
    id,
    label: asset.name,
    amountText: "",
    side: asset.direction,
    account: { kind: "asset", id: asset.id },
  };
}

/**
 * The list opens on the accounts followed in « Mon patrimoine », then the
 * free rows of last time (amounts empty), else on one empty line to type in.
 */
export function seedRows(
  accounts: Asset[] | null,
  remembered: FreeAccount[],
): AccountRow[] {
  const rows = [
    ...(accounts ?? [])
      .filter((asset) => asset.inPulpe)
      .map((asset) => assetRow(0, asset)),
    ...remembered.map(({ name, side }) => freeRow(0, side, name)),
  ].map((row, id) => ({ ...row, id }));
  return rows.length === 0 ? [freeRow(0, "own")] : rows;
}

/** Where the row ids go on from: past every seeded or drafted row's own. */
export function nextRowId(rows: AccountRow[]): number {
  return Math.max(0, ...rows.map((row) => row.id + 1));
}

/**
 * A draft held while the app was locked, against what Mon patrimoine offers
 * now: an item a successful read no longer offers (deleted or archived since)
 * keeps its name, side and amount as a free row, so nothing typed is lost and
 * nothing is written to a gone item. With no answer (flag off, failed read)
 * nothing is known to be gone: the rows keep their link, or they would come
 * back as duplicates of the item once it reads again.
 */
export function restoreRows(
  draft: AccountRow[],
  linked: LinkedAccounts | null,
): AccountRow[] {
  if (!linked) return draft;
  const offered = new Set(linked.assets.map((asset) => asset.id));
  return draft.map((row) =>
    row.account.kind === "asset" && !offered.has(row.account.id)
      ? { ...row, account: { kind: "free" } }
      : row,
  );
}

/** The free rows worth keeping for next time: names and sides, no amount. */
export function freeAccountsToRemember(rows: AccountRow[]): FreeAccount[] {
  return rows.flatMap(({ account, label, side }) => {
    const name = label.trim().slice(0, NAME_MAX_LENGTH);
    return account.kind === "free" && name !== "" ? [{ name, side }] : [];
  });
}

/** The « J'ai » rows whose amount reads: the balances the comparison counts. */
export function comparedBalances(rows: AccountRow[]): AccountRow[] {
  return rows.filter(
    ({ amountText, side }) =>
      side === "own" && parseAccountAmount(amountText).status === "valid",
  );
}

/** What finishing writes to « Mon patrimoine », against the accounts followed now. */
export function planAccountLinks(
  rows: AccountRow[],
  accounts: Asset[],
): AccountLinkPlan {
  return linkPlan(
    rows,
    accounts.filter((asset) => asset.inPulpe).map((asset) => asset.id),
  );
}

export interface AddableGroup {
  id: string;
  name: string;
  assets: Asset[];
}

/**
 * What « Depuis Mon patrimoine » offers, by Type: never one already listed,
 * nor one a saving prévision of the month feeds (its balance follows from the
 * month, not from what I type). Empty when Mon patrimoine is off.
 */
export function addableGroups(
  linked: LinkedAccounts | null | undefined,
  rows: AccountRow[],
  budgetLines: BudgetLine[],
): AddableGroup[] {
  if (!linked) return [];
  const excluded = new Set<string>(
    budgetLines.flatMap((line) =>
      line.kind === "saving" && line.assetId ? [line.assetId] : [],
    ),
  );
  for (const { account } of rows) {
    if (account.kind === "asset") excluded.add(account.id);
  }
  return linked.categories
    .map(({ id, name }) => ({
      id,
      name,
      assets: linked.assets.filter(
        (asset) => asset.categoryId === id && !excluded.has(asset.id),
      ),
    }))
    .filter((group) => group.assets.length > 0);
}
