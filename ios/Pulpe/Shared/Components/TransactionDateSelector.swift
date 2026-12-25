import SwiftUI

/// Reusable date picker row for transaction forms.
struct TransactionDateSelector: View {
    @Binding var date: Date
    /// Drives the picker's date format via locale — follows the user's currency
    /// (CHF → fr_CH dd.MM.yyyy, EUR → fr_FR dd/MM/yyyy), not the device region.
    let currency: SupportedCurrency
    /// `.standalone` draws its own soft background; `.row` is a bare line for a `FormCard`.
    var style: FormRowStyle = .standalone
    /// The days the picker allows: a transfer stops at today (PUL-393).
    var range = Date.distantPast...Date.distantFuture

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        switch style {
        case .standalone:
            row
                .padding(DesignTokens.Spacing.lg)
                .background(Color.inputBackgroundSoft)
                .clipShape(.rect(cornerRadius: DesignTokens.CornerRadius.md))
        case .row:
            row
                .frame(minHeight: DesignTokens.ListRow.formRowHeight)
        }
    }

    private var row: some View {
        // The compact picker never shrinks: beside its label at accessibility sizes it widened
        // the whole sheet past the screen, so it goes under the label there.
        let isStacked = dynamicTypeSize.isAccessibilitySize
        let layout = isStacked
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.sm))
            : AnyLayout(HStackLayout())
        return layout {
            Text("Date")
                .font(PulpeTypography.bodyLarge)
                .foregroundStyle(Color.textPrimary)

            if !isStacked { Spacer() }

            DatePicker("", selection: $date, in: range, displayedComponents: .date)
                .labelsHidden()
                .datePickerStyle(.compact)
                // Larger, « 24 sept. 2026 » alone is wider than the form.
                .dynamicTypeSize(...DynamicTypeSize.accessibility3)
                .environment(\.locale, Formatters.locale(for: currency))
                .accessibilityLabel("Date")
        }
        .padding(.vertical, isStacked ? DesignTokens.Spacing.sm : DesignTokens.Spacing.none)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// How a form atom dresses itself: on its own (soft background) or as one row of a `FormCard`.
enum FormRowStyle {
    case standalone
    case row
}
