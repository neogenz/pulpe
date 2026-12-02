import SwiftUI

/// Decides, once per device, whether the first finished comparison says it no longer changes the value of
/// the accounts. Only someone who already followed an account was updating them through the old comparison.
enum ReconcileValuesNoticeGate {
    static let storageKey = "hasSeenReconcileValuesNotice"

    enum Outcome: Equatable {
        /// Shows the message and remembers it.
        case show
        /// Remembers the decision, shows nothing.
        case mark
        /// Decides nothing: already seen, or the accounts were not read.
        case none
    }

    /// `followedBefore` is `nil` when the accounts were not read.
    static func outcome(hasSeen: Bool, followedBefore: Bool?) -> Outcome {
        guard !hasSeen, let followedBefore else { return .none }
        return followedBefore ? .show : .mark
    }
}

/// The last page of the first comparison for someone who followed an account: the comparison no longer
/// moves their value. A page of the comparison sheet, so nothing is presented while the sheet closes.
struct ReconcileValuesNoticeView: View {
    let hasDefaultAccount: Bool
    let onDone: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
            ScrollView {
                Text(message)
                    .font(PulpeTypography.bodyLarge)
                    .foregroundStyle(Color.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, DesignTokens.Spacing.lg)
            }
            .scrollBounceBehavior(.basedOnSize)
            Button("Compris", action: onDone)
                .primaryButtonStyle()
                .accessibilityIdentifier("reconcileValuesNoticeDone")
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
        .padding(.bottom, DesignTokens.Spacing.lg)
        .background(Color.sheetBackground)
        .trackScreen("Reconcile_ValuesNotice")
    }

    private var message: String {
        hasDefaultAccount
            ? AppLocale.string("""
                Je ne change plus la valeur de tes comptes dans Mon patrimoine quand tu compares. \
                Ils bougent quand tu pointes un mouvement, ou quand tu modifies leur valeur. \
                Un virement entre deux de tes comptes se note depuis Mon patrimoine.
                """)
            : AppLocale.string("""
                Je ne change plus la valeur de tes comptes dans Mon patrimoine quand tu compares. \
                Ils bougent quand tu pointes un mouvement où tu as choisi un compte, ou quand tu modifies leur valeur. \
                Un virement entre deux de tes comptes se note depuis Mon patrimoine.
                """)
    }
}
