import { createMMKV } from "react-native-mmkv";

const SEEN_KEY = "pulpe-reconcile-values-notice-seen";

const storage = createMMKV({ id: "pulpe-reconcile" });

/** The message about the accounts' values is told once per device. */
export function hasSeenReconcileValuesNotice(): boolean {
  return storage.getBoolean(SEEN_KEY) ?? false;
}

export function markReconcileValuesNoticeSeen(): void {
  storage.set(SEEN_KEY, true);
}

/**
 * What the first finished comparison does about the message. `followedBefore`
 * is `null` when the accounts were not read (Mon patrimoine off, read failed):
 * nothing is decided, a later comparison still can. Only who had a followed
 * account used the old comparison to update their values; the others never
 * knew it, so they are marked without being told.
 */
export function valuesNoticeOutcome({
  hasSeen,
  followedBefore,
}: {
  hasSeen: boolean;
  followedBefore: boolean | null;
}): "none" | "mark" | "show" {
  if (hasSeen || followedBefore === null) return "none";
  return followedBefore ? "show" : "mark";
}
