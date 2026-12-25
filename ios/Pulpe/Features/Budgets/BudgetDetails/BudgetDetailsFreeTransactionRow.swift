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

    @Environment(\.amountsHidden) private var amountsHidden
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var pointCompletionGate = PointCompletionGate()

    private var kind: TransactionKind { transaction.kind }
    private var isPointed: Bool { transaction.isChecked }

    private var accessibilityLabel: String {
        let amount = amountsHidden ? AppLocale.string("montant masqué") : transaction.amount.asCurrency(currency)
        let pointed = isPointed ? AppLocale.string("Pointé") : AppLocale.string("À pointer")
        let date = transaction.transactionDate.dayMonthFormatted
        let tags = tagNames.isEmpty
            ? ""
            : " · " + AppLocale.string("Tags : \(tagNames.joined(separator: ", "))")
        let origin = transaction.savingsGoalSource.map { " · \($0.accessibilityLabel)" } ?? ""
        return "\(kind.label) · \(transaction.name) · \(amount) · \(date) · \(pointed)\(tags)\(origin)"
    }

    var body: some View {
        let layout = dynamicTypeSize.rowLayout()
        Button(action: onTap) {
            HStack(spacing: DesignTokens.Spacing.md) {
                PointCircle(
                    isPointed: isPointed,
                    isSyncing: isSyncing,
                    onCompletionStateChange: { pointCompletionGate.isPending = $0 },
                    onToggle: onTogglePointed
                )
                .padding(.horizontal, -DesignTokens.Checkbox.touchOverhang)

                layout {
                    centerColumn
                    amountColumn
                }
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
            tint: .pulpePrimary,
            isEnabled: { !pointCompletionGate.isPending && !isSyncing },
            action: onTogglePointed
        )
        // `.contain` keeps the inner PointCircle as its own focus node so VoiceOver
        // can drive the pointed/unpointed toggle independently of the row's tap-to-open.
        .accessibilityElement(children: .contain)
        .accessibilityLabel(accessibilityLabel)
        .accessibilityHint("Touche pour modifier")
    }

    /// « Imprévu · aujourd'hui », « Imprévu · 5 déc. »; an unplanned saving gives its day alone.
    static func subtitle(for date: Date, kind: TransactionKind, calendar: Calendar = .current) -> String {
        let day = calendar.isDateInToday(date)
            ? AppLocale.string("aujourd'hui")
            : Formatters.dayMonthLabel(for: date)
        return kind == .saving ? day : "\(PendingWording.unplanned) · \(day)"
    }

    private var centerColumn: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            Text(transaction.name)
                .font(PulpeTypography.rowTitle)
                .foregroundStyle(Color.textPrimary)
                .lineLimit(dynamicTypeSize.rowLineLimit)
                .truncationMode(.tail)

            HStack(spacing: DesignTokens.Spacing.xs) {
                Text(Self.subtitle(for: transaction.transactionDate, kind: kind))
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .lineLimit(dynamicTypeSize.rowLineLimit)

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
            .minimumScaleFactor(DesignTokens.TextScale.floor)
            .sensitiveAmount()
            .layoutPriority(1)
    }
}
