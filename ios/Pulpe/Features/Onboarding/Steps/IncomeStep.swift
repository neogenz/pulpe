import SwiftUI

struct IncomeStep: View {
    @Bindable var state: OnboardingState
    @State private var showAddIncome = false
    @State private var editingTransaction: OnboardingTransaction?
    @State private var incomeText: String
    /// Opens the keyboard on the income as the step lands, so the user can type without a tap.
    @FocusState private var focusedField: IncomeField?

    private enum IncomeField: Hashable { case income }

    init(state: OnboardingState) {
        self.state = state
        _incomeText = State(initialValue: state.monthlyIncome.flatMap {
            Formatters.amountInput(for: state.currency).string(from: $0 as NSDecimalNumber)
        } ?? "")
    }

    private var customIncomes: [OnboardingTransaction] {
        state.customTransactions.filter { $0.type == .income }
    }

    var body: some View {
        OnboardingStepView(
            step: .income,
            state: state,
            canProceed: state.isIncomeValid,
            subtitle: AppLocale.string("Ton salaire net, ce qui arrive sur ton compte."),
            onNext: { state.nextStep() },
            content: {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
                    // One amount to type: a large figure, no frame (V2 « Onboarding · Revenus »).
                    HeroAmountField(
                        amount: $state.monthlyIncome,
                        amountText: $incomeText,
                        focus: $focusedField,
                        field: .income,
                        currency: state.currency,
                        label: AppLocale.string("Revenu mensuel net, requis"),
                        size: .page
                    )
                    .padding(.horizontal, DesignTokens.Spacing.xs)

                    HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.sm) {
                        Image(systemName: "lock")
                            .font(PulpeTypography.caption2)
                            .accessibilityHidden(true)
                        Text("Personne d'autre ne voit ces montants, pas même moi qui développe Pulpe.")
                            .font(PulpeTypography.captionRegular)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .foregroundStyle(Color.textSecondary)
                    .padding(.horizontal, DesignTokens.Spacing.xs)

                    if !customIncomes.isEmpty {
                        customIncomesSection
                    }

                    OnboardingAddLink(title: AppLocale.string("Ajouter un autre revenu")) { showAddIncome = true }
                }
                .task {
                    guard focusedField == nil else { return }
                    focusedField = .income
                }
            }
        )
        .sheet(isPresented: $showAddIncome) {
            AddCustomExpenseSheet(kind: .income, currency: state.currency, available: state.availableToSpend) { tx in
                state.addCustomTransaction(tx)
            }
            .standardSheetPresentation()
        }
        .sheet(item: $editingTransaction) { tx in
            AddCustomExpenseSheet(editing: tx, currency: state.currency, available: state.availableToSpend) { updated in
                state.replaceCustomTransaction(id: tx.id, with: updated)
            }
            .standardSheetPresentation()
        }
        .trackScreen("Onboarding_Income")
    }

    // MARK: - Custom Incomes

    private var customIncomesSection: some View {
        OnboardingTransactionListSection(
            title: AppLocale.string("Revenus supplémentaires"),
            transactions: customIncomes,
            state: state,
            onEdit: { editingTransaction = $0 }
        )
    }
}

#Preview {
    IncomeStep(state: OnboardingState())
}
