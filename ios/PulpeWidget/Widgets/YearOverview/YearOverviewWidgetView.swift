import SwiftUI
import WidgetKit

/// « 12 prochains mois »: the month in progress then the next eleven, read like the app's
/// ledger rows, with « Noter une dépense » at hand.
struct YearOverviewWidgetView: View {
    var entry: YearOverviewEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.redactionReasons) private var redactionReasons

    private var currentMonth: MonthData? {
        entry.months.first { $0.isCurrentMonth } ?? entry.months.first
    }

    var body: some View {
        content
            .pulpeWidgetBackground()
            .widgetURL(deepLink)
    }

    /// Small widgets have a single tap target: the month in progress, or a new expense.
    private var deepLink: URL {
        guard let month = currentMonth, month.hasBudget else { return DeepLinks.addExpense }
        return DeepLinks.budget(id: month.id)
    }

    @ViewBuilder
    private var content: some View {
        if !entry.hasData {
            WidgetEmptyState()
        } else {
            switch family {
            case .systemSmall: smallView
            case .systemMedium: mediumView
            default: largeView
            }
        }
    }

    // MARK: - Small

    private var smallView: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            if let month = currentMonth {
                Text(AppLocale.string("Disponible en \(Formatters.monthNameInText(for: month.month))"))
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .lineLimit(1)
                    // « Disponible en septembre » runs a few points past the small width; 0.85
                    // keeps it at 11pt, the smallest readable size.
                    .minimumScaleFactor(0.85)
                if month.available != nil {
                    amount(month.available, font: PulpeTypography.amountXL)
                        .minimumScaleFactor(0.6)
                } else {
                    Text("à créer")
                        .font(PulpeTypography.rowTitleRegular)
                        .foregroundStyle(Color.textSecondary)
                }
            }
            Spacer(minLength: DesignTokens.Spacing.none)
            let nextRows = rows(entry.months.dropFirst().prefix(3))
            VStack(spacing: DesignTokens.Spacing.xs) {
                ForEach(nextRows) { row in
                    monthRow(row, compact: true)
                    if row.id != nextRows.last?.id { WidgetHairline() }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    // MARK: - Medium

    private var mediumView: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            HStack {
                Text("Prochains mois")
                    .font(PulpeTypography.rowTitle)
                    .foregroundStyle(Color.textPrimary)
                    .lineLimit(1)
                Spacer(minLength: DesignTokens.Spacing.sm)
                WidgetAddLink()
            }
            twoColumns(rows(entry.months.prefix(6)), perColumn: 3)
        }
    }

    // MARK: - Large

    private var largeView: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            HStack(alignment: .firstTextBaseline) {
                title
                Spacer(minLength: DesignTokens.Spacing.sm)
                Text("disponible · \(entry.currency.symbol)")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .lineLimit(1)
            }
            twoColumns(rows(entry.months.prefix(12)), perColumn: 6)
            WidgetHairline()
            WidgetAddRow(minHeight: DesignTokens.TapTarget.minimum)
        }
    }

    // MARK: - Pieces

    private var title: some View {
        Text("12 prochains mois")
            .font(PulpeTypography.rowTitle)
            .foregroundStyle(Color.textPrimary)
            .lineLimit(1)
    }

    private func twoColumns(_ rows: [MonthRow], perColumn: Int) -> some View {
        HStack(alignment: .top, spacing: DesignTokens.Spacing.md) {
            column(Array(rows.prefix(perColumn)))
            column(Array(rows.dropFirst(perColumn).prefix(perColumn)))
        }
        .frame(maxHeight: .infinity)
    }

    private func column(_ rows: [MonthRow]) -> some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            ForEach(rows) { row in
                linked(row) { monthRow(row, compact: false) }
                    .frame(maxHeight: .infinity)
                if row.id != rows.last?.id { WidgetHairline() }
            }
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func linked(_ row: MonthRow, @ViewBuilder label: () -> some View) -> some View {
        if row.month.hasBudget {
            Link(destination: DeepLinks.budget(id: row.month.id), label: label)
        } else {
            label()
        }
    }

    private func monthRow(_ row: MonthRow, compact: Bool) -> some View {
        let month = row.month
        return HStack(spacing: DesignTokens.Spacing.sm) {
            if !compact { mark(for: month) }
            monthLabel(row, compact: compact)
                .lineLimit(1)
            Spacer(minLength: DesignTokens.Spacing.xs)
            if month.available != nil {
                amount(month.available, font: PulpeTypography.rowAmount)
                    .layoutPriority(1)
            } else {
                Text("à créer")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .lineLimit(1)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: "\(month.shortName) \(month.year)"))
        .accessibilityValue(spokenAvailable(month))
        .accessibilityAddTraits(month.isCurrentMonth ? .isSelected : [])
    }

    /// Locked, the amount is redacted on screen and must not be spoken either.
    private func spokenAvailable(_ month: MonthData) -> Text {
        guard let available = month.available else { return Text("à créer") }
        if redactionReasons.contains(.privacy) { return Text(verbatim: "") }
        return Text(verbatim: available.asCurrency(entry.currency))
    }

    /// The month, and under it the year on the first month after the turn of the year: two
    /// columns leave no width for « Janv. 2027 » on one line.
    private func monthLabel(_ row: MonthRow, compact: Bool) -> some View {
        let month = row.month
        return VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            Text(verbatim: month.shortName)
                .font(compact ? PulpeTypography.captionRegular : monthFont(month))
                .foregroundStyle(month.isCurrentMonth ? Color.textPrimary : Color.textSecondary)
            if row.startsNewYear, !compact {
                Text(verbatim: String(month.year))
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
            }
        }
    }

    private func monthFont(_ month: MonthData) -> Font {
        month.isCurrentMonth ? PulpeTypography.rowTitle : PulpeTypography.rowTitleRegular
    }

    /// Filled green for the month in progress, a ring for a month with its budget, a dashed
    /// ring for one still to create.
    @ViewBuilder
    private func mark(for month: MonthData) -> some View {
        let size = DesignTokens.Widget.monthMark
        Group {
            if month.isCurrentMonth {
                Circle().fill(Color.pulpePrimary)
            } else if month.hasBudget {
                Circle().strokeBorder(Color.pointRing, lineWidth: DesignTokens.BorderWidth.medium)
            } else {
                Circle().strokeBorder(
                    Color.pointRing,
                    style: StrokeStyle(
                        lineWidth: DesignTokens.BorderWidth.thin,
                        dash: DesignTokens.Widget.monthMarkDash
                    )
                )
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }

    private func amount(_ value: Decimal?, font: Font) -> some View {
        Text(verbatim: value?.asAmount(for: entry.currency) ?? "")
            .font(font)
            .monospacedDigit()
            .foregroundStyle((value ?? 0) < 0 ? Color.financialOverBudget : Color.textPrimary)
            .lineLimit(1)
            .privacySensitive()
    }

    private func rows(_ months: some Collection<MonthData>) -> [MonthRow] {
        let list = Array(months)
        return list.indices.map { index in
            MonthRow(
                month: list[index],
                startsNewYear: index > 0 && list[index].year != list[index - 1].year
            )
        }
    }

    private struct MonthRow: Identifiable {
        let month: MonthData
        /// The first month after the turn of the year names its year once.
        let startsNewYear: Bool
        var id: String { month.id }
    }
}
