/**
 * PostHog person property keys pushed at `identify` time.
 *
 * Used for feature flag targeting, dashboard cohort filters, and surfacing
 * persons by human-readable identifiers (email/name) in the PostHog UI
 * instead of raw `person.id`.
 *
 * Must stay in sync with iOS `AnalyticsService` static property keys and the
 * property names referenced in PostHog dashboard flag conditions. Adding a
 * key here does NOT auto-add it on iOS — keep `AnalyticsService.swift` in sync.
 */
export const ANALYTICS_PROPERTIES = {
  /** Mirrors Supabase `auth.users.app_metadata.early_adopter`. */
  EARLY_ADOPTER: 'early_adopter',
  /** User's selected display currency (`'CHF' | 'EUR'`). */
  CURRENCY: 'currency',
  /** Whether the per-amount currency selector input is enabled. */
  SHOW_CURRENCY_SELECTOR: 'show_currency_selector',
  /**
   * User's interface language (`'fr' | 'en' | 'de' | 'it'`). Pushed with `$set`
   * from the settings observer, never from `identify`. Segments every existing
   * funnel by language — which is the whole point of measuring the translations.
   */
  LOCALE: 'locale',
  /** User's email — pushed at identify so PostHog UI shows persons by email. */
  EMAIL: 'email',
  /** User's display name (firstName from Supabase user_metadata). */
  NAME: 'name',
  /** Supabase auth.users.id — kept as person property in addition to being the distinct_id, so it's filterable in PostHog dashboards. */
  SUPABASE_USER_ID: 'supabase_user_id',
} as const;

/**
 * PostHog feature flag keys — evaluated on the web client through
 * `PostHogService.isFeatureEnabled`. A flag gates what the interface offers,
 * never what the API accepts. Remove a key once its feature ships to everyone.
 */
export const FEATURE_FLAGS = {
  /** Shows the bank-statement import on a budget's details (PUL-25). */
  TRANSACTION_IMPORT: 'transaction_import',
  /** Shows « Mon patrimoine » in the main navigation (PUL-366). */
  NET_WORTH: 'net_worth',
  /** Shows the Android closed-test invitation on the web dashboard. */
  ANDROID_BETA_INVITE: 'android_beta_invite',
} as const;

/**
 * PostHog event names — cross-platform source of truth (web + iOS).
 *
 * Event values follow `object_action` past-tense `snake_case`. iOS mirrors
 * via `AnalyticsEvent` raw values. Adding an event here does not auto-add it
 * on iOS — keep `AnalyticsEvent.swift` in sync.
 */
