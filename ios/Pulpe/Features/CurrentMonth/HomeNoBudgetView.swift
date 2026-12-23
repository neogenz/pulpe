import SwiftUI

/// The accueil of a month that has no budget yet (V2 `Accueil-vide`): a preview of the default
/// template, then « Créer le budget de … » in one tap. Another template is one link away.
/// The month and its period sit in the bar, which `CurrentMonthView` owns.
struct HomeNoBudgetView: View {
    let month: Int
    let year: Int
    let isCreationAvailable: Bool
    let onCreated: (Budget) -> Void
    let onPickOtherTemplate: () -> Void
    private let templateService: any TemplateServicing

    @Environment(UserSettingsStore.self) private var userSettingsStore
    @State private var viewModel: CreateBudgetViewModel
    @State private var templateLines: [TemplateLine] = []

    init(
        month: Int,
        year: Int,
        isCreationAvailable: Bool,
        onCreated: @escaping (Budget) -> Void,
        onPickOtherTemplate: @escaping () -> Void,
        templateService: any TemplateServicing = TemplateService.shared
    ) {
        self.month = month
        self.year = year
        self.isCreationAvailable = isCreationAvailable
        self.onCreated = onCreated
        self.onPickOtherTemplate = onPickOtherTemplate
        self.templateService = templateService
        _viewModel = State(initialValue: CreateBudgetViewModel(
            month: month, year: year, templateService: templateService
        ))
    }

    private var currency: SupportedCurrency { userSettingsStore.currency }

    private var template: BudgetTemplate? {
        viewModel.templates.first { $0.id == viewModel.selectedTemplateId }
    }

    /// Read, and nothing to start from: neither a preview nor a button that could never be pressed.
    private var hasNoTemplate: Bool { template == nil && !viewModel.isLoadingTemplates }

    private var monthName: String { Formatters.monthNameInText(for: month) }

    var body: some View {
        ScrollView {
            VStack(spacing: DesignTokens.Spacing.lg) {
                card
                VStack(spacing: DesignTokens.Spacing.sm) {
                    if !hasNoTemplate {
                        Button(ReportWording.createBudgetTitle(of: monthName)) {
                            Task {
                                if let budget = await viewModel.createBudget() { onCreated(budget) }
                            }
                        }
                        .primaryButtonStyle(isEnabled: viewModel.canCreate && isCreationAvailable)
                        .disabled(!viewModel.canCreate || !isCreationAvailable)
                        .accessibilityIdentifier("homeCreateBudgetButton")
                    }

                    Button("Partir d'un autre modèle", action: onPickOtherTemplate)
                        .textLinkButtonStyle()
                        .font(PulpeTypography.buttonPrimary)
                        .foregroundStyle(Color.pulpePrimary)
                        .frame(minHeight: DesignTokens.TapTarget.minimum)
                        .disabled(!isCreationAvailable)
                        .accessibilityIdentifier("homeOtherTemplateButton")
                }
                if let error = viewModel.error {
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
        .task {
            await viewModel.loadTemplates()
            if let id = viewModel.selectedTemplateId {
                templateLines = (try? await templateService.getTemplateLines(templateId: id)) ?? []
            }
        }
    }

    private var card: some View {
        let totals = BudgetFormulas.calculateTemplateTotals(lines: templateLines)
        let savings = sum(.saving)
        return VStack(spacing: DesignTokens.Spacing.lg) {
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
                VStack(spacing: DesignTokens.Spacing.none) {
                    HStack {
                        Text(template.name)
                            .font(PulpeTypography.rowTitle)
                            .foregroundStyle(Color.textPrimary)
                        Spacer(minLength: DesignTokens.Spacing.sm)
                        if template.isDefaultTemplate {
                            FactChip(label: AppLocale.string("Par défaut"))
                        }
                    }
                    .frame(minHeight: DesignTokens.ListRow.formRowHeight)
                    totalRow(AppLocale.string("Revenus"), totals.totalIncome)
                    totalRow(AppLocale.string("Dépenses prévues"), sum(.expense))
                    totalRow(AppLocale.string("Épargne prévue"), savings)
                    totalRow(AppLocale.string("Disponible à dépenser"), totals.balance, isBold: true)
                }
                .transition(.opacity)
            } else if !hasNoTemplate {
                SkeletonShape(height: DesignTokens.Skeleton.lineHeight * 4).shimmering()
            }
        }
        .padding(DesignTokens.Spacing.xxl)
        .frame(maxWidth: .infinity)
        .pulpeSurfaceCard()
        .animation(DesignTokens.Animation.smoothEaseOut, value: template?.id)
    }

    private func sum(_ kind: TransactionKind) -> Decimal {
        templateLines.filter { $0.kind == kind }.reduce(Decimal.zero) { $0 + $1.amount }
    }

    private func totalRow(_ title: String, _ amount: Decimal, isBold: Bool = false) -> some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            Divider().overlay(Color.outlineVariant)
            HStack {
                Text(title)
                    .font(isBold ? PulpeTypography.rowTitle : PulpeTypography.bodyLarge)
                    .foregroundStyle(Color.textPrimary)
                Spacer(minLength: DesignTokens.Spacing.sm)
                Text(amount.asAmount(for: currency))
                    .font(PulpeTypography.rowAmount)
                    .foregroundStyle(Color.textPrimary)
                    .sensitiveAmount()
            }
            .frame(minHeight: DesignTokens.ListRow.formRowHeight)
        }
    }
}
