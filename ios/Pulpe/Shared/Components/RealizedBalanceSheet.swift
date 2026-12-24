import SwiftUI

/// « Suivi du budget »: the pointed balance to hold against the bank, how it leads to the
/// disponible, what is pointed of each kind, then the coming months. Same pieces as « Le calcul ».
struct RealizedBalanceSheet: View {
    let metrics: BudgetFormulas.Metrics
    let realizedMetrics: BudgetFormulas.RealizedMetrics
    /// The month this sheet reads; the current period when nil.
    var period: BudgetPeriod?
    /// « Comparer avec mes comptes »: the pointed balance is what the bank should show.
    var onReconcile: (() -> Void)?
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(DashboardStore.self) private var dashboardStore
    @Environment(UserSettingsStore.self) private var userSettingsStore

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
                    RealizedBalanceFigures(
                        metrics: metrics,
                        realizedMetrics: realizedMetrics,
                        currency: userSettingsStore.currency
                    )
                    if let forecastStart {
                        ForecastSection(
                            forecasts: dashboardStore.balanceForecasts(from: forecastStart),
                            currency: userSettingsStore.currency
                        )
                        .padding(.top, DesignTokens.Spacing.sm)
                    }
                }
                .padding(.horizontal, DesignTokens.Spacing.xl)
                .padding(.top, DesignTokens.Spacing.sm)
                .padding(.bottom, DesignTokens.Spacing.xl)
                if !dynamicTypeSize.pinsSheetActions { footer }
            }
            .background(Color.sheetBackground)
            .safeAreaInset(edge: .bottom, spacing: DesignTokens.Spacing.none) {
                if dynamicTypeSize.pinsSheetActions { footer }
            }
            .barTitle("Suivi du budget")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    SheetCloseButton()
                }
            }
        }
        .standardSheetPresentation(detents: [.medium, .large])
        .task {
            dashboardStore.setPayDay(userSettingsStore.payDayOfMonth)
            await dashboardStore.loadIfNeeded()
        }
    }

    @ViewBuilder
    private var footer: some View {
        if let onReconcile {
            Button(AppLocale.string("Comparer avec mes comptes"), action: onReconcile)
                .secondaryButtonStyle()
                .accessibilityIdentifier("reconcileAccountsButton")
                .sheetFooter()
        }
    }

    /// "Les prochains mois" start at the month read here. A past month has none ahead.
    private var forecastStart: BudgetPeriod? {
        let current = BudgetPeriodCalculator.periodForDate(Date(), payDayOfMonth: userSettingsStore.payDayOfMonth)
        guard let period else { return current }
        return BudgetPeriodCalculator.comparePeriods(period, current) < 0 ? nil : period
    }
}

// MARK: - Figures

