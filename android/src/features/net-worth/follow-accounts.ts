import { updateAsset } from "./net-worth-api";

export interface FollowAccountsInput {
  links: string[];
  unlinks: string[];
}

/**
 * What a comparison leaves in « Mon patrimoine »: the accounts now followed or
 * no longer, never a balance. It never creates an account. `AssetStore.followAccounts` on iOS. The first refusal stops the rest.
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
