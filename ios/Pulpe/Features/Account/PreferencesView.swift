import SwiftUI

struct PreferencesView: View {
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(AssetStore.self) private var assetStore
    @Environment(FeatureFlagsStore.self) private var featureFlags
    @Environment(\.scenePhase) private var scenePhase
    @State private var showPayDayPicker = false
    @State private var remindersEnabled = ReminderPreferences().remindersEnabled
    @State private var weeklyRecapEnabled = ReminderPreferences().weeklyRecapEnabled
    @State private var diagnosticSharingEnabled =
        AnalyticsService.shared.isDiagnosticSharingEnabled
    @State private var reminderTask: Task<Void, Never>?
    @State private var weeklyRecapTask: Task<Void, Never>?
    @FocusState private var currencyConverterFocus: CurrencySettingView.ConverterField?

    private let reminderPrefs = ReminderPreferences()

    var body: some View {
        List {
            PageHeader(title: AppLocale.string("Préférences")).listRow()

            CurrencySettingView(converterFocus: $currencyConverterFocus)

            LanguageSettingView()

            Section {
                Button {
                    showPayDayPicker = true
                } label: {
                    PayDaySettingRow()
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            } header: {
                SettingsSectionHeader(text: AppLocale.string("Ton mois"))
            } footer: {
                Group {
                    if let bounds = PayDayPeriod.bounds(payDay: userSettingsStore.payDayOfMonth) {
                        Text("\(PayDayPeriod.monthName) court du \(bounds.start) au \(bounds.end).")
                    } else {
                        Text("Le mois suit le calendrier.")
                    }
                }
                .foregroundStyle(Color.textSecondary)
            }
            .listRowSettingsBackground()

            if featureFlags.isNetWorthEnabled, !assetStore.activeAssets.isEmpty {
                Section {
                    AccountPickerField(
                        selection: defaultAccountBinding,
                        title: AppLocale.string("Compte par défaut"),
                        style: .row,
                        isDefaultAccountSetting: true
                    )
                } header: {
                    SettingsSectionHeader(text: AppLocale.string("Mon budget"))
                } footer: {
                    Text("Chaque nouveau mouvement démarre sur ce compte. Tu peux le changer à chaque fois.")
                        .foregroundStyle(Color.textSecondary)
                }
                .listRowSettingsBackground()
            }

            Section {
                reminderToggle(
                    "Rappel du jour de paie", detail: "Pour ouvrir ton nouveau mois", isOn: reminderBinding
                )
                reminderToggle(
                    "Récap du lundi", detail: "Ta semaine et ce qu'il te reste", isOn: weeklyRecapBinding
                )
            } header: {
                SettingsSectionHeader(text: AppLocale.string("Rappels"))
            } footer: {
                Text("Tu peux couper quand tu veux.")
                    .foregroundStyle(Color.textSecondary)
            }
            .listRowSettingsBackground()

            Section {
                Toggle(isOn: diagnosticSharingBinding) {
                    Text("Partager les diagnostics")
                        .font(PulpeTypography.rowTitle)
                }
                .tint(Color.pulpePrimary)
            } header: {
                SettingsSectionHeader(text: AppLocale.string("Données et confidentialité"))
            } footer: {
                // One literal, continued across lines: `"a" + "b"` is a String expression,
                // so `Text` picks its non-localizing overload and the copy never reaches
                // the catalog. Same trap everywhere long copy is wrapped.
                Text("""
                    Erreurs et événements techniques, liés à ton compte pour t'aider plus vite. \
                    Aucun montant ni texte saisi.
                    """)
                .foregroundStyle(Color.textSecondary)
            }
            .listRowSettingsBackground()
        }
        .scrollContentBackground(.hidden)
        .pulpeBackground()
        .listStyle(.insetGrouped)
        .localizedNavigationTitle("Préférences")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(removing: .title)
        .keyboardFieldNavigation(focus: $currencyConverterFocus, order: [.input])
        .task { if featureFlags.isNetWorthEnabled { await assetStore.loadIfNeeded() } }
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            await reconcileReminderState()
        }
        .sheet(isPresented: $showPayDayPicker) {
            PayDayPickerSheet()
        }
    }

