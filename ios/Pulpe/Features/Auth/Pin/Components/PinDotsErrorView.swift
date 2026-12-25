import SwiftUI

/// Composite view: PIN dots + optional error message with animated transition.
/// Replaces duplicated VStack pattern across PinEntry, PinSetup, PinRecovery, and ChangePin views.
struct PinDotsErrorView: View {
    let enteredCount: Int
    let maxDigits: Int
    let isError: Bool
    let errorMessage: String?
    var isValidating: Bool = false

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.md) {
            PinDotsView(
                enteredCount: enteredCount,
                maxDigits: maxDigits,
                isError: isError,
                isValidating: isValidating
            )

            // Always laid out, hidden when empty: the title and dots above stay put when an
            // error appears, as on the board, instead of the column jumping up by a line.
            Text(errorMessage ?? " ")
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.errorPrimary)
                .opacity(errorMessage == nil ? 0 : 1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Code PIN")
        .accessibilityValue(accessibilityDescription)
        .animation(.easeInOut(duration: DesignTokens.Animation.fast), value: errorMessage)
    }

    private var accessibilityDescription: String {
        var description = AppLocale.string("\(enteredCount) chiffres sur \(maxDigits) saisis")
        if isValidating {
            description += ". " + AppLocale.string("Vérification en cours")
        }
        if let errorMessage {
            description += ". \(errorMessage)"
        }
        return description
    }
}