/// Everything above the coming months.
struct RealizedBalanceFigures: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let metrics: BudgetFormulas.Metrics
    let realizedMetrics: BudgetFormulas.RealizedMetrics
    let currency: SupportedCurrency

    private var presentation: RealizedBalancePresentation {
        RealizedBalancePresentation(metrics: metrics, realizedMetrics: realizedMetrics)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
            figure
            formulaCard
            pointedSection
        }
    }

    private var figure: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Text("Solde pointé")
                .font(PulpeTypography.metricLabel)
                .foregroundStyle(Color.textSecondary)
            HeroAmount(amount: realizedMetrics.realizedBalance, currency: currency, size: .compact)
            Text("Ce que ton compte en banque devrait afficher, d'après ce que tu as pointé.")
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    private var formulaCard: some View {
        FormCard {
            ForEach(presentation.rows, id: \.title) { row in
                FormulaRow(
                    title: row.title, caption: row.caption, captionCarriesAmount: false,
                    amount: row.amount.asFormulaAmount(for: currency)
                )
                FormRowDivider()
            }
            FormulaRow(
                title: AppLocale.string("Disponible à dépenser"),
                amount: metrics.remaining.asAmount(for: currency),
                isTotal: true
            )
        }
    }

    // MARK: - What is pointed

    private var pointedSection: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            Text("Ce que tu as pointé")
                .font(PulpeTypography.metricLabel)
                .foregroundStyle(Color.textSecondary)
                .padding(.leading, DesignTokens.Spacing.xs)
                .accessibilityAddTraits(.isHeader)
            FormCard {
                kindRow(AppLocale.string("Dépenses"), amount: realizedMetrics.realizedSpending) {
                    ForecastBar(
                        progress: RealizedBalancePresentation.progress(
                            realizedMetrics.realizedSpending, of: presentation.plannedSpending
                        ),
                        isOver: presentation.overrun > 0
                    )
                    Text("sur \(presentation.plannedSpending.asAmount(for: currency)) prévus")
                    spendingMargin
                }
                FormRowDivider()
                kindRow(AppLocale.string("Revenus"), amount: realizedMetrics.realizedIncome) {
                    let pending = metrics.totalIncome - realizedMetrics.realizedIncome
                    if pending > 0 {
                        Text("\(pending.asAmount(for: currency)) encore attendus")
                    } else {
                        Text("Tout est arrivé")
                    }
                }
                FormRowDivider()
                kindRow(AppLocale.string("Épargne"), amount: realizedMetrics.checkedSavingsAmount) {
                    // Saving more than planned is not an overrun: the bar stops full, in ink.
                    ForecastBar(
                        progress: RealizedBalancePresentation.progress(
                            realizedMetrics.checkedSavingsAmount, of: metrics.totalSavings
                        ),
                        isOver: false
                    )
                    Text("sur \(metrics.totalSavings.asAmount(for: currency)) prévus")
                }
            }
        }
    }

    private var spendingMargin: some View {
        let overrun = presentation.overrun
        let margin = presentation.plannedSpending - realizedMetrics.realizedSpending
        return Group {
            if overrun > 0 {
                Text("+\(overrun.asAmount(for: currency)) au-delà du prévu")
                    .font(PulpeTypography.captionSemibold)
                    .foregroundStyle(Color.financialOverBudget)
            } else {
                Text("Encore \(margin.asAmount(for: currency)) de marge")
            }
        }
    }

    private func kindRow(
        _ title: String,
        amount: Decimal,
        @ViewBuilder details: () -> some View
    ) -> some View {
        let layout = dynamicTypeSize.rowLayout(.firstTextBaseline)
        return VStack(alignment: .leading, spacing: DesignTokens.Spacing.dividerGap) {
            layout {
                Text(title)
                    .font(PulpeTypography.rowTitle)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(amount.asAmount(for: currency))
                    .font(PulpeTypography.rowAmount)
                    .lineLimit(1)
                    .minimumScaleFactor(DesignTokens.TextScale.floor)
                    .layoutPriority(1)
                    .contentTransition(.numericText())
                    .sensitiveAmount()
            }
            .foregroundStyle(Color.textPrimary)
            details()
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .sensitiveAmount()
        }
        .padding(.vertical, DesignTokens.ListRow.verticalPadding)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Previews

@MainActor private func previewSheet(
    _ metrics: BudgetFormulas.Metrics,
    _ realized: BudgetFormulas.RealizedMetrics,
    forecasts: [Decimal]
) -> some View {
    let calendar = Calendar.current
    let budgets = forecasts.enumerated().compactMap { offset, remaining -> BudgetSparse? in
        guard let date = calendar.date(byAdding: .month, value: offset, to: Date()) else { return nil }
        let month = calendar.component(.month, from: date)
        let year = calendar.component(.year, from: date)
        return BudgetSparse(id: "preview-\(year)-\(month)", month: month, year: year, remaining: remaining)
    }
    return Color.clear
        .sheet(isPresented: .constant(true)) {
            RealizedBalanceSheet(metrics: metrics, realizedMetrics: realized)
                .environment(DashboardStore(initialBudgets: budgets))
                .environment(UserSettingsStore())
        }
}

#Preview("Positive Balance") {
    previewSheet(
        .init(totalIncome: 7956, totalExpenses: 4861.30, totalSavings: 500, available: 7956,
              endingBalance: 3094.70, remaining: 3094.70, rollover: 0),
        .init(realizedIncome: 7956, realizedExpenses: 2500, realizedBalance: 5456,
              checkedItemsCount: 12, totalItemsCount: 25, checkedSavingsAmount: 250),
        forecasts: [1180, 640, 1420, 1960, 2310, 2720]
    )
}

#Preview("Negative Balance") {
    previewSheet(
        .init(totalIncome: 5000, totalExpenses: 5500, totalSavings: 200, available: 5000,
              endingBalance: -500, remaining: -500, rollover: 0),
        .init(realizedIncome: 5000, realizedExpenses: 5400, realizedBalance: -400,
              checkedItemsCount: 18, totalItemsCount: 20, checkedSavingsAmount: 200),
        forecasts: [-200, -650, 120, 480, 900, 1300]
    )
}

#Preview("All Checked") {
    previewSheet(
        .init(totalIncome: 6000, totalExpenses: 4000, totalSavings: 800, available: 6000,
              endingBalance: 2000, remaining: 2000, rollover: 0),
        .init(realizedIncome: 6000, realizedExpenses: 4000, realizedBalance: 2000,
              checkedItemsCount: 15, totalItemsCount: 15, checkedSavingsAmount: 800),
        forecasts: [2000]
    )
}
