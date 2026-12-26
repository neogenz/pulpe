import SwiftUI

/// Form field that tags a saving prévision to a savings goal (PUL-12).
///
/// Reused by the template-line editor (primary tagging surface) and the
/// budget-line Add/Edit sheets. Callers show it only for `kind == .saving`;
/// `selection` is the goal id (`nil` = "Aucun objectif"). Reads goals from the
/// app-level `SavingsGoalStore` and refreshes them when it appears.
///
/// Two deliberately distinct modes:
/// - `.link` (default) — which goal a saving forecast feeds. Money goes IN.
/// - `.withdrawal` (PUL-329) — which goal funds an income. Money goes OUT, so
///   the list is the server-filtered set of funded goals and the field shows
///   what is left afterwards. There is no "Aucun objectif": once the caller
///   opted in, the choice is required.
/// - `.plannedWithdrawal` (PUL-329 v2) — which goal an income FORECAST announces
///   a withdrawal from. Nothing leaves the pot yet, so every goal is listed
///   whatever it holds today, and the preview reads the projection of the
///   budget's own month rather than the current balance.
///
/// PUL-313 — when the caller passes `budgetPeriod`, goals whose deadline falls
/// before it are listed but disabled: `enforce_savings_goal_line_link` would
/// reject the link with a 422. Listed, not hidden — a goal that silently
/// disappears is unexplainable. Template lines pass no period and stay
/// unfiltered; the trigger's horizon branch only bounds `budget_line`.
/// `budgetPeriod` can move under a live selection (a spread window extended past
/// a goal's deadline), so the selection is reconciled against it, not just the
/// goal list. A withdrawal passes no period: taking money out of a goal is not
/// bound by the deadline that bounds paying into it.
struct SavingsGoalPickerField: View {
    enum Mode {
        case link
        case withdrawal
        case plannedWithdrawal

        /// Both withdrawal modes read the goals list rather than the balance-bearing
        /// options, and neither is bound by the deadline that bounds paying in.
        var usesGoalsList: Bool { self != .withdrawal }
    }

    /// Local pre-check of a withdrawal choice, kept as a value so it can be
    /// reasoned about (and tested) without a view. The backend stays the
    /// authority; this only spares the user a round-trip.
    struct WithdrawalState: Equatable {
        let selectedOption: SavingsGoalWithdrawalOption?
        /// Already converted into the account currency (RG-009): comparing the
        /// typed amount would weigh a foreign-currency figure against a balance
        /// held in another one.
        let withdrawalAmount: Decimal?
        let isLoading: Bool
        let hasError: Bool

        /// What the goal holds once this income is taken out.
        var remainingAmount: Decimal? {
            guard let selectedOption, let withdrawalAmount else { return nil }
            return (
                selectedOption.availableAmount.rounded(2)
                    - withdrawalAmount.rounded(2)
            ).rounded(2)
        }

        /// Même écart au centime que le serveur : plafond, aperçu et validation
        /// décrivent exactement le même solde.
        var hasInsufficientBalance: Bool {
            guard let remainingAmount else { return false }
            return remainingAmount < 0
        }

        var isReady: Bool {
            guard !isLoading, !hasError else { return false }
            guard selectedOption != nil, withdrawalAmount != nil else { return false }
            return !hasInsufficientBalance
        }
    }

    struct SelectionState: Equatable {
        let hasLoadedOnce: Bool
        let isLoading: Bool
        let hasError: Bool
        let knownGoalIDs: Set<String>
        /// Goals the caller's period can still link to — NOT every known goal. The
        /// period moves under a live selection when a spread window is extended.
        let linkableGoalIDs: Set<String>
        /// Whether the live selection was made in this picker rather than handed in.
        let pickedHere: Bool

        /// The two reasons a selection can go stale are NOT symmetric. A goal that
        /// vanished can never be saved again, so it drops whoever chose it. A goal
        /// that is merely out of horizon was legitimately linkable when the line was
        /// saved, and an edit sheet opens carrying it — withdrawing that on open
        /// would edit the user's data for them, so only a pick made here is taken back.
        func reconciled(_ selection: String?) -> String? {
            guard hasLoadedOnce, !isLoading, !hasError, let selection else {
                return selection
            }
            guard knownGoalIDs.contains(selection) else { return nil }
            if linkableGoalIDs.contains(selection) { return selection }
            return pickedHere ? nil : selection
        }
    }

