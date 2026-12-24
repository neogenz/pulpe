import SwiftUI

extension TemplateDetailsView {
    func content(template: BudgetTemplate) -> some View {
        let split = TemplatePresentation.Split(lines: viewModel.lines)
        return ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                hero(split)
                    .padding(.horizontal, DesignTokens.Spacing.lg)

                lineSection(title: AppLocale.string("Revenus"), lines: viewModel.incomeLines, kind: .income)
                lineSection(title: AppLocale.string("Dépenses"), lines: viewModel.expenseLines, kind: .expense)
                lineSection(title: AppLocale.string("Épargne"), lines: viewModel.savingLines, kind: .saving)
                ForEach(viewModel.separatedSections) { separatedSection($0) }

                webFootnote
                    .padding(.horizontal, DesignTokens.Spacing.lg)
                deleteSection
                    .padding(.horizontal, DesignTokens.Spacing.lg)
            }
            .padding(.vertical, DesignTokens.Spacing.sm)
        }
        .pulpeRootBottomInset()
        .refreshable {
            await viewModel.loadDetails()
        }
    }

    // MARK: - Hero

    /// What the model leaves to spend at the start of a month (V2 `Modele`), flat on the paper as
    /// the month's figure is: highlighted, what it is, then where the money goes.
    private func hero(_ split: TemplatePresentation.Split) -> some View {
        let currency = userSettingsStore.currency
        return VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            HeroAmount(
                amount: split.available,
                currency: currency,
                isHighlighted: true,
                accessibilityIdentifier: "templateDetailsHeroAmount"
            )
            Text("Disponible de départ, hors report")
                .font(PulpeTypography.subheadline)
                .foregroundStyle(Color.textSecondary)
                .frame(minHeight: DesignTokens.TapTarget.minimum, alignment: .leading)
            AvailableSplit(
                expenses: split.expenses,
                savings: split.savings,
                available: split.available,
                currency: currency
            )
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .padding(.top, DesignTokens.Spacing.sm)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Lines

    @ViewBuilder
    private func lineSection(title: String, lines: [TemplateLine], kind: TransactionKind) -> some View {
        if !lines.isEmpty {
            let total = lines.reduce(Decimal.zero) { $0 + $1.amount }
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                SectionHeader(title: title, trailingAmount: total.asAmount(for: userSettingsStore.currency))
                VStack(spacing: DesignTokens.Spacing.none) {
                    ForEach(lines) { line in
                        if line.id != lines.first?.id { Divider().overlay(Color.outlineVariant) }
                        TemplateLineRow(line: line, tagNamesById: tagStore.namesById) {
                            selectedLineForEdit = line
                        }
                    }
                }
                .padding(.horizontal, DesignTokens.Spacing.lg)
                .pulpeSurfaceCard()
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
        }
    }

    /// A separated account's lines: edited like the others, never counted in the totals above.
    private func separatedSection(_ section: SeparatedTemplateLines) -> some View {
        let headerLayout = dynamicTypeSize.rowLayout(.firstTextBaseline, spacing: DesignTokens.Spacing.sm)
        return VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                headerLayout {
                    Text(section.accountName)
                        .font(PulpeTypography.sectionTitle)
                        .foregroundStyle(Color.textPrimary)
                    SeparatedBadge()
                }
                Text("Ne compte pas dans Disponible à dépenser")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
            }
            .padding(.horizontal, DesignTokens.Spacing.xs)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            VStack(spacing: DesignTokens.Spacing.none) {
                ForEach(section.lines) { line in
                    if line.id != section.lines.first?.id { Divider().overlay(Color.outlineVariant) }
                    TemplateLineRow(line: line, tagNamesById: tagStore.namesById) {
                        selectedLineForEdit = line
                    }
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeSurfaceCard()
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .accessibilityIdentifier("separatedTemplateSection-\(section.accountId)")
    }

    // MARK: - Web footnote and delete

    /// Adding or removing a line stays on the web: the page says so where it matters.
    private var webFootnote: some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: DesignTokens.Spacing.xs))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.xs))
        return layout {
            Text("Ajouter ou retirer une ligne se fait sur l'app web.")
                .foregroundStyle(Color.textSecondary)
                .minimumScaleFactor(DesignTokens.TextScale.compact)
                .lineLimit(dynamicTypeSize >= .xxxLarge ? nil : 1)
            Button("Ouvrir") { openURL(AppURLs.webappBudgetTemplates) }
                .textLinkButtonStyle()
                .fontWeight(.semibold)
                .foregroundStyle(Color.pulpePrimary)
                .fixedSize()
                .expandedTapArea()
                .accessibilityLabel(AppLocale.string("Ouvrir l'app web"))
                .accessibilityIdentifier("templateOpenWebButton")
        }
        .font(PulpeTypography.captionRegular)
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
    }

    private var deleteSection: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SectionHeader(title: AppLocale.string("Modèle"))
            ActionRow(
                title: AppLocale.string("Supprimer le modèle"),
                subtitle: TemplatePresentation.deleteSubtitle(usedBudgetCount: viewModel.usedBudgetCount),
                isDestructive: true
            ) { showDeleteConfirmation = true }
            .disabled(!viewModel.canDelete)
            .accessibilityIdentifier("templateDeleteButton")
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .pulpeSurfaceCard()
        }
    }
}
