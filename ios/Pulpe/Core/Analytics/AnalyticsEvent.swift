import Foundation

/// All tracked analytics events. Names match web conventions (`snake_case`, `object_action`).
enum AnalyticsEvent: String, CaseIterable {
    // MARK: - Lifecycle
    case appOpened = "app_opened"

    // MARK: - Onboarding Funnel
    case welcomeViewed = "welcome_viewed"
    /// Fires once per session when the user enters the multi-step onboarding
    /// flow — either by tapping "S'inscrire avec email" on welcome, or via a
    /// fresh social OAuth that routes them straight into the questionnaire.
    /// Matches the web funnel's `onboarding_started`. Distinct from
    /// `onboardingResumed`, which covers cold-start recovery of an in-progress
    /// signup — `started` = first time, `resumed` = continuing.
    case onboardingStarted = "onboarding_started"
    case signupStarted = "signup_started"
    case signupCompleted = "signup_completed"
    case onboardingStepCompleted = "onboarding_step_completed"
    /// Backgrounding pauses the flow without marking it abandoned.
    case onboardingPaused = "onboarding_paused"
    case onboardingAbandoned = "onboarding_abandoned"
    /// Fires when an email user cold-starts an in-progress signup (source `pending_user` or
    /// the legacy `session_fallback`), or when the app returns from a background that fired
    /// `onboarding_paused` (source `foreground`).
    case onboardingResumed = "onboarding_resumed"
    /// Fires when the user goes back one step, so a repeated `onboarding_step_completed`
    /// reads as a revisit rather than a double emission.
    case onboardingStepBack = "onboarding_step_back"
    /// Fires when the user taps a suggestion chip in the onboarding charges or
    /// savings steps. Measures which presets matter to funnel the suggestion
    /// catalog by product usage.
    case onboardingSuggestionToggled = "onboarding_suggestion_toggled"
    /// Fires when the user adds a custom row via the "+ Ajouter" sheet or by
    /// toggling a suggestion on. `source` tells which path.
    case customTransactionAdded = "custom_transaction_added"
    /// Fires when the user removes a custom row via swipe, trash, or by
    /// toggling a suggestion off.
    case customTransactionRemoved = "custom_transaction_removed"

    // MARK: - Auth
    case loginCompleted = "login_completed"
    case loginFailed = "login_failed"
    case signupFailed = "signup_failed"
    case sessionRestoreFailed = "session_restore_failed"
    case authSessionObserved = "auth_session_observed"
    case logoutCompleted = "logout_completed"
    case pinSetupCompleted = "pin_setup_completed"
    /// Fires when the user confirms the recovery key shown after PIN creation:
    /// separates leaving on that sheet from leaving on the PIN pad.
    case recoveryKeyAcknowledged = "recovery_key_acknowledged"
    case pinEntered = "pin_entered"
    case pinChanged = "pin_changed"

    // MARK: - Budget
    case budgetCreated = "budget_created"
    case firstBudgetCreated = "first_budget_created"
    /// Fires when the user leaves the post-onboarding screen for their month.
    /// Property: `widget_help_opened` (Bool).
    case onboardingHandoffCompleted = "onboarding_handoff_completed"

    // MARK: - Transaction
    /// Fires after a successful creation response from any surface. Properties: `type`.
    case transactionCreated = "transaction_created"
    /// Fires when an entry is recorded while the server said the account held none yet
    /// (PUL-306), from whichever surface recorded it.
    /// Properties: `type`, `source` (`FirstTransactionTracker.Source`).
    case firstTransactionCreated = "first_transaction_created"
    /// Fires once when "Comparer avec mes comptes" completes: after its adjustment is
    /// recorded, or when the user confirms the accounts already match (PUL-351).
    /// Property: `adjustment_kind` (`AccountReconciliation.Completion`). Never an
    /// amount, an account name or a label.
    case accountReconciliationCompleted = "account_reconciliation_completed"
    /// Fires when the "Comparer avec mes comptes" guide opens. Property: `source`
    /// (`auto` the first time, `help` when replayed). Never an amount or a label.
    case accountReconciliationGuideViewed = "account_reconciliation_guide_viewed"
    /// Fires on "Comparer maintenant", the guide's last action. Property: `source`.
    case accountReconciliationGuideCompleted = "account_reconciliation_guide_completed"
    /// Fires on any other exit of the guide. Property: `source`.
    case accountReconciliationGuideSkipped = "account_reconciliation_guide_skipped"

