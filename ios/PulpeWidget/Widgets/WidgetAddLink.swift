import SwiftUI
import WidgetKit

/// The plus that opens a new expense, alone in a header: the 28pt wash disc of the add row
/// inside a 44pt target.
struct WidgetAddLink: View {
    var body: some View {
        Link(destination: DeepLinks.addExpense) {
            WidgetAddDisc()
                .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("Noter une dépense")
    }
}

/// Last row of a widget, the app's `SectionAddRow` grammar. A small widget is one tap target
/// (`Link` only works in medium and large), so there it is drawn without a link and the
/// widget's own URL opens the sheet.
struct WidgetAddRow: View {
    var title: LocalizedStringKey = "Noter une dépense"
    var isLink = true

    var body: some View {
        if isLink {
            Link(destination: DeepLinks.addExpense) { label }
        } else {
            label
        }
    }

    private var label: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            WidgetAddDisc()
            Text(title)
                .font(PulpeTypography.chipLabel)
                .foregroundStyle(Color.pulpePrimary)
                .lineLimit(1)
            Spacer(minLength: DesignTokens.Spacing.none)
        }
        .frame(minHeight: DesignTokens.Control.addRowDisc)
        .contentShape(Rectangle())
    }
}

private struct WidgetAddDisc: View {
    var body: some View {
        Image(systemName: "plus")
            .font(.system(size: DesignTokens.Checkbox.glyphSize, weight: .bold))
            .foregroundStyle(Color.pulpePrimary)
            .frame(width: DesignTokens.Control.addRowDisc, height: DesignTokens.Control.addRowDisc)
            .background(Color.accentWash, in: Circle())
            .accessibilityHidden(true)
    }
}

/// What a home-screen widget shows before the app wrote anything (signed out, first launch).
struct WidgetEmptyState: View {
    var body: some View {
        VStack(spacing: DesignTokens.Spacing.sm) {
            // Brand mark, not an SF Symbol: the empty state is the widget's only
            // branded surface (imageset duplicated into the appex catalog — the
            // app's Resources aren't compiled into this target).
            Image("PulpeIcon")
                .resizable()
                .scaledToFit()
                .frame(width: DesignTokens.IconSize.badge, height: DesignTokens.IconSize.badge)
                .accessibilityHidden(true)

            Text("Ouvre Pulpe")
                .font(PulpeTypography.detailLabel)
                .foregroundStyle(Color.textSecondary)

            Text("Ton disponible s'affichera ici")
                .font(PulpeTypography.metricMini)
                .foregroundStyle(Color.textTertiary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

extension View {
    /// Pulpe's card fill behind every home-screen widget, white or warm dark, never the
    /// system's pure black.
    func pulpeWidgetBackground() -> some View {
        containerBackground(Color.surface, for: .widget)
    }
}

extension SupportedCurrency {
    /// An amount in ink with its currency as a smaller secondary suffix (V2 widget figure).
    func widgetFigure(_ amount: Decimal, font: Font, isOverBudget: Bool) -> Text {
        Text(verbatim: amount.asAmount(for: self))
            .font(font)
            .foregroundStyle(isOverBudget ? Color.financialOverBudget : Color.textPrimary)
            + Text(verbatim: " \(symbol)")
            .font(.system(.callout, weight: .semibold))
            .foregroundStyle(Color.textSecondary)
    }
}
