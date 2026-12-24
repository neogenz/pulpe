import SwiftUI

// MARK: - Previews

private extension BudgetLine {
    static func preview(
        id: String = UUID().uuidString,
        name: String,
        amount: Decimal,
        kind: TransactionKind,
        recurrence: TransactionRecurrence = .fixed,
        isChecked: Bool = false,
        savingsGoalId: String? = nil,
        spreadGroupId: UUID? = nil,
        savingsWithdrawalGroupId: UUID? = nil
    ) -> BudgetLine {
        var line = BudgetLine(
            id: id,
            budgetId: "preview-budget",
            templateLineId: nil,
            savingsGoalId: savingsGoalId,
            name: name,
            amount: amount,
            kind: kind,
            recurrence: recurrence,
            isManuallyAdjusted: false,
            checkedAt: isChecked ? Date() : nil,
            createdAt: Date(),
            updatedAt: Date()
        )
        line.spreadGroupId = spreadGroupId
        line.savingsWithdrawalGroupId = savingsWithdrawalGroupId
        return line
    }
}

private struct RowCase {
    let line: BudgetLine
    // Literals: the projector computes them at runtime, and `no_formula_in_view_body` forbids it here.
    let consumption: BudgetFormulas.Consumption
    var savingsGoalName: String?
    var tagNames: [String] = []

    static let all: [Self] = [
        Self(
            line: .preview(name: "Maison", amount: 413, kind: .saving, savingsGoalId: "goal", spreadGroupId: UUID()),
            consumption: .init(allocated: 0, available: 413, percentage: 0),
            savingsGoalName: "Maison"
        ),
        Self(
            line: .preview(name: "compte maison", amount: 197, kind: .income, savingsWithdrawalGroupId: UUID()),
            consumption: .init(allocated: 0, available: 197, percentage: 0),
            tagNames: ["Maison", "Travaux", "Urgent"]
        ),
        Self(
            line: .preview(name: "Test", amount: 5, kind: .expense, spreadGroupId: UUID()),
            consumption: .init(allocated: 0, available: 5, percentage: 0),
            tagNames: ["Assurance", "Abonnements", "Alimentation"]
        ),
        Self(
            line: .preview(name: "Téléphone", amount: 100, kind: .expense),
            consumption: .init(allocated: 0, available: 100, percentage: 0)
        ),
        Self(
            line: .preview(name: "Courses", amount: 800, kind: .expense),
            consumption: .init(allocated: 540, available: 260, percentage: 67.5)
        ),
        Self(
            line: .preview(name: "Sorties & loisirs", amount: 300, kind: .expense),
            consumption: .init(allocated: 320, available: -20, percentage: 106.7)
        ),
        Self(
            line: .preview(name: "Salaire", amount: 7500, kind: .income),
            consumption: .init(allocated: 3000, available: 4500, percentage: 40)
        ),
        Self(
            line: .preview(name: "Épargne du mois", amount: 600, kind: .saving),
            consumption: .init(allocated: 600, available: 0, percentage: 100)
        ),
        Self(
            line: .preview(name: "Loyer", amount: 2100, kind: .expense, isChecked: true),
            consumption: .init(allocated: 2100, available: 0, percentage: 100)
        ),
    ]
}

private struct BudgetLineMixedRowPreviewHost: View {
    var body: some View {
        ScrollView {
            VStack(spacing: DesignTokens.Spacing.sm) {
                ForEach(Array(RowCase.all.enumerated()), id: \.offset) { _, item in
                    BudgetLineMixedRow(
                        line: item.line,
                        consumption: item.consumption,
                        isSyncing: false,
                        currency: .chf,
                        savingsGoalName: item.savingsGoalName,
                        tagNames: item.tagNames,
                        onTap: {},
                        onTogglePointed: {}
                    )
                }
            }
            .padding(DesignTokens.Spacing.lg)
        }
        .background(Color.appBackground)
    }
}

#Preview("Every row state") {
    BudgetLineMixedRowPreviewHost()
        .preferredColorScheme(.light)
}

#Preview("Every row state · AX3 dark") {
    BudgetLineMixedRowPreviewHost()
        .dynamicTypeSize(.accessibility3)
        .preferredColorScheme(.dark)
}
