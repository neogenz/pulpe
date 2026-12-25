import SwiftUI

/// « Séparé du budget »: the mark of an account whose movements stay out of « Disponible à dépenser »
/// (PUL-389), on its row, in its section and in the « Compte » field.
struct SeparatedBadge: View {
    var body: some View {
        FactChip(label: AppLocale.string("Séparé du budget"))
    }
}
