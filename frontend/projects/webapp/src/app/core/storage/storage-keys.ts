import type { StorageKey } from './storage.types';

/**
 * Centralized storage keys for the application.
 * All keys MUST use the 'pulpe-' or 'pulpe_' prefix.
 *
 * Add new keys here to ensure they are:
 * 1. Type-checked at compile time
 * 2. Cleaned on user logout
 * 3. Easy to find and maintain
 */
export const STORAGE_KEYS = {
  // Demo mode
  DEMO_MODE: 'pulpe-demo-mode',
  DEMO_USER_EMAIL: 'pulpe-demo-user-email',

  // Budget UI preferences
  BUDGET_DESKTOP_VIEW: 'pulpe-budget-desktop-view',
  BUDGET_SHOW_ONLY_UNCHECKED: 'pulpe-budget-show-only-unchecked',

  // Dashboard: whether the read-only outlook half is unfolded
  DASHBOARD_OUTLOOK_EXPANDED: 'pulpe-dashboard-outlook-expanded',

  // Dashboard: the user has pointed at least once, so the two house words the
  // page defines inline ("Engagé", "Pointer") no longer need their glossaries
  DASHBOARD_POINTING_LEARNED: 'pulpe-dashboard-pointing-learned',

  // An entry was recorded from this browser, so the first-expense invitation
  // is retired for good, even if that entry is later undone (PUL-306)
  FIRST_TRANSACTION_RECORDED: 'pulpe-first-transaction-recorded',
  // Dashboard: the last closed month whose recap was dismissed, as "YYYY-MM"
  DASHBOARD_MONTH_RECAP_SEEN: 'pulpe-dashboard-month-recap-seen',
  // Dashboard: the Android closed-test invitation was dismissed
  ANDROID_BETA_INVITE_DISMISSED: 'pulpe-android-beta-invite-dismissed',

  // Net worth: the Types folded on this device, by category id (or "overdrafts")
  NET_WORTH_COLLAPSED_TYPES: 'pulpe-net-worth-collapsed-types',
  // Net worth: the explainer opened by itself once on this device
  NET_WORTH_INTRO_SEEN: 'pulpe-net-worth-intro-seen',
  // Net worth: the « Séparé du budget » guide opened once on this device
  SEPARATED_GUIDE_SEEN: 'pulpe-separated-guide-seen',

  // Comparer avec mes comptes: the guide opened by itself once on this device
  RECONCILE_GUIDE_SEEN: 'pulpe-reconcile-guide-seen',
  // Comparer avec mes comptes: the « no longer changes your accounts' values » notice was decided once on this device
  RECONCILE_VALUES_NOTICE_SEEN: 'pulpe-reconcile-values-notice-seen',
  // Comparer avec mes comptes: names and sides of the free rows, never amounts
  RECONCILE_FREE_ACCOUNTS: 'pulpe-reconcile-free-accounts',

  // Currency snapshot — read at bootstrap to pick the formatting locale (fr-CH / fr-FR)
  SETTINGS_CURRENCY: 'pulpe-settings-currency',

  // Language snapshot — read at bootstrap to load the right catalog before the
  // first paint, and to keep the signed-out screens in the chosen language
  SETTINGS_LANGUAGE: 'pulpe-settings-language',

  // Onboarding draft — user-scoped and cleared once the first budget exists
  COMPLETE_PROFILE_DRAFT: 'pulpe-complete-profile-draft',

  // Vault/Client key - stores encrypted client key for vault access
  VAULT_CLIENT_KEY_SESSION: 'pulpe-vault-client-key-session',
  VAULT_CLIENT_KEY_LOCAL: 'pulpe-vault-client-key-local',

  // Vault key validation cache (sessionStorage)
  VAULT_KEY_VALIDATED_AT: 'pulpe-vault-key-validated-at',

  // What's New dismissal
  WHATS_NEW_DISMISSED: 'pulpe-whats-new-dismissed',
  // What's New: the version whose toast was already shown once on this device
  WHATS_NEW_SHOWN: 'pulpe-whats-new-shown',

  // Automatic feedback invitation: per-account active-day history, by user id
  FEEDBACK_PROMPT: 'pulpe-feedback-prompt',

  // Analytics: pending OAuth signup method (sessionStorage)
  PENDING_SIGNUP_METHOD: 'pulpe_pending_signup_method',

  // Page lifecycle recovery: reload cooldown timestamp (sessionStorage)
  PAGE_RELOAD_COOLDOWN: 'pulpe-page-reload-cooldown-at',

  // Stale-chunk recovery: one-shot guard to prevent reload loops (sessionStorage)
  CHUNK_RELOAD_GUARD: 'pulpe-chunk-reload-attempted',

  // Dev-only manual feature-flag override (honored in test/local/development only)
  DEV_FEATURE_FLAGS: 'pulpe-dev-feature-flags',
} as const satisfies Record<string, StorageKey>;
