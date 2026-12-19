import SwiftUI

// MARK: - Year Grid

/// The twelve months of a year on four columns (V2 `Budgets`, `.p-year`): what each month left,
/// the month being lived circled by hand, a month without a budget drawn dashed.
struct YearMonthGrid: View {
    let cells: [BudgetListPresentation.MonthCell]
    /// Present when a cell picks the month shown beside the list (the open iPhone Duo).
    var selectedBudgetId: String?
    let onOpen: (String) -> Void
    let onCreate: (BudgetListPresentation.MonthCell) -> Void

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    private typealias Tokens = DesignTokens.YearGrid

    static func columns(for size: DynamicTypeSize) -> Int {
        size.isAccessibilitySize ? Tokens.accessibilityColumns : Tokens.columns
    }

    var body: some View {
        let columns = Self.columns(for: dynamicTypeSize)
        Grid(horizontalSpacing: Tokens.gap, verticalSpacing: Tokens.gap) {
            ForEach(Array(stride(from: 0, to: cells.count, by: columns)), id: \.self) { start in
                let row = cells[start..<min(start + columns, cells.count)]
                GridRow {
                    ForEach(row) { cell in
                        YearMonthCell(
                            cell: cell,
                            isSelected: selectedBudgetId != nil && cell.budget?.id == selectedBudgetId,
                            action: action(for: cell)
                        )
                        // The ring overhangs its neighbours: it is drawn above them.
                        .zIndex(cell.timing == .current ? 1 : 0)
                    }
                }
                .zIndex(row.contains { $0.timing == .current } ? 1 : 0)
            }
        }
    }

    private func action(for cell: BudgetListPresentation.MonthCell) -> (() -> Void)? {
        if let budget = cell.budget { return { onOpen(budget.id) } }
        return cell.isInert ? nil : { onCreate(cell) }
    }
}

private struct YearMonthCell: View {
    let cell: BudgetListPresentation.MonthCell
    let isSelected: Bool
    let action: (() -> Void)?

    @Environment(\.amountsHidden) private var amountsHidden
    @Environment(UserSettingsStore.self) private var userSettingsStore

    private typealias Tokens = DesignTokens.YearGrid

    private var isCurrent: Bool { cell.timing == .current }
    private var isRaised: Bool { cell.budget != nil && cell.timing != .past }

    var body: some View {
        if let action {
            Button(action: action) { content }
                .buttonStyle(.plain)
                .contentShape(RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.inset))
                .modifier(CellAccessibility(cell: cell, isSelected: isSelected, label: accessibilityLabel))
                // `.ignore` above merges the cell into one element and drops the button trait with it.
                .accessibilityAddTraits(.isButton)
        } else {
            content
                .modifier(CellAccessibility(cell: cell, isSelected: false, label: accessibilityLabel))
        }
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Text(Formatters.shortMonthName(for: cell.month))
                .font(isCurrent ? PulpeTypography.metricLabelBold : PulpeTypography.captionSemibold)
                .foregroundStyle(isCurrent ? Color.accentInk : inkColor)
                .lineLimit(1)
            amount
        }
        .padding(Tokens.cellPadding)
        .frame(maxWidth: .infinity, minHeight: Tokens.cellMinHeight, alignment: .topLeading)
        .background { background }
        .overlay {
            if isCurrent {
                HandRing()
                    .stroke(
                        Color.handMark,
                        style: StrokeStyle(lineWidth: Tokens.ringLineWidth, lineCap: .round, lineJoin: .round)
                    )
                    .padding(-Tokens.ringOverhang)
                    .allowsHitTesting(false)
            }
        }
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private var amount: some View {
        if let remaining = cell.budget?.remaining?.rounded(2) {
            Text(verbatim: remaining.asAmount(for: userSettingsStore.currency))
                .font(PulpeTypography.cellAmount)
                .foregroundStyle(remaining < 0 ? Color.financialOverBudget : inkColor)
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
                .sensitiveAmount()
        } else {
            Text(verbatim: "–")
                .font(PulpeTypography.cellAmount)
                .foregroundStyle(inkColor)
        }
    }

    /// A month gone by reads quieter than the ones still lived; a missing month quieter still.
    private var inkColor: Color {
        if cell.budget == nil { return .textTertiary }
        return cell.timing == .past ? .textSecondary : .textPrimary
    }

    @ViewBuilder
    private var background: some View {
        let shape = RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.inset, style: .continuous)
        if cell.budget == nil {
            shape.strokeBorder(
                Color.outline,
                style: StrokeStyle(lineWidth: Tokens.missingLineWidth, dash: Tokens.missingDash)
            )
        } else if isRaised {
            shape.fill(Color.raisedCell).pulpeSurfaceShadow()
        } else {
            shape.fill(Color.sunk)
        }
        if isSelected {
            shape.strokeBorder(Color.accentInk, lineWidth: DesignTokens.HandMarks.lineWidth)
        }
    }

    private var accessibilityLabel: String {
        let month = "\(Formatters.monthName(for: cell.month)) \(cell.year)"
        let status = isCurrent ? ", " + AppLocale.string("en cours") : ""
        guard let budget = cell.budget else {
            return month + ", " + AppLocale.string("Pas encore de budget") + status
        }
        let amount = availabilityLabel(
            remaining: budget.remaining,
            amountsHidden: amountsHidden,
            currency: userSettingsStore.currency
        )
        return month + ", " + amount + status
    }
}

private struct CellAccessibility: ViewModifier {
    let cell: BudgetListPresentation.MonthCell
    let isSelected: Bool
    let label: String

    func body(content: Content) -> some View {
        content
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(label)
            .accessibilityHint(cell.budget == nil && !cell.isInert ? AppLocale.string("Créer un budget") : "")
            .accessibilityAddTraits(isSelected ? .isSelected : [])
            .accessibilityIdentifier(
                cell.budget.map { "budgetMonthCell-\($0.id)" } ?? "budgetMonthCell-\(cell.year)-\(cell.month)"
            )
    }
}
