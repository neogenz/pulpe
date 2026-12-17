import Foundation

/// The rows tapped in one comparison: they keep their place in the list, checked or not, and the
/// screen stays on the list until a button leaves it. Twin of the web `suggestionList` and `#toggle`.
extension ReconcileAccountsFlow {
    /// A row tapped in this comparison, with the place it held at its first tap and, for a row no
    /// screen of the loaded month holds (an earlier month's), the last write that went through.
    struct Touched: Equatable {
        var suggestion: Suggestion
        let index: Int
        var isChecked: Bool
    }

    var hasTouched: Bool { !touched.isEmpty }

    /// Sends the check, or the uncheck of a row already checked, that `beginCheck(at:)` started through the
    /// screen that opened me: the month's items move the balance the screen already reads. `false` when
    /// refused, the row back as it was.
    func check(
        _ suggestion: Suggestion, checked: Bool = true, realizedBalance: Decimal,
        reloadSeparated: () async -> [Asset]? = { nil },
        reloadEarlier: () async -> [EarlierSeparatedMonth]? = { nil },
        using toggle: () async -> Bool
    ) async -> Bool {
        guard isChecking else { return false }
        defer { isChecking = false }
        onList = true
        let comparedBefore = bankBreakdown(realizedBalance: realizedBalance)?.compared ?? realizedBalance
        let isFirstTouch = !touched.contains { $0.suggestion.id == suggestion.id }
        if isFirstTouch { touched.append(Touched(suggestion: suggestion, index: pendingIndex, isChecked: !checked)) }
        guard await toggle() else {
            // A refused first tap touched nothing: the footer must not read as « a line was checked ».
            if isFirstTouch { touched.removeAll { $0.suggestion.id == suggestion.id } }
            return false
        }
        if let position = touched.firstIndex(where: { $0.suggestion.id == suggestion.id }) {
            touched[position].isChecked = checked
        }
        await reloadSeparatedValues(using: reloadSeparated)
        if suggestion.earlierMonth != nil {
            if checked { forgetEarlier(suggestion.target) }
            await loadEarlier(using: reloadEarlier)
        }
        if beforeChecks?.compared == nil {
            beforeChecks = BeforeChecks(compared: comparedBefore, realized: beforeChecks?.realized ?? realizedBalance)
        }
        return true
    }

    /// The ranked suggestions where each touched row keeps its place and the others fill the remaining
    /// ones in their order, without duplicates.
    static func suggestionList(ranked: [Suggestion], touched: [Suggestion], places: [Int]) -> [Suggestion] {
        let touchedIds = Set(touched.map(\.id))
        var fill = ranked.filter { !touchedIds.contains($0.id) }[...]
        let placed = zip(touched, places).sorted { $0.1 < $1.1 }
        var list: [Suggestion] = []
        var next = placed[...]
        while !next.isEmpty || !fill.isEmpty {
            if let first = next.first, first.1 <= list.count || fill.isEmpty {
                list.append(first.0)
                next = next.dropFirst()
            } else if let row = fill.popFirst() {
                list.append(row)
            }
        }
        return list
    }

    /// The touched rows with their real state: an item of the loaded month reads the page's data; an
    /// earlier month's, which the server no longer lists once checked, keeps its last write.
    func touchedSuggestions(
        lines: [BudgetLine], transactions: [Transaction], sections: [SeparatedAccountMovements]
    ) -> [Suggestion] {
        let allLines = lines + sections.flatMap(\.budgetLines)
        let allTransactions = transactions + sections.flatMap(\.transactions)
        return touched.map { entry in
            var row = entry.suggestion
            row.isChecked = entry.isChecked
            guard row.earlierMonth == nil else { return row }
            switch row.target {
            case .budgetLine(let line):
                row.isChecked = allLines.first { $0.id == line.id }?.isChecked ?? entry.isChecked
            case .transaction(let transaction):
                row.isChecked = allTransactions.first { $0.id == transaction.id }?.isChecked ?? entry.isChecked
            }
            return row
        }
    }
}
