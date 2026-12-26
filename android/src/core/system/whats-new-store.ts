import {
  type SupportedLocale,
  type WhatsNewEntry,
  whatsNewResponseSchema,
} from "pulpe-shared";
import { createMMKV } from "react-native-mmkv";
import { create } from "zustand";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

import { isVersionBelow } from "./semver";
import { CURRENT_APP_VERSION } from "./system-store";

const LAST_SEEN_KEY = "pulpe-whats-new-last-seen";

const storage = createMMKV({ id: "pulpe-whats-new" });
let requestGeneration = 0;

interface WhatsNewState {
  entries: WhatsNewEntry[];
  identity: string | null;
}

export const useWhatsNewStore = create<WhatsNewState>(() => ({
  entries: [],
  identity: null,
}));

export function whatsNewIdentity(
  userId: string,
  locale: SupportedLocale,
): string {
  return `${userId}:unlocked:${locale}`;
}

export function canShowWhatsNew(
  state: WhatsNewState,
  currentIdentity: string | null,
): boolean {
  return (
    currentIdentity !== null &&
    state.identity === currentIdentity &&
    state.entries.length > 0
  );
}

/**
 * What changed since the version this device last ran — once per upgrade, and
 * never on a fresh install, where "everything is new" is not news.
 *
 * Mirrors `ios/Pulpe/Domain/Store/WhatsNewStore.swift`, against the Android
 * route of the same feed. A release with no Android projection answers an empty
 * list, the same silent path a technical-only release takes, not a special case.
 *
 * Fails open, like the version gate: an outage leaves the marker untouched so
 * the next launch retries, and never holds up a launch.
 */
export async function checkWhatsNew(
  locale: SupportedLocale,
  identity: string,
): Promise<void> {
  const generation = ++requestGeneration;
  useWhatsNewStore.setState({ entries: [], identity: null });
  const lastSeenVersion = storage.getString(LAST_SEEN_KEY);
  if (lastSeenVersion === undefined) {
    // First run of a version-aware build: record where we are and say nothing.
    storage.set(LAST_SEEN_KEY, CURRENT_APP_VERSION);
    return;
  }

  // A downgrade — a debug build over a release one — is not an upgrade.
  if (!isVersionBelow(lastSeenVersion, CURRENT_APP_VERSION)) return;

  try {
    const response = await api.get(
      ENDPOINTS.whatsNewAndroid,
      whatsNewResponseSchema,
      { currentVersion: CURRENT_APP_VERSION, lastSeenVersion, locale },
    );
    if (generation !== requestGeneration) return;

    if (response.data.entries.length === 0) {
      // Nothing to say, but the version was still reached: move the marker so
      // the empty answer is not re-fetched on every launch.
      storage.set(LAST_SEEN_KEY, CURRENT_APP_VERSION);
      return;
    }

    useWhatsNewStore.setState({ entries: response.data.entries, identity });
  } catch {
    // Deliberately silent: nothing here is worth interrupting a launch for.
  }
}

/**
 * The newest published release note, read on demand from Compte. Leaves the
 * seen marker and the launch presentation untouched, like
 * `WhatsNewStore.latestEntry` on iOS; `undefined` when offline or when nothing
 * is published for Android.
 */
export async function fetchLatestWhatsNew(
  locale: SupportedLocale,
): Promise<WhatsNewEntry | undefined> {
  try {
    const response = await api.get(
      ENDPOINTS.whatsNewAndroid,
      whatsNewResponseSchema,
      { currentVersion: CURRENT_APP_VERSION, lastSeenVersion: "0.0.0", locale },
    );
    return response.data.entries.at(-1);
  } catch {
    return undefined;
  }
}

/** Dismissing is what marks the version as seen — not showing it. */
export function acknowledgeWhatsNew(): void {
  requestGeneration += 1;
  storage.set(LAST_SEEN_KEY, CURRENT_APP_VERSION);
  useWhatsNewStore.setState({ entries: [], identity: null });
}

/** Session teardown also makes every pending locale response obsolete. */
export function clearWhatsNewSession(): void {
  requestGeneration += 1;
  useWhatsNewStore.setState({ entries: [], identity: null });
}
