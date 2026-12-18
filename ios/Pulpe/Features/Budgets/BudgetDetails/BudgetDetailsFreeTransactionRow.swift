import SwiftUI

// MARK: - Row

/// A movement filed on no forecast, as a row of its kind's section (V2 `Budget-mois`, « Café Lomi »):
/// the pointing circle, the name over « Imprévu · aujourd'hui », the ink amount (color never codes
/// the kind). Tapping the circle points/unpoints the movement (`onTogglePointed`); tapping the row
/// surface runs `onTap`. No chevron and no « pointé »: the tick says it, as on a forecast's row.
struct BudgetDetailsFreeTransactionRow: View {
    let transaction: Transaction
    let isSyncing: Bool
    let currency: SupportedCurrency
    let tagNames: [String]
    let onTap: () -> Void
    let onTogglePointed: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var pointCompletionGate = PointCompletionGate()

    private var kind: TransactionKind { transaction.kind }
    private var isIncome: Bool { kind == .income }
    private var isSaving: Bool { kind == .saving }
    private var isPointed: Bool { transaction.isChecked }

    /// PointCircle dot color — kind-based, mirroring `BudgetLineMixedRow.dotColor`
    /// minus the over-budget branch (a free transaction has no envelope to
    /// overshoot). Expenses use `financialExpense` so the pointed state stays
    /// visually consistent with envelope rows.
    private var dotColor: Color {
        if isIncome { return .financialIncome }
        if isSaving { return .financialSavings }
        return .financialExpense
    }

    private var accessibilityLabel: String {
        let amount = transaction.amount.asCurrency(currency)
        let pointed = isPointed ? AppLocale.string("Pointé") : AppLocale.string("À pointer")
        let date = transaction.transactionDate.dayMonthFormatted
        let tags = tagNames.isEmpty
            ? ""
            : " · " + AppLocale.string("Tags : \(tagNames.joined(separator: ", "))")
        let origin = transaction.savingsGoalSource.map { " · \($0.accessibilityLabel)" } ?? ""
        return "\(kind.label) · \(transaction.name) · \(amount) · \(date) · \(pointed)\(tags)\(origin)"
    }

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: DesignTokens.Spacing.md) {
                PointCircle(
                    isPointed: isPointed,
                    isSyncing: isSyncing,
                    onCompletionStateChange: { pointCompletionGate.isPending = $0 },
                    onToggle: onTogglePointed
                )
                .padding(.horizontal, -DesignTokens.Checkbox.touchOverhang)

                centerColumn

                Spacer(minLength: DesignTokens.Spacing.sm)

                amountColumn
            }
            .padding(.vertical, DesignTokens.Spacing.md)
            .frame(maxWidth: .infinity, minHeight: DesignTokens.ListRow.minHeight, alignment: .leading)
            .contentShape(Rectangle())
            .animation(
                reduceMotion ? nil : DesignTokens.Animation.gentleSpring,
                value: isPointed
            )
        }
        .buttonStyle(.plain)
        .leadingSwipeAction(
            systemImage: isPointed ? "arrow.uturn.backward" : "checkmark",
            tint: dotColor,
            isEnabled: { !pointCompletionGate.isPending && !isSyncing },
            action: onTogglePointed
        )
        // `.contain` keeps the inner PointCircle as its own focus node so VoiceOver
        // can drive the pointed/unpointed toggle independently of the row's tap-to-open.
        .accessibilityElement(children: .contain)
        .accessibilityLabel(accessibilityLabel)
        .accessibilityHint("Touche pour modifier")
    }

    /// « Imprévu · aujourd'hui », « Imprévu · 5 déc. ».
    static func subtitle(for date: Date, calendar: Calendar = .current) -> String {
        let day = calendar.isDateInToday(date)
            ? AppLocale.string("aujourd'hui")
            : Formatters.dayMonthLabel(for: date)
        return "\(AppLocale.string("Imprévu")) · \(day)"
    }

    private var centerColumn: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            Text(transaction.name)
                .font(PulpeTypography.rowTitle)
                .foregroundStyle(Color.textPrimary)
                .lineLimit(1)
                .truncationMode(.tail)

            HStack(spacing: DesignTokens.Spacing.xs) {
                Text(Self.subtitle(for: transaction.transactionDate))
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .lineLimit(1)

                // Where an income drawn from a savings goal came from (PUL-329) —
                // the same metadata line as the date and the tag count.
                if let source = transaction.savingsGoalSource {
                    SavingsGoalSourceLabel(source: source, followsText: true)
                }

                if !tagNames.isEmpty {
                    TagChips(names: tagNames, presentation: .count, followsText: true)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var amountColumn: some View {
        Text(MovementRowPresentation.amountText(for: transaction, in: currency))
            .font(PulpeTypography.rowAmount)
            .foregroundStyle(Color.textPrimary)
            .lineLimit(1)
            .sensitiveAmount()
            .layoutPriority(1)
    }
}
