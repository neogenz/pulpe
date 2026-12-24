import SwiftUI

/// What a movement row says under its name. Pure, so the three screens that list movements
/// (Accueil, Mouvements, À pointer) speak the same way.
enum MovementRowPresentation {
    /// The prévision the movement was counted in; a free movement names where it sits instead:
    /// "Imprévu", or "Épargne". The circle already says whether it is pointed.
    static func subtitle(for transaction: Transaction, lineName: String?) -> String? {
        lineName ?? (transaction.isFree
            ? (transaction.kind == .saving ? AppLocale.string("Épargne") : PendingWording.unplanned) : nil)
    }

    /// A movement outside any prévision wears its word as a tag (V2 `.tag`), so it stands out
    /// from the rows that name a prévision.
    static func isUnplannedTag(_ transaction: Transaction, lineName: String?) -> Bool {
        lineName == nil && transaction.isFree && transaction.kind != .saving
    }

    /// Plain amount, ink only; an income keeps its `+` because nothing else tells it apart.
    static func amountText(for transaction: Transaction, in currency: SupportedCurrency) -> String {
        let amount = transaction.amount.asAmount(for: currency)
        return transaction.kind == .income ? "+\(amount)" : amount
    }
}

/// The V2 ledger row of a movement: the pointing circle, the name over its prévision, the
/// amount. The circle and the rest of the row are two separate targets (point / open).
struct MovementRow: View {
    let transaction: Transaction
    let lineName: String?
    let currency: SupportedCurrency
    var isSyncing = false
    var showsChevron = false
    let onToggle: () -> Void
    let onOpen: () -> Void

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        let layout = dynamicTypeSize.rowLayout()
        HStack(spacing: DesignTokens.Spacing.xs) {
            PointCircle(isPointed: transaction.isChecked, isSyncing: isSyncing, onToggle: onToggle)
                .accessibilityIdentifier("movementPointCircle-\(transaction.id)")

            Button(action: onOpen) {
                HStack(spacing: DesignTokens.Spacing.md) {
                    layout {
                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.dividerGap) {
                            Text(transaction.name)
                                .font(PulpeTypography.rowTitle)
                                .foregroundStyle(Color.textPrimary)
                                .lineLimit(dynamicTypeSize.rowLineLimit)
                                .truncationMode(.tail)
                            subtitleLine
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)

                        amountColumn
                    }

                    if showsChevron { RowChevron() }
                }
                .padding(.vertical, DesignTokens.ListRow.verticalPadding + DesignTokens.Spacing.xxs)
                .frame(minHeight: DesignTokens.ListRow.minHeight)
                .contentShape(Rectangle())
            }
            .plainPressedButtonStyle()
            .accessibilityHint("Touche pour modifier")
            // On the open button, not the row: there it would overwrite the point circle's id.
            .accessibilityIdentifier("movementRow-\(transaction.id)")
        }
        .padding(.leading, DesignTokens.Spacing.xs)
        .padding(.trailing, DesignTokens.Spacing.lg)
    }

    @ViewBuilder
    private var subtitleLine: some View {
        if let subtitle = MovementRowPresentation.subtitle(for: transaction, lineName: lineName) {
            if MovementRowPresentation.isUnplannedTag(transaction, lineName: lineName) {
                Text(subtitle)
                    .font(PulpeTypography.captionSemibold)
                    .foregroundStyle(Color.textSecondary)
                    .padding(.horizontal, DesignTokens.Spacing.sm)
                    .padding(.vertical, DesignTokens.Spacing.xxs)
                    .background(Color.sunk, in: .capsule)
            } else {
                Text(subtitle)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .lineLimit(dynamicTypeSize.rowLineLimit)
                    .truncationMode(.tail)
            }
        }
    }

    private var amountColumn: some View {
        VStack(
            alignment: dynamicTypeSize.rowValueAlignment.horizontal, spacing: DesignTokens.Spacing.xxs
        ) {
            Text(MovementRowPresentation.amountText(for: transaction, in: currency))
                .font(PulpeTypography.rowAmount)
                .foregroundStyle(Color.textPrimary)
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
            if let secondary = transaction.originalAmountText(in: currency) {
                Text(secondary)
                    .font(PulpeTypography.caption)
                    .foregroundStyle(Color.textSecondary)
                    .accessibilityLabel("saisi en \(secondary)")
            }
        }
        .sensitiveAmount()
    }
}

// MARK: - Day groups

/// A day of movements, newest first. Shared by the Accueil list and the Mouvements page.
struct MovementDayGroup: Identifiable, Equatable {
    let id: Date
    let transactions: [Transaction]

    /// Newest day first; inside a day, the order of `transactions` (already newest first).
    static func groups(of transactions: [Transaction], calendar: Calendar = .current) -> [MovementDayGroup] {
        let sorted = transactions.sorted { $0.transactionDate > $1.transactionDate }
        var order: [Date] = []
        var byDay: [Date: [Transaction]] = [:]
        for transaction in sorted {
            let day = calendar.startOfDay(for: transaction.transactionDate)
            if byDay[day] == nil { order.append(day) }
            byDay[day, default: []].append(transaction)
        }
        return order.map { MovementDayGroup(id: $0, transactions: byDay[$0] ?? []) }
    }

    /// "Aujourd'hui", "Hier", then the weekday of the week.
    var shortLabel: String { id.relativeFormatted }

    /// "Aujourd'hui · 3 nov." / "Hier · 2 nov." / "Samedi 1er nov.": the page that lists the whole month.
    var fullLabel: String {
        let calendar = Calendar.current
        let day = Formatters.dayMonthLabel(for: id, abbreviated: true)
        if calendar.isDateInToday(id) || calendar.isDateInYesterday(id) {
            return "\(id.relativeFormatted) · \(day)"
        }
        return "\(Formatters.weekday.string(from: id).capitalized) \(day)"
    }
}

/// A white card holding the rows of one day, hairlines between them.
struct MovementCard<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.none) { content }
            .pulpeSurfaceCard()
    }
}

/// Hairline between two rows of a `MovementCard`: from the name to the row's own right margin.
struct LedgerRowDivider: View {
    var body: some View {
        Divider()
            .overlay(Color.outlineVariant)
            .padding(.leading, DesignTokens.ListRow.dividerInset)
            .padding(.trailing, DesignTokens.Spacing.lg)
    }
}

extension Transaction {
    /// What was typed (« 100 € ») when it is not in the currency on screen; `nil` otherwise. Read
    /// from the movement itself, never from the multi-currency flag: turning the flag off must
    /// not rewrite history.
    func originalAmountText(in displayCurrency: SupportedCurrency) -> String? {
        guard let originalAmount, let originalCurrency, originalCurrency != displayCurrency else { return nil }
        return originalAmount.asCurrency(originalCurrency)
    }
}
