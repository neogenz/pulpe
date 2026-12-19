import SwiftUI

/// A row of an action card (V2 `.rows .r`): a 36pt tinted disc with a glyph, a 16pt semibold
/// title, at most one 13pt fact under it, a chevron. Used by the Home's « À faire ».
struct TodoRow: View {
    enum Tone {
        case calm
        case warning

        fileprivate var tint: Color { self == .calm ? .pulpePrimary : .financialOverBudget }
        fileprivate var wash: Color { self == .calm ? .accentWash : .overWash }
    }

    let systemImage: String
    var tone: Tone = .calm
    let title: String
    var subtitle: String?
    /// Whether the subtitle holds figures or names the privacy mode blurs.
    var blursSubtitle = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: DesignTokens.Spacing.md) {
                Image(systemName: systemImage)
                    .font(PulpeTypography.metricLabelBold)
                    // The disc stays 36pt: past this size the glyph would spill out of it.
                    .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                    .foregroundStyle(tone.tint)
                    .frame(width: DesignTokens.TodoRow.disc, height: DesignTokens.TodoRow.disc)
                    .background(tone.wash, in: Circle())
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: DesignTokens.Spacing.dividerGap) {
                    Text(title)
                        .font(PulpeTypography.rowTitle)
                        .foregroundStyle(Color.textPrimary)
                        .multilineTextAlignment(.leading)
                    if let subtitle {
                        Text(subtitle)
                            .font(PulpeTypography.captionRegular)
                            .foregroundStyle(Color.textSecondary)
                            .multilineTextAlignment(.leading)
                            .modifier(OptionalSensitiveAmount(isActive: blursSubtitle))
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                RowChevron()
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .padding(.vertical, DesignTokens.Spacing.compactGap)
            .frame(minHeight: DesignTokens.ListRow.minHeight)
            .contentShape(Rectangle())
        }
        .plainPressedButtonStyle()
    }
}

/// The rule between two rows of an action card, across the card inside its side margins.
struct TodoRowDivider: View {
    var body: some View {
        Divider()
            .overlay(Color.outlineVariant)
            .padding(.horizontal, DesignTokens.Spacing.lg)
    }
}

private struct OptionalSensitiveAmount: ViewModifier {
    let isActive: Bool

    func body(content: Content) -> some View {
        if isActive { content.sensitiveAmount() } else { content }
    }
}

#Preview {
    VStack(spacing: DesignTokens.Spacing.none) {
        TodoRow(
            systemImage: "chart.line.uptrend.xyaxis", tone: .warning, title: "2 prévisions dépassées",
            subtitle: "Courses, Sorties", action: {}
        )
        TodoRowDivider()
        TodoRow(systemImage: "checkmark.circle", title: "7 à pointer", action: {})
    }
    .pulpeSurfaceCard()
    .padding()
    .background(Color.appBackground)
}
