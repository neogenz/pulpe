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
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                PageHeader(title: AppLocale.string("Préférences"))
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                    CurrencySettingView(converterFocus: $currencyConverterFocus)
                    LanguageSettingView()
                    monthGroup
                    if featureFlags.isNetWorthEnabled, !assetStore.activeAssets.isEmpty {
                        defaultAccountGroup
                    }
                    remindersGroup
                    privacyGroup
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
            }
            .padding(.top, DesignTokens.Spacing.sm)
            .padding(.bottom, DesignTokens.Spacing.xxl)
        }
        .background { Color.appBackground.ignoresSafeArea() }
        .pageTitleInHeader("Préférences")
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

    private var monthGroup: some View {
        SettingsGroup(header: AppLocale.string("Ton mois"), footer: monthFooter) {
            Button { showPayDayPicker = true } label: {
                SettingsRow(title: AppLocale.string("Jour de paie"), value: payDayLabel)
            }
            .buttonStyle(.plain)
        }
    }

    private var monthFooter: String {
        let payDay = userSettingsStore.payDayOfMonth
        guard let bounds = PayDayPeriod.bounds(payDay: payDay) else {
            return AppLocale.string("Le mois suit le calendrier.")
        }
        let month = PayDayPeriod.monthName(payDay: payDay)
        let sentence = AppLocale.string("\(month) court du \(bounds.start) au \(bounds.end).")
        // « déc. » already ends the sentence.
        return sentence.hasSuffix("..") ? String(sentence.dropLast()) : sentence
    }

    private var payDayLabel: String {
        userSettingsStore.payDayOfMonth.map { AppLocale.string("Le \($0)") } ?? AppLocale.string("1er du mois")
    }

    private var defaultAccountGroup: some View {
        SettingsGroup(
            header: AppLocale.string("Mon budget"),
            footer: AppLocale.string(
                "Chaque nouveau mouvement démarre sur ce compte. Tu peux le changer à chaque fois."
            )
        ) {
            AccountPickerField(
                selection: defaultAccountBinding,
                title: AppLocale.string("Compte par défaut"),
                style: .row,
                isDefaultAccountSetting: true
            )
        }
    }

    private var remindersGroup: some View {
        SettingsGroup(
            header: AppLocale.string("Rappels"), footer: AppLocale.string("Tu peux couper quand tu veux.")
        ) {
            reminderToggle(
                "Rappel du jour de paie", detail: "Pour ouvrir ton nouveau mois", isOn: reminderBinding
            )
            FormRowDivider()
            reminderToggle(
                "Récap du lundi", detail: "Ta semaine et ce qu'il te reste", isOn: weeklyRecapBinding
            )
        }
    }

    private var privacyGroup: some View {
        SettingsGroup(
            header: AppLocale.string("Données et confidentialité"),
            footer: AppLocale.string("""
                Erreurs et événements techniques, liés à ton compte pour t'aider plus vite. \
                Aucun montant ni texte saisi.
                """)
        ) {
            Toggle(isOn: diagnosticSharingBinding) {
                Text("Partager les diagnostics")
                    .font(PulpeTypography.rowTitle)
            }
            .tint(Color.pulpePrimary)
            .frame(minHeight: DesignTokens.ListRow.formRowHeight)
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
        .padding(.vertical, DesignTokens.Spacing.sm)
        .frame(minHeight: DesignTokens.ListRow.minHeight)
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
