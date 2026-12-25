import SwiftUI

// MARK: - Routing

/// Push destination builders for `BudgetDetailsView`, split out to keep the main
/// view file under the feature's 350-LOC budget (same precedent as the
/// `BudgetLineDetailPage` ↔ `+Hero` split). The sheets live in
/// `BudgetDetailSheetContent`, shared with `EditTransactionHost`. The members used
/// here (`coordinator`, `router`, `tagStore`, `toastContext`) are declared
/// non-private on the view for this reason.
extension BudgetDetailsView {
    /// Lives here rather than on the view so the page stays under its LOC budget;
    /// every consumer is a routing or mutation call site anyway.
    var toastContext: ToastContext {
        ToastContext(
            toastManager: appState.toastManager,
            presentationCurrency: userSettingsStore.currency,
            amountsHidden: amountsHidden
        )
    }

    func handlePointGesture(on line: BudgetLine) {
        Task {
            guard line.isPlannedSavingsWithdrawal else {
                await coordinator.dispatch(
                    .toggleLine(line, toastContext, amountsHidden: amountsHidden)
                )
                return
            }
            switch await coordinator.pointPlannedWithdrawal(
                line, context: toastContext, payDayOfMonth: userSettingsStore.payDayOfMonth
            ) {
            case .handled:
                break
            case .openRealizationForm:
                router.present(.movement(lineId: line.id, transactionId: nil))
            case .openLineDetail:
                openLine(line.id)
            }
        }
    }

    var monthContext: BudgetMonthContext {
        BudgetMonthContext(coordinator: coordinator, projector: projector, router: router)
    }

    func openLine(_ lineId: String) {
        router.push(.lineDetail(lineId: lineId, page: monthContext))
    }

    /// Reads the route's own page, never this view's: it also resolves the lines of a month above.
    @ViewBuilder
    func pushDestination(for route: BudgetLinePushRoute) -> some View {
        switch route {
        case .lineDetail(let lineId, let page):
            BudgetLineDetailPage(
                lineId: lineId,
                tagNamesById: tagStore.namesById,
                onEditLine: { line in page.router.present(.editBudgetLine(line)) }
            )
            .ignoresForeignKeyboardInset()
            .environment(page.coordinator)
            .environment(page.projector)
            .environment(page.router)
        }
    }
}