export const ANALYTICS_EVENTS = {
  /** Fires when the iOS app enters the foreground. Properties: none. */
  APP_OPENED: 'app_opened',
  /** Fires when the welcome screen is rendered. Properties: none. */
  WELCOME_VIEWED: 'welcome_viewed',
  /** Fires after the web demo session starts. Properties: none. */
  DEMO_STARTED: 'demo_started',
  /** Fires when the multi-step onboarding begins. Properties: `method` on iOS. */
  ONBOARDING_STARTED: 'onboarding_started',
  /** Fires when registration begins. Properties: `method`. */
  SIGNUP_STARTED: 'signup_started',
  /** Fires after registration succeeds. Properties: `method`. */
  SIGNUP_COMPLETED: 'signup_completed',
  /** iOS: fires after registration fails. Properties: `method`, `error_kind` (never the error message). */
  SIGNUP_FAILED: 'signup_failed',
  /**
   * Fires after an onboarding step. Properties: `step`, optional `skipped`,
   * `step_index`, `step_count`, `auth_method`.
   *
   * `step_count` is how many steps this signup path shows. It was `step_total`
   * until it was found never to arrive: both clients drop any property whose key
   * carries `total` as a word, so that no amount can be sent by accident, and the
   * name collided with that filter. Nothing was ever recorded under the old name,
   * so there is no history to preserve.
   */
  ONBOARDING_STEP_COMPLETED: 'onboarding_step_completed',
  /** Fires when iOS onboarding pauses in the background. Properties: `last_step`, `pause_method`, `was_authenticated`, `auth_method`. */
  ONBOARDING_PAUSED: 'onboarding_paused',
  /** Fires when the user confirms an early exit from onboarding. Properties: `last_step`, `exit_method`, `was_authenticated`, `auth_method`. */
  ONBOARDING_ABANDONED: 'onboarding_abandoned',
  /**
   * Fires when an incomplete signup resumes. Properties: `method`, `source`, `resumed_at_step`.
   * iOS `source`: `pending_user` or `session_fallback` after a cold start, `foreground` when
   * the app returns from a background that fired `onboarding_paused`.
   */
  ONBOARDING_RESUMED: 'onboarding_resumed',
  /** iOS: fires when the user goes back one onboarding step. Properties: `from_step`, `to_step`. */
  ONBOARDING_STEP_BACK: 'onboarding_step_back',
  /** Fires when an onboarding suggestion changes. Properties: `step`, `suggestion_name`, `selected`. */
  ONBOARDING_SUGGESTION_TOGGLED: 'onboarding_suggestion_toggled',
  /** Fires when a custom onboarding row is added. Properties: `step`, `kind`, `source`. */
  CUSTOM_TRANSACTION_ADDED: 'custom_transaction_added',
  /** Fires when a custom onboarding row is removed. Properties: `step`, `kind`, `source`. */
  CUSTOM_TRANSACTION_REMOVED: 'custom_transaction_removed',
  /** Fires after the initial budget is created. Properties: `signup_method`, `has_pay_day`, `charges_count`, `custom_transactions_count`. */
  FIRST_BUDGET_CREATED: 'first_budget_created',
  /** iOS: fires when the user leaves the screen shown after onboarding for their month. Properties: `widget_help_opened`. */
  ONBOARDING_HANDOFF_COMPLETED: 'onboarding_handoff_completed',
  /** Fires after login succeeds. Properties: `method`. */
  LOGIN_COMPLETED: 'login_completed',
  /** Fires after login fails. Properties: `method`, `error_kind`, `error_message`. */
  LOGIN_FAILED: 'login_failed',
  /** Fires when startup session restoration fails. Properties: `method`, `error_kind`, `error_message`. */
  SESSION_RESTORE_FAILED: 'session_restore_failed',
  /** Fires for iOS auth lifecycle diagnostics. Properties: `source`, `outcome`, optional diagnostic context. */
  AUTH_SESSION_OBSERVED: 'auth_session_observed',
  /** Fires after logout completes. Properties: `source`. */
  LOGOUT_COMPLETED: 'logout_completed',
  /** Fires after PIN creation succeeds. Properties: none. */
  PIN_SETUP_COMPLETED: 'pin_setup_completed',
  /** iOS: fires when the user confirms the recovery key shown after PIN creation. Properties: none. */
  RECOVERY_KEY_ACKNOWLEDGED: 'recovery_key_acknowledged',
  /** Fires after an existing PIN is accepted. Properties: none. */
  PIN_ENTERED: 'pin_entered',
  /** Fires after an existing PIN is changed. Properties: none. */
  PIN_CHANGED: 'pin_changed',
  /** Fires when a budget is created outside onboarding. Properties: none. */
  BUDGET_CREATED: 'budget_created',
  /** Fires after a successful transaction creation response, from any surface. Properties: `type`. */
  TRANSACTION_CREATED: 'transaction_created',
  /**
   * Fires when an entry is recorded while the server said the account held
   * none yet — the activation step that follows `first_budget_created`
   * (PUL-306). Every create surface reports it, so it fires once per account
   * unless two devices record their first entry from the same stale answer.
   * Properties: `type` (`'income' | 'expense' | 'saving'`), `source`
   * (`'activation_prompt'` for the first-expense invitation, `'add_button'` for
   * the dashboard's own add control, `'budget_details'`, `'reconciliation'`,
   * and on iOS `'widget'` for the add-expense deep link). Never an amount or a
   * label.
   */
  FIRST_TRANSACTION_CREATED: 'first_transaction_created',
  /**
   * Fires once when the "Rapprocher mes comptes" flow completes: after its
   * adjustment is recorded, or when the user confirms the accounts already
   * match. Properties: `adjustment_kind` (`'income' | 'expense' | 'none'`).
   * Never carries an amount, an account name or a label.
   */
  ACCOUNT_RECONCILIATION_COMPLETED: 'account_reconciliation_completed',
  /**
   * Fires when the "Comparer avec mes comptes" guide opens. Properties:
   * `source` (`'auto' | 'help'`): first opening by itself, or replayed from
   * the « ? » button. Never carries an amount or a label.
   */
  ACCOUNT_RECONCILIATION_GUIDE_VIEWED: 'account_reconciliation_guide_viewed',
  /** Fires on « Comparer maintenant », the guide's last action. Properties: `source`. */
  ACCOUNT_RECONCILIATION_GUIDE_COMPLETED:
    'account_reconciliation_guide_completed',
  /** Fires on any other exit of the guide (« Passer », close, back). Properties: `source`. */
  ACCOUNT_RECONCILIATION_GUIDE_SKIPPED: 'account_reconciliation_guide_skipped',
  /** Fires when the active tab changes. Properties: `tab`. */
  TAB_SWITCHED: 'tab_switched',
  /** Fires when the notification pre-permission prompt appears. Properties: none. */
  NOTIFICATION_PRIME_SHOWN: 'notification_prime_shown',
  /** Fires when notification permission is granted. Properties: none. */
  NOTIFICATION_PERMISSION_GRANTED: 'notification_permission_granted',
  /** Fires when notification permission is denied. Properties: none. */
  NOTIFICATION_PERMISSION_DENIED: 'notification_permission_denied',
  /**
   * Fires when a reminder preference changes. Properties: `enabled`, `reminder`
   * (`'monthly' | 'weekly_recap'`). Events sent before the weekly recap carry no
   * `reminder` and are all `monthly`.
   */
  REMINDER_TOGGLED: 'reminder_toggled',
  /** Fires when a tap on a delivered reminder opens the app. Properties: `reminder`. */
  REMINDER_OPENED: 'reminder_opened',
  /** Fires when iOS release notes are shown after an update. Properties: `version`. */
  IOS_WHATS_NEW_SHOWN: 'ios_whats_new_shown',
  /** Fires after a successful currency change in settings. Properties: `from`, `to`. */
  CURRENCY_CHANGED: 'currency_changed',
  /** Fires after a successful "Saisir dans une autre devise" toggle in settings. Properties: `enabled`. */
  CURRENCY_SELECTOR_TOGGLED: 'currency_selector_toggled',
  /** Fires when a link of the web Android closed-test invitation is followed. Properties: `step` (`group` | `install`). */
  ANDROID_BETA_INVITE_CLICKED: 'android_beta_invite_clicked',
  /** Fires when the web Android closed-test invitation is dismissed. Properties: none. */
  ANDROID_BETA_INVITE_DISMISSED: 'android_beta_invite_dismissed',
  /** Fires after all onboarding currency persistence retries fail. Properties: `currency`, `attempts`. */
  CURRENCY_PERSIST_FAILED: 'currency_persist_failed',
  /**
   * Fires after a successful interface language change. Properties: `from`,
   * `to` (both `'fr' | 'en' | 'de' | 'it'`), `surface`
   * (`'settings' | 'welcome' | 'landing'`). The `locale` person property is
   * last-write-wins and never shows the transition — this event is the only
   * place a wrong auto-detection ("40% of detected `de` switch back to `fr`")
   * is visible.
   */
  LANGUAGE_CHANGED: 'language_changed',
  /**
   * Fires after a web MCP authorization is persisted, before the OAuth callback.
   * Properties: `assistant` (`chatgpt` | `claude` | `other`), `access_mode`
   * (`read` | `read_write`). Count unique identified users for adoption, not
   * events. This records permission granted, not a completed tool call.
   */
  MCP_CONNECTION_AUTHORIZED: 'mcp_connection_authorized',
  /** Fires when the savings-goals first-run intro opens. Properties: none. */
  SAVINGS_GOALS_INTRO_VIEWED: 'savings_goals_intro_viewed',
  /** Fires when the savings-goals intro creates its first goal. Properties: none. */
  SAVINGS_GOALS_INTRO_COMPLETED: 'savings_goals_intro_completed',
  /** Fires when the savings-goals intro is skipped. Properties: none. */
  SAVINGS_GOALS_INTRO_SKIPPED: 'savings_goals_intro_skipped',
  /**
   * Net-worth explainer, web, iOS and Android. `viewed` fires on open, then
   * exactly one of `completed` (final button) or `skipped` (closed before the
   * end). Properties: `source` (`auto` | `help`) on all three; `step` (0, 1, 2)
   * on `skipped`; `action` (`add_asset` | `close`) on `completed`.
   */
  NET_WORTH_INTRO_VIEWED: 'net_worth_intro_viewed',
  NET_WORTH_INTRO_COMPLETED: 'net_worth_intro_completed',
  NET_WORTH_INTRO_SKIPPED: 'net_worth_intro_skipped',
  /**
   * Separated-account guide, web, iOS and Android. `viewed` fires when the
   * guide opens, then exactly one of `completed` (« Compris » on the last
   * scene) or `skipped` (« Passer », close, back, swipe, Escape). Properties:
   * `source` (`'auto' | 'help'`) on all three: opened by itself when the user
   * turns « Compter dans mon budget du mois » off, or from « Comment ça
   * marche ? ». Never carries an amount or an account name.
   */
  SEPARATED_ACCOUNT_GUIDE_VIEWED: 'separated_account_guide_viewed',
  SEPARATED_ACCOUNT_GUIDE_COMPLETED: 'separated_account_guide_completed',
  SEPARATED_ACCOUNT_GUIDE_SKIPPED: 'separated_account_guide_skipped',
  /**
   * Feedback form, web and iOS. `viewed` fires on open, then exactly one of
   * `submitted` or `cancelled`. Properties on all three: `source`
   * (`'automatic' | 'settings'`; the web only offers `automatic`) and, for
   * `automatic` only, `prompt_number`
   * (1 for the first invitation, 2 for the reminder three active days later...).
   * `submitted` adds `rating` (overall, 1-5), `has_comment` and `has_details`.
   * Never the comment text.
   */
  FEEDBACK_VIEWED: 'feedback_viewed',
  FEEDBACK_SUBMITTED: 'feedback_submitted',
  FEEDBACK_CANCELLED: 'feedback_cancelled',
  /**
   * iOS and Android: the app asked the store for its native rating card, or
   * opened the store's review page. Properties: `source` (`'automatic'` after
   * the fifth movement recorded since the last request, at most once per app
   * version; `'settings'` for the "Noter Pulpe" row). The stores never say
   * whether the card showed or a rating was left: read the effect in App Store
   * Connect and the Play Console.
   */
  STORE_REVIEW_REQUESTED: 'store_review_requested',
  /**
   * Web, iOS and Android: the backend accepted a message from the
   * "Une idée ? Un souci ?" form. Properties: `category`
   * (`'idea' | 'problem' | 'question'`), omitted when none was chosen.
   * Never the message text.
   */
  SUGGESTION_SENT: 'suggestion_sent',
} as const;

export type AnalyticsEventName =
  (typeof ANALYTICS_EVENTS)[keyof typeof ANALYTICS_EVENTS];