    @Binding var selection: String?
    var mode: Mode = .link
    var budgetPeriod: BudgetPeriod?
    /// Withdrawal mode only: the amount actually taken out, already converted
    /// into the account currency (RG-009). Comparing the typed amount would
    /// weigh a foreign-currency figure against a balance held in another one.
    var withdrawalAmount: Decimal?
    /// Bump to re-read the options after the backend refused a stale balance.
    var withdrawalRefreshToken = 0
    /// Fires whenever the local checks agree the selection could be submitted.
    var onWithdrawalReadinessChange: (Bool) -> Void = { _ in }
    /// What the goal would keep, for the caller's own sentence; `nil` while unknown.
    var onWithdrawalRemainingChange: (Decimal?) -> Void = { _ in }
    /// `.row` drops the eyebrow and reads as one line of a `FormCard`.
    var style: FormRowStyle = .standalone

    @State private var pickedHere = false

    @Environment(SavingsGoalStore.self) private var store
    @Environment(UserSettingsStore.self) private var userSettingsStore

    /// The deadline period a goal puts a saving out of reach past, or `nil` when
    /// the link is allowed. Mirrors the trigger's own arithmetic through the
    /// shared period port — an undated goal has no horizon to fall outside of,
    /// and neither does a template line, which carries no period at all.
    static func exceededDeadline(
        for goal: SavingsGoal,
        budgetPeriod: BudgetPeriod?,
        payDayOfMonth: Int?
    ) -> BudgetPeriod? {
        guard let budgetPeriod, let targetDate = goal.targetDateValue else { return nil }
        let deadline = BudgetPeriodCalculator.periodForDate(targetDate, payDayOfMonth: payDayOfMonth)
        return BudgetPeriodCalculator.comparePeriods(budgetPeriod, deadline) > 0 ? deadline : nil
    }

    private func exceededDeadline(for goal: SavingsGoal) -> BudgetPeriod? {
        Self.exceededDeadline(
            for: goal,
            budgetPeriod: budgetPeriod,
            payDayOfMonth: userSettingsStore.payDayOfMonth
        )
    }

    private var selectedGoal: SavingsGoal? {
        guard let selection else { return nil }
        return store.goals.first { $0.id == selection }
    }

    private var title: String {
        AppLocale.string(mode == .link ? "Objectif" : "Objectif utilisé")
    }

    private var selectionState: SelectionState {
        SelectionState(
            hasLoadedOnce: store.hasLoadedOnce,
            isLoading: store.isLoading,
            hasError: store.error != nil,
            knownGoalIDs: Set(store.goals.map(\.id)),
            linkableGoalIDs: Set(store.goals.filter { exceededDeadline(for: $0) == nil }.map(\.id)),
            pickedHere: pickedHere
        )
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            if style == .standalone {
                Text(title)
                    .font(PulpeTypography.labelMedium)
                    .foregroundStyle(Color.onSurfaceVariant)
            }

            switch mode {
            case .withdrawal:
                SavingsGoalWithdrawalPicker(
                    selection: $selection,
                    withdrawalAmount: withdrawalAmount,
                    refreshToken: withdrawalRefreshToken,
                    style: style,
                    onReadinessChange: onWithdrawalReadinessChange,
                    onRemainingChange: onWithdrawalRemainingChange
                )
            case .plannedWithdrawal:
                SavingsGoalPlannedWithdrawalPicker(
                    selection: $selection,
                    withdrawalAmount: withdrawalAmount,
                    budgetPeriod: budgetPeriod,
                    style: style,
                    onReadinessChange: onWithdrawalReadinessChange
                )
            case .link:
                pickerContent
            }
        }
        .task {
            guard mode.usesGoalsList else { return }
            await store.loadIfNeeded()
        }
        .onChange(of: selectionState, initial: true) { _, state in
            guard mode == .link else { return }
            selection = state.reconciled(selection)
        }
    }

    @ViewBuilder
    private var pickerContent: some View {
        if store.hasError {
            errorContent
        } else if !store.hasLoadedOnce {
            loadingContent
        } else if store.goals.isEmpty {
            emptyContent
        } else {
            menuContent
        }
    }

    private var errorContent: some View {
        savingsGoalFieldError { Task { await store.forceRefresh() } }
    }

    private var loadingContent: some View {
        savingsGoalFieldLoading()
    }

    private var emptyContent: some View {
        savingsGoalFieldSurface(style: style) {
            Text("Aucun objectif disponible")
                .foregroundStyle(Color.onSurfaceVariant)
        }
        .accessibilityLabel("Aucun objectif d'épargne disponible")
    }

    private var menuContent: some View {
        Menu {
            savingsGoalPickerButton(title: AppLocale.string("Aucun objectif"), isSelected: selection == nil) {
                pickedHere = true
                selection = nil
            }
            Divider()
            ForEach(store.goals) { goal in
                if let deadline = exceededDeadline(for: goal) {
                    savingsGoalPickerButton(
                        title: goal.name,
                        subtitle: AppLocale.string(
                            "Échéance dépassée · \(Formatters.monthName(for: deadline.month)) \(deadline.year)"
                        ),
                        isSelected: goal.id == selection
                    ) {}
                    .disabled(true)
                } else {
                    savingsGoalPickerButton(title: goal.name, isSelected: goal.id == selection) {
                        pickedHere = true
                        selection = goal.id
                    }
                }
            }
        } label: {
            savingsGoalMenuLabel(
                style: style,
                title: title,
                value: selectedGoal?.name ?? AppLocale.string("Aucun objectif"),
                isPlaceholder: selectedGoal == nil
            )
        }
        .accessibilityLabel("Objectif d'épargne")
        .accessibilityValue(selectedGoal?.name ?? AppLocale.string("Aucun objectif"))
    }
}

