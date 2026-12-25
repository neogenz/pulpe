import SwiftUI

/// Reusable quick amount chip buttons used across sheet forms.
/// Internalizes the `pendingQuickAmount` state and focus transition logic for applying chip values.
struct QuickAmountChips<Field: Hashable>: View {
    @Binding var amount: Decimal?
    @Binding var amountText: String
    var focus: FocusState<Field?>.Binding
    var amountField: Field
    var currency: SupportedCurrency = .chf

    @State private var pendingQuickAmount: Int?
    @State private var selectionTrigger = false

    private let quickAmounts = DesignTokens.AmountInput.quickAmounts

    var body: some View {
        ChipFlowLayout {
            ForEach(quickAmounts, id: \.self) { quickAmount in
                Button {
                    selectionTrigger.toggle()
                    if focus.wrappedValue == amountField {
                        pendingQuickAmount = quickAmount
                        focus.wrappedValue = nil
                    } else {
                        amount = Decimal(quickAmount)
                        amountText = "\(quickAmount)"
                    }
                } label: {
                    chip(quickAmount)
                }
                .plainPressedButtonStyle()
                .accessibilityAddTraits(amount == Decimal(quickAmount) ? .isSelected : [])
                .accessibilityHint("Définir le montant à \(quickAmount) \(currency.rawValue)")
            }
        }
        .sensoryFeedback(.selection, trigger: selectionTrigger)
        .animation(.snappy(duration: DesignTokens.Animation.fast), value: amount)
        .onChange(of: focus.wrappedValue) { oldValue, newValue in
            if oldValue == amountField, newValue != amountField, let quickAmount = pendingQuickAmount {
                amount = Decimal(quickAmount)
                amountText = "\(quickAmount)"
                pendingQuickAmount = nil
            }
        }
    }

    /// The ring says it is picked: a check would push the last chip to a second line.
    private func chip(_ quickAmount: Int) -> some View {
        var chip = PulpeChip(
            label: "\(quickAmount) \(currency.symbol)",
            style: amount == Decimal(quickAmount) ? .selected : .outlined
        )
        chip.marksSelection = false
        return chip
    }
}

private enum QuickAmountChipsPreviewField: Hashable {
    case amount
}

#Preview {
    @Previewable @State var amount: Decimal?
    @Previewable @State var amountText = ""
    @Previewable @FocusState var focusedField: QuickAmountChipsPreviewField?

    QuickAmountChips(
        amount: $amount,
        amountText: $amountText,
        focus: $focusedField,
        amountField: .amount
    )
    .padding()
}
