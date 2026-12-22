import { createMMKV } from "react-native-mmkv";

const SEEN_KEY = "pulpe-separated-guide-seen";

const storage = createMMKV({ id: "pulpe-net-worth" });

/**
 * The « Séparé du budget » guide opens by itself once per device, the first
 * time I move an account to no; « Comment ça marche ? » reopens it at will.
 */
export function hasSeenSeparatedGuide(): boolean {
  return storage.getBoolean(SEEN_KEY) ?? false;
}

export function markSeparatedGuideSeen(): void {
  storage.set(SEEN_KEY, true);
}
