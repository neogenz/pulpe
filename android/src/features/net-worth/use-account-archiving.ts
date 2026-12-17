import type { Asset } from "pulpe-shared";
import { useState } from "react";

import { invalidateUserSettings } from "@/core/user-settings/user-settings-queries";
import { useUpdateUserSettings } from "@/features/account/account-queries";

import { useUpdateAsset } from "./net-worth-queries";

/**
 * Archiving an account, and taking it back from the notice that follows. The
 * server clears the default account when it is archived, so the way back gives
 * that role to the account again.
 */
export function useAccountArchiving(
  defaultAccountId: string | null,
  onError: () => void,
) {
  const updateAsset = useUpdateAsset();
  const updateSettings = useUpdateUserSettings();
  const [archived, setArchived] = useState<{
    asset: Asset;
    wasDefault: boolean;
  } | null>(null);

  function unarchive(asset: Asset, onSuccess?: () => void) {
    updateAsset.mutate(
      { assetId: asset.id, changes: { archived: false } },
      { onError, onSuccess },
    );
  }

  return {
    archive: (asset: Asset) => {
      const wasDefault = defaultAccountId === asset.id;
      updateAsset.mutate(
        { assetId: asset.id, changes: { archived: true } },
        {
          onError,
          onSuccess: () => {
            void invalidateUserSettings();
            setArchived({ asset, wasDefault });
          },
        },
      );
    },
    unarchive,
    notice: archived?.asset ?? null,
    undo: () => {
      if (archived === null) return;
      const { asset, wasDefault } = archived;
      setArchived(null);
      unarchive(asset, () => {
        if (wasDefault) {
          updateSettings.mutate({ defaultAccountId: asset.id }, { onError });
        }
      });
    },
    dismissNotice: () => setArchived(null),
  };
}
