import type { Asset } from "pulpe-shared";
import { useContext } from "react";

import { invalidateUserSettings } from "@/core/user-settings/user-settings-queries";
import { useUpdateUserSettings } from "@/features/account/account-queries";

import { ArchivedAccountContext } from "./archived-account-context";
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
  const [{ archived, noticeName }, setArchivedAccount] = useContext(
    ArchivedAccountContext,
  );

  function unarchive(asset: Asset, onSuccess?: () => void) {
    updateAsset.mutate(
      { assetId: asset.id, changes: { archived: false } },
      { onError, onSuccess },
    );
  }

  function dismissNotice() {
    setArchivedAccount((current) => ({ ...current, archived: null }));
  }

  // Writes are awaited rather than given `mutate` callbacks: TanStack skips those when another archiving started meanwhile.
  return {
    /** `onArchived` is skipped once the screen that asked is unmounted: the user already went back. */
    archive: (asset: Asset, onArchived?: () => void) => {
      const wasDefault = defaultAccountId === asset.id;
      void (async () => {
        try {
          await updateAsset.mutateAsync(
            { assetId: asset.id, changes: { archived: true } },
            { onSuccess: onArchived },
          );
        } catch {
          onError();
          return;
        }
        void invalidateUserSettings();
        setArchivedAccount({
          archived: { asset, wasDefault },
          noticeName: asset.name,
        });
      })();
    },
    unarchive,
    notice: archived?.asset ?? null,
    noticeName,
    undo: () => {
      if (archived === null) return;
      const { asset, wasDefault } = archived;
      dismissNotice();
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
    dismissNotice,
    isPending: updateAsset.isPending,
    isSuccess: updateAsset.isSuccess,
  };
}
