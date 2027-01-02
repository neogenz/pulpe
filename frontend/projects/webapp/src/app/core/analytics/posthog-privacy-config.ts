import type { PostHogConfig } from 'posthog-js';

/**
 * Attributes that carry words or figures, not layout. `ph-no-capture` on a child
 * does not protect them: replay records the attributes of every unblocked element.
 */
export const REPLAY_MASKED_ATTRIBUTES: ReadonlySet<string> = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuemax',
  'aria-valuemin',
  'aria-valuenow',
  'aria-valuetext',
  'data-drawn',
  'data-replaced',
  'data-testid',
  'label',
  'max',
  'min',
  'title',
]);

/**
 * Text that Angular copies outside the masked element: the page title, and the
 * overlays and hidden messages of Material tooltips and live announcements.
 */
const REPLAY_BLOCKED_COPIES = [
  'title',
  '.cdk-describedby-message-container',
  '.cdk-live-announcer-element',
  'mat-tooltip-component',
].join(',');

/** Kept apart from the service so the real-SDK contract test runs these exact options. */
export const POSTHOG_PRIVACY_CONFIG = {
  enable_recording_console_log: false,
  // PostHog's project settings can turn console capture on whatever the client
  // says, and these records skip `before_send`: dropping them here is the only lock.
  logs: { captureConsoleLogs: false, beforeSend: () => null },
  session_recording: {
    maskAllInputs: true,
    maskAttributeFn: (name, value) =>
      REPLAY_MASKED_ATTRIBUTES.has(name) ? '' : value,
    blockSelector: REPLAY_BLOCKED_COPIES,
  },
} satisfies Partial<PostHogConfig>;
