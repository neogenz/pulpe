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
  // Paper fades the notice out after `archived` turns null: the last name stays on it until it is gone.
  const [noticeName, setNoticeName] = useState("");

  function unarchive(asset: Asset, onSuccess?: () => void) {
    updateAsset.mutate(
      { assetId: asset.id, changes: { archived: false } },
      { onError, onSuccess },
    );
  }

  // Writes are awaited rather than given `mutate` callbacks: TanStack skips those when another archiving started meanwhile.
  return {
    archive: (asset: Asset) => {
      const wasDefault = defaultAccountId === asset.id;
      void (async () => {
        try {
          await updateAsset.mutateAsync({
            assetId: asset.id,
            changes: { archived: true },
          });
        } catch {
          onError();
          return;
        }
        void invalidateUserSettings();
        setArchived({ asset, wasDefault });
        setNoticeName(asset.name);
      })();
    },
    unarchive,
    notice: archived?.asset ?? null,
    noticeName,
    undo: () => {
      if (archived === null) return;
      const { asset, wasDefault } = archived;
      setArchived(null);
      void (async () => {
        try {
          await updateAsset.mutateAsync({
            assetId: asset.id,
            changes: { archived: false },
          });
          if (wasDefault) {
            await updateSettings.mutateAsync({ defaultAccountId: asset.id });
          }
        } catch {
          onError();
        }
      })();
    },
    dismissNotice: () => setArchived(null),
  };
}
