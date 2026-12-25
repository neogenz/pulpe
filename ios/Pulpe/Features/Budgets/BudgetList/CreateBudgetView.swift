import SwiftUI

/// « Nouveau mois » (V2 `Mois-nouveau`): the month and its dates, the template it starts
/// from with each template's opening disponible, and what the new month will hold.
struct CreateBudgetView: View {
    let onCreate: (Budget) -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @State private var viewModel: CreateBudgetViewModel
    @State private var showCreateTemplate = false
    @State private var showsMonthPicker = false

    init(
        month: Int,
        year: Int,
        existingPeriods: Set<BudgetPeriod> = [],
        templateService: any TemplateServicing = TemplateService.shared,
        onCreate: @escaping (Budget) -> Void
    ) {
        self.onCreate = onCreate
        self._viewModel = State(initialValue: CreateBudgetViewModel(
            month: month, year: year, existingPeriods: existingPeriods, templateService: templateService
        ))
    }

    private var currency: SupportedCurrency { userSettingsStore.currency }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xl) {
                    periodCard
                    templateSection

                    if let balance = viewModel.selectedBalance {
                        ImpactBlock(
                            title: AppLocale.string("Disponible à dépenser en \(viewModel.monthYearFormatted)"),
                            before: nil,
                            after: balance,
                            currency: currency,
                            note: ReportWording.newMonthCarryOverNote(
                                month: viewModel.period.month, year: viewModel.period.year
                            ),
                            noteHasAmount: false
                        )
                    }

                    if let error = viewModel.error, viewModel.templatesError == nil {
                        ErrorBanner(message: DomainErrorLocalizer.localize(error)) {
                            viewModel.error = nil
                        }
                    }
                }
                .padding(.horizontal, DesignTokens.Spacing.xl)
                .padding(.top, DesignTokens.Spacing.lg)
                .padding(.bottom, DesignTokens.Spacing.xl)
            }
            .scrollIndicators(.hidden)
            .background(Color.sheetBackground)
            .safeAreaInset(edge: .bottom, spacing: DesignTokens.Spacing.none) {
                BudgetSheetCTA(
                    title: AppLocale.string("Créer \(viewModel.monthYearFormatted)"),
                    isEnabled: viewModel.canCreate,
                    accessibilityIdentifier: "createBudgetSubmit"
                ) {
                    Task { await createBudget() }
                }
            }
            .barTitle("Nouveau mois")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    SheetCloseButton()
                }
            }
            .loadingOverlay(viewModel.isCreating, message: AppLocale.string("Création..."))
            .task { await viewModel.loadTemplates() }
        }
        .standardSheetPresentation()
        .sheet(isPresented: $showCreateTemplate) {
            CreateTemplateView { _ in
                Task(name: "CreateBudget.reloadTemplates") { await viewModel.loadTemplates() }
            }
        }
        .sheet(isPresented: $showsMonthPicker) {
            MonthYearPickerSheet(
                title: AppLocale.string("Mois"),
                initial: viewModel.period,
                yearRange: viewModel.yearRange
            ) { viewModel.period = $0 }
        }
    }

    // MARK: - Period

    private var periodCard: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            periodRows
            if viewModel.periodAlreadyExists {
                Text(AppLocale.string("Un budget existe déjà pour cette période, choisis un autre mois"))
                    .font(PulpeTypography.footnote)
                    .foregroundStyle(Color.textSecondary)
                    .padding(.horizontal, DesignTokens.Spacing.xs)
            }
        }
    }

    private var periodRows: some View {
        FormCard {
            Button { showsMonthPicker = true } label: {
                BudgetFormValueRow(title: AppLocale.string("Mois"), value: viewModel.monthYearFormatted)
            }
            .plainPressedButtonStyle()
            .accessibilityIdentifier("createBudgetMonthRow")
            FormRowDivider()
            BudgetFormValueRow(
                title: AppLocale.string("Période"),
                // V2 « Nouveau mois »: the dates and the year, no countdown to cut it.
                value: BudgetDetailsView.periodRangeWithYear(
                    month: viewModel.period.month,
                    year: viewModel.period.year,
                    payDayOfMonth: userSettingsStore.payDayOfMonth
                ),
                emphasizesValue: false,
                showsChevron: false
            )
        }
    }

    // MARK: - Templates

    private var templateSection: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            Text("Avec quel modèle ?")
                .font(PulpeTypography.labelMedium)
                .foregroundStyle(Color.textSecondary)
                .padding(.horizontal, DesignTokens.Spacing.xs)
                .accessibilityAddTraits(.isHeader)

            if let error = viewModel.templatesError {
                RetryableErrorBanner(error: error) { await viewModel.loadTemplates() }
            } else if viewModel.isLoadingTemplates && viewModel.templates.isEmpty {
                SkeletonShape(height: DesignTokens.ListRow.minHeight * 2, cornerRadius: DesignTokens.CornerRadius.card)
                    .shimmering()
            } else if viewModel.templates.isEmpty {
                emptyTemplates
            } else {
                FormCard {
                    ForEach(viewModel.templates) { template in
                        if template.id != viewModel.templates.first?.id {
                            FormRowDivider()
                        }
                        templateRow(template)
                    }
                }
                Text("Le mois reprend les prévisions du modèle. Tu pourras les ajuster ensuite.")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .padding(.horizontal, DesignTokens.Spacing.xs)
            }
        }
    }

    private func templateRow(_ template: BudgetTemplate) -> some View {
        let isSelected = viewModel.selectedTemplateId == template.id
        return Button {
            viewModel.selectedTemplateId = template.id
        } label: {
            TemplateChoiceRow(
                template: template,
                subtitle: BudgetListPresentation.templateSubtitle(
                    template, lineCount: viewModel.templateLineCounts[template.id]
                ),
                balance: viewModel.templateTotals[template.id]?.balance,
                currency: currency,
                isSelected: isSelected
            )
        }
        .plainPressedButtonStyle()
        .sensoryFeedback(.selection, trigger: isSelected)
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
    }

    private var emptyTemplates: some View {
        VStack(spacing: DesignTokens.Spacing.md) {
            Text("Pas encore de modèle")
                .font(PulpeTypography.rowTitle)
                .foregroundStyle(Color.textPrimary)
            Text("Crée-en un pour préparer ton budget")
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .multilineTextAlignment(.center)
            Button("Créer un modèle") {
                showCreateTemplate = true
            }
            .secondaryButtonStyle(size: .small)
        }
        .frame(maxWidth: .infinity)
        .padding(DesignTokens.Spacing.xl)
        .pulpeSurfaceCard()
    }

    // MARK: - Actions

    private func createBudget() async {
        if let budget = await viewModel.createBudget() {
            AnalyticsService.shared.capture(.budgetCreated)
            onCreate(budget)
            dismiss()
        }
    }
}

