import SwiftUI

/// Large title of a root screen, left aligned, with an optional 15pt `ink2` subtitle.
struct PageHeader: View {
    let title: String
    var subtitle: String?

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Text(title)
                .font(PulpeTypography.pageTitle)
                .tracking(DesignTokens.Tracking.pageTitle)
                .keepsWordsWhole(in: title)
                .foregroundStyle(Color.textPrimary)
                .accessibilityAddTraits(.isHeader)
            if let subtitle {
                Text(subtitle)
                    .font(PulpeTypography.pageSubtitle)
                    .foregroundStyle(Color.textSecondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, DesignTokens.Spacing.xl)
    }
}

extension View {
    /// A title shrinks to its longest word rather than break it: « Mouvemen/ts » in very large text,
    /// « Wiederherstellungsschl/üssel » at any size.
    func keepsWordsWhole(in title: String) -> some View {
        // No more lines than words: a broken word asks for one too many.
        lineLimit(title.split(separator: " ").count)
            .minimumScaleFactor(DesignTokens.TextScale.floor)
    }
}

#Preview {
    PageHeader(title: "Budgets", subtitle: "Tous tes mois, d'un coup d'œil")
        .padding(.vertical)
        .background(Color.appBackground)
}
