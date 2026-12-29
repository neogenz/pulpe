import { useSyncExternalStore } from "react";
import { createMMKV } from "react-native-mmkv";

/**
 * A guide that opens by itself once per device; its « ? » replays it at will.
 * `hasSeen` is a plain function, so the answer is settled before the first
 * render. `useHasSeen` is for two screens mounted together: once one has shown
 * the guide, the other must not.
 */
export function createSeenOnce(storageId: string, key: string) {
  const storage = createMMKV({ id: storageId });
  const listeners = new Set<() => void>();
  const hasSeen = () => storage.getBoolean(key) ?? false;

  return {
    hasSeen,
    markSeen: () => {
      storage.set(key, true);
      listeners.forEach((listener) => listener());
    },
    useHasSeen: () =>
      useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      }, hasSeen),
  };
}
