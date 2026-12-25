import SwiftUI

/// « À faire » on a first month (V2 `Accueil-debut`): the two gestures that start it. Add a
/// first expense, then point what has already gone through the account.
struct HomeStartCard: View {
    let uncheckedNames: [String]
    let onAddFirstExpense: () -> Void
    let onPoint: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.compactGap) {
            HomeTodoHeader()

            VStack(spacing: DesignTokens.Spacing.none) {
                TodoRow(
                    systemImage: "plus",
                    title: AppLocale.string("Ajoute ta première dépense"),
                    subtitle: AppLocale.string("Un café, un plein, des courses"),
                    action: onAddFirstExpense
                )
                .accessibilityIdentifier("homeStartAddExpense")

                if !uncheckedNames.isEmpty {
                    TodoRowDivider()
                    TodoRow(
                        systemImage: "checkmark.circle",
                        title: AppLocale.string("Pointe ce qui est déjà passé"),
                        subtitle: HomeTodoPresentation.startSubtitle(names: uncheckedNames),
                        blursSubtitle: true,
                        action: onPoint
                    )
                    .accessibilityIdentifier("homeStartPoint")
                }
            }
            .pulpeSurfaceCard()
        }
    }
}
