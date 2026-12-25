import SwiftUI

/// "Supprimer" menu entry, shared by the budget-line detail page
/// (`BudgetLineDetailPage`), the movement sheet (`MovementSheet`), the goal and account
/// menus, and the month menu (`DeleteMonthMenu`, which passes its own `title`).
///
/// `role: .destructive` reds the title only — the SF Symbol follows the ambient
/// tint, which the enclosing menu's `pulpeMenuContent()` sets to the label
/// colour. The explicit tint below overrides it so the icon matches the red
/// title rather than sitting black beside it.
struct DeleteMenuButton: View {
    var title: LocalizedStringKey = "Supprimer"
    /// A second line under the title, e.g. why the entry is disabled.
    var subtitle: LocalizedStringKey?
    let onDelete: () -> Void

    var body: some View {
        Group {
            if let subtitle {
                // Two plain texts: a menu draws the second as a subtitle, disabled or not; inside a
                // `Label` it was dropped.
                Button(role: .destructive, action: onDelete) {
                    Text(title)
                    Text(subtitle)
                    Image(systemName: "trash")
                }
            } else {
                Button(title, systemImage: "trash", role: .destructive) {
                    onDelete()
                }
            }
        }
        .tint(Color.destructivePrimary)
    }
}
