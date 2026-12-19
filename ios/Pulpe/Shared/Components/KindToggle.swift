import SwiftUI

struct KindToggle: View {
    @Binding var selection: TransactionKind

    /// Dépense first: it is what most forms are opened for (V2 `seg` on every movement and prévision board).
    static let order: [TransactionKind] = [.expense, .income, .saving]

    var body: some View {
        SegmentedPicker(selection: $selection, title: nil, options: Self.order) { kind in
            Text(kind.label)
        }
        // `.contain` before the label/value: without it, both propagate onto the
        // segments themselves and VoiceOver loses "Dépense" / "Revenu" / "Épargne".
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Nature")
        .accessibilityValue(selection.label)
    }
}

#Preview {
    @Previewable @State var kind: TransactionKind = .expense
    KindToggle(selection: $kind)
        .padding()
}
