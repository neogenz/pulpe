/** One of my items of « Mon patrimoine », or a free line typed for this time. */
export type RowAccount =
  | { readonly kind: 'asset'; readonly id: string }
  | { readonly kind: 'free' };

export interface AccountLinkRow {
  readonly account: RowAccount;
}

export interface AccountLinkPlan {
  /** Accounts picked here that were not followed yet. */
  readonly links: readonly string[];
  /** Followed accounts that no row holds any more. */
  readonly unlinks: readonly string[];
}

/**
 * What finishing a reconciliation writes to « Mon patrimoine »: the accounts
 * I finish with are the ones followed, and no balance. A free row never reaches « Mon patrimoine ».
 */
export function planAccountLinks(
  rows: readonly AccountLinkRow[],
  followedIds: readonly string[],
): AccountLinkPlan {
  const picked = new Set(
    rows.flatMap(({ account }) =>
      account.kind === 'asset' ? [account.id] : [],
    ),
  );
  return {
    links: [...picked].filter((id) => !followedIds.includes(id)),
    unlinks: followedIds.filter((id) => !picked.has(id)),
  };
}

export function isEmptyPlan(plan: AccountLinkPlan): boolean {
  return plan.links.length + plan.unlinks.length === 0;
}
