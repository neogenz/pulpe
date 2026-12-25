import SwiftUI

/// PUL-17 — one occurrence row in the "Dépense lissée" timeline.
///
/// Month label + amount, OR — when the month has real sub-transactions
/// (`transactionCount > 0`) — the realized composite "consommé / prévu barré"
/// (the plan was replaced by the real spend; one shared currency symbol). Past
/// (vs the VIEWED month) = dimmed + non-interactive; checked = full-row
/// strike-through; the viewed-period row carries a "Ce mois" / "Ici" marker.
/// All amounts are 2-decimal (`asAmount`/`asCurrency`) per the budget-detail rule.
struct SpreadOccurrenceRow: View {
    let item: SpreadOccurrenceItem
    let currency: SupportedCurrency
    /// `true` when the viewed budget IS the live current period → "Ce mois";
    /// otherwise the marked row is just the viewed month → "Ici".
    let isCurrentPeriod: Bool

    private var occurrence: SpreadOccurrence { item.occurrence }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: DesignTokens.Spacing.md) {
                month
                Spacer(minLength: DesignTokens.Spacing.sm)
                amount
                    .fixedSize()
            }

            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                month
                amount
                    .lineLimit(1)
                    .minimumScaleFactor(DesignTokens.TextScale.floor)
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
        .padding(.vertical, DesignTokens.Spacing.xs)
        .opacity(item.isPast ? DesignTokens.Opacity.disabled : 1)
        .allowsHitTesting(!item.isPast)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibilityLabel)
        .accessibilityIdentifier("spreadOccurrenceRow-\(occurrence.budgetLineId)")
    }

    private var month: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            Text(monthLabel)
                .font(PulpeTypography.listRowTitle)
                .foregroundStyle(item.isChecked ? Color.secondary : Color.textPrimary)

            if item.isCurrent {
                (isCurrentPeriod ? Text("Ce mois") : Text("Ici"))
                    .font(PulpeTypography.metricMini)
                    .foregroundStyle(Color.pulpePrimary)
            }
        }
    }

    private var amount: some View {
        amountText
            .monospacedDigit()
            .sensitiveAmount()
    }

    /// One text, so that its figures shrink together.
    private var amountText: Text {
        guard occurrence.transactionCount > 0 else {
            return Text(occurrence.amount.asCurrency(currency))
                .font(PulpeTypography.amountCard)
                .foregroundStyle(item.isChecked ? Color.secondary : Color.textPrimary)
        }
        // Réalisé : consommé en avant, prévu barré, un seul symbole. Les deux
        // nombres au centime, sans arrondi au franc — un prévu 24.99 ne doit jamais
        // s'afficher barré "25" à côté d'un réalisé 24.99.
        let consumed = Text(occurrence.consumed.asAmount(for: currency))
            .font(PulpeTypography.amountCard)
            .foregroundStyle(Color.textPrimary)
        let slash = Text(verbatim: " / ")
            .font(PulpeTypography.metricMini)
            .foregroundStyle(Color.textTertiary)
        let planned = Text(occurrence.amount.asAmount(for: currency))
            .font(PulpeTypography.metricMini)
            .foregroundStyle(Color.textTertiary)
            .strikethrough(true, color: Color.textTertiary)
        let symbol = Text(verbatim: " \(currency.symbol)")
            .font(PulpeTypography.amountCard)
            .foregroundStyle(Color.textPrimary)
        return consumed + slash + planned + symbol
    }

    private var monthLabel: String {
        "\(Formatters.monthName(for: occurrence.month)) \(occurrence.year)"
    }

    private var accessibilityLabel: String {
        var parts = [monthLabel]
        if occurrence.transactionCount > 0 {
            let consumed = occurrence.consumed.asCurrency(currency)
            let planned = occurrence.amount.asCurrency(currency)
            parts.append(AppLocale.string("\(consumed) consommés sur \(planned) prévus"))
        } else {
            parts.append(occurrence.amount.asCurrency(currency))
        }
        if item.isCurrent {
            parts.append(isCurrentPeriod ? AppLocale.string("ce mois") : AppLocale.string("ici"))
        }
        if item.isChecked { parts.append(AppLocale.string("pointé")) }
        if item.isPast { parts.append(AppLocale.string("passé")) }
        return parts.joined(separator: ", ")
    }
}
