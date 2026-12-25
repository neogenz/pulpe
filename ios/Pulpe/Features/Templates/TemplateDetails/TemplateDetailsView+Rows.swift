import SwiftUI

// MARK: - Template Line Row

/// One ledger row of the template detail (V2 `row`): the name, a words-only subtitle
/// (« Une fois », « Objectif », the tag count; nothing for a plain monthly line) and the amount in ink, no icon.
struct TemplateLineRow: View {
    let line: TemplateLine
    let tagNamesById: [String: String]
    let onEdit: () -> Void

    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(SavingsGoalStore.self) private var savingsGoalStore
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    static func goalName(for goalId: String?, in goals: [SavingsGoal]) -> String? {
        guard let goalId else { return nil }
        return goals.first { $0.id == goalId }?.name
    }

    private var goalName: String? {
        Self.goalName(for: line.savingsGoalId, in: savingsGoalStore.goals)
    }

    private var subtitle: String? {
        TemplatePresentation.lineSubtitle(recurrence: line.recurrence, isLinkedToGoal: goalName != nil)
    }

    /// An income is signed, the rest are plain.
    private var amountText: String {
        let amount = line.amount.asAmount(for: userSettingsStore.currency)
        return line.kind == .income ? "+" + amount : amount
    }

    var body: some View {
        let layout = dynamicTypeSize.rowLayout()
        Button(action: onEdit) {
            HStack(spacing: DesignTokens.Spacing.md) {
                layout {
                    nameColumn
                        .frame(maxWidth: .infinity, alignment: .leading)

                    Text(amountText)
                        .font(PulpeTypography.rowAmount)
                        .foregroundStyle(Color.textPrimary)
                        .lineLimit(1)
                        .minimumScaleFactor(DesignTokens.TextScale.floor)
                        .sensitiveAmount()
                }

                RowChevron()
            }
            .padding(.vertical, DesignTokens.ListRow.verticalPadding + DesignTokens.Spacing.xxs)
            .frame(minHeight: DesignTokens.ListRow.minHeight)
            .contentShape(Rectangle())
        }
        .plainPressedButtonStyle()
        .accessibilityHint("Touche pour modifier")
    }

    private var nameColumn: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.dividerGap) {
            Text(line.name)
                .font(PulpeTypography.rowTitle)
                .foregroundStyle(Color.textPrimary)
                .lineLimit(dynamicTypeSize.rowLineLimit)

            let tagNames = TagChips.names(for: line.tagIds, namesById: tagNamesById)
            if subtitle != nil || !tagNames.isEmpty {
                HStack(spacing: DesignTokens.Spacing.xs) {
                    if let subtitle {
                        Text(subtitle)
                            .font(PulpeTypography.captionRegular)
                            .foregroundStyle(Color.textSecondary)
                            .lineLimit(dynamicTypeSize.rowLineLimit)
                            .ifLet(goalName) { view, _ in
                                view.accessibilityIdentifier("templateLineGoalChip-\(line.id)")
                            }
                    }
                    if !tagNames.isEmpty {
                        TagChips(names: tagNames, presentation: .count, followsText: true)
                    }
                }
            }
        }
    }
}
