import SwiftUI

// MARK: - Movement lists

/// The separated accounts' sections under the budget's own, split out to keep the main
/// view file under the feature's 350-LOC budget (same precedent as `+Routing`). The
/// budget's unplanned movements are rows of their kind's section.
extension BudgetDetailsView {
    @ViewBuilder
    var movementLists: some View {
        let screenState = projector.screenState

        ForEach(screenState.separated) { section in
            SeparatedAccountSection(
                section: section,
                currency: userSettingsStore.currency,
                goalNamesById: savingsGoalNamesById,
                tagNamesById: tagStore.namesById,
                assetsById: assetsById,
                onPrepareTogglePointed: coordinator.prepareToggleBudgetLine,
                onTapLine: { router.push(.lineDetail(lineId: $0.id)) },
                onToggleLine: { handlePointGesture(on: $0) },
                onTapTransaction: { router.present(.movement(lineId: nil, transactionId: $0.id)) },
                onToggleTransaction: toggleTransaction
            )
        }
    }

    func toggleTransaction(_ transaction: Transaction) {
        Task { await coordinator.dispatch(.toggleTransaction(transaction)) }
    }
}
