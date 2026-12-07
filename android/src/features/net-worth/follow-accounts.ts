import { updateAsset } from "./net-worth-api";

export interface FollowAccountsInput {
  links: string[];
  unlinks: string[];
}

/**
 * Follows or unfollows the accounts a comparison chose, and never records a
 * balance or creates an account. The first refusal stops the rest.
 * Mirrors `AssetStore.followAccounts` on iOS.
 */
export async function followAccounts(
  input: FollowAccountsInput,
): Promise<void> {
  for (const assetId of input.links) {
    await updateAsset({ assetId, changes: { inPulpe: true } });
  }
  for (const assetId of input.unlinks) {
    await updateAsset({ assetId, changes: { inPulpe: false } });
  }
}
