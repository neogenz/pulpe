import SwiftUI
import WidgetKit

struct CurrentMonthWidgetView: View {
    var entry: CurrentMonthEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.redactionReasons) private var redactionReasons

    /// Sous redaction `.privacy` (device verrouillé), le `Text` visuel est expurgé
    /// mais un `accessibilityLabel` explicite ne l'est pas forcément — VoiceOver
    /// ne doit pas prononcer le solde à travers l'écran de verrouillage.
    private var spokenAvailable: String? {
        redactionReasons.contains(.privacy) ? nil : entry.available.asCurrency(entry.currency)
    }

    var body: some View {
        content
            .pulpeWidgetBackground()
            .widgetURL(deepLink)
    }

    /// Tap destination for the whole widget. Accessory (Lock Screen) families and the small
    /// widget are a single tap target — `Link` only works in medium and large — so routing
    /// goes through `.widgetURL`: the small one notes an expense, as its last row says; the
    /// others open the current budget when known.
    private var deepLink: URL {
        if family == .systemSmall { return DeepLinks.addExpense }
        if let id = entry.budgetId { return DeepLinks.budget(id: id) }
        return DeepLinks.addExpense
    }

    @ViewBuilder
    private var content: some View {
        switch family {
        case .systemSmall:
            dataGated(smallWidgetView)
        case .systemMedium:
            dataGated(mediumWidgetView)
        case .systemLarge:
            dataGated(largeWidgetView)
        case .accessoryRectangular:
            accessoryRectangularView
        case .accessoryCircular:
            accessoryCircularView
        case .accessoryInline:
            accessoryInlineView
        default:
            dataGated(smallWidgetView)
        }
    }

    /// System (Home Screen) families share the "no data → open app" empty state.
    /// Accessory families render their own compact empty copy inline.
    @ViewBuilder
    private func dataGated(_ view: some View) -> some View {
        if entry.hasData { view } else { WidgetEmptyState() }
    }

    private var isOverBudget: Bool { entry.available < 0 }

    /// Small: the count, the next line to point, and « Noter » drawn as the widget's own tap.
    private var smallWidgetView: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            countTitle
            Spacer(minLength: DesignTokens.Spacing.none)
            if let item = entry.toPoint.first {
                WidgetToPointRow(item: item, currency: entry.currency, stacksAmount: true)
            } else {
                allPointed
            }
            Spacer(minLength: DesignTokens.Spacing.none)
            WidgetAddRow(title: "Noter", isLink: false)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var mediumWidgetView: some View {
        toPointList(limit: 2)
    }

    private var largeWidgetView: some View {
        toPointList(limit: 5)
    }

    /// Medium and large: « À pointer · N » with the month's available, the next lines to point
    /// in the app's order, then « Noter une dépense ».
    private func toPointList(limit: Int) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            HStack(alignment: .firstTextBaseline) {
                countTitle
                Spacer(minLength: DesignTokens.Spacing.sm)
                availableFigure
            }
            let items = Array(entry.toPoint.prefix(limit))
            if items.isEmpty {
                allPointed
                    .frame(maxHeight: .infinity)
            } else {
                VStack(spacing: DesignTokens.Spacing.none) {
                    ForEach(items) { item in
                        WidgetToPointRow(item: item, currency: entry.currency)
                            .frame(maxHeight: .infinity)
                        if item.id != items.last?.id { WidgetHairline() }
                    }
                    // Empty slots keep each line where a full list puts it, so a short list
                    // does not spread over the widget.
                    ForEach(items.count..<limit, id: \.self) { _ in
                        Color.clear.frame(maxHeight: .infinity)
                    }
                }
                .frame(maxHeight: .infinity)
            }
            WidgetHairline()
            WidgetAddRow(
                minHeight: family == .systemLarge
                    ? DesignTokens.TapTarget.minimum
                    : DesignTokens.Control.addRowDisc
            )
        }
    }

    private var countTitle: some View {
        Group {
            if entry.toPointCount > 0 {
                Text("À pointer · \(entry.toPointCount)")
            } else {
                Text("À pointer")
            }
        }
        .font(PulpeTypography.metricLabel)
        .foregroundStyle(Color.textSecondary)
        .lineLimit(1)
        .invalidatableContent()
    }

    private var availableFigure: some View {
        (Text(verbatim: entry.available.asAmount(for: entry.currency))
            .font(PulpeTypography.rowAmount)
            .foregroundStyle(isOverBudget ? Color.financialOverBudget : Color.textPrimary)
            + Text(verbatim: " ")
            + Text("dispo")
            .font(PulpeTypography.captionRegular)
            .foregroundStyle(Color.textSecondary))
            .lineLimit(1)
            .privacySensitive()
            .accessibilityLabel(
                spokenAvailable.map { AppLocale.string("Disponible \($0)") } ?? AppLocale.string("Disponible")
            )
    }

    /// Planned savings withdrawals count in « À pointer » but cannot be pointed from the widget.
    private var allPointed: some View {
        Text(entry.toPointCount == 0 ? "Tout est pointé" : "Pointe le reste dans l'app")
            .font(PulpeTypography.captionRegular)
            .foregroundStyle(Color.textSecondary)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Lock Screen accessory families
    //
    // Accessory widgets render in the Lock Screen's monochrome, vibrant style: the
    // system flattens custom foreground colors, so these views lean on
    // `.widgetAccentable()` + semantic system fonts rather than the app's color /
    // typography tokens (which only read correctly on Home Screen families). The
    // amount stays `.privacySensitive()` so it redacts when the device is locked —
    // it must not sit in the clear on a lock screen for a finance app.

    private var accessoryRectangularView: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("Disponible")
                .font(.caption2)
                .widgetAccentable()
            if entry.hasData {
                Text(entry.available.asCurrency(entry.currency))
                    .font(.headline)
                    .minimumScaleFactor(0.7)
                    .lineLimit(1)
                    .privacySensitive()
                Text(entry.monthName)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else {
                Text("Ouvre Pulpe")
                    .font(.caption)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(rectangularAccessibilityLabel)
    }

    private var rectangularAccessibilityLabel: String {
        guard entry.hasData else { return AppLocale.string("Pulpe, ouvre l'app") }
        guard let amount = spokenAvailable else {
            return AppLocale.string("Disponible à dépenser, \(entry.monthName)")
        }
        return AppLocale.string("Disponible à dépenser \(amount), \(entry.monthName)")
    }

    private var accessoryCircularView: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text("dispo")
                    .font(.caption2)
                    .widgetAccentable()
                if entry.hasData {
                    Text(entry.available.asAmount(for: entry.currency))
                        .font(.caption)
                        .fontWeight(.semibold)
                        .minimumScaleFactor(0.5)
                        .lineLimit(1)
                        .privacySensitive()
                } else {
                    Image(systemName: "banknote")
                        .font(.caption)
                }
            }
            .padding(2)
        }
        .accessibilityLabel(circularAccessibilityLabel)
    }

    private var circularAccessibilityLabel: String {
        guard entry.hasData else { return "Pulpe" }
        guard let amount = spokenAvailable else { return AppLocale.string("Disponible") }
        return AppLocale.string("Disponible \(amount)")
    }

    private var accessoryInlineView: some View {
        // Inline renders as one line above the clock; the system styles font + color
        // and provides the leading icon slot. Content is text + one SF Symbol only.
        Label {
            if entry.hasData {
                Text("\(entry.available.asCurrency(entry.currency)) dispo")
                    .privacySensitive()
            } else {
                Text("Ouvre Pulpe")
            }
        } icon: {
            Image(systemName: "banknote")
        }
        .accessibilityLabel(inlineAccessibilityLabel)
    }

    private var inlineAccessibilityLabel: String {
        guard entry.hasData else { return AppLocale.string("Pulpe, ouvre l'app") }
        guard let amount = spokenAvailable else { return AppLocale.string("Disponible") }
        return AppLocale.string("Disponible \(amount)")
    }
}
