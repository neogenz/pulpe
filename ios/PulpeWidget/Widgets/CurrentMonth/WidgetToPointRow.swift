import AppIntents
import SwiftUI
import WidgetKit

/// A line of « À pointer » on the widget: the app's `PointCircle` drawing, as a button that runs
/// `PointItemIntent`, then the name, one fact and the amount.
struct WidgetToPointRow: View {
    let item: WidgetToPointItem
    let currency: SupportedCurrency
    /// The small widget stacks the amount under the name for want of width.
    var stacksAmount = false
    @Environment(\.redactionReasons) private var redactionReasons

    var body: some View {
        // Stacked, the circle sits on the name's first line instead of floating mid-block.
        HStack(alignment: stacksAmount ? .top : .center, spacing: DesignTokens.Spacing.xs) {
            Button(intent: PointItemIntent(item: item)) {
                circle
                    .frame(
                        width: DesignTokens.TapTarget.minimum,
                        height: DesignTokens.TapTarget.minimum,
                        alignment: stacksAmount ? .top : .center
                    )
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(pointLabel)

            if stacksAmount {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                    name(lineLimit: 2)
                    amount
                }
            } else {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                    name(lineLimit: 1)
                    if let fact {
                        Text(fact)
                            .font(PulpeTypography.captionRegular)
                            .foregroundStyle(Color.textSecondary)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: DesignTokens.Spacing.xs)
                amount
            }
        }
        // The 44pt target centres the 28pt circle; pulled back so the circle lines up with
        // the widget's text margin.
        .padding(.leading, (DesignTokens.Checkbox.size - DesignTokens.TapTarget.minimum) / 2)
    }

    /// Locked, the name is redacted on screen and must not be spoken either.
    private var pointLabel: String {
        if redactionReasons.contains(.privacy) {
            return item.isChecked ? AppLocale.string("Dépointer") : AppLocale.string("Pointer")
        }
        return item.isChecked
            ? AppLocale.string("Dépointer \(item.name)")
            : AppLocale.string("Pointer \(item.name)")
    }

    /// Unpointed: a 2pt ring. Pointed: the green disc with its check, full opacity.
    private var circle: some View {
        ZStack {
            if item.isChecked {
                Circle().fill(Color.pulpePrimary)
                Image(systemName: "checkmark")
                    .font(.system(size: DesignTokens.Checkbox.glyphSize, weight: .heavy))
                    .foregroundStyle(Color.textOnPrimary)
            } else {
                Circle().strokeBorder(Color.pointRing, lineWidth: DesignTokens.Checkbox.ringWidth)
            }
        }
        .frame(width: DesignTokens.Checkbox.size, height: DesignTokens.Checkbox.size)
    }

    private func name(lineLimit: Int) -> some View {
        Text(verbatim: item.name)
            .font(PulpeTypography.rowTitle)
            .foregroundStyle(Color.textPrimary)
            .lineLimit(lineLimit)
            .truncationMode(.tail)
            .privacySensitive()
    }

    private var amount: some View {
        // Same `+` as the app's PointRow: the empty circle alone does not tell an income apart.
        let figure = item.amount.asAmount(for: currency)
        return Text(verbatim: item.kind == .income ? "+\(figure)" : figure)
            .font(PulpeTypography.rowAmount)
            .foregroundStyle(Color.textPrimary)
            .lineLimit(1)
            .layoutPriority(1)
            .privacySensitive()
    }

    private var fact: LocalizedStringKey? {
        if item.isChecked { return "Pointé" }
        if let day = item.expectedDay { return "vers le \(day)" }
        return nil
    }
}
