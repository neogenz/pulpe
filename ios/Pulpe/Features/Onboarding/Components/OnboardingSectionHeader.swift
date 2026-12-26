import SwiftUI

/// Eyebrow + content block of an onboarding step ("Logement", "Suggestions", "Mes prévisions").
struct OnboardingSectionHeader<Content: View>: View {
    let title: String
    /// A title over a card lines up with the card's text (V2 `ghead`); one over loose chips does not (V2 `lbl`).
    var titleOverCard = true
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.tightGap) {
            Text(title)
                .font(PulpeTypography.captionSemibold)
                .foregroundStyle(Color.textSecondary)
                .padding(.horizontal, titleOverCard ? DesignTokens.Spacing.lg : DesignTokens.Spacing.none)
                .accessibilityAddTraits(.isHeader)
            content()
        }
    }
}

/// Label on the left, amount on the right with no frame around it: one fixed charge or saving
/// of a step (V2 `onb-amt`). The whole row focuses the amount; the green caret marks it.
struct OnboardingAmountRow: View {
    let label: String
    var systemImage: String?
    @Binding var value: Decimal?
    let currency: SupportedCurrency

    @State private var text = ""
    @FocusState private var isFocused: Bool
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        let layout = dynamicTypeSize.rowLayout()
        HStack(spacing: DesignTokens.Spacing.md) {
            if let systemImage {
                OnboardingRowIcon(systemName: systemImage)
            }
            layout {
                Text(label)
                    .font(PulpeTypography.rowTitleRegular)
                    .foregroundStyle(Color.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                TextField("", text: $text, prompt: Text(verbatim: "0")
                    .font(PulpeTypography.amountPlaceholder)
                    .foregroundStyle(Color.textTertiary))
                    .keyboardType(.decimalPad)
                    .multilineTextAlignment(.trailing)
                    .font(PulpeTypography.subtitleFigure)
                    .foregroundStyle(Color.textPrimary)
                    .tint(Color.pulpePrimary)
                    .focused($isFocused)
                    .fixedSize()
                    .accessibilityLabel(label)
            }
        }
        .padding(.vertical, dynamicTypeSize.isAccessibilitySize ? DesignTokens.Spacing.sm : DesignTokens.Spacing.none)
        .frame(minHeight: DesignTokens.ListRow.formRowHeight)
        .contentShape(.interaction, Rectangle())
        .onTapGesture { isFocused = true }
        .onAppear { text = displayed(value) }
        .onChange(of: text) { _, newValue in value = newValue.parsedAsAmount }
        .onChange(of: value) { _, newValue in
            // Echo only a change that did not come from this field (a restored draft), not mid-typing.
            guard !isFocused else { return }
            text = displayed(newValue)
        }
        // Typed "39.5" settles as "39.50" once the field lets go, like every other amount.
        .onChange(of: isFocused) { _, focused in
            if !focused { text = displayed(value) }
        }
    }
}

private extension OnboardingAmountRow {
    func displayed(_ amount: Decimal?) -> String {
        amount.map { $0.asAmount(for: currency) } ?? ""
    }
}

/// "+ Ajouter une charge": a leading green link, no filled disc.
struct OnboardingAddLink: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: DesignTokens.Spacing.sm) {
                Image(systemName: "plus")
                Text(title)
            }
            .font(PulpeTypography.buttonPrimary)
            .foregroundStyle(Color.pulpePrimary)
            .frame(maxWidth: .infinity, minHeight: DesignTokens.TapTarget.minimum, alignment: .leading)
            .contentShape(Rectangle())
        }
        .plainPressedButtonStyle()
    }
}

/// Grey disc leading a step's amount row (V2 `icon-disc sm`): smaller and quieter than `RowIcon`.
struct OnboardingRowIcon: View {
    let systemName: String
    var tint = Color.textSecondary
    var background = Color.sunk

    var body: some View {
        Image(systemName: systemName)
            .font(PulpeTypography.caption)
            // The disc keeps its size: a larger glyph spills over the label.
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .foregroundStyle(tint)
            .frame(width: DesignTokens.Entry.rowIconDisc, height: DesignTokens.Entry.rowIconDisc)
            .background(background, in: Circle())
            .accessibilityHidden(true)
    }
}
