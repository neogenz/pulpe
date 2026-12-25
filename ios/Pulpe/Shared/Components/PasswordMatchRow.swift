import SwiftUI

/// Inline status row for password match / mismatch feedback.
struct PasswordMatchRow: View {
    let matches: Bool

    private let icon = "checkmark.circle.fill"
    var text: String {
        matches
            ? AppLocale.string("Les mots de passe correspondent")
            : AppLocale.string("Les deux mots de passe ne correspondent pas.")
    }
    private var color: Color { matches ? .financialSavings : .errorPrimary }

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            // The boards draw the mismatch as a plain red line; the tick stays on a match.
            if matches {
                Image(systemName: icon)
                    .font(PulpeTypography.footnote)
                    .foregroundStyle(color)
                    .accessibilityHidden(true)
            }
            Text(text)
                .font(PulpeTypography.footnote)
                .foregroundStyle(color)
        }
        .accessibilityElement(children: .combine)
        .padding(.top, DesignTokens.Spacing.xs)
    }
}
