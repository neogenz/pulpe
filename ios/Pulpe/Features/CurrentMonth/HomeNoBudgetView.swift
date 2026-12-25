import SwiftUI

/// The accueil of a month that has no budget yet (V2 `Accueil-vide`): a preview of the default
/// template, then « Créer le budget de … » in one tap. Another template is one link away.
/// The month and its period sit in the bar, which `CurrentMonthView` owns.
struct HomeNoBudgetView: View {
    let month: Int
    let year: Int
    /// Changes when a template may have been created: they are read again.
    let templatesRevision: Int
    let onCreated: (Budget) -> Void
    let onPickOtherTemplate: () -> Void

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @State private var viewModel: CreateBudgetViewModel

    init(
        month: Int,
        year: Int,
        templatesRevision: Int,
        onCreated: @escaping (Budget) -> Void,
        onPickOtherTemplate: @escaping () -> Void,
        templateService: any TemplateServicing = TemplateService.shared
    ) {
        self.month = month
        self.year = year
        self.templatesRevision = templatesRevision
        self.onCreated = onCreated
        self.onPickOtherTemplate = onPickOtherTemplate
        _viewModel = State(initialValue: CreateBudgetViewModel(
            month: month, year: year, templateService: templateService
        ))
    }

    private var currency: SupportedCurrency { userSettingsStore.currency }

    private var template: BudgetTemplate? {
        viewModel.templates.first { $0.id == viewModel.selectedTemplateId }
    }

    private var monthName: String { Formatters.monthNameInText(for: month) }

    var body: some View {
        ScrollView {
            VStack(spacing: DesignTokens.Spacing.lg) {
                card
                if let error = viewModel.templatesError {
                    RetryableErrorBanner(error: error) { await viewModel.loadTemplates() }
                }
                VStack(spacing: DesignTokens.Spacing.sm) {
                    // Nothing to start from: neither a preview nor a button that could never be pressed.
                    if !viewModel.hasNoTemplate {
                        Button(ReportWording.createBudgetTitle(of: monthName)) {
                            Task {
                                if let budget = await viewModel.createBudget() { onCreated(budget) }
                            }
                        }
                        .primaryButtonStyle(isEnabled: viewModel.canCreate)
                        .disabled(!viewModel.canCreate)
                        .accessibilityIdentifier("homeCreateBudgetButton")
                    }

                    Button("Partir d'un autre modèle", action: onPickOtherTemplate)
                        .textLinkButtonStyle()
                        .font(PulpeTypography.buttonPrimary)
                        .foregroundStyle(Color.pulpePrimary)
                        .frame(minHeight: DesignTokens.TapTarget.minimum)
                        .accessibilityIdentifier("homeOtherTemplateButton")
                }
                if let error = viewModel.error, viewModel.templatesError == nil {
                    ErrorBanner(message: DomainErrorLocalizer.localize(error)) { viewModel.error = nil }
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .padding(.top, DesignTokens.Spacing.lg)
            .padding(.bottom, DesignTokens.Spacing.lg)
            .frame(maxWidth: DesignTokens.Entry.columnMaxWidth)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .loadingOverlay(viewModel.isCreating, message: AppLocale.string("Création..."))
        .task(id: templatesRevision) { await viewModel.loadTemplates() }
    }

    private var card: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            VStack(spacing: DesignTokens.Spacing.md) {
                Image(systemName: "calendar")
                    .font(PulpeTypography.sectionIcon)
                    .foregroundStyle(Color.accentInk)
                    .frame(width: DesignTokens.IconSize.statusDisc, height: DesignTokens.IconSize.statusDisc)
                    .background(Color.accentWash, in: Circle())
                    .accessibilityHidden(true)
                Text("Pas encore de budget ce mois-ci")
                    .font(PulpeTypography.statusTitle)
                    .foregroundStyle(Color.textPrimary)
                    .multilineTextAlignment(.center)
                    .accessibilityAddTraits(.isHeader)
            }

            if let template {
                let nameLayout = dynamicTypeSize.rowLayout()
                VStack(spacing: DesignTokens.Spacing.none) {
                    nameLayout {
                        Text(template.name)
                            .font(PulpeTypography.rowTitle)
                            .foregroundStyle(Color.textPrimary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        if template.isDefaultTemplate {
                            FactChip(label: AppLocale.string("Par défaut"))
                        }
                    }
                    .frame(minHeight: DesignTokens.ListRow.formRowHeight)
                    if let lines = viewModel.templateLines[template.id] { totalRows(of: lines) }
                }
                .transition(.opacity)
            } else if !viewModel.hasNoTemplate, viewModel.templatesError == nil {
                previewSkeleton
            }
        }
        .padding(DesignTokens.Spacing.xxl)
        .frame(maxWidth: .infinity)
        .pulpeSurfaceCard()
        .animation(DesignTokens.Animation.smoothEaseOut, value: template?.id)
    }

    /// The template's name over its four totals, so the button does not move once they are read.
    private var previewSkeleton: some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            ForEach(0..<5) { row in
                if row > 0 { Divider().overlay(Color.outlineVariant) }
                HStack {
                    SkeletonLine(font: PulpeTypography.rowTitle, width: DesignTokens.Skeleton.mediumTextWidth)
                    Spacer(minLength: DesignTokens.Spacing.sm)
                    if row > 0 {
                        SkeletonLine(font: PulpeTypography.rowAmount, width: DesignTokens.Skeleton.numericWidth)
                    }
                }
                .frame(minHeight: DesignTokens.ListRow.formRowHeight)
            }
        }
        .shimmering()
    }

    @ViewBuilder
    private func totalRows(of lines: [TemplateLine]) -> some View {
        let totals = BudgetFormulas.calculateTemplateTotals(lines: lines)
        let sum = { (kind: TransactionKind) in
            lines.filter { $0.kind == kind }.reduce(Decimal.zero) { $0 + $1.amount }
        }
        totalRow(AppLocale.string("Revenus"), totals.totalIncome)
        totalRow(AppLocale.string("Dépenses prévues"), sum(.expense))
        totalRow(AppLocale.string("Épargne prévue"), sum(.saving))
        totalRow(AppLocale.string("Disponible à dépenser"), totals.balance, isBold: true)
    }

    private func totalRow(_ title: String, _ amount: Decimal, isBold: Bool = false) -> some View {
        let layout = dynamicTypeSize.rowLayout()
        return VStack(spacing: DesignTokens.Spacing.none) {
            Divider().overlay(Color.outlineVariant)
            layout {
                Text(title)
                    .font(isBold ? PulpeTypography.rowTitle : PulpeTypography.bodyLarge)
                    .foregroundStyle(Color.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(amount.asAmount(for: currency))
                    .font(PulpeTypography.rowAmount)
                    .foregroundStyle(Color.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(DesignTokens.TextScale.floor)
                    .sensitiveAmount()
            }
            .frame(minHeight: DesignTokens.ListRow.formRowHeight)
        }
    }
}