    // MARK: - Navigation
    case tabSwitched = "tab_switched"

    // MARK: - Notifications
    /// Fires when the value-framed pre-permission sheet is shown — after the user's
    /// first real "pointer", never at launch. Precedes the OS prompt.
    case notificationPrimeShown = "notification_prime_shown"
    case notificationPermissionGranted = "notification_permission_granted"
    case notificationPermissionDenied = "notification_permission_denied"
    /// Fires when a reminder preference changes. Properties `enabled` (Bool) and `reminder`
    /// (`NotificationScheduler.Reminder`); events before the weekly recap carry no
    /// `reminder` and are all `monthly`.
    case reminderToggled = "reminder_toggled"
    /// Fires when a tap on a delivered reminder opens the app. Property `reminder`.
    case reminderOpened = "reminder_opened"

    // MARK: - What's New
    /// Fires when the post-update release-notes dialog is shown. Property:
    /// `version` (the running app version the notes are shown for).
    case iosWhatsNewShown = "ios_whats_new_shown"

    // MARK: - Currency
    case currencyChanged = "currency_changed"
    case currencySelectorToggled = "currency_selector_toggled"
    /// Fires when onboarding currency persistence exhausts all retry attempts.
    /// Properties: `currency` (target ISO code), `attempts` (total tried).
    case currencyPersistFailed = "currency_persist_failed"

    // MARK: - Language
    /// Fires after the interface language changes. Properties: `from`, `to`
    /// (both `fr` | `en` | `de` | `it`), `surface` (`settings` on iOS).
    /// The `locale` person property is last-write-wins and never shows the
    /// transition — this event is where a wrong auto-detection is visible.
    case languageChanged = "language_changed"

    // MARK: - Savings Goals
    /// Objectifs first-run intro cover. `viewed` fires on open, then exactly one
    /// of `completed` (final "Créer mon objectif") or `skipped` (Passer / Plus tard).
    case savingsGoalsIntroViewed = "savings_goals_intro_viewed"
    case savingsGoalsIntroCompleted = "savings_goals_intro_completed"
    case savingsGoalsIntroSkipped = "savings_goals_intro_skipped"

    // MARK: - Net Worth
    /// Patrimoine explainer sheet. `viewed` fires on open, then exactly one of
    /// `completed` (final button) or `skipped` (closed before the end).
    case netWorthIntroViewed = "net_worth_intro_viewed"
    case netWorthIntroCompleted = "net_worth_intro_completed"
    case netWorthIntroSkipped = "net_worth_intro_skipped"
    /// Separated-account guide. `viewed` fires on open, then exactly one of
    /// `completed` (last scene button) or `skipped` (any other exit).
    case separatedAccountGuideViewed = "separated_account_guide_viewed"
    case separatedAccountGuideCompleted = "separated_account_guide_completed"
    case separatedAccountGuideSkipped = "separated_account_guide_skipped"

    // MARK: - Feedback
    /// `viewed` fires on open, then exactly one of `submitted` or `cancelled`.
    /// Properties: `source` (`automatic` | `settings`), `prompt_number` for `automatic`.
    /// `submitted` adds `rating`, `has_comment`, `has_details`. Never the comment.
    case feedbackViewed = "feedback_viewed"
    case feedbackSubmitted = "feedback_submitted"
    case feedbackCancelled = "feedback_cancelled"

    // MARK: - Store review
    /// The app asked for the native rating prompt (`source` = `automatic`) or opened the App
    /// Store review page (`settings`). Apple never says whether the prompt showed.
    case storeReviewRequested = "store_review_requested"

    // MARK: - Suggestion
    /// The backend accepted a message from « Une idée ? Un souci ? ».
    /// Property: `category` (`idea` | `problem` | `question`), omitted when none. Never the text.
    case suggestionSent = "suggestion_sent"
}