// MARK: - Withdrawal mode (PUL-329)

/// Presentation of the funded-goal choice. Owns its own fetch: the option list
/// carries balances, which the goals cache does not.
private struct SavingsGoalWithdrawalPicker: View {
    @Environment(\.amountsHidden) private var amountsHidden

    @Binding var selection: String?
    let withdrawalAmount: Decimal?
    let refreshToken: Int
    let style: FormRowStyle
    let onReadinessChange: (Bool) -> Void
    let onRemainingChange: (Decimal?) -> Void

    @Environment(SavingsGoalStore.self) private var store
    @State private var options: [SavingsGoalWithdrawalOption] = []
    @State private var isLoading = true
    @State private var error: Error?

    private var state: SavingsGoalPickerField.WithdrawalState {
        SavingsGoalPickerField.WithdrawalState(
            selectedOption: selection.flatMap { id in options.first { $0.goalId == id } },
            withdrawalAmount: withdrawalAmount,
            isLoading: isLoading,
            hasError: error != nil
        )
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            content
        }
        .task(id: refreshToken) { await load() }
        .onChange(of: state.isReady, initial: true) { _, isReady in
            onReadinessChange(isReady)
        }
        .onChange(of: state.remainingAmount, initial: true) { _, remaining in
            onRemainingChange(remaining)
        }
    }

    @ViewBuilder
    private var content: some View {
        if error != nil {
            errorContent
        } else if isLoading {
            loadingContent
        } else if options.isEmpty {
            Text("Aucun objectif n'a d'argent disponible pour l'instant.")
                .font(PulpeTypography.footnote)
                .foregroundStyle(Color.onSurfaceVariant)
        } else {
            menuContent
            notes
        }
    }

    private var errorContent: some View {
        savingsGoalFieldError { Task { await load() } }
    }

    private var loadingContent: some View {
        savingsGoalFieldLoading()
    }

    private var menuContent: some View {
        Menu {
            ForEach(options) { option in
                savingsGoalPickerButton(
                    title: "\(option.name) · \(option.availableAmount.asCurrency(option.currency))",
                    isSelected: option.goalId == selection
                ) {
                    selection = option.goalId
                }
            }
        } label: {
            savingsGoalMenuLabel(
                style: style,
                title: state.selectedOption?.name ?? AppLocale.string("Objectif utilisé"),
                value: state.selectedOption.map(savedLabel) ?? AppLocale.string("Choisis un objectif"),
                isPlaceholder: state.selectedOption == nil,
                isValueSensitive: state.selectedOption != nil
            )
        }
        .accessibilityLabel("Objectif utilisé")
        .accessibilityValue(
            state.selectedOption.map { amountsHidden ? $0.name : "\($0.name), \(savedLabel($0))" }
                ?? AppLocale.string("Aucun objectif choisi")
        )
    }

    private func savedLabel(_ option: SavingsGoalWithdrawalOption) -> String {
        AppLocale.string("\(option.availableAmount.asAmount(for: option.currency)) épargnés")
    }

    @ViewBuilder
    private var notes: some View {
        if state.hasInsufficientBalance {
            note(AppLocale.string("Ce montant dépasse ce que contient l'objectif."), color: .destructivePrimary)
        } else if state.selectedOption?.status == .completed {
            note(
                AppLocale.string("Cet objectif reste atteint. Tu pourras le rouvrir depuis son détail."),
                color: .onSurfaceVariant
            )
        }
    }

    /// Free text at the end of a `FormCard`, whose rows carry their own height: without the bottom
    /// padding the card cuts it.
    private func note(_ text: String, color: Color) -> some View {
        Text(text)
            .font(PulpeTypography.footnote)
            .foregroundStyle(color)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.bottom, style == .row ? DesignTokens.Spacing.lg : DesignTokens.Spacing.none)
    }

    private func load() async {
        isLoading = true
        error = nil
        defer { isLoading = false }
        do {
            // A refresh means the displayed balances were refused: bypass the cache.
            options = try await store.fetchWithdrawalOptions(forceRefresh: refreshToken > 0)
            if let selection, !options.contains(where: { $0.goalId == selection }) {
                self.selection = nil
            }
        } catch {
            self.error = error
        }
    }
}

// MARK: - Shared field chrome
