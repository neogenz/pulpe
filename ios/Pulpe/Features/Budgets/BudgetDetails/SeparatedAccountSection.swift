import SwiftUI

/// A separated account's movements for the month (PUL-389), under the budget's own sections: its
/// prévisions and free movements point, edit and delete like the others, and none of them counts in
/// « Disponible à dépenser ». The header totals what the account moved this month.
struct SeparatedAccountSection: View {
    let section: BudgetDetailsScreenState.SeparatedSection
    let currency: SupportedCurrency
    let goalNamesById: [String: String]
    let tagNamesById: [String: String]
    /// The accounts of Mon patrimoine by id, to name the one a prévision is linked to.
    var assetsById: [String: Asset] = [:]
    let onPrepareTogglePointed: (BudgetLine) -> Bool
    let onTapLine: (BudgetLine) -> Void
    let onToggleLine: (BudgetLine) -> Void
    let onTapTransaction: (Transaction) -> Void
    let onToggleTransaction: (Transaction) -> Void

    /// « Entrées 10 000 · Sorties 8 000 »
    private var totals: String {
        let income = section.income.asAmount(for: currency)
        let expenses = section.expenses.asAmount(for: currency)
        return AppLocale.string("Entrées \(income) · Sorties \(expenses)")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            header
            VStack(spacing: 0) {
                ForEach(section.items) { item in
                    if item.id != section.items.first?.id {
                        Divider().padding(.leading, DesignTokens.ListRow.dividerInset)
                    }
                    BudgetLineMixedRow(
                        line: item.line,
                        consumption: item.consumption,
                        isSyncing: item.isSyncing,
                        currency: currency,
                        savingsGoalName: item.line.savingsGoalId.flatMap { goalNamesById[$0] },
                        tagNames: TagChips.names(for: item.line.tagIds, namesById: tagNamesById),
                        savingsWithdrawalOriginMonthName: nil,
                        counterpart: BudgetLineCounterpart.of(
                            line: item.line,
                            assetsById: assetsById,
                            hasGoalFact: item.line.savingsGoalId.flatMap { goalNamesById[$0] } != nil
                                || item.line.savingsGoalSource != nil
                        ),
                        showsCheckingTip: false,
                        onPrepareTogglePointed: { onPrepareTogglePointed(item.line) },
                        onTap: { onTapLine(item.line) },
                        onTogglePointed: { onToggleLine(item.line) }
                    )
                }
                ForEach(section.free) { item in
                    if !section.items.isEmpty || item.id != section.free.first?.id {
                        Divider().padding(.leading, DesignTokens.ListRow.dividerInset)
                    }
                    BudgetDetailsFreeTransactionRow(
                        transaction: item.transaction,
                        isSyncing: item.isSyncing,
                        currency: currency,
                        tagNames: TagChips.names(for: item.transaction.tagIds, namesById: tagNamesById),
                        onTap: { onTapTransaction(item.transaction) },
                        onTogglePointed: { onToggleTransaction(item.transaction) }
                    )
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeRowCard()
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .padding(.top, DesignTokens.Spacing.xxl)
        .accessibilityIdentifier("separatedSection-\(section.accountId)")
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.sm) {
                Text(section.name)
                    .font(PulpeTypography.sectionTitle)
                    .foregroundStyle(Color.textPrimary)
                SeparatedBadge()
            }
            Text("Ne compte pas dans Disponible à dépenser")
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
            Text(totals)
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .sensitiveAmount()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}