// MARK: - Template Choice Row

/// One template to start from: its name, « Par défaut · 11 lignes », the disponible it
/// opens with, and a check on the chosen one.
struct TemplateChoiceRow: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let template: BudgetTemplate
    let subtitle: String?
    let balance: Decimal?
    let currency: SupportedCurrency
    let isSelected: Bool

    var body: some View {
        let layout = dynamicTypeSize.rowLayout()
        HStack(spacing: DesignTokens.Spacing.md) {
            layout {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                    Text(template.name)
                        .font(PulpeTypography.rowTitle)
                        .foregroundStyle(Color.textPrimary)
                        .lineLimit(dynamicTypeSize.rowLineLimit)
                    if let subtitle {
                        Text(subtitle)
                            .font(PulpeTypography.captionRegular)
                            .foregroundStyle(Color.textSecondary)
                            .lineLimit(dynamicTypeSize.rowLineLimit)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                if let balance {
                    VStack(
                        alignment: dynamicTypeSize.rowValueAlignment.horizontal,
                        spacing: DesignTokens.Spacing.xxs
                    ) {
                        Text(verbatim: balance.asAmount(for: currency))
                            .font(PulpeTypography.rowAmount)
                            .foregroundStyle(balance < 0 ? Color.financialOverBudget : Color.textPrimary)
                            .lineLimit(1)
                            .minimumScaleFactor(DesignTokens.TextScale.floor)
                            .sensitiveAmount()
                        Text("disponible")
                            .font(PulpeTypography.captionRegular)
                            .foregroundStyle(Color.textSecondary)
                    }
                }
            }

            Image(systemName: "checkmark")
                .font(PulpeTypography.rowTitle)
                .foregroundStyle(Color.pulpePrimary)
                .opacity(isSelected ? 1 : 0)
                .accessibilityHidden(true)
        }
        .padding(.vertical, DesignTokens.ListRow.verticalPadding)
        .frame(minHeight: DesignTokens.ListRow.minHeight)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

// MARK: - ViewModel

@Observable @MainActor
final class CreateBudgetViewModel {
    var period: BudgetPeriod

    private(set) var templates: [BudgetTemplate] = []
    private(set) var templateTotals: [String: BudgetFormulas.TemplateTotals] = [:]
    /// Missing for a template whose lines could not be read.
    private(set) var templateLines: [String: [TemplateLine]] = [:]
    /// Separated accounts included, unlike `templateLines`: what the row says under the template's name.
    private(set) var templateLineCounts: [String: Int] = [:]
    var selectedTemplateId: String?

    /// True before the first read too: a page must not say « no template » as it opens.
    private(set) var isLoadingTemplates = true
    /// Once the server has answered: a failed read says nothing about how many there are.
    private var hasReadTemplates = false
    private(set) var isCreating = false
    var error: Error?

    private let templateService: any TemplateServicing
    private let budgetService = BudgetService.shared

    private let existingPeriods: Set<BudgetPeriod>
    /// From the year of the month first offered, still last year's in early January before the pay day.
    let yearRange: ClosedRange<Int>

    init(
        month: Int,
        year: Int,
        existingPeriods: Set<BudgetPeriod> = [],
        templateService: any TemplateServicing = TemplateService.shared,
        now: Date = Date()
    ) {
        self.period = BudgetPeriod(month: month, year: year)
        let thisYear = Calendar.current.component(.year, from: now)
        self.yearRange = min(thisYear, year)...(thisYear + AppConfiguration.maxBudgetYearsAhead)
        self.existingPeriods = existingPeriods
        self.templateService = templateService
    }

    var monthYearFormatted: String {
        BudgetListPresentation.monthYear(period)
    }

    /// What the chosen template opens the month with.
    var selectedBalance: Decimal? {
        selectedTemplateId.flatMap { templateTotals[$0]?.balance }
    }

    var hasNoTemplate: Bool { hasReadTemplates && templates.isEmpty }

    /// Set while there is nothing to pick from because of it.
    var templatesError: Error? { hasReadTemplates || isLoadingTemplates ? nil : error }

    var periodAlreadyExists: Bool { existingPeriods.contains(period) }

    var canCreate: Bool {
        selectedTemplateId != nil && !periodAlreadyExists && !isCreating
    }

    func loadTemplates() async {
        isLoadingTemplates = true
        error = nil
        let choiceBefore = selectedTemplateId

        do {
            templates = try await templateService.getAllTemplates().defaultFirst
            hasReadTemplates = true

            // Load each template's lines in parallel
            await withTaskGroup(of: (String, TemplateLinesResponse?).self) { group in
                for template in templates {
                    group.addTask {
                        (template.id, try? await self.templateService.getTemplateLinesBySide(templateId: template.id))
                    }
                }
                for await (id, sides) in group {
                    guard let sides else { continue }
                    self.templateLines[id] = sides.data
                    self.templateLineCounts[id] = sides.lineCount
                    self.templateTotals[id] = BudgetFormulas.calculateTemplateTotals(lines: sides.data)
                }
            }

            // Lines cut short: choosing the template now would show it without its figures.
            try Task.checkCancellation()

            // A row tapped while the lines came in is the user's choice.
            if selectedTemplateId == choiceBefore {
                selectedTemplateId = (templates.first(where: \.isDefaultTemplate) ?? templates.first)?.id
            }
        } catch {
            if !Task.isCancelled {
                self.error = error
                // Without one to show, « none » no longer holds: the page says what failed instead.
                hasReadTemplates = templates.contains { $0.id == selectedTemplateId }
            }
        }

        // Cancelled, another read has taken over or will when the page comes back: it ends the loading.
        if !Task.isCancelled { isLoadingTemplates = false }
    }

    func createBudget() async -> Budget? {
        guard let templateId = selectedTemplateId else { return nil }

        isCreating = true
        error = nil

        do {
            let data = BudgetCreate(
                month: period.month,
                year: period.year,
                description: monthYearFormatted,
                templateId: templateId
            )

            let budget = try await budgetService.createBudget(data)
            isCreating = false
            return budget
        } catch {
            self.error = error
            isCreating = false
            return nil
        }
    }
}