    private func reminderToggle(
        _ title: LocalizedStringKey, detail: LocalizedStringKey, isOn: Binding<Bool>
    ) -> some View {
        Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                Text(title)
                    .font(PulpeTypography.rowTitle)
                Text(detail)
                    .font(PulpeTypography.footnote)
                    .foregroundStyle(Color.textSecondary)
            }
        }
        .tint(Color.pulpePrimary)
    }

    /// User-driven toggle state. A custom `Binding` (not `.onChange`) so the
    /// programmatic revert on denial mutates `remindersEnabled` directly WITHOUT
    /// re-invoking this setter — `.onChange` fired on every write, including the revert,
    /// and double-logged `reminder_toggled`.
    private var reminderBinding: Binding<Bool> {
        Binding(
            get: { remindersEnabled },
            set: { newValue in
                remindersEnabled = newValue  // optimistic; reverted below on denial
                reminderTask?.cancel()  // latest toggle wins; a stale in-flight apply must not land after this one
                reminderTask = Task { await applyReminderPreference(newValue) }
            }
        )
    }

    /// Same latest-wins shape as `reminderBinding`.
    private var weeklyRecapBinding: Binding<Bool> {
        Binding(
            get: { weeklyRecapEnabled },
            set: { newValue in
                weeklyRecapEnabled = newValue
                weeklyRecapTask?.cancel()
                weeklyRecapTask = Task(name: "PreferencesView.weeklyRecap") {
                    await applyWeeklyRecapPreference(newValue)
                }
            }
        )
    }

    /// An archived or deleted element reads as « Aucun »: the server clears it the same way.
    private var defaultAccountBinding: Binding<String?> {
        Binding(
            get: { assetStore.offeredDefaultAccountId(userSettingsStore.defaultAccountId) },
            set: { id in Task { await userSettingsStore.setDefaultAccount(id) } }
        )
    }

    private var diagnosticSharingBinding: Binding<Bool> {
        Binding(
            get: { diagnosticSharingEnabled },
            set: { enabled in
                diagnosticSharingEnabled = enabled
                AnalyticsService.shared.setDiagnosticSharingEnabled(enabled)
            }
        )
    }

    /// Applies the toggle: schedule on enable (requesting authorization first), cancel
    /// on disable. Latest toggle wins: the binding cancels the previous in-flight task,
    /// and every suspension re-checks cancellation before touching prefs or the toggle —
    /// otherwise a rapid ON→OFF let the stale enable resume last and re-persist `true`
    /// under an OFF toggle, which the next foreground reconcile then "restored".
    /// Analytics fire HERE — after grant/deny resolves — so a denied enable never emits
    /// a phantom `enabled: true`. Permission events fire only when the OS prompt
    /// actually resolved (prior status `.notDetermined`): `requestAuthorization` replays
    /// the stored verdict on every later call, so re-emitting would count toggle churn
    /// as grants/denials — and they fire even if superseded, because the prompt verdict
    /// is a fact regardless of where the toggle landed. On denial, flip the toggle back
    /// so it never claims reminders are on when the system won't deliver them.
    private func applyReminderPreference(_ enabled: Bool) async {
        guard !Task.isCancelled else { return }
        guard enabled else {
            reminderPrefs.setRemindersEnabled(false)
            captureToggle(.monthly, enabled: false)
            await NotificationScheduler.shared.cancelMonthlyReminder()
            return
        }
        let granted = await authorizeNotifications()
        guard !Task.isCancelled else { return }
        guard granted else {
            reminderPrefs.setRemindersEnabled(false)
            remindersEnabled = false  // revert; direct write does not re-invoke the binding setter
            return
        }
        reminderPrefs.setRemindersEnabled(true)
        captureToggle(.monthly, enabled: true)
        // Settings not loaded yet → don't schedule for a made-up day 1; prefs are on,
        // so the next foreground reschedule heals with the real pay-day.
        guard let payDay = userSettingsStore.payDayOfMonth else { return }
        await NotificationScheduler.shared.scheduleMonthlyReminder(payDay: payDay)
    }

    /// Same contract as `applyReminderPreference`. The recap needs budget figures, so a
    /// fresh snapshot schedules it: the one taken on leaving the app is not guaranteed to
    /// finish.
    private func applyWeeklyRecapPreference(_ enabled: Bool) async {
        guard !Task.isCancelled else { return }
        guard enabled else {
            reminderPrefs.setWeeklyRecapEnabled(false)
            captureToggle(.weeklyRecap, enabled: false)
            await NotificationScheduler.shared.cancelWeeklyRecaps()
            return
        }
        let granted = await authorizeNotifications()
        guard !Task.isCancelled else { return }
        reminderPrefs.setWeeklyRecapEnabled(granted)
        guard granted else {
            weeklyRecapEnabled = false  // revert; direct write skips the binding setter
            return
        }
        captureToggle(.weeklyRecap, enabled: true)
        await WidgetDataSyncService.shared.syncAll()
    }

    private func captureToggle(_ reminder: NotificationScheduler.Reminder, enabled: Bool) {
        AnalyticsService.shared.capture(
            .reminderToggled, properties: ["enabled": enabled, "reminder": reminder.rawValue]
        )
    }

    /// Fires the one-shot OS prompt, unless the toggle was already superseded: then
    /// `false`, and the caller's cancellation check bails before touching anything.
    /// Permission events only when the prompt actually resolved (see above).
    private func authorizeNotifications() async -> Bool {
        let promptShown = await NotificationScheduler.shared.authorizationStatus() == .notDetermined
        guard !Task.isCancelled else { return false }
        let granted = await NotificationScheduler.shared.requestAuthorization()
        if promptShown {
            AnalyticsService.shared.capture(
                granted ? .notificationPermissionGranted : .notificationPermissionDenied
            )
        }
        return granted
    }

    /// Reconciles stale ON toggles: if reminders were enabled but notifications have
    /// since been revoked in iOS Settings, flip the toggles off so they never lie about
    /// reminders the system won't deliver. Silent — not a user action, no analytics.
    private func reconcileReminderState() async {
        let isAuthorized = await NotificationScheduler.shared.authorizationStatus() == .authorized
        remindersEnabled = reminderPrefs.reconcileAuthorization(isAuthorized: isAuthorized)
        weeklyRecapEnabled = reminderPrefs.weeklyRecapEnabled

        if !isAuthorized {
            await NotificationScheduler.shared.cancelAllReminders()
        }
    }
}

#Preview {
    NavigationStack {
        PreferencesView()
            .environment(AppState())
            .environment(UserSettingsStore())
            .environment(AssetStore())
            .environment(FeatureFlagsStore())
            .environment(CurrentMonthStore())
            .environment(BudgetListStore())
            .environment(DashboardStore())
    }
}
