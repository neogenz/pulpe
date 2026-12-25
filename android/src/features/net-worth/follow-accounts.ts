import { updateAsset } from "./net-worth-api";

/** `ReconcileAccountsFlow.LinkPlan` on iOS, `planAccountLinks` on the web. */
export interface AccountLinkPlan {
  /** Accounts picked here that were not followed yet. */
  links: string[];
  /** Followed accounts that no row holds any more. */
  unlinks: string[];
}

/**
 * Follows or unfollows the accounts a comparison chose, and never records a
 * balance or creates an account. The first refusal stops the rest.
 * Mirrors `AssetStore.followAccounts` on iOS.
 */
export async function followAccounts(plan: AccountLinkPlan): Promise<void> {
  for (const assetId of plan.links) {
    await updateAsset({ assetId, changes: { inPulpe: true } });
  }
  for (const assetId of plan.unlinks) {
    await updateAsset({ assetId, changes: { inPulpe: false } });
  }
}
