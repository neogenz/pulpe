import type { PostHog } from "posthog-react-native";
import type { AnalyticsEventName } from "pulpe-shared";

import {
  sanitizeProperties,
  type AnalyticsProperties,
} from "./analytics-properties";
import { isDiagnosticSharingEnabled } from "./diagnostics-consent";

// A leaf on purpose: the session store reports its own logout, the API client
// its failures, and `analytics.ts` reads the session store, so the emitters
// cannot live there.
let client: PostHog | null = null;

export function setAnalyticsClient(next: PostHog): void {
  client = next;
}

/** The running client, for feature flags; null wherever analytics is off. */
export function getAnalyticsClient(): PostHog | null {
  return client;
}

/**
 * The one way an event leaves this app.
 *
 * The name is an `AnalyticsEventName`, so it can only be a string that already
 * exists in `ANALYTICS_EVENTS` — the cross-platform catalogue in
 * `shared/src/feature-flags.ts`. A list of names declared locally would be a
 * second catalogue that no dashboard knows about.
 */
export function captureEvent(
  event: AnalyticsEventName,
  properties: AnalyticsProperties = {},
): void {
  void client?.capture(event, sanitizeProperties(properties));
}

/** Captures a handled incident without bypassing the diagnostics preference. */
export function captureException(
  error: Error,
  properties: AnalyticsProperties = {},
): void {
  if (!isDiagnosticSharingEnabled()) return;
  client?.captureException(error, sanitizeProperties(properties));
}
